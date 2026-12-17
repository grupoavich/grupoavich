// Validador de muebles paramétricos — mismo criterio que parametrico.rb de la extensión,
// más los campos de PRODUCTO (categoría, precio, moneda, enlace de compra).
const TIPOS_PARAM = ['mm', 'entero', 'si_no', 'opcion', 'color'];
const IDENT = /^[A-Za-z_][A-Za-z0-9_]*$/;
const MONEDAS = ['USD', 'PEN', 'EUR', 'MXN', 'COP', 'CLP', 'ARS'];

export function validarProducto(d, err) {
  if (d.categoria !== undefined && (typeof d.categoria !== 'string' || d.categoria.length > 40)) err.push('«categoria» debe ser un texto de hasta 40 letras');
  if (d.subcategoria !== undefined && (typeof d.subcategoria !== 'string' || d.subcategoria.length > 40)) err.push('«subcategoria» debe ser un texto de hasta 40 letras');
  if (d.descripcion !== undefined && typeof d.descripcion !== 'string') err.push('«descripcion» debe ser texto');
  if (d.precio !== undefined && (typeof d.precio !== 'number' || d.precio < 0 || !isFinite(d.precio))) err.push('«precio» debe ser un número de 0 o más (0 = gratis)');
  if (d.precio_monedas !== undefined && (!Number.isInteger(d.precio_monedas) || d.precio_monedas < 0 || d.precio_monedas > 100000)) err.push('«precio_monedas» debe ser un número entero de 0 o más (0 = no se vende con monedas)');
  if (d.moneda !== undefined && !MONEDAS.includes(String(d.moneda))) err.push(`«moneda» debe ser una de: ${MONEDAS.join(', ')}`);
  if (d.comprar_url !== undefined && d.comprar_url !== '' && !/^https:\/\//.test(String(d.comprar_url))) err.push('«comprar_url» debe empezar con https://');
}

export function validarMueble(d) {
  const err = [];
  if (typeof d !== 'object' || d === null || Array.isArray(d)) return ['el archivo no es un objeto JSON'];
  if (!/^[a-z0-9_-]{1,64}$/.test(String(d.id || ''))) err.push('falta el «id» o tiene caracteres no permitidos (usa a-z, 0-9, guion y guion bajo)');
  if (!String(d.nombre || '').trim()) err.push('falta el «nombre»');

  // Mueble FIEL (.skp): solo datos de producto; la geometría va en el archivo .skp.
  if (d.tipo === 'skp') {
    validarProducto(d, err);
    if (d.ancho !== undefined && typeof d.ancho !== 'number') err.push('«ancho» debe ser número');
    return err;
  }
  if (d.formato !== 1) err.push(`formato no soportado (${JSON.stringify(d.formato)}); se espera 1`);

  validarProducto(d, err);
  const modulo = d.motor === 'generador';
  const pars = Array.isArray(d.parametros) ? d.parametros : [];
  const ids = [];
  const req = modulo ? [] : ['ancho', 'alto', 'fondo'];
  for (const k of req) {
    if (!pars.some(p => p && p.id === k && p.tipo === 'mm')) err.push(`falta el parámetro «${k}» de tipo mm`);
  }
  pars.forEach((pa, i) => {
    const et = (pa && pa.id) ? `parámetro «${pa.id}»` : `parámetro ${i + 1}`;
    if (!pa || !IDENT.test(String(pa.id || ''))) { err.push(`${et}: «id» inválido`); return; }
    if (ids.includes(pa.id)) err.push(`${et}: repetido`);
    ids.push(pa.id);
    if (!TIPOS_PARAM.includes(pa.tipo)) { err.push(`${et}: tipo «${pa.tipo}» no existe`); return; }
    if (pa.tipo === 'mm' || pa.tipo === 'entero') {
      const ok = [pa.min, pa.max, pa.def].every(v => typeof v === 'number');
      if (!ok) err.push(`${et}: «def», «min» y «max» deben ser números`);
      else if (pa.min > pa.max) err.push(`${et}: el mínimo es mayor que el máximo`);
      else if (pa.def < pa.min || pa.def > pa.max) err.push(`${et}: el valor por defecto está fuera de [min, max]`);
    } else if (pa.tipo === 'color') {
      if (!/^#[0-9a-fA-F]{6}$/.test(String(pa.def || ''))) err.push(`${et}: «def» debe ser un color #RRGGBB`);
    } else if (pa.tipo === 'si_no') {
      if (pa.def !== true && pa.def !== false) err.push(`${et}: «def» debe ser true o false`);
    } else if (pa.tipo === 'opcion') {
      const ops = Array.isArray(pa.opciones) ? pa.opciones : [];
      const vs = ops.map(o => (o && o.valor !== undefined) ? String(o.valor) : null);
      if (!ops.length || vs.includes(null)) err.push(`${et}: sin opciones`);
      else if (!vs.includes(String(pa.def))) err.push(`${et}: el valor por defecto no está entre las opciones`);
    }
  });
  if (!modulo) {
    if (!Array.isArray(d.piezas) || d.piezas.length === 0) err.push('no tiene «piezas»');
  } else if (!String(d.tipo || '').trim()) {
    err.push('falta el «tipo» del módulo');
  }
  return err;
}

export const MONEDAS_OK = MONEDAS;
