// Almacén de muebles sobre R2 (binding MUEBLES). Cada mueble: objeto R2 "muebles/<id>.json".
// Se mantiene además "muebles/index.json" con todos juntos, para que /api/muebles lo devuelva en una sola lectura.
export function bucket(env) {
  const b = env.MUEBLES;
  if (!b) throw new Error('Falta el binding R2 «MUEBLES». Créalo en el panel de Cloudflare Pages (Settings → Functions → R2 bucket bindings).');
  return b;
}

export async function listar(env) {
  const b = bucket(env);
  const idx = await b.get('muebles/index.json');
  if (idx) { try { return JSON.parse(await idx.text()); } catch (e) { /* se reconstruye abajo */ } }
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
      try { muebles.push(JSON.parse(await obj.text())); } catch (e) { /* se ignora un archivo roto */ }
    }
    cursor = r.truncated ? r.cursor : null;
  } while (cursor);
  muebles.sort((a, b2) => String(a.nombre).localeCompare(String(b2.nombre)));
  await b.put('muebles/index.json', JSON.stringify(muebles), { httpMetadata: { contentType: 'application/json' } });
  return muebles;
}

export async function guardar(env, mueble) {
  const b = bucket(env);
  await b.put(`muebles/${mueble.id}.json`, JSON.stringify(mueble), { httpMetadata: { contentType: 'application/json' } });
  await reconstruirIndice(env);
}

export async function borrar(env, id) {
  const b = bucket(env);
  await b.delete(`muebles/${id}.json`);
  await reconstruirIndice(env);
}
