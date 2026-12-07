// /admin-muebles — panel para subir, revisar y borrar muebles de la biblioteca.
// GET  → sirve la página. Arranca con una pantalla de acceso: no muestra nada hasta meter la contraseña.
// POST → acciones (cuerpo JSON) con la cabecera  x-admin-token: <ADMIN_TOKEN>
//        { accion: 'entrar' }                       → { ok:true }  (solo verifica la contraseña)
//        { accion: 'listar' }                       → { ok:true, muebles:[...] }
//        { accion: 'guardar', mueble: {...} }        → { ok:true } | { ok:false, errores:[...] }
//        { accion: 'borrar', id: '...' }             → { ok:true }
// Configura en Cloudflare Pages:  variable ADMIN_TOKEN  y  binding R2  MUEBLES.
import { listar, guardar, borrar } from './_lib/almacen.js';
import { validarMueble } from './_lib/validar.js';

const JSONH = { 'Content-Type': 'application/json; charset=utf-8' };

export async function onRequest(context) {
  const { request, env } = context;
  if (request.method === 'GET') return new Response(PAGINA, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
  if (request.method !== 'POST') return new Response('Método no permitido', { status: 405 });

  // Sin ADMIN_TOKEN configurado en el servidor, nada funciona (se avisa claro).
  if (!env.ADMIN_TOKEN) {
    return new Response(JSON.stringify({ ok: false, error: 'El servidor no tiene configurada la variable ADMIN_TOKEN. Agrégala en Cloudflare Pages → Settings → Variables, y vuelve a desplegar.' }), { status: 500, headers: JSONH });
  }
  const token = request.headers.get('x-admin-token') || '';
  if (token !== env.ADMIN_TOKEN) {
    return new Response(JSON.stringify({ ok: false, error: 'Contraseña incorrecta.' }), { status: 401, headers: JSONH });
  }

  let body;
  try { body = await request.json(); } catch (e) { return new Response(JSON.stringify({ ok: false, error: 'JSON inválido.' }), { status: 400, headers: JSONH }); }
  try {
    if (body.accion === 'entrar') {
      return new Response(JSON.stringify({ ok: true }), { headers: JSONH });
    }
    if (body.accion === 'listar') {
      return new Response(JSON.stringify({ ok: true, muebles: await listar(env) }), { headers: JSONH });
    }
    if (body.accion === 'guardar') {
      const errores = validarMueble(body.mueble);
      if (errores.length) return new Response(JSON.stringify({ ok: false, errores }), { headers: JSONH });
      await guardar(env, body.mueble);
      return new Response(JSON.stringify({ ok: true }), { headers: JSONH });
    }
    if (body.accion === 'borrar') {
      if (!/^[a-z0-9_-]{1,64}$/.test(String(body.id || ''))) return new Response(JSON.stringify({ ok: false, error: 'id inválido' }), { headers: JSONH });
      await borrar(env, body.id);
      return new Response(JSON.stringify({ ok: true }), { headers: JSONH });
    }
    return new Response(JSON.stringify({ ok: false, error: 'acción desconocida' }), { status: 400, headers: JSONH });
  } catch (e) {
    return new Response(JSON.stringify({ ok: false, error: String(e.message || e) }), { status: 500, headers: JSONH });
  }
}

const PAGINA = `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><title>Biblioteca de módulos · Admin</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
:root{--mor:#6c3baa;--navy:#1f2440;--linea:#e4defa;--tenue:#85799b;--rojo:#A63A2B;--verde:#2E7D5B}
*{box-sizing:border-box}body{font:14px/1.5 "Segoe UI",system-ui,Arial,sans-serif;color:var(--navy);margin:0;background:#faf8ff}
button{border:0;border-radius:7px;padding:9px 16px;font:inherit;font-weight:600;cursor:pointer;background:var(--mor);color:#fff}
button.sec{background:#fff;color:var(--navy);border:1px solid var(--linea)}
button.peligro{background:#fff;color:var(--rojo);border:1px solid #e3b8b0;padding:5px 10px;font-size:12px}
input[type=text],input[type=password],textarea{width:100%;border:1px solid var(--linea);border-radius:7px;padding:8px 10px;font:inherit;background:#fff}
.msg{font-size:13px;min-height:18px;margin-top:8px}
.msg.ok{color:var(--verde)} .msg.error{color:var(--rojo);white-space:pre-wrap}
/* Pantalla de acceso */
#acceso{position:fixed;inset:0;display:flex;align-items:center;justify-content:center;background:#faf8ff}
#acceso .caja{background:#fff;border:1px solid var(--linea);border-radius:12px;padding:26px;width:340px;max-width:92vw;box-shadow:0 10px 30px rgba(31,36,64,.08)}
#acceso h1{font-size:17px;margin:0 0 4px}
#acceso p{color:var(--tenue);margin:0 0 16px;font-size:13px}
#acceso input{margin-bottom:10px}
#acceso button{width:100%}
/* Panel */
#panel{display:none}
header{padding:16px 22px;border-bottom:1px solid var(--linea);background:#fff;display:flex;align-items:center;gap:14px}
header h1{font-size:18px;margin:0;flex:1}
.wrap{max-width:1000px;margin:0 auto;padding:18px 22px;display:grid;grid-template-columns:1fr 1fr;gap:22px}
@media(max-width:820px){.wrap{grid-template-columns:1fr}}
.card{background:#fff;border:1px solid var(--linea);border-radius:10px;padding:16px}
.card h2{font-size:15px;margin:0 0 10px}
label{display:block;font-size:12px;color:var(--tenue);margin:10px 0 4px}
textarea{min-height:230px;font-family:ui-monospace,Consolas,monospace;font-size:12.5px;white-space:pre}
.fila{display:flex;gap:8px;align-items:center;margin-top:10px;flex-wrap:wrap}
.lista{list-style:none;padding:0;margin:0}
.lista li{display:flex;align-items:center;gap:10px;padding:9px 0;border-bottom:1px solid var(--linea)}
.lista li strong{flex:1}.lista li span{color:var(--tenue);font-size:12px}
.vacio{color:var(--tenue);padding:10px 0}
</style></head>
<body>

<div id="acceso">
  <div class="caja">
    <h1>Biblioteca de módulos</h1>
    <p>Panel de administración. Escribe tu contraseña para entrar.</p>
    <input id="clave" type="password" placeholder="Contraseña de administrador" autocomplete="current-password">
    <button id="btn_entrar" type="button">Entrar</button>
    <div class="msg error" id="msg_acceso"></div>
  </div>
</div>

<div id="panel">
  <header><h1>Biblioteca de módulos · Admin</h1>
    <button class="sec" id="salir" type="button">Salir</button>
  </header>
  <div class="wrap">
    <div class="card">
      <h2>Subir o actualizar un mueble</h2>
      <label>Archivo .json</label>
      <input type="file" id="archivo" accept="application/json,.json">
      <label>o pega el JSON del mueble</label>
      <textarea id="json" placeholder='{ "formato": 1, "id": "mi_mueble", "nombre": "Mi mueble", "parametros": [...], "piezas": [...] }'></textarea>
      <div class="fila">
        <button id="validar" class="sec" type="button">Validar</button>
        <button id="guardar" type="button">Guardar en la biblioteca</button>
      </div>
      <div class="msg" id="msg_sub"></div>
    </div>
    <div class="card">
      <h2>Muebles en la biblioteca</h2>
      <button id="refrescar" class="sec" type="button">Actualizar lista</button>
      <ul class="lista" id="lista"></ul>
      <div class="msg" id="msg_lista"></div>
    </div>
  </div>
</div>

<script>
const $ = s => document.querySelector(s);
let TOKEN = sessionStorage.getItem('avich_admin_token') || '';

async function api(accion, extra){
  const r = await fetch(location.pathname, { method:'POST', headers:{'Content-Type':'application/json','x-admin-token':TOKEN}, body: JSON.stringify(Object.assign({accion}, extra||{})) });
  let d = {}; try { d = await r.json(); } catch(e){}
  if (r.status === 401) { cerrarSesion('Contraseña incorrecta. Vuelve a entrar.'); throw new Error('401'); }
  if (!r.ok && d.error) throw new Error(d.error);
  return d;
}
function mostrarPanel(){ $('#acceso').style.display='none'; $('#panel').style.display='block'; listar(); }
function cerrarSesion(aviso){
  TOKEN=''; sessionStorage.removeItem('avich_admin_token');
  $('#panel').style.display='none'; $('#acceso').style.display='flex';
  $('#clave').value=''; $('#msg_acceso').textContent = aviso || '';
}
async function entrar(clave){
  const m=$('#msg_acceso'); m.textContent='';
  TOKEN = clave;
  try {
    await api('entrar');                 // solo verifica la contraseña
    sessionStorage.setItem('avich_admin_token', TOKEN);
    mostrarPanel();
  } catch(e){
    if (e.message !== '401'){ m.textContent = e.message; }
    TOKEN='';
  }
}
$('#btn_entrar').addEventListener('click', () => entrar($('#clave').value.trim()));
$('#clave').addEventListener('keydown', e => { if(e.key==='Enter') entrar($('#clave').value.trim()); });
$('#salir').addEventListener('click', () => cerrarSesion(''));

$('#archivo').addEventListener('change', e => {
  const f = e.target.files[0]; if (!f) return;
  const fr = new FileReader(); fr.onload = () => { $('#json').value = fr.result; }; fr.readAsText(f);
});
function leerMueble(){
  const txt = $('#json').value.trim();
  if (!txt) throw new Error('Pega el JSON o elige un archivo.');
  try { return JSON.parse(txt); } catch(e){ throw new Error('El JSON no es válido: ' + e.message); }
}
$('#validar').addEventListener('click', () => {
  const m = $('#msg_sub'); m.className='msg';
  try { const d = leerMueble(); m.textContent = 'JSON bien formado: «' + (d.nombre||d.id||'?') + '». Pulsa Guardar (el servidor lo valida a fondo).'; m.className='msg ok'; }
  catch(e){ m.textContent = e.message; m.className='msg error'; }
});
$('#guardar').addEventListener('click', async () => {
  const m = $('#msg_sub'); m.className='msg';
  let mueble; try { mueble = leerMueble(); } catch(e){ m.textContent=e.message; m.className='msg error'; return; }
  try {
    const d = await api('guardar', { mueble });
    if (d.ok){ m.textContent='Guardado «'+(mueble.nombre||mueble.id)+'».'; m.className='msg ok'; listar(); }
    else { m.textContent = 'No se guardó:\\n- ' + (d.errores||[d.error||'error']).join('\\n- '); m.className='msg error'; }
  } catch(e){ if(e.message!=='401'){ m.textContent=e.message; m.className='msg error'; } }
});
$('#refrescar').addEventListener('click', listar);
async function listar(){
  const ml = $('#msg_lista'); ml.className='msg'; ml.textContent='';
  try {
    const d = await api('listar');
    const ul = $('#lista'); ul.innerHTML='';
    const ms = d.muebles||[];
    if (!ms.length){ ul.innerHTML='<li class="vacio">Todavía no hay muebles.</li>'; return; }
    ms.forEach(mb => {
      const li = document.createElement('li');
      const p = (mb.parametros||[]).length;
      li.innerHTML = '<strong>'+esc(mb.nombre||mb.id)+'</strong><span>'+esc(mb.id)+' · '+p+' parámetros</span>';
      const b = document.createElement('button'); b.className='peligro'; b.textContent='Borrar';
      b.addEventListener('click', async () => { if(!confirm('¿Borrar «'+(mb.nombre||mb.id)+'»?')) return; try{ const r=await api('borrar',{id:mb.id}); if(r.ok) listar(); }catch(e){ if(e.message!=='401'){ ml.textContent=e.message; ml.className='msg error'; } } });
      li.appendChild(b); ul.appendChild(li);
    });
  } catch(e){ if(e.message!=='401'){ ml.textContent=e.message; ml.className='msg error'; } }
}
function esc(s){ return String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }

// Al abrir: si ya había una sesión en esta pestaña, se verifica; si no, se queda la pantalla de acceso.
if (TOKEN) { entrar(TOKEN); }
</script>
</body></html>`;
