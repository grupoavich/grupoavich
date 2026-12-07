// Compras de muebles por licencia, guardadas en Redis (igual que las licencias).
//   compras:<CLAVE>  →  SET con los id de muebles que esa licencia compró.
import { redis } from './redis.js';

export function claveLic(licencia) {
  const s = String(licencia || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  return s || null;
}
export async function comprasDe(env, licencia) {
  const k = claveLic(licencia);
  if (!k) return [];
  return (await redis(env, 'SMEMBERS', 'compras:' + k)) || [];
}
export async function otorgar(env, licencia, id) {
  const k = claveLic(licencia);
  if (!k) throw new Error('licencia vacía');
  await redis(env, 'SADD', 'compras:' + k, String(id));
  return comprasDe(env, licencia);
}
export async function revocar(env, licencia, id) {
  const k = claveLic(licencia);
  if (!k) throw new Error('licencia vacía');
  await redis(env, 'SREM', 'compras:' + k, String(id));
  return comprasDe(env, licencia);
}
