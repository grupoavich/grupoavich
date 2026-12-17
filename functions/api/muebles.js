// POST /api/muebles — la extensión Avich 3D pide el catálogo de la biblioteca.
//   cuerpo:   { "licencia": "...", "instancia": "..." }
//   responde: { "muebles": [ ... ] }  cada uno con categoria, precio, moneda, comprar_url, comprado.
// El contenido completo (parámetros y piezas) se entrega SOLO si el mueble es gratis (precio 0) o si esa
// licencia lo compró. De los de pago no comprados se manda solo la ficha, sin datos para armarlo.
import { listar } from '../_lib/almacen.js';
import { comprasDe } from '../_lib/compras.js';
import { saldo, esMonedas } from '../_lib/monedas.js';
import { CATEGORIAS, normalizar } from '../_lib/categorias.js';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Content-Type': 'application/json; charset=utf-8',
};
function medida(m, id) {
  const p = (m.parametros || []).find(x => x && x.id === id);
  return p ? Number(p.def) || 0 : 0;
}
function ficha(m) {
  return {
    id: m.id, nombre: m.nombre, categoria: m.categoria || '', subcategoria: m.subcategoria || '', descripcion: m.descripcion || '',
    precio: Number(m.precio) || 0, precio_monedas: Number(m.precio_monedas) || 0, moneda: m.moneda || 'USD', comprar_url: m.comprar_url || '', miniatura: m.miniatura || '',
    ancho: m.ancho || medida(m, 'ancho'), alto: m.alto || medida(m, 'alto'), fondo: m.fondo || medida(m, 'fondo'), comprado: false,
  };
}
export async function onRequest({ request, env }) {
  if (request.method === 'OPTIONS') return new Response(null, { headers: CORS });
  let lic = '';
  try { const b = await request.json(); lic = (b && b.licencia) || ''; } catch (e) { /* sin cuerpo: solo lo gratis */ }
  try {
    const todos = await listar(env);
    const compradas = await comprasDe(env, lic);
    const monedas = lic ? await saldo(env, lic) : 0;
    const muebles = todos.map(m0 => {
      const m = Object.assign({}, m0, normalizar(m0.categoria, m0.subcategoria));
      const gratis = !(Number(m.precio) > 0) && !esMonedas(m);
      const comprado = gratis || compradas.includes(m.id);
      if (m.tipo === 'skp') {   // el .skp (geometría) se baja aparte y con licencia; aquí solo van los datos
        return Object.assign({}, m, { precio: Number(m.precio) || 0, precio_monedas: Number(m.precio_monedas) || 0, moneda: m.moneda || 'USD', comprado });
      }
      if (comprado) return Object.assign({}, m, { precio: Number(m.precio) || 0, precio_monedas: Number(m.precio_monedas) || 0, moneda: m.moneda || 'USD', comprado: true });
      return ficha(m);
    });
    return new Response(JSON.stringify({ muebles, categorias: CATEGORIAS, monedas }), { headers: CORS });
  } catch (e) {
    return new Response(JSON.stringify({ muebles: [], error: String(e.message || e) }), { status: 500, headers: CORS });
  }
}
