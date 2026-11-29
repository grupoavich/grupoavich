import { redis } from './redis.js';
import { aleatorio } from './cripto.js';

export const DIA = 86400000;

export const FUTURO_LEJANO = Date.UTC(2099, 11, 31); // "vitalicio": la licencia no vence

// Planes: clave interna -> límite de equipos. Los price_id de Paddle vienen de variables de entorno.
// producto: '3d' (AVICH 3D) o 'sistemas' (AVICH Sistemas). periodo 'vitalicio' = pago único.
export const PLANES = {
  personal_mensual:    { producto: '3d', polar: 'b96ec577-6840-4051-b969-10f1b103dbed', plan: 'Personal',    periodo: 'mensual', maxEquipos: 1, env: 'PADDLE_PRICE_PERSONAL_MENSUAL' },
  personal_anual:      { producto: '3d', polar: '9d9a959d-54cd-4715-9f28-eb9a64a04131', plan: 'Personal',    periodo: 'anual',   maxEquipos: 1, env: 'PADDLE_PRICE_PERSONAL_ANUAL' },
  empresarial_mensual: { producto: '3d', polar: 'd0a69984-8e71-4d82-9097-716979dd5698', plan: 'Empresarial', periodo: 'mensual', maxEquipos: 5, env: 'PADDLE_PRICE_EMPRESARIAL_MENSUAL' },
  empresarial_anual:   { producto: '3d', polar: '4295135b-4036-4abc-acce-1488c94b0b29', plan: 'Empresarial', periodo: 'anual',   maxEquipos: 6, env: 'PADDLE_PRICE_EMPRESARIAL_ANUAL' },
  sis_personal_mensual:   { producto: 'sistemas', polar: 'da57fac1-6bad-46df-9a6c-25658d7cad05', plan: 'Personal', periodo: 'mensual',   maxEquipos: 1,  env: 'PADDLE_PRICE_SIS_PERSONAL_MENSUAL' },
  sis_personal_vitalicio: { producto: 'sistemas', polar: '7d787fb5-26b0-4243-bab4-58e6b034c9dc', plan: 'Personal', periodo: 'vitalicio', maxEquipos: 1,  env: 'PADDLE_PRICE_SIS_PERSONAL_VITALICIO' },
  sis_empresa_mensual:    { producto: 'sistemas', polar: '9bbe53eb-d5b9-49e3-b20d-9e06e88b6950', plan: 'Empresa',  periodo: 'mensual',   maxEquipos: 6,  env: 'PADDLE_PRICE_SIS_EMPRESA_MENSUAL' },
  sis_empresa_vitalicio:  { producto: 'sistemas', polar: '077208a1-02d1-4d86-bc69-98328344851a', plan: 'Empresa',  periodo: 'vitalicio', maxEquipos: 10, env: 'PADDLE_PRICE_SIS_EMPRESA_VITALICIO' },
};
export const productoDe = (lic) => (lic && lic.producto) || '3d';

// Polar: cada plan es un producto distinto. El ID sale de la variable POLAR_PRODUCT_<PLAN> (p. ej. para el sandbox) o, si no existe, del ID fijo de arriba.
export const idPolar = (env, planId) => {
  const p = PLANES[planId];
  return p ? (env['POLAR_PRODUCT_' + planId.toUpperCase()] || p.polar || '') : '';
};

// Producto de Polar ({ id, metadata }) -> plan. Primero por ID; si no coincide (p. ej. productos del sandbox) por metadata.plan.
export function planPorProductoPolar(env, producto) {
  if (!producto) return null;
  for (const k of Object.keys(PLANES)) {
    if (producto.id && idPolar(env, k) === producto.id) return Object.assign({ id: k }, PLANES[k]);
  }
  const m = producto.metadata && producto.metadata.plan;
  if (m && PLANES[m]) return Object.assign({ id: m }, PLANES[m]);
  return null;
}

export function planPorPrecio(env, priceId) {
  for (const k of Object.keys(PLANES)) {
    if (env[PLANES[k].env] && env[PLANES[k].env] === priceId) return Object.assign({ id: k }, PLANES[k]);
  }
  return null;
}

// AVICH-XXXX-XXXX-XXXX-XXXX (sin caracteres confusos; 32 símbolos => sin sesgo con bytes)
export function nuevaClave() {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const b = aleatorio(16);
  let s = '';
  for (let i = 0; i < 16; i++) s += abc[b[i] % abc.length];
  return 'AVICH-' + s.match(/.{4}/g).join('-');
}

export const normalizarClave = (c) => String(c || '').trim().toUpperCase();

export async function obtener(env, clave) {
  const v = await redis(env, 'GET', 'lic:' + normalizarClave(clave));
  return v ? JSON.parse(v) : null;
}

export async function guardar(env, lic) {
  await redis(env, 'SET', 'lic:' + lic.clave, JSON.stringify(lic));
  await redis(env, 'SADD', 'email:' + lic.email.toLowerCase(), lic.clave);
  if (lic.suscripcion) await redis(env, 'SET', 'sub:' + lic.suscripcion, lic.clave);
}

export async function porSuscripcion(env, subId) {
  const c = await redis(env, 'GET', 'sub:' + subId);
  return c ? obtener(env, c) : null;
}

export async function porEmail(env, email) {
  const claves = (await redis(env, 'SMEMBERS', 'email:' + String(email).toLowerCase())) || [];
  const lics = [];
  for (const c of claves) { const l = await obtener(env, c); if (l) lics.push(l); }
  return lics;
}

// ¿Puede usarse ahora? Devuelve { valida, motivo }.
export function evaluar(env, lic, ahora) {
  ahora = ahora || Date.now();
  const gracia = Number(env.GRACIA_PAGO_DIAS || 5); // días extra si el cobro se retrasa
  if (!lic) return { valida: false, motivo: 'clave_invalida' };
  if (lic.estado === 'revocada') return { valida: false, motivo: 'revocada' };
  if (lic.estado === 'pausada') return { valida: false, motivo: 'pausada' };
  const vence = Number(lic.expira || 0);
  if (lic.estado === 'cancelada') {
    return ahora < vence ? { valida: true, motivo: 'cancelada_vigente' } : { valida: false, motivo: 'vencida' };
  }
  if (ahora < vence + gracia * DIA) return { valida: true, motivo: lic.estado === 'pago_pendiente' ? 'pago_pendiente' : 'ok' };
  return { valida: false, motivo: 'vencida' };
}

// Datos seguros para mostrar al usuario.
export function publica(env, lic) {
  const ev = evaluar(env, lic);
  return {
    clave: lic.clave, producto: productoDe(lic), plan: lic.plan, periodo: lic.periodo, maxEquipos: lic.maxEquipos,
    estado: lic.estado, vigente: ev.valida, motivo: ev.motivo, expira: lic.expira,
    equipos: (lic.equipos || []).map((e) => ({ id: e.id, nombre: e.nombre, desde: e.desde })),
    actualizacionesHasta: lic.actualizaciones_hasta || null,
    gestionable: !!lic.suscripcion,
  };
}
