// POST /api/comprar-mueble — crea el checkout de Polar para UN mueble, con la licencia del cliente en los metadatos.
//   cuerpo:  { licencia, instancia?, mueble }
//   responde: { ok:true, url } | { ok:true, gratis:true } | { ok:false, motivo }
// El webhook de Polar (order.paid) lee esos metadatos y le da el acceso a esa licencia automáticamente.
import { json, leerJson, ipDe, limitar, baseUrl } from '../_lib/util.js';
import { listar, unoPorId, guardar } from '../_lib/almacen.js';
import { crearCheckout, crearProducto } from '../_lib/polar.js';
import { claveLic } from '../_lib/compras.js';
import { esMonedas } from '../_lib/monedas.js';

export async function onRequest({ request, env }) {
  if (request.method !== 'POST') return json({ ok: false, motivo: 'metodo_no_permitido' }, 405);
  try {
    if (await limitar(env, 'comprarmueble:' + ipDe(request), 20, 600)) return json({ ok: false, motivo: 'demasiados_intentos' }, 429);
    const b = await leerJson(request);
    const lic = claveLic(b.licencia);
    if (!lic) return json({ ok: false, motivo: 'sin_licencia' }, 400);
    const id = String(b.mueble || '');
    const m = await unoPorId(env, id) || (await listar(env)).find(x => x.id === id);
    if (!m) return json({ ok: false, motivo: 'no_existe' }, 404);
    if (esMonedas(m)) return json({ ok: false, motivo: 'usa_monedas', precio_monedas: Number(m.precio_monedas) });
    if (!(Number(m.precio) > 0)) return json({ ok: true, gratis: true });

    // Los muebles NO se venden por Polar salvo que se active a propósito (MUEBLES_POLAR=1): Polar solo aprobó licencias de software.
    if (env.MUEBLES_POLAR !== '1' || !env.POLAR_ACCESS_TOKEN) {
      return m.comprar_url ? json({ ok: true, url: m.comprar_url }) : json({ ok: false, motivo: 'pagos_no_configurados' }, 503);
    }
    if (!m.polar_producto_id) {
      try { m.polar_producto_id = await crearProducto(env, m); await guardar(env, m); }
      catch (e) { return m.comprar_url ? json({ ok: true, url: m.comprar_url }) : json({ ok: false, motivo: 'polar_error', detalle: String(e.message || e) }, 502); }
    }
    const c = await crearCheckout(env, {
      productoId: m.polar_producto_id,
      successUrl: baseUrl(env, request) + '/mi-cuenta/?compra=ok',
      metadata: { tipo: 'mueble', mueble: id, licencia: lic },
    });
    return (c && c.url) ? json({ ok: true, url: c.url }) : json({ ok: false, motivo: 'sin_url' }, 502);
  } catch (e) {
    console.error('[comprar-mueble]', e);
    return json({ ok: false, motivo: 'error_interno' }, 500);
  }
}
