// La raza de cada categoría (04/12/2026): aparte del nombre, para ver el
// ganado Wagyu y el General por separado (pedido del jefe). GENERAL es la
// general; todas las demás son "de raza". Desde el 05/12 las razas salen de
// los datos (tabla raza, Configuración → Razas): sumar una no pide código.
// Cuando haya razas que no salgan de la categoría, la raza pasa al lote.
import { prisma } from '../db.js';
import { HttpError, badRequest } from '../errors.js';
import { normalizarTexto } from './normalizar.js';
import { calcularPotrero } from './calculos.js';

export const GENERAL = 'GENERAL';
// El filtro "Raza" cuando hay más de una raza que no es General (05/12): todo
// lo que no es General. Con una sola raza, el filtro manda su clave (WAGYU).
export const FILTRO_RAZA = 'RAZA';
// Forma de una clave (GENERAL, WAGYU, ANGUS_NEGRO): lo que aceptan los esquemas;
// si existe lo controla exigirRaza / exigirFiltroRaza contra la tabla.
export const FORMA_CLAVE = /^[A-Z][A-Z0-9_]{1,29}$/;
// ¿Una raza entra en el filtro? Sin filtro, todas.
export const coincideRaza = (raza, filtro) => !filtro || (filtro === FILTRO_RAZA ? (raza ?? GENERAL) !== GENERAL : (raza ?? GENERAL) === filtro);
// El filtro para una consulta de categorías (where: { raza: ... }).
export const whereRaza = (filtro) => (filtro === FILTRO_RAZA ? { not: GENERAL } : filtro);

// Los nombres que ya se leyeron (para los mensajes, que no esperan a la base).
const nombres = new Map([
  [GENERAL, 'General'],
  ['WAGYU', 'Wagyu'],
]);
const capital = (t) => (t ? t.charAt(0) + t.slice(1).toLowerCase().replace(/_/g, ' ') : t);
export const nombreRaza = (clave) => nombres.get(clave) ?? capital(clave);

// Todas las razas, General primero: [{ clave, nombre, orden }].
export async function listarRazas(db = prisma) {
  const filas = await db.raza.findMany({ orderBy: [{ orden: 'asc' }, { nombre: 'asc' }], select: { clave: true, nombre: true, orden: true } });
  for (const r of filas) nombres.set(r.clave, r.nombre);
  return filas.sort((a, b) => (b.clave === GENERAL) - (a.clave === GENERAL));
}

// La clave de una raza nueva, por su nombre: "Angus negro" → ANGUS_NEGRO.
export const claveDeNombre = (nombre) =>
  normalizarTexto(nombre)
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 30);

// Agregar una raza (Configuración → Razas). No se repite el nombre ni la clave.
export async function crearRaza({ nombre }, db = prisma) {
  const limpio = String(nombre ?? '').trim().replace(/\s+/g, ' ');
  const clave = claveDeNombre(limpio);
  if (!limpio || !FORMA_CLAVE.test(clave)) throw badRequest('El nombre de la raza tiene que empezar con una letra');
  const todas = await listarRazas(db);
  if (todas.some((r) => r.clave === clave || normalizarTexto(r.nombre) === normalizarTexto(limpio))) throw badRequest(`Ya existe la raza ${limpio}`);
  const orden = Math.max(0, ...todas.map((r) => r.orden)) + 10;
  const raza = await db.raza.create({ data: { clave, nombre: limpio, orden }, select: { clave: true, nombre: true, orden: true } });
  nombres.set(raza.clave, raza.nombre);
  return raza;
}

// Una raza que existe (al crear o editar una categoría); si no, 400.
export async function exigirRaza(clave, db = prisma) {
  if (clave === undefined || clave === null) return;
  if (!(await db.raza.findUnique({ where: { clave }, select: { clave: true } }))) throw badRequest('Esa raza no existe');
}

// El filtro ?raza= (o el de un evento): RAZA o una raza que existe; si no, 400.
export async function exigirFiltroRaza(filtro, db = prisma) {
  if (!filtro || filtro === FILTRO_RAZA) return;
  await exigirRaza(filtro, db);
}

// Las razas de base (las mismas que inserta la migración razas_tabla): por si
// una base quedó sin ellas (los tests vacían todas las tablas).
export async function asegurarRazas(db = prisma) {
  await db.raza.createMany({
    data: [
      { clave: GENERAL, nombre: 'General', orden: 0 },
      { clave: 'WAGYU', nombre: 'Wagyu', orden: 10 },
    ],
    skipDuplicates: true,
  });
}

