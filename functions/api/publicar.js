// Publicar el modelo 3D (HTML) de "Mis archivos" de Avich 3D para que el cliente lo abra con un enlace https
// (https://ver.grupoavich.com/v/<id>). Con https funciona la realidad aumentada de Android.
//
// POST /api/publicar        (sin JSON: los datos van en cabeceras; el cuerpo, solo al subir, es el HTML tal cual)
//   X-Avich-Accion : subir | lista | borrar | fijar
//   X-Avich-Clave  : clave de licencia de Avich 3D        X-Avich-Equipo : id del equipo (ya activado)
//   X-Avich-Nombre : nombre del modelo (URL-encoded)      X-Avich-Id     : (subir) reemplaza ese enlace; (borrar/fijar) cuál
//   X-Avich-Fijo   : 1 | 0                                (fijar)
//
// Reglas: máximo 10 modelos por licencia. Al subir el 11.º se borra el más antiguo que no esté fijado.
// Los archivos viven en el bucket R2 enlazado como VISOR (Pages > Settings > Functions > R2 bucket bindings).
import { json, ipDe, limitar } from '../_lib/util.js';
import * as L from '../_lib/licencias.js';
import { redis } from '../_lib/redis.js';

const MAX_MODELOS = 10;
const MAX_BYTES = 15 * 1024 * 1024;
const ABC = 'abcdefghjkmnpqrstuvwxyz23456789';

const clavePub = (clave) => 'pub:' + clave;
const claveR2 = (id) => 'v/' + id + '.html';

function nuevoId() {
  const b = crypto.getRandomValues(new Uint8Array(10));
  let s = '';
  for (let i = 0; i < 10; i++) s += ABC[b[i] % ABC.length];
  return s;
}

async function leerLista(env, clave) {
  const v = await redis(env, 'GET', clavePub(clave));
  try { const l = v ? JSON.parse(v) : []; return Array.isArray(l) ? l : []; } catch (e) { return []; }
}
const guardarLista = (env, clave, lista) => redis(env, 'SET', clavePub(clave), JSON.stringify(lista));

async function autenticar(env, h) {
  const clave = L.normalizarClave(h.get('x-avich-clave'));
  const equipo = String(h.get('x-avich-equipo') || '');
  if (!/^AVICH(-[A-Z0-9]{4}){4}$/.test(clave)) return { error: 'clave_invalida' };
  if (!/^[A-Za-z0-9-]{8,64}$/.test(equipo)) return { error: 'equipo_invalido' };
  const lic = await L.obtener(env, clave);
  const ev = L.evaluar(env, lic);
  if (!ev.valida) return { error: ev.motivo };
  if (L.productoDe(lic) !== '3d') return { error: 'clave_de_otro_producto' };
  if (!(lic.equipos || []).some((e) => e.id === equipo)) return { error: 'equipo_no_registrado' };
  return { clave };
}

function publico(env, it) {
  const base = String(env.VISOR_URL || 'https://ver.grupoavich.com').replace(/\/$/, '');
  return { id: it.id, nombre: it.nombre, bytes: it.bytes, fecha: it.fecha, fijo: !!it.fijo, url: base + '/v/' + it.id };
}

export async function onRequest({ request, env }) {
  if (request.method !== 'POST') return json({ ok: false, motivo: 'metodo_no_permitido' }, 405);
  try {
    if (!env.VISOR) return json({ ok: false, motivo: 'servidor_no_listo' }, 503);
    if (await limitar(env, 'pub:' + ipDe(request), 120, 3600)) return json({ ok: false, motivo: 'demasiados_intentos' }, 429);
    const h = request.headers;
    const au = await autenticar(env, h);
    if (au.error) return json({ ok: false, motivo: au.error });
    const clave = au.clave;
    const accion = String(h.get('x-avich-accion') || '');
    const idPedido = String(h.get('x-avich-id') || '');
    let lista = await leerLista(env, clave);

    if (accion === 'lista') return json({ ok: true, max: MAX_MODELOS, items: lista.map((it) => publico(env, it)) });

    if (accion === 'borrar' || accion === 'fijar') {
      const i = lista.findIndex((it) => it.id === idPedido);
      if (i < 0) return json({ ok: false, motivo: 'no_existe' });
      if (accion === 'borrar') {
        await env.VISOR.delete(claveR2(idPedido));
        lista.splice(i, 1);
      } else {
        lista[i].fijo = h.get('x-avich-fijo') === '1';
      }
      await guardarLista(env, clave, lista);
      return json({ ok: true, max: MAX_MODELOS, items: lista.map((it) => publico(env, it)) });
    }

    if (accion !== 'subir') return json({ ok: false, motivo: 'accion_desconocida' }, 400);

    if (await limitar(env, 'pubsubir:' + clave, 40, 3600)) return json({ ok: false, motivo: 'demasiados_intentos' }, 429);
    const declarado = Number(h.get('content-length') || 0);
    if (declarado > MAX_BYTES) return json({ ok: false, motivo: 'muy_grande', max_bytes: MAX_BYTES }, 413);
    const cuerpo = await request.arrayBuffer();
    if (cuerpo.byteLength > MAX_BYTES) return json({ ok: false, motivo: 'muy_grande', max_bytes: MAX_BYTES }, 413);
    const inicio = new TextDecoder().decode(new Uint8Array(cuerpo, 0, Math.min(64, cuerpo.byteLength))).toLowerCase();
    if (cuerpo.byteLength < 500 || !inicio.startsWith('<!doctype html')) return json({ ok: false, motivo: 'archivo_invalido' }, 400);

    let nombre = '';
    try { nombre = decodeURIComponent(String(h.get('x-avich-nombre') || '')); } catch (e) { nombre = ''; }
    nombre = nombre.replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 80) || 'Modelo';

    const borrados = [];
    let id = idPedido;
    let it = id ? lista.find((x) => x.id === id) : null;
    if (!it) {                           // enlace nuevo: si ya hay 10, se borra el más antiguo que no esté fijado
      id = nuevoId();
      while (lista.length >= MAX_MODELOS) {
        const j = lista.findIndex((x) => !x.fijo);
        if (j < 0) return json({ ok: false, motivo: 'todo_fijado', max: MAX_MODELOS });
        const v = lista.splice(j, 1)[0];
        await env.VISOR.delete(claveR2(v.id));
        borrados.push({ id: v.id, nombre: v.nombre });
      }
      it = { id, nombre, bytes: 0, fecha: 0, fijo: false };
      lista.push(it);
    }
    await env.VISOR.put(claveR2(id), cuerpo, { httpMetadata: { contentType: 'text/html; charset=utf-8' } });
    it.nombre = nombre; it.bytes = cuerpo.byteLength; it.fecha = Date.now();
    await guardarLista(env, clave, lista);
    return json({ ok: true, max: MAX_MODELOS, borrados, publicado: publico(env, it), items: lista.map((x) => publico(env, x)) });
  } catch (e) {
    console.error('[publicar] error', e);
    return json({ ok: false, motivo: 'error_interno' }, 500);
  }
}
