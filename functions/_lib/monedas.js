// Avi Coins: saldo de monedas por licencia, guardado en Redis (igual que las compras de muebles).
//   monedas:<CLAVE>      →  número entero (saldo)
//   monedas_log:<CLAVE>  →  lista de movimientos (el más nuevo primero), con tope
// Las monedas son crédito de uso dentro de Avich 3D: no se devuelven, no se cambian por dinero y no pasan de una licencia a otra.
import { redis } from './redis.js';
import { claveLic } from './compras.js';

const TOPE_LOG = 200;
export const MAX_AJUSTE = 100000;

const entero = (v) => { const n = Number(v); return Number.isFinite(n) && Number.isInteger(n) ? n : null; };
export const esMonedas = (m) => entero(m && m.precio_monedas) > 0;

async function anotar(env, k, mov) {
  try {
    await redis(env, 'LPUSH', 'monedas_log:' + k, JSON.stringify(Object.assign({ t: Date.now() }, mov)));
    await redis(env, 'LTRIM', 'monedas_log:' + k, '0', String(TOPE_LOG - 1));
  } catch (e) { console.error('[monedas] no se pudo anotar el movimiento', e); }
}

export async function saldo(env, licencia) {
  const k = claveLic(licencia);
  if (!k) return 0;
  return Math.max(0, Number(await redis(env, 'GET', 'monedas:' + k)) || 0);
}

// Suma monedas (n entero > 0). Devuelve el saldo nuevo.
export async function agregar(env, licencia, n, mov) {
  const k = claveLic(licencia), c = entero(n);
  if (!k) throw new Error('licencia vacía');
  if (c === null || c <= 0 || c > MAX_AJUSTE) throw new Error('cantidad inválida');
  const nuevo = Number(await redis(env, 'INCRBY', 'monedas:' + k, c));
  await anotar(env, k, Object.assign({ n: c, saldo: nuevo }, mov));
  return nuevo;
}

// Gasta monedas (n entero > 0) SIN dejar el saldo en negativo, aunque lleguen dos canjes a la vez:
// primero descuenta y, si quedó bajo cero, lo devuelve y rechaza. Devuelve { ok, saldo }.
export async function gastar(env, licencia, n, mov) {
  const k = claveLic(licencia), c = entero(n);
  if (!k) throw new Error('licencia vacía');
  if (c === null || c <= 0 || c > MAX_AJUSTE) throw new Error('cantidad inválida');
  const nuevo = Number(await redis(env, 'DECRBY', 'monedas:' + k, c));
  if (nuevo < 0) {
    await redis(env, 'INCRBY', 'monedas:' + k, c);
    return { ok: false, saldo: Math.max(0, nuevo + c) };
  }
  await anotar(env, k, Object.assign({ n: -c, saldo: nuevo }, mov));
  return { ok: true, saldo: nuevo };
}

export async function movimientos(env, licencia, max) {
  const k = claveLic(licencia);
  if (!k) return [];
  const filas = (await redis(env, 'LRANGE', 'monedas_log:' + k, '0', String(Math.min(Number(max) || 20, TOPE_LOG) - 1))) || [];
  return filas.map((f) => { try { return JSON.parse(f); } catch (e) { return null; } }).filter(Boolean);
}
