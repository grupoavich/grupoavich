// Crea una sesión de pago de Polar para un plan y devuelve su URL.  POST /api/comprar  { plan, email? }
import { json, leerJson, ipDe, limitar, baseUrl, emailValido } from '../_lib/util.js';
import * as L from '../_lib/licencias.js';
import { crearCheckout } from '../_lib/polar.js';

export async function onRequest({ request, env }) {
  if (request.method !== 'POST') return json({ ok: false, motivo: 'metodo_no_permitido' }, 405);
  try {
    if (await limitar(env, 'comprar:' + ipDe(request), 15, 600)) return json({ ok: false, motivo: 'demasiados_intentos' }, 429);
    const body = await leerJson(request);
    const planId = String(body.plan || '');
    const plan = L.PLANES[planId], productoId = L.idPolar(env, planId);
    if (!plan || !productoId) return json({ ok: false, motivo: 'plan_no_disponible' }, 404);
    if (!env.POLAR_ACCESS_TOKEN) return json({ ok: false, motivo: 'pagos_no_configurados' }, 503);
    const email = String(body.email || '').trim().toLowerCase();
    const c = await crearCheckout(env, {
      productoId, email: emailValido(email) ? email : '',
      successUrl: baseUrl(env, request) + '/mi-cuenta/?compra=ok',
      metadata: { plan: planId, producto: plan.producto },
    });
    return c && c.url ? json({ ok: true, url: c.url }) : json({ ok: false, motivo: 'sin_url' }, 502);
  } catch (e) {
    console.error('[comprar] error', e);
    return json({ ok: false, motivo: 'error_interno' }, 500);
  }
}
