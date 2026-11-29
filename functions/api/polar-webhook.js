// Webhook de Polar -> crea / renueva / actualiza / revoca licencias.
// En Polar: Settings > Webhooks > Add Endpoint: https://TU-DOMINIO/api/polar-webhook  (formato Raw)
// Eventos: order.paid, order.refunded, subscription.updated, subscription.revoked
//   (subscription.updated se dispara también con active / canceled / uncanceled / past_due / paused / resumed;
//    si marcas esos otros también no pasa nada: el manejo es idempotente).
// Variables: POLAR_ACCESS_TOKEN, POLAR_WEBHOOK_SECRET  (+ POLAR_ENV=sandbox solo para pruebas)
import { redis } from '../_lib/redis.js';
import { json, baseUrl } from '../_lib/util.js';
import { verificarFirma, emailDeCliente, api } from '../_lib/polar.js';
import * as L from '../_lib/licencias.js';
import { enviar, correoLicencia } from '../_lib/correo.js';

const ms = (iso) => { const t = iso ? Date.parse(iso) : NaN; return isNaN(t) ? 0 : t; };

function aplicarPlan(lic, plan) {
  lic.plan = plan.plan; lic.periodo = plan.periodo; lic.maxEquipos = plan.maxEquipos; lic.producto = plan.producto;
}

// Fin del periodo ya pagado: del propio aviso si viene; si no, consultando la suscripción; si no, por fecha.
async function finDePeriodo(env, orden, plan) {
  let t = ms(orden.subscription && orden.subscription.current_period_end);
  if (!t && orden.subscription_id) {
    try { t = ms((await api(env, 'GET', '/v1/subscriptions/' + encodeURIComponent(orden.subscription_id))).current_period_end); } catch (e) { console.error('[polar] no pude leer la suscripción', e.message); }
  }
  return t || Date.now() + (plan.periodo === 'anual' ? 366 : 32) * L.DIA;
}

async function ordenPagada(env, request, o) {
  const plan = L.planPorProductoPolar(env, o.product || { id: o.product_id });
  if (!plan) { console.log('[polar] producto ajeno a nuestros planes, se ignora:', o.product_id); return; }
  if (o.id && await redis(env, 'GET', 'txn:' + o.id)) return; // ya procesada
  const vitalicio = plan.periodo === 'vitalicio';
  const existente = o.subscription_id ? await L.porSuscripcion(env, o.subscription_id) : null;
  if (existente) { // renovación o cambio de plan
    const nuevo = await finDePeriodo(env, o, plan);
    existente.expira = Math.max(Number(existente.expira || 0), nuevo);
    if (existente.estado !== 'revocada') existente.estado = 'activa'; // una licencia revocada a mano o por reembolso no se reactiva sola
    aplicarPlan(existente, plan);
    await L.guardar(env, existente);
    if (o.id) await redis(env, 'SET', 'txn:' + o.id, existente.clave);
    return;
  }
  let email = o.customer && o.customer.email;
  if (!email && o.customer_id) email = await emailDeCliente(env, o.customer_id);
  if (!email) throw new Error('orden sin correo de cliente');
  const expira = vitalicio ? L.FUTURO_LEJANO : await finDePeriodo(env, o, plan);
  const lic = {
    clave: L.nuevaClave(), producto: plan.producto, email: email.toLowerCase(), plan: plan.plan, periodo: plan.periodo, maxEquipos: plan.maxEquipos,
    estado: 'activa', suscripcion: o.subscription_id || null, cliente: o.customer_id || null, proveedor: 'polar', expira, equipos: [], creada: Date.now(),
  };
  if (vitalicio) lic.actualizaciones_hasta = Date.now() + 366 * L.DIA;
  await L.guardar(env, lic);
  if (o.id) await redis(env, 'SET', 'txn:' + o.id, lic.clave);
  const base = baseUrl(env, request);
  const c = correoLicencia({ clave: lic.clave, plan: lic.plan, periodo: lic.periodo, maxEquipos: lic.maxEquipos, urlCuenta: base + '/mi-cuenta/', producto: plan.producto, urlDescarga: plan.producto === 'sistemas' ? base + '/api/instalador' : null });
  await enviar(env, { para: email, asunto: c.asunto, html: c.html, texto: c.texto });
}

// Reembolso total -> se revoca la licencia de esa orden. Los parciales no revocan.
async function ordenReembolsada(env, o) {
  if (o.status !== 'refunded') return;
  const clave = o.id ? await redis(env, 'GET', 'txn:' + o.id) : null;
  if (!clave) return;
  const lic = await L.obtener(env, clave);
  if (!lic || lic.estado === 'revocada') return;
  lic.estado = 'revocada';
  await L.guardar(env, lic);
}

async function suscripcionCambio(env, tipo, s) {
  const lic = await L.porSuscripcion(env, s.id);
  if (!lic) return; // aún no existe: la creará order.paid
  const mod = ms(s.modified_at);
  if (mod && lic.polar_mod && mod < lic.polar_mod) return; // aviso viejo llegando tarde
  if (mod) lic.polar_mod = mod;
  if (tipo === 'revoked' || s.status === 'canceled' || s.status === 'incomplete_expired') {
    // cobro detenido: el acceso termina ya (o al final del periodo ya pagado si ese fin es anterior)
    if (lic.estado !== 'revocada') lic.estado = 'cancelada';
    lic.expira = Math.min(Number(lic.expira || 0), Date.now());
  } else if (s.status === 'past_due' || s.status === 'unpaid') {
    if (lic.estado !== 'revocada') lic.estado = 'pago_pendiente';
  } else if (tipo === 'paused') {
    if (lic.estado !== 'revocada') lic.estado = 'pausada';
  } else if (s.status === 'active' || s.status === 'trialing') {
    if (lic.estado !== 'revocada') lic.estado = s.cancel_at_period_end ? 'cancelada' : 'activa'; // cancelada = sigue vigente hasta el fin del periodo
  }
  const plan = L.planPorProductoPolar(env, s.product || { id: s.product_id });
  if (plan && tipo !== 'revoked') aplicarPlan(lic, plan);
  await L.guardar(env, lic);
}

export async function onRequest({ request, env }) {
  if (request.method !== 'POST') return json({ error: 'metodo_no_permitido' }, 405);
  const crudo = await request.text(); // cuerpo EXACTO, necesario para verificar la firma
  if (!(await verificarFirma(request.headers, crudo, env.POLAR_WEBHOOK_SECRET))) return json({ error: 'firma_invalida' }, 401);
  let ev; try { ev = JSON.parse(crudo); } catch (e) { return json({ error: 'json_invalido' }, 400); }
  const idEv = request.headers.get('webhook-id');
  const marca = 'ev:' + idEv;
  try {
    const nuevo = await redis(env, 'SET', marca, '1', 'EX', String(7 * 86400), 'NX');
    if (!nuevo) return json({ ok: true, duplicado: true });
    const t = String(ev.type || ''), d = ev.data || {};
    if (t === 'order.paid') await ordenPagada(env, request, d);
    else if (t === 'order.refunded') await ordenReembolsada(env, d);
    else if (/^subscription\./.test(t)) await suscripcionCambio(env, t.slice(13), d);
    return json({ ok: true });
  } catch (e) {
    console.error('[polar-webhook] error', ev.type, e);
    try { await redis(env, 'DEL', marca); } catch (_) {}
    return json({ error: 'error_interno' }, 500); // Polar reintentará
  }
}
