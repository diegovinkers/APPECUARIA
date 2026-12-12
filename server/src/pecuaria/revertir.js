// Revertir (fase 4 de las mejoras de diseño, 02/12/2026; diseño
// docs/superpowers/specs/2026-12-02-revertir-hoy-y-despues.md).
//
// Regla b: solo se revierte lo último que les pasó a esos animales. Cuando no
// se puede, el error dice qué operación vino después (la que hay que revertir
// antes), con su fecha, para que la pantalla lleve a ella.
import { HttpError } from '../errors.js';
import { fechaISO } from './importaciones.service.js';

const fechaUY = (iso) => (iso ? iso.split('-').reverse().join('/') : '');

// La operación que dejó una foto del stock: la de su movimiento o la de su
// evento. null si la foto no es de una operación (una corrección del stock,
// la planilla, la anulación de un evento).
export async function operacionDeVersion(db, versionId) {
  if (!versionId) return null;
  const mov = await db.movimiento.findFirst({
    where: { OR: [{ versionOrigenId: versionId }, { versionDestinoId: versionId }] },
    select: { eventoId: true },
    orderBy: { id: 'desc' },
  });
  if (mov?.eventoId) return mov.eventoId;
  const reg = await db.eventoRegistro.findFirst({
    where: { versionId },
    select: { eventoId: true },
    orderBy: { id: 'desc' },
  });
  return reg?.eventoId ?? null;
}

// El error de "hubo cambios después". Si se sabe qué operación fue (y no es
// una reversión), dice cuál revertir primero y la manda en `primero`.
//   donde: "P 9" o "el lote 26-14" (para el texto si no se sabe cuál fue).
export async function errorPosterior(db, operacionId, donde, { verbo = 'revertir' } = {}) {
  const op = operacionId
    ? await db.eventoMovimiento.findUnique({ where: { id: operacionId }, select: { id: true, tipo: true, titulo: true, fecha: true, proceso: { select: { id: true, nombre: true } } } })
    : null;
  if (!op || op.tipo === 'REVERSION') {
    return new HttpError(409, `Después hubo otros cambios en ${donde}: no se puede ${verbo}. Corregilo con un movimiento nuevo.`, 'HAY_CAMBIOS_DESPUES');
  }
  const fecha = fechaISO(op.fecha);
  const texto =
    op.tipo === 'PROCESO'
      ? `Después, la carga del proceso "${op.proceso?.nombre ?? ''}" del ${fechaUY(fecha)} cambió estos animales: anulala primero, desde el proceso.`
      : `Primero hay que revertir ${op.titulo ? `"${op.titulo}"` : 'lo que se hizo'}${op.tipo === 'MANGA' && op.titulo !== 'En la Manga' ? ' en la Manga' : ''} del ${fechaUY(fecha)}, que cambió estos animales después.`;
  return new HttpError(409, texto, 'HAY_UNA_POSTERIOR', {
    primero: { id: op.id, tipo: op.tipo, titulo: op.titulo, fecha, proceso: op.proceso ?? null },
  });
}

// La última foto de un potrero.
export const ultimaVersion = (db, potreroId) =>
  db.versionStock.findFirst({ where: { potreroId }, orderBy: [{ fecha: 'desc' }, { id: 'desc' }], select: { id: true } });
