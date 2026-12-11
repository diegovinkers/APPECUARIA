// El aparte (plan 2026-12-02-partidas-fase2, paso 5): punta / medio / cola,
// el tamaño con que se apartó un lote (decisión de Diego, 02/12, G15; el
// "cuándo" nacieron es otra cosa: cabeza / cuerpo / cola, de la partida).
//
// - Se anota al separar un lote (mover una parte, sacar de la Manga): para lo
//   que sale y para lo que queda; o suelto, sobre un lote ya armado.
// - Una parte que se separa hereda el aparte vigente del lote del que salió.
// - Nada se borra: anular deja la fila con anuladoEn. El vigente es el último
//   sin anular. Revertir el movimiento anula los apartes que anotó.
// [A] Pregunta 7 a los encargados: cómo le dicen al grupo del medio. El nombre
// está solo acá (TAMANOS).
import { badRequest, notFound, parseId } from '../errors.js';
import { prisma } from '../db.js';

export const TAMANOS = { PUNTA: 'punta', MEDIO: 'medio', COLA: 'cola' };

const iso = (d) => (d ? d.toISOString().slice(0, 10) : null);

// "punta del 27" (el aparte y la zafra de la partida que más cabezas tiene).
export function etiquetaAparte(tamano, zafra = null) {
  if (!tamano) return null;
  return zafra ? `${TAMANOS[tamano]} del ${zafra}` : TAMANOS[tamano];
}

// La zafra con más cabezas de una lista de partidas ([{ zafra, cabezas }]).
export function zafraPrincipal(partidas = []) {
  const por = new Map();
  for (const p of partidas) if (p.zafra) por.set(p.zafra, (por.get(p.zafra) ?? 0) + p.cabezas);
  let mejor = null;
  for (const [z, n] of por) if (!mejor || n > mejor[1] || (n === mejor[1] && z < mejor[0])) mejor = [z, n];
  return mejor?.[0] ?? null;
}

const vista = (a) => a && { id: a.id, tamano: a.tamano, fecha: iso(a.fecha), heredado: a.heredadoDeId != null };

// El aparte vigente de cada lote: Map loteId → { id, tamano, fecha, heredado }.
export async function apartesVigentes(db, loteIds) {
  const ids = [...new Set(loteIds.filter((id) => id != null))];
  if (!ids.length) return new Map();
  const filas = await db.aparte.findMany({
    where: { loteId: { in: ids }, anuladoEn: null },
    orderBy: [{ fecha: 'desc' }, { id: 'desc' }],
    select: { id: true, loteId: true, tamano: true, fecha: true, heredadoDeId: true },
  });
  const por = new Map();
  for (const a of filas) if (!por.has(a.loteId)) por.set(a.loteId, vista(a));
  return por;
}

// El historial de un lote (ficha del lote), del más nuevo al más viejo.
export async function historialApartes(db, loteId) {
  const filas = await db.aparte.findMany({
    where: { loteId },
    orderBy: [{ fecha: 'desc' }, { id: 'desc' }],
    select: { id: true, tamano: true, fecha: true, heredadoDeId: true, movimientoId: true, anuladoEn: true, usuario: { select: { nombre: true } } },
  });
  return filas.map((a) => ({ ...vista(a), movimientoId: a.movimientoId, anulado: a.anuladoEn != null, usuario: a.usuario?.nombre ?? null }));
}

// Los apartes de un movimiento (dentro de su transacción). aparte: { sale?, queda? }.
//   sale  → el lote al que llegan, si es nuevo o es el mismo lote entero
//           (al sumar a otro lote no: el aparte es del lote, no de los que llegan);
//   queda → el lote de origen, si le quedan animales.
// Una parte nueva sin `sale` hereda el aparte vigente del lote del que salió.
export async function apartesDelMovimiento(tx, plan, aparte, usuarioId) {
  const m = plan.movimiento;
  const fecha = m.fecha;
  const quedan = plan.lineasOrigen.some((l) => l.loteId === plan.lote.id && l.cabezas > 0);
  const nuevo = plan.modo === 'NUEVO';
  if (aparte?.sale && plan.modo === 'SUMAR') throw badRequest('Al sumar a otro lote no se anota el aparte: anotalo en el lote');
  if (aparte?.queda && !quedan) throw badRequest('No quedan animales en el lote para anotarles el aparte');
  const crear = (loteId, tamano, extra = {}) => tx.aparte.create({ data: { loteId, tamano, fecha, movimientoId: m.id, usuarioId, ...extra } });
  if (aparte?.sale && (nuevo || plan.loteDestino.id === plan.lote.id)) await crear(plan.loteDestino.id, aparte.sale);
  else if (nuevo && plan.loteDestino.id !== plan.lote.id) {
    const delOrigen = (await apartesVigentes(tx, [plan.lote.id])).get(plan.lote.id);
    if (delOrigen) await crear(plan.loteDestino.id, delOrigen.tamano, { heredadoDeId: delOrigen.id });
  }
  if (aparte?.queda) await crear(plan.lote.id, aparte.queda);
}

// Revertir un movimiento: sus apartes quedan anulados.
export async function anularApartesDeMovimientos(tx, movimientoIds, usuarioId) {
  if (!movimientoIds.length) return;
  await tx.aparte.updateMany({ where: { movimientoId: { in: movimientoIds }, anuladoEn: null }, data: { anuladoEn: new Date(), anuladoPorId: usuarioId } });
}

// Anotar un aparte suelto en un lote (fase 2). Devuelve { aparte, auditoria }.
export async function anotarAparte(loteIdTexto, { tamano, fecha }, usuarioId) {
  const loteId = parseId(loteIdTexto);
  const lote = loteId && (await prisma.lote.findUnique({ where: { id: loteId }, select: { id: true, nombre: true, activo: true } }));
  if (!lote) throw notFound('Lote no encontrado');
  if (!lote.activo) throw badRequest(`El lote ${lote.nombre} está cerrado: no tiene animales`);
  const a = await prisma.aparte.create({ data: { loteId, tamano, fecha: new Date(`${fecha}T00:00:00Z`), usuarioId } });
  return { aparte: vista(a), auditoria: { loteId, lote: lote.nombre, tamano, fecha } };
}

// Anular un aparte anotado suelto (los de un movimiento se anulan revirtiéndolo).
export async function anularAparte(idTexto, usuarioId, { motivo = null } = {}) {
  const id = parseId(idTexto);
  const a = id && (await prisma.aparte.findUnique({ where: { id }, include: { lote: { select: { nombre: true, campoId: true } } } }));
  if (!a) throw notFound('Aparte no encontrado');
  if (a.anuladoEn) throw badRequest('Ese aparte ya está anulado');
  if (a.movimientoId != null) throw badRequest('Ese aparte se anotó en un movimiento: se anula revirtiendo el movimiento');
  await prisma.aparte.update({ where: { id }, data: { anuladoEn: new Date(), anuladoPorId: usuarioId, motivoAnulacion: motivo } });
  return { auditoria: { loteId: a.loteId, lote: a.lote.nombre, tamano: a.tamano, fecha: iso(a.fecha), motivo } };
}

// El lote de un aparte (para el alcance de la ruta de anular).
export async function loteDeAparte(idTexto) {
  const id = parseId(idTexto);
  const a = id && (await prisma.aparte.findUnique({ where: { id }, select: { lote: { select: { campoId: true } } } }));
  return a?.lote ?? null;
}
