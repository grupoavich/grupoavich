// Entrega el modelo 3D publicado:  https://ver.grupoavich.com/v/<id>
// El archivo lo sube un usuario con licencia, así que se sirve con una política (CSP) que deja funcionar al visor
// (three.js desde unpkg, texturas incrustadas) pero NO deja que el archivo envíe datos a ningún otro sitio.
const CABECERAS = {
  'Content-Type': 'text/html; charset=utf-8',
  'X-Content-Type-Options': 'nosniff',
  'X-Robots-Tag': 'noindex, nofollow',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-inline' https://unpkg.com; style-src 'unsafe-inline'; " +
    "img-src data: blob:; connect-src https://unpkg.com data: blob:; worker-src blob:; base-uri 'none'; form-action 'none'",
  'Permissions-Policy': 'xr-spatial-tracking=(self), camera=(self), fullscreen=(self)',
};

function noEncontrado() {
  const h = '<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>Enlace no disponible</title><style>body{font:16px/1.5 system-ui,sans-serif;display:flex;align-items:center;justify-content:center;' +
    'min-height:100vh;margin:0;background:#eceaf3;color:#1d1d26;text-align:center;padding:24px}b{display:block;font-size:20px;margin-bottom:6px}</style></head>' +
    '<body><div><b>Este enlace ya no está disponible</b>Pídele a quien te lo envió que te mande uno nuevo.</div></body></html>';
  return new Response(h, { status: 404, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } });
}

export async function onRequestGet({ env, params }) {
  const id = String(params.id || '');
  if (!env.VISOR || !/^[a-z0-9]{10}$/.test(id)) return noEncontrado();
  const obj = await env.VISOR.get('v/' + id + '.html');
  if (!obj) return noEncontrado();
  return new Response(obj.body, { headers: Object.assign({ 'Cache-Control': 'public, max-age=120' }, CABECERAS) });
}