// La de una categoría nueva, por su nombre: "Vacas de cría Wagyu" → WAGYU.
// Busca el nombre de cada raza (que no sea General) como palabra del nombre.
export async function razaPorNombre(nombre, db = prisma) {
  const texto = ` ${normalizarTexto(nombre).replace(/[^a-z0-9]+/g, ' ')} `;
  const razas = await listarRazas(db);
  const suya = razas.find((r) => r.clave !== GENERAL && texto.includes(` ${normalizarTexto(r.nombre).replace(/[^a-z0-9]+/g, ' ').trim()} `));
  return suya?.clave ?? GENERAL;
}

// categoriaId → raza, de todas las categorías.
export async function razasDeCategorias(db = prisma) {
  const filas = await db.categoria.findMany({ select: { id: true, raza: true } });
  return new Map(filas.map((c) => [c.id, c.raza]));
}

// Los ids de las categorías de una raza (para filtrar listas por categoría).
export async function categoriasDeRaza(raza, db = prisma) {
  const filas = await db.categoria.findMany({ where: { raza: whereRaza(raza) }, select: { id: true } });
  return filas.map((c) => c.id);
}

// Las cabezas y el valor de cada raza (siempre todas, en el orden de RAZAS),
// para la tarjeta "Wagyu | General" del Resumen.
//   items: [{ raza, cabezas, valorUsd, valorCompleto }] (uno por línea o fila)
//   razas: la lista de listarRazas().
export function porRaza(items, razas) {
  return razas.map(({ clave, nombre }) => {
    const suyos = items.filter((i) => i.raza === clave);
    return {
      raza: clave,
      nombre,
      cabezas: suyos.reduce((s, i) => s + i.cabezas, 0),
      valorUsd: Math.round(suyos.reduce((s, i) => s + (i.valorUsd ?? 0), 0) * 100) / 100,
      valorCompleto: suyos.every((i) => i.valorCompleto !== false),
    };
  });
}

// --- Wagyu y General nunca juntos (04/12/2026, decisión de Diego) ---------
// Plan docs/superpowers/plans/2026-12-04-raza-sin-mezcla.md. Un potrero vacío
// está libre; con ganado, es de esa raza hasta que se vacía. Lo controla
// crearVersion (lotes.js), por donde pasa toda foto de stock. Única excepción:
// las crías al pie de su madre (los terneros Wagyu de una transferencia de
// embriones, con su receptora General) mientras las madres estén en la foto.

// ¿Qué razas quedarían juntas en estas líneas? null si está bien; si no,
// { razas: [...] } con las razas mezcladas (sin contar las crías al pie).
//   cambiar: { categoriaId, raza } para simular otra raza de una categoría.
export async function razasMezcladas(db, lineas, { cambiar = null } = {}) {
  const con = lineas.filter((l) => l.cabezas > 0);
  if (con.length < 2) return null;
  const cats = await db.categoria.findMany({ where: { id: { in: [...new Set(con.map((l) => l.categoriaId))] } }, select: { id: true, raza: true } });
  const razaDe = new Map(cats.map((c) => [c.id, c.id === cambiar?.categoriaId ? cambiar.raza : c.raza]));
  const razas = (ls) => [...new Set(ls.map((l) => razaDe.get(l.categoriaId)))];
  if (razas(con).length < 2) return null;
  // Las crías al pie: su lote (la raíz) viene de madres que están en la foto.
  const grupos = await db.lote.findMany({ where: { id: { in: con.map((l) => l.loteId).filter((id) => id != null) } }, select: { id: true, raizId: true } });
  const raizDe = new Map(grupos.map((g) => [g.id, g.raizId ?? g.id]));
  // Una línea nueva (vista previa) trae su raizId; las demás, su lote.
  const raiz = (l) => l.raizId ?? raizDe.get(l.loteId) ?? l.loteId;
  const raices = [...new Set(con.map(raiz).filter((r) => r != null))];
  const vinculos = await db.loteMadres.findMany({ where: { loteId: { in: raices }, loteMadresId: { in: raices } }, select: { loteId: true } });
  const crias = new Set(vinculos.map((v) => v.loteId));
  const resto = con.filter((l) => !crias.has(raiz(l)));
  const quedan = razas(resto);
  return quedan.length < 2 ? null : { razas: quedan };
}

