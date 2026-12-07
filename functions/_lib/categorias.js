// Categorías y subcategorías de la biblioteca (inspiradas en las de 3d66, adaptadas a carpintería y muebles).
// Una sola lista: el admin la usa para sus listas desplegables y la extensión recibe el mismo orden.
export const CATEGORIAS = [
  { nombre: 'Armarios y closets', subs: ['Clóset', 'Ropero', 'Vestidor', 'Armario de entrada', 'Armario para zapatos', 'Armario lateral', 'Armario multiuso'] },
  { nombre: 'Muebles de TV', subs: ['Mueble para TV', 'Mueble flotante para TV', 'Mueble de fondo para TV', 'Panel para TV', 'Centro de entretenimiento'] },
  { nombre: 'Cocina', subs: ['Gabinete bajo', 'Gabinete alto', 'Columna o torre', 'Isla y barra', 'Despensero', 'Alacena', 'Cocina integral', 'Mueble de lavaplatos'] },
  { nombre: 'Baño', subs: ['Mueble de lavabo', 'Gabinete de baño', 'Columna de baño', 'Espejo con mueble', 'Repisa de baño'] },
  { nombre: 'Dormitorio', subs: ['Cama', 'Cabecera', 'Mesa de noche', 'Cómoda', 'Tocador', 'Litera', 'Cama infantil'] },
  { nombre: 'Sala y comedor', subs: ['Aparador', 'Vitrina expositora', 'Bar o cantina', 'Buffet', 'Recibidor', 'Plataforma de exhibición'] },
  { nombre: 'Estantes y libreros', subs: ['Librero', 'Estantería', 'Repisa flotante', 'Divisor de ambientes', 'Estante de pared'] },
  { nombre: 'Mesas', subs: ['Mesa de comedor', 'Mesa de centro', 'Mesa auxiliar', 'Mesa consola', 'Escritorio', 'Mesa de trabajo'] },
  { nombre: 'Sillas y bancos', subs: ['Silla de comedor', 'Silla de oficina', 'Taburete', 'Banca', 'Puff'] },
  { nombre: 'Sofás y sillones', subs: ['Sofá', 'Sofá esquinero', 'Sillón', 'Reposapiés'] },
  { nombre: 'Oficina', subs: ['Escritorio ejecutivo', 'Archivador', 'Módulo de recepción', 'Estación de trabajo', 'Librero de oficina'] },
  { nombre: 'Comercial', subs: ['Mostrador', 'Exhibidor', 'Góndola', 'Vitrina comercial', 'Counter de atención'] },
  { nombre: 'Infantil', subs: ['Cama infantil', 'Escritorio infantil', 'Estante infantil', 'Juguetero'] },
  { nombre: 'Exterior y jardín', subs: ['Banca de jardín', 'Mesa exterior', 'Pérgola', 'Mueble de terraza'] },
  { nombre: 'Decoración', subs: ['Panel decorativo', 'Celosía', 'Repisa decorativa', 'Marco o espejo', 'Revestimiento de pared'] },
  { nombre: 'Otros', subs: ['Otros'] },
];

const sin = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();
// Nombres que ya se usaron antes (texto libre) → categoría de la lista.
const ALIAS = { armarios: 'Armarios y closets', armario: 'Armarios y closets', closet: 'Armarios y closets', 'mueble de tv': 'Muebles de TV', tv: 'Muebles de TV', cocinas: 'Cocina', banos: 'Baño', bano: 'Baño', dormitorios: 'Dormitorio', mesa: 'Mesas', sillas: 'Sillas y bancos', estantes: 'Estantes y libreros' };

export function normalizar(cat, sub) {
  const c = sin(cat);
  let nombre = '';
  for (const x of CATEGORIAS) if (sin(x.nombre) === c) nombre = x.nombre;
  if (!nombre && ALIAS[c]) nombre = ALIAS[c];
  if (!nombre) return { categoria: String(cat || '').trim().slice(0, 40), subcategoria: String(sub || '').trim().slice(0, 40) };
  const def = CATEGORIAS.find(x => x.nombre === nombre);
  const s = sin(sub);
  const subOk = def.subs.find(x => sin(x) === s) || '';
  return { categoria: nombre, subcategoria: subOk || String(sub || '').trim().slice(0, 40) };
}
