// POST /api/canjear-mueble — compra un mueble con Avi Coins (descuenta del saldo de la licencia y le da el acceso).
//   cuerpo:  { licencia, instancia, mueble }
//   responde: { ok:true, saldo, precio, ya? } | { ok:false, motivo, saldo?, precio? }
// Pide una licencia vigente Y una computadora activada con ella (la instancia): con solo conocer la clave no se gasta el saldo.
import { json, leerJson, ipDe, limitar } from '../_lib/util.js';
import { unoPorId } from '../_lib/almacen.js';
import { comprasDe, otorgar, claveLic } from '../_lib/compras.js';
import * as L from '../_lib/licencias.js';
import * as M from '../_lib/monedas.js';

export async function onRequest({ request, env }) {
  if (request.method !== 'POST') return json({ ok: false, motivo: 'metodo_no_permitido' }, 405);
  try {
    if (await limitar(env, 'canje:' + ipDe(request), 30, 600)) return json({ ok: false, motivo: 'demasiados_intentos' }, 429);
    const b = await leerJson(request);
    const clave = claveLic(b.licencia);
    if (!clave) return json({ ok: false, motivo: 'sin_licencia' }, 400);
    const lic = await L.obtener(env, clave);
    if (!lic || !L.evaluar(env, lic).valida) return json({ ok: false, motivo: 'licencia_no_valida' }, 403);
    const inst = String(b.instancia || '');
    if (!inst || !(lic.equipos || []).some((e) => e.id === inst)) return json({ ok: false, motivo: 'equipo_no_registrado' }, 403);

    const id = String(b.mueble || '');
    const m = await unoPorId(env, id);
    if (!m) return json({ ok: false, motivo: 'no_existe' }, 404);
    if (!M.esMonedas(m)) return json({ ok: false, motivo: 'no_es_de_monedas' }, 400);
    const precio = Number(m.precio_monedas);

    if ((await comprasDe(env, clave)).includes(id)) return json({ ok: true, ya: true, saldo: await M.saldo(env, clave), precio });

    const g = await M.gastar(env, clave, precio, { tipo: 'compra', mueble: id, nombre: String(m.nombre || id) });
    if (!g.ok) return json({ ok: false, motivo: 'monedas_insuficientes', saldo: g.saldo, precio });
    try {
      await otorgar(env, clave, id);
    } catch (e) {   // no se pudo dar el acceso: se devuelven las monedas
      await M.agregar(env, clave, precio, { tipo: 'devolucion', mueble: id, nota: 'no se pudo dar el acceso' });
      throw e;
    }
    return json({ ok: true, saldo: g.saldo, precio });
  } catch (e) {
    console.error('[canjear-mueble]', e);
    return json({ ok: false, motivo: 'error_interno' }, 500);
  }
}