// El error de un potrero que quedaría mezclado. anteriorId: la foto anterior
// (para decir qué raza ya estaba).
export async function controlarRazas(db, { potreroId, lineas, anteriorId = null }) {
  const mezcla = await razasMezcladas(db, lineas);
  if (!mezcla) return;
  const p = await db.potrero.findUnique({ where: { id: potreroId }, select: { nombre: true } });
  const antes = anteriorId ? await db.versionStockLinea.findMany({ where: { versionId: anteriorId, cabezas: { gt: 0 } }, select: { categoriaId: true } }) : [];
  const cats = await db.categoria.findMany({ where: { id: { in: antes.map((l) => l.categoriaId) } }, select: { raza: true } });
  const habia = [...new Set(cats.map((c) => c.raza))];
  const nombre = p?.nombre ?? 'el potrero';
  if (habia.length === 1) {
    const entra = mezcla.razas.find((r) => r !== habia[0]);
    throw new HttpError(400, `En ${nombre} hay ${nombreRaza(habia[0])}: no se pueden juntar con ${nombreRaza(entra)}`, 'RAZAS_JUNTAS');
  }
  throw new HttpError(400, `Razas distintas no pueden estar juntas en ${nombre}`, 'RAZAS_JUNTAS');
}

// Un animal no cambia de raza: un Wagyu no pasa a una categoría General (ni al
// revés), al mover, al cambiar la categoría o en un proceso.
export function controlarMismaRaza(desde, hacia) {
  if (!desde?.raza || !hacia?.raza || desde.raza === hacia.raza) return;
  throw new HttpError(400, `${desde.nombre} es ${nombreRaza(desde.raza)}: no puede pasar a ${hacia.nombre} (${nombreRaza(hacia.raza)})`, 'RAZA_DISTINTA');
}

// Cambiar la raza de una categoría (Configuración): no, si algún potrero
// quedaría mezclado. Devuelve los nombres de esos potreros.
export async function potrerosQueSeMezclarian(db, categoriaId, raza) {
  const lotes = await db.lote.findMany({ where: { categoriaId, activo: true }, select: { potreroId: true } });
  const nombres = [];
  for (const potreroId of [...new Set(lotes.map((l) => l.potreroId))]) {
    const v = await db.versionStock.findFirst({ where: { potreroId }, orderBy: [{ fecha: 'desc' }, { id: 'desc' }], select: { lineas: { select: { loteId: true, categoriaId: true, cabezas: true } }, potrero: { select: { nombre: true } } } });
    if (v && (await razasMezcladas(db, v.lineas, { cambiar: { categoriaId, raza } }))) nombres.push(v.potrero.nombre);
  }
  return nombres;
}

// Los potreros que hoy tienen Wagyu y General juntos (sin las crías al pie),
// para revisar una base antes de publicar (scripts/razas-juntas.mjs).
export async function potrerosMezclados(db = prisma) {
  const potreros = await db.potrero.findMany({ select: { id: true, nombre: true, campo: { select: { sigla: true } } } });
  const salida = [];
  for (const p of potreros) {
    const v = await db.versionStock.findFirst({ where: { potreroId: p.id }, orderBy: [{ fecha: 'desc' }, { id: 'desc' }], select: { lineas: { select: { loteId: true, categoriaId: true, cabezas: true } } } });
    if (v && (await razasMezcladas(db, v.lineas))) salida.push(`${p.campo.sigla} ${p.nombre}`);
  }
  return salida;
}

// Las cuentas del potrero (cabezas, peso, carga, valor) de cada raza que hay,
// para ver el potrero con el filtro de raza (lista de potreros y ficha).
//   potrero: hectáreas y área (lo que pide calcularPotrero); lineas: con raza.
export function cuentasPorRaza(potrero, lineas, kg) {
  const presentes = [...new Set(lineas.filter((l) => l.cabezas > 0).map((l) => l.raza))];
  const cuentas = Object.fromEntries(presentes.map((r) => [r, calcularPotrero({ ...potrero, lineas: lineas.filter((l) => l.raza === r) }, kg)]));
  // Todo lo de raza junto, para el filtro "Raza" con más de una raza.
  if (presentes.some((r) => r !== GENERAL)) cuentas[FILTRO_RAZA] = calcularPotrero({ ...potrero, lineas: lineas.filter((l) => coincideRaza(l.raza, FILTRO_RAZA)) }, kg);
  return cuentas;
}
