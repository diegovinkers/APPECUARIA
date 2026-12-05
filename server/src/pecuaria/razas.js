// La raza de cada categoría (04/12/2026): aparte del nombre, para ver el
// ganado Wagyu y el General por separado (pedido del jefe). Por ahora solo
// Wagyu se separa; todo lo demás es General. Si mañana suman otra raza, va un
// valor nuevo en el enum Raza (schema.prisma) y acá; cuando haya razas que no
// salgan de la categoría, la raza pasa al lote.
import { prisma } from '../db.js';
import { HttpError } from '../errors.js';
import { normalizarTexto } from './normalizar.js';
import { calcularPotrero } from './calculos.js';

export const RAZAS = [
  { clave: 'GENERAL', nombre: 'General' },
  { clave: 'WAGYU', nombre: 'Wagyu' },
];
export const CLAVES_RAZA = RAZAS.map((r) => r.clave);
export const GENERAL = 'GENERAL';
// El filtro "Raza" cuando hay más de una raza que no es General (05/12): todo
// lo que no es General. Con una sola raza, el filtro manda su clave (WAGYU).
export const FILTRO_RAZA = 'RAZA';
export const FILTROS_RAZA = [...CLAVES_RAZA, FILTRO_RAZA];
// ¿Una raza entra en el filtro? Sin filtro, todas.
export const coincideRaza = (raza, filtro) => !filtro || (filtro === FILTRO_RAZA ? (raza ?? GENERAL) !== GENERAL : (raza ?? GENERAL) === filtro);
// El filtro para una consulta de categorías (where: { raza: ... }).
export const whereRaza = (filtro) => (filtro === FILTRO_RAZA ? { not: GENERAL } : filtro);
export const nombreRaza = (clave) => RAZAS.find((r) => r.clave === clave)?.nombre ?? clave;

// La de una categoría nueva, por su nombre: "Vacas de cría Wagyu" → WAGYU.
// La migración raza_de_categoria aplica la misma regla en SQL.
export function razaPorNombre(nombre) {
  return /\bwagyu\b/.test(normalizarTexto(nombre)) ? 'WAGYU' : 'GENERAL';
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
export function porRaza(items) {
  return RAZAS.map(({ clave, nombre }) => {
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
  throw new HttpError(400, `Wagyu y General no pueden estar juntos en ${nombre}`, 'RAZAS_JUNTAS');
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
