// POST /api/descargar-mueble — entrega el archivo .skp de un mueble FIEL, con gate de licencia.
//   cuerpo:  { licencia, instancia?, mueble }
//   responde: { ok:true, b64 }  (el .skp en base64)  |  { ok:false, motivo }
// Gratis o comprado: lo entrega. De pago sin comprar: lo niega (motivo 'no_comprado').
import { json, leerJson, ipDe, limitar } from '../_lib/util.js';
import { unoPorId, leerSkp } from '../_lib/almacen.js';
import { comprasDe, claveLic } from '../_lib/compras.js';
import { esMonedas } from '../_lib/monedas.js';

function b64(bytes) {
  let s = '';
  const u = new Uint8Array(bytes);
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
  return btoa(s);
}

export async function onRequest({ request, env }) {
  if (request.method !== 'POST') return json({ ok: false, motivo: 'metodo_no_permitido' }, 405);
  try {
    if (await limitar(env, 'descmueble:' + ipDe(request), 40, 600)) return json({ ok: false, motivo: 'demasiados_intentos' }, 429);
    const b = await leerJson(request);
    const id = String(b.mueble || '');
    const m = await unoPorId(env, id);
    if (!m) return json({ ok: false, motivo: 'no_existe' }, 404);
    const gratis = !(Number(m.precio) > 0) && !esMonedas(m);
    if (!gratis) {
      const lic = claveLic(b.licencia);
      const compradas = lic ? await comprasDe(env, b.licencia) : [];
      if (!compradas.includes(id)) return json({ ok: false, motivo: 'no_comprado' }, 403);
    }
    const o = await leerSkp(env, id);
    if (!o) return json({ ok: false, motivo: 'sin_archivo' }, 404);
    const bytes = await o.arrayBuffer();
    return json({ ok: true, b64: b64(bytes), nombre: m.nombre || id });
  } catch (e) {
    console.error('[descargar-mueble]', e);
    return json({ ok: false, motivo: 'error_interno' }, 500);
  }
}
