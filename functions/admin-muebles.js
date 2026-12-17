// /admin-muebles — panel para subir muebles (como productos: categoría y precio), borrarlos y otorgar compras.
// GET  → página con pantalla de acceso.  POST → acciones con cabecera  x-admin-token: <ADMIN_TOKEN>
//   entrar | listar | guardar{mueble} | borrar{id}
//   compras_listar{licencia} | compras_otorgar{licencia,id} | compras_revocar{licencia,id}
//   monedas_ver{licencia} | monedas_ajustar{licencia,cantidad,nota}   (Avi Coins: saldo por licencia)
import { listar, guardar, borrar, guardarMiniatura, guardarSkp } from './_lib/almacen.js';
import { comprasDe, otorgar, revocar, claveLic } from './_lib/compras.js';
import { validarMueble, MONEDAS_OK } from './_lib/validar.js';
import { crearProducto } from './_lib/polar.js';
import * as L from './_lib/licencias.js';
import * as M from './_lib/monedas.js';
import { CATEGORIAS, normalizar } from './_lib/categorias.js';

const H = { 'Content-Type': 'application/json; charset=utf-8' };
const j = (o, s) => new Response(JSON.stringify(o), { status: s || 200, headers: H });

export async function onRequest(context) {
  const { request, env } = context;
  if (request.method === 'GET') return new Response(PAGINA, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
  if (request.method !== 'POST') return new Response('Método no permitido', { status: 405 });
  if (!env.ADMIN_TOKEN) return j({ ok: false, error: 'El servidor no tiene ADMIN_TOKEN. Agrégala en Cloudflare Pages → Settings → Variables y vuelve a desplegar.' }, 500);
  if ((request.headers.get('x-admin-token') || '') !== env.ADMIN_TOKEN) return j({ ok: false, error: 'Contraseña incorrecta.' }, 401);

  let b;
  try { b = await request.json(); } catch (e) { return j({ ok: false, error: 'JSON inválido.' }, 400); }
  try {
    switch (b.accion) {
      case 'entrar': return j({ ok: true, monedas: MONEDAS_OK, categorias: CATEGORIAS });
      case 'listar': return j({ ok: true, muebles: await listar(env) });
      case 'guardar': {
        const m = b.mueble;
        const errores = validarMueble(m);
        if (errores.length) return j({ ok: false, errores });
        Object.assign(m, normalizar(m.categoria, m.subcategoria));
        const previo = (await listar(env)).find(x => x.id === m.id);   // si ya existía, es una edición
        let aviso = null;
        if (b.skp_b64) {   // mueble FIEL: archivo .skp con la geometría y atributos
          try {
            const bytes = Uint8Array.from(atob(String(b.skp_b64)), c => c.charCodeAt(0));
            if (bytes.length > 60 * 1024 * 1024) return j({ ok: false, error: 'El .skp pesa más de 60 MB.' });
            await guardarSkp(env, m.id, bytes);
            m.tipo = 'skp';
            m.actualizado = Date.now();   // la extensión vuelve a bajar el .skp si cambió
          } catch (e) { return j({ ok: false, error: 'No se pudo leer el .skp: ' + String(e.message || e) }); }
        }
        if (m.tipo === 'skp' && !b.skp_b64) {
          if (!previo) return j({ ok: false, error: 'Es un mueble .skp pero no subiste el archivo .skp.' });
        }
        if (b.miniatura_b64) {   // imagen del mueble (opcional)
          try {
            const bytes = Uint8Array.from(atob(String(b.miniatura_b64)), c => c.charCodeAt(0));
            if (bytes.length > 3 * 1024 * 1024) return j({ ok: false, error: 'La miniatura pesa más de 3 MB; usa una imagen más liviana.' });
            await guardarMiniatura(env, m.id, bytes, b.miniatura_tipo || 'image/png');
            m.miniatura = new URL(request.url).origin + '/api/miniatura/' + m.id;
          } catch (e) { return j({ ok: false, error: 'No se pudo leer la imagen: ' + String(e.message || e) }); }
        }
        if (previo && previo.polar_producto_id && (Number(previo.precio) !== Number(m.precio) || String(previo.moneda) !== String(m.moneda) || String(previo.nombre) !== String(m.nombre))) {
          m.polar_producto_id = '';   // cambió precio, moneda o nombre: el producto de Polar se crea de nuevo con los datos nuevos
        } else if (previo && previo.polar_producto_id && !m.polar_producto_id) {
          m.polar_producto_id = previo.polar_producto_id;
        }
        if (previo && !m.miniatura && previo.miniatura) m.miniatura = previo.miniatura;
        if (Number(m.precio) > 0 && env.MUEBLES_POLAR === '1' && env.POLAR_ACCESS_TOKEN && !m.polar_producto_id) {
          try { m.polar_producto_id = await crearProducto(env, m); }
          catch (e) { aviso = 'Se guardó, pero no se pudo crear el producto en Polar: ' + String(e.message || e) + '. Puedes reintentar guardando otra vez.'; }
        }
        await guardar(env, m);
        return j({ ok: true, aviso });
      }
      case 'borrar':
        if (!/^[a-z0-9_-]{1,64}$/.test(String(b.id || ''))) return j({ ok: false, error: 'id inválido' });
        await borrar(env, b.id);
        return j({ ok: true });
      case 'compras_listar':
        if (!claveLic(b.licencia)) return j({ ok: false, error: 'Escribe una licencia.' });
        return j({ ok: true, ids: await comprasDe(env, b.licencia) });
      case 'compras_otorgar':
        if (!claveLic(b.licencia)) return j({ ok: false, error: 'Escribe una licencia.' });
        return j({ ok: true, ids: await otorgar(env, b.licencia, String(b.id)) });
      case 'compras_revocar':
        if (!claveLic(b.licencia)) return j({ ok: false, error: 'Escribe una licencia.' });
        return j({ ok: true, ids: await revocar(env, b.licencia, String(b.id)) });
      case 'monedas_ver':
      case 'monedas_ajustar': {
        if (!claveLic(b.licencia)) return j({ ok: false, error: 'Escribe una licencia.' });
        const lic = await L.obtener(env, b.licencia);
        if (!lic) return j({ ok: false, error: 'Esa licencia no existe. Revisa la clave.' });
        let saldoNuevo = null;
        if (b.accion === 'monedas_ajustar') {
          const n = Number(b.cantidad);
          if (!Number.isInteger(n) || n === 0 || Math.abs(n) > M.MAX_AJUSTE) return j({ ok: false, error: 'La cantidad debe ser un número entero distinto de 0 (negativo para quitar).' });
          const nota = String(b.nota || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 80);
          if (n > 0) saldoNuevo = await M.agregar(env, lic.clave, n, { tipo: 'recarga', nota });
          else {
            const g = await M.gastar(env, lic.clave, -n, { tipo: 'ajuste', nota });
            if (!g.ok) return j({ ok: false, error: 'El saldo es ' + g.saldo + ' y no se pueden quitar ' + (-n) + '.' });
            saldoNuevo = g.saldo;
          }
        }
        return j({ ok: true, saldo: saldoNuevo !== null ? saldoNuevo : await M.saldo(env, lic.clave), cliente: { email: lic.email, plan: lic.plan, producto: L.productoDe(lic) }, movimientos: await M.movimientos(env, lic.clave, 15) });
      }
      default: return j({ ok: false, error: 'acción desconocida' }, 400);
    }
  } catch (e) {
    return j({ ok: false, error: String(e.message || e) }, 500);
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
input,textarea,select{width:100%;border:1px solid var(--linea);border-radius:7px;padding:8px 10px;font:inherit;background:#fff}
.msg{font-size:13px;min-height:18px;margin-top:8px}.msg.ok{color:var(--verde)}.msg.error{color:var(--rojo);white-space:pre-wrap}
#acceso{position:fixed;inset:0;display:flex;align-items:center;justify-content:center;background:#faf8ff}
#acceso .caja{background:#fff;border:1px solid var(--linea);border-radius:12px;padding:26px;width:340px;max-width:92vw;box-shadow:0 10px 30px rgba(31,36,64,.08)}
#acceso h1{font-size:17px;margin:0 0 4px}#acceso p{color:var(--tenue);margin:0 0 16px;font-size:13px}
#acceso input{margin-bottom:10px}#acceso button{width:100%}
#panel{display:none}
header{padding:16px 22px;border-bottom:1px solid var(--linea);background:#fff;display:flex;align-items:center;gap:14px}
header h1{font-size:18px;margin:0;flex:1}
.wrap{max-width:1100px;margin:0 auto;padding:18px 22px;display:grid;grid-template-columns:1fr 1fr;gap:22px}
@media(max-width:860px){.wrap{grid-template-columns:1fr}}
.card{background:#fff;border:1px solid var(--linea);border-radius:10px;padding:16px}
.card h2{font-size:15px;margin:0 0 10px}
label{display:block;font-size:12px;color:var(--tenue);margin:10px 0 4px}
textarea{min-height:180px;font-family:ui-monospace,Consolas,monospace;font-size:12.5px;white-space:pre}
.fila{display:flex;gap:8px;align-items:center;margin-top:10px;flex-wrap:wrap}
.cols{display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px}
.lista{list-style:none;padding:0;margin:0}
.lista li{display:flex;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid var(--linea)}
.lista li strong{flex:1}.lista li .pre{color:var(--mor);font-weight:600;font-size:13px}.lista li span{color:var(--tenue);font-size:12px}
.cattit{font-size:12px;font-weight:700;color:var(--tenue);text-transform:uppercase;letter-spacing:.04em;margin:14px 0 2px}
.vacio{color:var(--tenue);padding:10px 0}
</style></head>
<body>
<div id="acceso"><div class="caja">
  <h1>Biblioteca de módulos</h1><p>Panel de administración. Escribe tu contraseña para entrar.</p>
  <input id="clave" type="password" placeholder="Contraseña de administrador" autocomplete="current-password">
  <button id="btn_entrar" type="button">Entrar</button>
  <div class="msg error" id="msg_acceso"></div>
</div></div>

<div id="panel">
  <header><h1>Biblioteca de módulos · Admin</h1><button class="sec" id="salir" type="button">Salir</button></header>
  <div class="wrap">
    <div>
      <div class="card">
        <h2>Subir o actualizar un mueble</h2>
        <label>Archivo .json (datos del mueble, o parámetros y piezas)</label>
        <input type="file" id="archivo" accept="application/json,.json">
        <label>Archivo del mueble .skp (para muebles FIELES exportados de SketchUp)</label>
        <input type="file" id="skp" accept=".skp,application/octet-stream">
        <div id="skp_info" style="font-size:12px;color:var(--tenue);margin-top:4px"></div>
        <label>Imagen / miniatura del mueble (opcional)</label>
        <input type="file" id="imagen" accept="image/*">
        <img id="preview_img" style="display:none;max-height:90px;margin-top:8px;border:1px solid var(--linea);border-radius:6px">
        <label>o pega el JSON del mueble</label>
        <textarea id="json" placeholder='{ "formato": 1, "id": "mi_mueble", "nombre": "Mi mueble", "parametros": [...], "piezas": [...] }'></textarea>
        <div class="cols">
          <div><label>Categoría</label><select id="categoria"></select></div>
          <div><label>Subcategoría</label><select id="subcategoria"></select></div>
          <div><label>Moneda</label><select id="moneda"></select></div>
        </div>
        <div class="cols" style="grid-template-columns:1fr 1fr 2fr">
          <div><label>Precio en Avi Coins</label><input id="precio_monedas" type="number" min="0" step="1" placeholder="0"></div>
          <div><label>Precio en dinero (0 = no)</label><input id="precio" type="number" min="0" step="0.01" placeholder="0"></div>
          <div><label>Enlace de compra (opcional)</label><input id="comprar_url" type="text" placeholder="https://… (solo si vendes ese mueble en dinero)"></div>
        </div>
        <div style="font-size:12px;color:var(--tenue);margin-top:4px">Gratis = los dos precios en 0. Si pones Avi Coins, el cliente lo compra desde Avich 3D con su saldo.</div>
        <div id="editando" style="display:none;margin-top:10px;padding:8px 10px;border:1px solid #cdbff0;background:#f3edff;border-radius:7px;font-size:13px">Editando <b id="edit_nombre"></b> — <a href="#" id="cancelar_edit">cancelar edición</a></div>
        <div class="fila">
          <button id="validar" class="sec" type="button">Validar</button>
          <button id="guardar" type="button">Guardar en la biblioteca</button>
        </div>
        <div class="msg" id="msg_sub"></div>
      </div>
      <div class="card" style="margin-top:22px">
        <h2>Compras de un cliente</h2>
        <p style="color:var(--tenue);margin:0 0 6px;font-size:12.5px">Cuando alguien te pague un mueble de pago, dale acceso aquí con su licencia.</p>
        <label>Licencia del cliente</label>
        <input id="lic" type="text" placeholder="AVICH-XXXX-XXXX-XXXX-XXXX">
        <div class="fila">
          <select id="lic_mueble" style="flex:1"></select>
          <button id="otorgar" type="button">Dar acceso</button>
          <button id="ver_compras" class="sec" type="button">Ver sus compras</button>
        </div>
        <ul class="lista" id="compras"></ul>
        <div class="msg" id="msg_compras"></div>
        <h2 style="margin-top:18px">Avi Coins de este cliente</h2>
        <p style="color:var(--tenue);margin:0 0 6px;font-size:12.5px">Cuando te pague (Yape, PayPal…) y lo confirmes, cárgale las monedas a su licencia. Usa un número negativo para quitar.</p>
        <div class="cols" style="grid-template-columns:1fr 2fr">
          <div><label>Monedas</label><input id="mon_cant" type="number" step="1" placeholder="100"></div>
          <div><label>Nota (opcional)</label><input id="mon_nota" type="text" maxlength="80" placeholder="Yape 20/12, paquete 100"></div>
        </div>
        <div class="fila">
          <button id="mon_cargar" type="button">Cargar monedas</button>
          <button id="mon_ver" class="sec" type="button">Ver saldo</button>
        </div>
        <div id="mon_saldo" style="margin-top:10px;font-weight:700;color:var(--mor)"></div>
        <ul class="lista" id="mon_mov"></ul>
        <div class="msg" id="msg_mon"></div>
      </div>
    </div>
    <div class="card">
      <h2>Muebles en la biblioteca</h2>
      <button id="refrescar" class="sec" type="button">Actualizar lista</button>
      <div id="lista"></div>
      <div class="msg" id="msg_lista"></div>
    </div>
  </div>
</div>

<script>
const $ = s => document.querySelector(s);
let TOKEN = sessionStorage.getItem('avich_admin_token') || '';
let MUEBLES = [];
let IMG_B64 = null, IMG_TIPO = null;
let SKP_B64 = null;
let CATS = [];
const SIMB = { USD:'US$', PEN:'S/', EUR:'€', MXN:'MX$', COP:'COP$', CLP:'CLP$', ARS:'AR$' };
function precioTxt(m){ const a=[]; if(Number(m.precio_monedas)>0)a.push(Number(m.precio_monedas)+' Avi Coins'); if(Number(m.precio)>0)a.push((SIMB[m.moneda]||m.moneda||'US$')+' '+Number(m.precio)); return a.length?a.join(' o '):'Gratis'; }

async function api(accion, extra){
  const r = await fetch(location.pathname,{method:'POST',headers:{'Content-Type':'application/json','x-admin-token':TOKEN},body:JSON.stringify(Object.assign({accion},extra||{}))});
  let d={}; try{ d=await r.json(); }catch(e){}
  if (r.status===401){ cerrarSesion('Contraseña incorrecta.'); throw new Error('401'); }
  if (!r.ok && d.error) throw new Error(d.error);
  return d;
}
function llenarCats(cat,sub){ const sc=$('#categoria'); sc.innerHTML='<option value="">(elige una categoría)</option>'+CATS.map(c=>'<option>'+esc(c.nombre)+'</option>').join('');
  if(cat && !CATS.some(c=>c.nombre===cat)) sc.insertAdjacentHTML('beforeend','<option>'+esc(cat)+'</option>');
  sc.value=cat||''; llenarSubs(sub); }
function llenarSubs(sub){ const c=CATS.find(x=>x.nombre===$('#categoria').value); const ss=$('#subcategoria');
  const subs=c?c.subs:[]; ss.innerHTML='<option value="">(sin subcategoría)</option>'+subs.map(x=>'<option>'+esc(x)+'</option>').join('');
  if(sub && !subs.includes(sub)) ss.insertAdjacentHTML('beforeend','<option>'+esc(sub)+'</option>');
  ss.value=sub||''; }
$('#categoria').addEventListener('change',()=>llenarSubs(''));
function mostrarPanel(d){ $('#acceso').style.display='none'; $('#panel').style.display='block'; if(d&&d.categorias){CATS=d.categorias;} llenarCats('','');
  const sel=$('#moneda'); sel.innerHTML=''; (d&&d.monedas||['USD','PEN']).forEach(x=>{const o=document.createElement('option');o.value=x;o.textContent=x;sel.appendChild(o);});
  listar();
}
function cerrarSesion(a){ TOKEN=''; sessionStorage.removeItem('avich_admin_token'); $('#panel').style.display='none'; $('#acceso').style.display='flex'; $('#clave').value=''; $('#msg_acceso').textContent=a||''; }
async function entrar(clave){ const m=$('#msg_acceso'); m.textContent=''; TOKEN=clave;
  try{ const d=await api('entrar'); sessionStorage.setItem('avich_admin_token',TOKEN); mostrarPanel(d); }
  catch(e){ if(e.message!=='401') m.textContent=e.message; TOKEN=''; } }
$('#btn_entrar').addEventListener('click',()=>entrar($('#clave').value.trim()));
$('#clave').addEventListener('keydown',e=>{if(e.key==='Enter')entrar($('#clave').value.trim());});
$('#salir').addEventListener('click',()=>cerrarSesion(''));

$('#archivo').addEventListener('change',e=>{const f=e.target.files[0];if(!f)return;const fr=new FileReader();fr.onload=()=>{$('#json').value=fr.result;autollenar();};fr.readAsText(f);});
$('#skp').addEventListener('change',e=>{const f=e.target.files[0];if(!f){SKP_B64=null;$('#skp_info').textContent='';return;}
  const fr=new FileReader();fr.onload=()=>{const s=fr.result;const i=s.indexOf(',');SKP_B64=i>=0?s.slice(i+1):null;$('#skp_info').textContent='.skp listo ('+Math.round(f.size/1024)+' KB). Este mueble se guardará como FIEL.';};fr.readAsDataURL(f);});
$('#imagen').addEventListener('change',e=>{const f=e.target.files[0];if(!f){IMG_B64=null;return;}IMG_TIPO=f.type||'image/png';const fr=new FileReader();fr.onload=()=>{const s=fr.result;const i=s.indexOf(',');IMG_B64=i>=0?s.slice(i+1):null;const p=$('#preview_img');p.src=s;p.style.display='block';};fr.readAsDataURL(f);});
function leerMueble(){ const t=$('#json').value.trim(); if(!t) throw new Error('Pega el JSON o elige un archivo.'); try{return JSON.parse(t);}catch(e){throw new Error('El JSON no es válido: '+e.message);} }
function autollenar(){ try{ const d=leerMueble(); if(d.categoria)llenarCats(d.categoria,d.subcategoria||''); if(typeof d.precio==='number')$('#precio').value=d.precio; if(typeof d.precio_monedas==='number')$('#precio_monedas').value=d.precio_monedas; if(d.moneda)$('#moneda').value=d.moneda; if(d.comprar_url)$('#comprar_url').value=d.comprar_url; }catch(e){} }
function muebleConProducto(){ const d=leerMueble();
  const cat=$('#categoria').value.trim(); if(cat)d.categoria=cat; d.subcategoria=$('#subcategoria').value.trim();
  const pr=$('#precio').value.trim(); if(pr!=='')d.precio=parseFloat(pr)||0;
  if(d.precio===undefined)d.precio=0;
  const pm=$('#precio_monedas').value.trim(); d.precio_monedas=pm===''?0:Math.max(0,Math.floor(Number(pm))||0);
  d.moneda=$('#moneda').value||'USD';
  const url=$('#comprar_url').value.trim(); if(url)d.comprar_url=url;
  return d;
}
$('#validar').addEventListener('click',()=>{const m=$('#msg_sub');m.className='msg';try{const d=muebleConProducto();m.textContent='JSON bien formado: «'+(d.nombre||d.id)+'» · '+precioTxt(d)+'. Pulsa Guardar.';m.className='msg ok';}catch(e){m.textContent=e.message;m.className='msg error';}});
$('#guardar').addEventListener('click',async()=>{const m=$('#msg_sub');m.className='msg';let d;try{d=muebleConProducto();}catch(e){m.textContent=e.message;m.className='msg error';return;}
  try{const r=await api('guardar',{mueble:d,miniatura_b64:IMG_B64,miniatura_tipo:IMG_TIPO,skp_b64:SKP_B64});if(r.ok){IMG_B64=null;$('#imagen').value='';SKP_B64=null;$('#skp').value='';$('#skp_info').textContent='';m.textContent=(r.aviso?r.aviso:'Guardado «'+(d.nombre||d.id)+'» ('+precioTxt(d)+').');m.className=r.aviso?'msg error':'msg ok';listar();}else{m.textContent='No se guardó:\\n- '+(r.errores||[r.error||'error']).join('\\n- ');m.className='msg error';}}catch(e){if(e.message!=='401'){m.textContent=e.message;m.className='msg error';}}});

$('#refrescar').addEventListener('click',listar);
async function listar(){ const ml=$('#msg_lista');ml.className='msg';ml.textContent='';
  try{ const d=await api('listar'); MUEBLES=d.muebles||[];
    // datalist de categorías + select de compras
    $('#lic_mueble').innerHTML=MUEBLES.map(m=>'<option value="'+esc(m.id)+'">'+esc(m.nombre||m.id)+' ('+precioTxt(m)+')</option>').join('')||'<option value="">(no hay muebles)</option>';
    const cont=$('#lista'); cont.innerHTML='';
    if(!MUEBLES.length){cont.innerHTML='<div class="vacio">Todavía no hay muebles.</div>';return;}
    const grupos={}; MUEBLES.forEach(m=>{(grupos[m.categoria||'Sin categoría']=grupos[m.categoria||'Sin categoría']||[]).push(m);});
    Object.keys(grupos).sort().forEach(cat=>{
      const h=document.createElement('div');h.className='cattit';h.textContent=cat;cont.appendChild(h);
      const ul=document.createElement('ul');ul.className='lista';
      grupos[cat].forEach(mb=>{ const li=document.createElement('li');
        li.innerHTML='<strong>'+esc(mb.nombre||mb.id)+(mb.tipo==='skp'?' · FIEL':'')+'</strong><span>'+esc(mb.subcategoria||'')+'</span><span>'+esc(mb.id)+'</span><span class="pre">'+esc(precioTxt(mb))+'</span>';
        const e=document.createElement('button');e.className='sec';e.style.cssText='padding:5px 10px;font-size:12px';e.textContent='Editar';
        e.addEventListener('click',()=>editar(mb));li.appendChild(e);
        const b=document.createElement('button');b.className='peligro';b.textContent='Borrar';
        b.addEventListener('click',async()=>{if(!confirm('¿Borrar «'+(mb.nombre||mb.id)+'»?'))return;try{const r=await api('borrar',{id:mb.id});if(r.ok)listar();}catch(e){if(e.message!=='401'){ml.textContent=e.message;ml.className='msg error';}}});
        li.appendChild(b);ul.appendChild(li);
      });
      cont.appendChild(ul);
    });
  }catch(e){ if(e.message!=='401'){ml.textContent=e.message;ml.className='msg error';} }
}

function editar(mb){ $('#json').value=JSON.stringify(mb,null,2); llenarCats(mb.categoria||'',mb.subcategoria||'');
  $('#precio').value=(typeof mb.precio==='number')?mb.precio:0; $('#precio_monedas').value=(typeof mb.precio_monedas==='number')?mb.precio_monedas:0; if(mb.moneda)$('#moneda').value=mb.moneda; $('#comprar_url').value=mb.comprar_url||'';
  IMG_B64=null;$('#imagen').value='';SKP_B64=null;$('#skp').value='';
  $('#skp_info').textContent=mb.tipo==='skp'?'Mueble FIEL: si no eliges otro .skp se conserva el actual.':'';
  const p=$('#preview_img'); if(mb.miniatura){p.src=mb.miniatura;p.style.display='block';}else{p.style.display='none';}
  $('#edit_nombre').textContent='«'+(mb.nombre||mb.id)+'» ('+mb.id+')'; $('#editando').style.display='block'; $('#msg_sub').textContent='Cambia lo que quieras y pulsa «Guardar en la biblioteca». El id no se cambia.'; $('#msg_sub').className='msg';
  window.scrollTo({top:0,behavior:'smooth'}); }
$('#cancelar_edit').addEventListener('click',e=>{e.preventDefault();$('#json').value='';$('#editando').style.display='none';$('#preview_img').style.display='none';llenarCats('','');$('#precio').value='';$('#precio_monedas').value='';$('#comprar_url').value='';});
$('#otorgar').addEventListener('click',async()=>{const m=$('#msg_compras');m.className='msg';
  const lic=$('#lic').value.trim(),id=$('#lic_mueble').value; if(!lic){m.textContent='Escribe la licencia del cliente.';m.className='msg error';return;}
  try{const r=await api('compras_otorgar',{licencia:lic,id});if(r.ok){m.textContent='Acceso dado. Ahora puede usar ese mueble.';m.className='msg ok';pintarCompras(r.ids);}}catch(e){if(e.message!=='401'){m.textContent=e.message;m.className='msg error';}}});
$('#ver_compras').addEventListener('click',async()=>{const m=$('#msg_compras');m.className='msg';m.textContent='';
  const lic=$('#lic').value.trim(); if(!lic){m.textContent='Escribe la licencia.';m.className='msg error';return;}
  try{const r=await api('compras_listar',{licencia:lic});pintarCompras(r.ids);}catch(e){if(e.message!=='401'){m.textContent=e.message;m.className='msg error';}}});
function pintarCompras(ids){ const ul=$('#compras');ul.innerHTML='';
  if(!ids||!ids.length){ul.innerHTML='<li class="vacio">Sin compras.</li>';return;}
  ids.forEach(id=>{const mb=MUEBLES.find(x=>x.id===id)||{id};const li=document.createElement('li');
    li.innerHTML='<strong>'+esc(mb.nombre||id)+'</strong><span>'+esc(id)+'</span>';
    const b=document.createElement('button');b.className='peligro';b.textContent='Quitar';
    b.addEventListener('click',async()=>{const lic=$('#lic').value.trim();try{const r=await api('compras_revocar',{licencia:lic,id});pintarCompras(r.ids);}catch(e){}});
    li.appendChild(b);ul.appendChild(li);});
}
function pintarMonedas(r){ $('#mon_saldo').textContent='Saldo: '+r.saldo+' Avi Coins'+(r.cliente?' · '+(r.cliente.email||'')+' · '+(r.cliente.plan||''):'');
  const ul=$('#mon_mov');ul.innerHTML='';
  if(!r.movimientos||!r.movimientos.length){ul.innerHTML='<li class="vacio">Sin movimientos.</li>';return;}
  r.movimientos.forEach(x=>{const li=document.createElement('li');const f=new Date(x.t).toLocaleString('es-PE',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
    const txt=(x.tipo==='compra'?'Compra: '+(x.nombre||x.mueble):(x.tipo==='recarga'?'Recarga':(x.tipo==='devolucion'?'Devolución':'Ajuste')))+(x.nota?' · '+x.nota:'');
    li.innerHTML='<strong>'+esc(txt)+'</strong><span>'+esc(f)+'</span><span class="pre">'+(x.n>0?'+':'')+esc(x.n)+'</span>';ul.appendChild(li);});
}
async function monedas(accion){const m=$('#msg_mon');m.className='msg';m.textContent='';
  const lic=$('#lic').value.trim(); if(!lic){m.textContent='Escribe la licencia del cliente (arriba).';m.className='msg error';return;}
  const extra={licencia:lic};
  if(accion==='monedas_ajustar'){const n=parseInt($('#mon_cant').value,10); if(!n){m.textContent='Escribe cuántas monedas (negativo para quitar).';m.className='msg error';return;}
    if(!confirm((n>0?'¿Cargar ':'¿Quitar ')+Math.abs(n)+' Avi Coins a '+lic+'?'))return; extra.cantidad=n; extra.nota=$('#mon_nota').value.trim();}
  try{const r=await api(accion,extra); if(r.ok){pintarMonedas(r); if(accion==='monedas_ajustar'){$('#mon_cant').value='';$('#mon_nota').value='';m.textContent='Listo.';m.className='msg ok';}}else{m.textContent=r.error||'No se pudo.';m.className='msg error';}}
  catch(e){if(e.message!=='401'){m.textContent=e.message;m.className='msg error';}}}
$('#mon_cargar').addEventListener('click',()=>monedas('monedas_ajustar'));
$('#mon_ver').addEventListener('click',()=>monedas('monedas_ver'));
function esc(s){return String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));}
if(TOKEN){entrar(TOKEN);}
</script>
</body></html>`;
