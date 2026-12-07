// Almacén de muebles sobre R2 (binding MUEBLES).
//   muebles/<id>.json   → cada mueble (con categoría, precio, polar_producto_id, etc.)
//   muebles/index.json  → todos juntos, para leerlos en una sola vez.
export function bucket(env) {
  const b = env.MUEBLES;
  if (!b) throw new Error('Falta el binding R2 «MUEBLES» en Cloudflare Pages (Settings → Functions → R2 bucket bindings).');
  return b;
}
export async function listar(env) {
  const b = bucket(env);
  const idx = await b.get('muebles/index.json');
  if (idx) { try { return JSON.parse(await idx.text()); } catch (e) { /* se reconstruye */ } }
  return await reconstruirIndice(env);
}
export async function reconstruirIndice(env) {
  const b = bucket(env);
  const muebles = [];
  let cursor;
  do {
    const r = await b.list({ prefix: 'muebles/', cursor });
    for (const o of r.objects) {
      if (o.key === 'muebles/index.json') continue;
      const obj = await b.get(o.key);
      if (!obj) continue;
      try { muebles.push(JSON.parse(await obj.text())); } catch (e) { /* roto, se ignora */ }
    }
    cursor = r.truncated ? r.cursor : null;
  } while (cursor);
  muebles.sort((a, c) => String(a.categoria || '').localeCompare(String(c.categoria || '')) || String(a.nombre).localeCompare(String(c.nombre)));
  await b.put('muebles/index.json', JSON.stringify(muebles), { httpMetadata: { contentType: 'application/json' } });
  return muebles;
}
export async function unoPorId(env, id) {
  const o = await bucket(env).get(`muebles/${id}.json`);
  if (!o) return null;
  try { return JSON.parse(await o.text()); } catch (e) { return null; }
}
export async function guardar(env, mueble) {
  await bucket(env).put(`muebles/${mueble.id}.json`, JSON.stringify(mueble), { httpMetadata: { contentType: 'application/json' } });
  await reconstruirIndice(env);
}
export async function borrar(env, id) {
  await bucket(env).delete(`muebles/${id}.json`);
  try { await bucket(env).delete(`miniaturas/${id}`); } catch (e) { /* no tenía miniatura */ }
  try { await bucket(env).delete(`skp/${id}.skp`); } catch (e) { /* no tenía .skp */ }
  await reconstruirIndice(env);
}

// --- miniaturas (imagen de cada mueble) en R2: miniaturas/<id> ---
export async function guardarMiniatura(env, id, bytes, tipo) {
  await bucket(env).put(`miniaturas/${id}`, bytes, { httpMetadata: { contentType: tipo || 'image/png' } });
}
export async function leerMiniatura(env, id) {
  return await bucket(env).get(`miniaturas/${id}`);
}

// --- archivo .skp del mueble fiel ---
export async function guardarSkp(env, id, bytes) {
  await bucket(env).put(`skp/${id}.skp`, bytes, { httpMetadata: { contentType: 'application/octet-stream' } });
}
export async function leerSkp(env, id) {
  return await bucket(env).get(`skp/${id}.skp`);
}
