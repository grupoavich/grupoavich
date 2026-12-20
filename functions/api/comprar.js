// Crea una sesión de pago de Polar para un plan.
//   GET  /api/comprar?plan=ID[&email=...]   redirige (302) al checkout de Polar. Es lo que abren los botones "Comprar" de la web:
//                                           son enlaces normales, así que funcionan sin JavaScript, en otra pestaña y para cualquier revisor.
//   POST /api/comprar  { plan, email? }     devuelve { ok, url } (por si algún día se pide por fetch).
// Si algo falla, el cliente ve un aviso claro (con el correo de contacto); nunca se le manda a otro lado en silencio.
import { json, leerJson, ipDe, limitar, baseUrl, emailValido } from '../_lib/util.js';
import * as L from '../_lib/licencias.js';
import { crearCheckout } from '../_lib/polar.js';

const CORREO = 'grupoavich@gmail.com';
const MENSAJES = {
  demasiados_intentos: ['Demasiados intentos', 'Espera unos minutos y vuelve a pulsar «Comprar».'],
  plan_no_disponible: ['Este plan no está disponible', 'Elige otro plan en la página o escríbenos y lo resolvemos.'],
  pagos_no_configurados: ['El pago no está disponible por ahora', 'Estamos terminando de configurarlo. Inténtalo de nuevo en un rato.'],
  sin_url: ['No pudimos abrir el pago', 'Inténtalo de nuevo en un momento.'],
  error_interno: ['No pudimos abrir el pago', 'Inténtalo de nuevo en un momento.'],
};
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Devuelve { ok:true, url } o { ok:false, motivo, codigo }
async function crear(env, request, planId, emailCrudo) {
  if (await limitar(env, 'comprar:' + ipDe(request), 15, 600)) return { ok: false, motivo: 'demasiados_intentos', codigo: 429 };
  const plan = /^[a-z0-9_]{1,40}$/.test(planId) ? L.PLANES[planId] : null, productoId = plan ? L.idPolar(env, planId) : '';
  if (!plan || !productoId) return { ok: false, motivo: 'plan_no_disponible', codigo: 404 };
  if (!env.POLAR_ACCESS_TOKEN) return { ok: false, motivo: 'pagos_no_configurados', codigo: 503 };
  const email = String(emailCrudo || '').trim().toLowerCase();
  const c = await crearCheckout(env, {
    productoId, email: emailValido(email) ? email : '',
    successUrl: baseUrl(env, request) + '/mi-cuenta/?compra=ok',
    metadata: { plan: planId, producto: plan.producto },
  });
  return c && c.url ? { ok: true, url: c.url } : { ok: false, motivo: 'sin_url', codigo: 502 };
}

function paginaError(motivo, codigo) {
  const [titulo, texto] = MENSAJES[motivo] || MENSAJES.error_interno;
  const html = '<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<meta name="robots" content="noindex"><title>' + esc(titulo) + ' · Grupo AVICH</title>' +
    '<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f6f4fb;color:#17212B;font:16px/1.5 system-ui,Segoe UI,Roboto,sans-serif}' +
    '.c{max-width:460px;margin:24px;background:#fff;border:1px solid #e3deef;border-radius:14px;padding:28px}h1{font-size:1.25rem;margin:0 0 8px}p{margin:0 0 14px}' +
    'a.b{display:inline-block;background:#6C3BAA;color:#fff;text-decoration:none;padding:10px 18px;border-radius:8px;margin-right:8px}a{color:#6C3BAA}</style></head>' +
    '<body><div class="c"><h1>' + esc(titulo) + '</h1><p>' + esc(texto) + '</p>' +
    '<p><a class="b" href="/">Volver</a></p><p style="font-size:.9rem;color:#5b6472">¿Necesitas ayuda? Escríbenos a <a href="mailto:' + CORREO + '">' + CORREO + '</a>.</p></div></body></html>';
  return new Response(html, { status: codigo, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } });
}

export async function onRequest({ request, env }) {
  const metodo = request.method;
  if (metodo === 'GET' || metodo === 'HEAD') {
    try {
      const u = new URL(request.url);
      const r = await crear(env, request, String(u.searchParams.get('plan') || ''), u.searchParams.get('email'));
      if (r.ok) return new Response(null, { status: 302, headers: { Location: r.url, 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } });
      return paginaError(r.motivo, r.codigo);
    } catch (e) {
      console.error('[comprar] error', e);
      return paginaError('error_interno', 500);
    }
  }
  if (metodo !== 'POST') return json({ ok: false, motivo: 'metodo_no_permitido' }, 405);
  try {
    const body = await leerJson(request);
    const r = await crear(env, request, String(body.plan || ''), body.email);
    return r.ok ? json({ ok: true, url: r.url }) : json({ ok: false, motivo: r.motivo }, r.codigo);
  } catch (e) {
    console.error('[comprar] error', e);
    return json({ ok: false, motivo: 'error_interno' }, 500);
  }
}
