// POST /api/muebles  — la extensión Avich 3D pide aquí el catálogo de muebles de la biblioteca.
//   cuerpo:   { "licencia": "...", "instancia": "..." }
//   responde: { "muebles": [ <mueble .json>, ... ] }
// El cuerpo con la licencia se recibe para, más adelante, poder entregar muebles según el plan; por ahora
// devuelve todo el catálogo. El contenido es SOLO datos (parámetros y fórmulas): nunca código.
import { listar } from '../_lib/almacen.js';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Content-Type': 'application/json; charset=utf-8',
};

export async function onRequest(context) {
  const { request, env } = context;
  if (request.method === 'OPTIONS') return new Response(null, { headers: CORS });
  try {
    const muebles = await listar(env);
    return new Response(JSON.stringify({ muebles }), { headers: CORS });
  } catch (e) {
    return new Response(JSON.stringify({ muebles: [], error: String(e.message || e) }), { status: 500, headers: CORS });
  }
}
