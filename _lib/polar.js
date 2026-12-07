// Cliente mínimo de Polar.sh (merchant of record) para Cloudflare Pages Functions.
// Variables: POLAR_ACCESS_TOKEN (token de organización), POLAR_WEBHOOK_SECRET, POLAR_ENV ('sandbox' para pruebas).
import { hmac, iguales } from './cripto.js';

function apiBase(env) {
  if (env.POLAR_API_BASE) return env.POLAR_API_BASE;
  return env.POLAR_ENV === 'sandbox' ? 'https://sandbox-api.polar.sh' : 'https://api.polar.sh';
}

export async function api(env, metodo, ruta, cuerpo) {
  if (!env.POLAR_ACCESS_TOKEN) throw new Error('Polar: falta POLAR_ACCESS_TOKEN');
  const r = await fetch(apiBase(env) + ruta, {
    method: metodo,
    headers: { Authorization: 'Bearer ' + env.POLAR_ACCESS_TOKEN, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error('Polar ' + r.status + ': ' + JSON.stringify(j.detail || j.error || j));
  return j;
}

const aBase64 = (u8) => { let s = ''; u8.forEach((b) => { s += String.fromCharCode(b); }); return btoa(s); };
const deBase64 = (str) => Uint8Array.from(atob(str), (c) => c.charCodeAt(0));

// Standard Webhooks: cabeceras webhook-id, webhook-timestamp, webhook-signature ("v1,<base64>" separadas por espacio).
// Firma = HMAC-SHA256(clave, `${id}.${timestamp}.${cuerpo}`) en base64.
// Polar cambió la codificación del secreto el 8-sep-2026: se prueban las dos claves posibles
// (a) secreto "whsec_..." decodificado de base64, (b) bytes UTF-8 del texto completo del secreto.
export async function verificarFirma(headers, cuerpoCrudo, secreto, toleranciaSeg) {
  const id = headers.get('webhook-id'), ts = headers.get('webhook-timestamp'), firmas = headers.get('webhook-signature');
  if (!id || !ts || !firmas || !secreto) return false;
  const edad = Math.abs(Date.now() / 1000 - Number(ts));
  if (!(edad <= (toleranciaSeg || 300))) return false;
  const claves = [new TextEncoder().encode(secreto)];
  try { claves.unshift(deBase64(String(secreto).replace(/^whsec_/, ''))); } catch (e) { /* secreto no es base64: solo la clave UTF-8 */ }
  const recibidas = String(firmas).split(' ').map((p) => p.split(',')).filter((p) => p[0] === 'v1' && p[1]).map((p) => p[1]);
  for (const k of claves) {
    const esperado = aBase64(await hmac(k, `${id}.${ts}.${cuerpoCrudo}`));
    for (const f of recibidas) if (iguales(f, esperado)) return true;
  }
  return false;
}

export async function emailDeCliente(env, clienteId) {
  const c = await api(env, 'GET', '/v1/customers/' + encodeURIComponent(clienteId));
  return c.email;
}

export async function crearCheckout(env, { productoId, email, successUrl, metadata }) {
  const cuerpo = { products: [productoId], success_url: successUrl, metadata: metadata || {} };
  if (email) cuerpo.customer_email = email;
  return api(env, 'POST', '/v1/checkouts/', cuerpo);
}

export async function urlPortal(env, clienteId, volverA) {
  const d = await api(env, 'POST', '/v1/customer-sessions/', { customer_id: clienteId, return_url: volverA });
  return d && d.customer_portal_url;
}

// Crea un producto de pago único en Polar para un mueble (precio fijo). Devuelve el id del producto.
// Así cada mueble de la biblioteca se vuelve un producto de Polar sin crearlo a mano.
export async function crearProducto(env, m) {
  const cuerpo = {
    name: String(m.nombre || m.id),
    recurring_interval: null, // pago único
    prices: [{ amount_type: 'fixed', price_amount: Math.round(Number(m.precio) * 100), price_currency: String(m.moneda || 'USD').toLowerCase() }],
    metadata: { tipo: 'mueble', mueble: String(m.id) },
  };
  if (env.POLAR_ORG_ID) cuerpo.organization_id = env.POLAR_ORG_ID;
  const p = await api(env, 'POST', '/v1/products/', cuerpo);
  return p.id;
}
