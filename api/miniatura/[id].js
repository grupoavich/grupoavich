// GET /api/miniatura/<id> — devuelve la imagen (miniatura) del mueble guardada en R2.
import { leerMiniatura } from '../../_lib/almacen.js';

export async function onRequest({ params, env }) {
  const id = String((params && params.id) || '');
  if (!/^[a-z0-9_-]{1,64}$/.test(id)) return new Response('id inválido', { status: 400 });
  try {
    const o = await leerMiniatura(env, id);
    if (!o) return new Response('sin miniatura', { status: 404 });
    const h = new Headers();
    h.set('Content-Type', (o.httpMetadata && o.httpMetadata.contentType) || 'image/png');
    h.set('Cache-Control', 'public, max-age=300');
    h.set('Access-Control-Allow-Origin', '*');
    return new Response(o.body, { headers: h });
  } catch (e) {
    return new Response('error', { status: 500 });
  }
}
