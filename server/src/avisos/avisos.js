// Avisos al superadmin (11/12/2026, docs/superpowers/prompts/2026-12-11-cambios-sabado.md §8).
// Cada vez que alguien anula o revierte algo, le llega un aviso dentro de la
// app con qué fue, quién, cuándo y el motivo, y un botón "Visto". Se arma
// desde la auditoría (registrar() en audit/audit.js), así ninguna anulación
// queda afuera. Nada se borra: "Visto" solo lo saca de los nuevos.
// avisosEntre(desde, hasta) queda para el resumen semanal (todavía no existe).
import { prisma } from '../db.js';
import { notFound } from '../errors.js';

// Las acciones de la auditoría que son una anulación o una reversión.
export const ACCIONES_CON_AVISO = new Set([
  'MOVIMIENTO_REVERTIDO',
  'EVENTO_REVERTIDO',
  'OPERACION_REVERTIDA',
  'OPERACION_PASO_ANULADO',
  'EVENTO_ANULADO',
  'PROCESO_ANULADO',
  'PASTO_ANULADO',
  'LLUVIA_ANULADA',
  'APARTE_ANULADO',
]);

const cab = (n) => `${n} ${n === 1 ? 'cabeza' : 'cabezas'}`;
const lotes = (lista = []) =>
  lista
    .map((l) => [l.lote && `lote ${l.lote}`, l.potrero && `en ${l.potrero}`, l.cabezas != null && `(${cab(l.cabezas)})`].filter(Boolean).join(' '))
    .filter(Boolean)
    .join(', ');
const nombreDe = (lado) => (typeof lado === 'string' ? lado : (lado?.potrero ?? lado?.nombre ?? null));

// Qué fue, en una oración (con lo que trae el detalle de la auditoría).
export function textoAviso(accion, entidad, d = {}) {
  const det = d ?? {};
  const fecha = det.fecha ?? det.fechaOriginal;
  const del = fecha ? ` del ${String(fecha).split('-').reverse().join('/')}` : '';
  switch (accion) {
    case 'MOVIMIENTO_REVERTIDO': {
      const de = nombreDe(det.origen);
      const a = nombreDe(det.destino);
      const tramo = de || a ? ` de ${de ?? '—'} a ${a ?? '—'}` : '';
      return `Se revirtió un movimiento${del}${det.cabezas != null ? `: ${cab(det.cabezas)}` : ''}${tramo}`;
    }
    case 'EVENTO_REVERTIDO':
      return `Se revirtió ${det.tipoOriginal ? `un movimiento (${String(det.tipoOriginal).toLowerCase().replaceAll('_', ' ')})` : 'un movimiento'}${del}`;
    case 'OPERACION_REVERTIDA':
      return `Se revirtió la operación #${det.operacionId ?? det.id ?? ''}${det.titulo ? ` · ${det.titulo}` : ''}`.trim();
    case 'OPERACION_PASO_ANULADO':
      return `Se anuló el paso ${det.paso ?? ''} de la operación #${det.operacionId ?? det.id ?? ''}`.replace(/\s+/g, ' ').trim();
    case 'EVENTO_ANULADO':
      if (entidad === 'proceso') {
        return `Se anuló una carga del proceso ${det.proceso ?? ''}${det.etapa ? ` (${String(det.etapa).toLowerCase().replaceAll('_', ' ')})` : ''}${del}`.replace(/\s+/g, ' ');
      }
      return `Se anuló ${det.tipo ? `${det.tipo}` : 'un evento'}${del}${det.lotes?.length ? `: ${lotes(det.lotes)}` : ''}`;
    case 'PROCESO_ANULADO':
      return `Se anuló el proceso ${det.nombre ?? ''}`.trim();
    case 'PASTO_ANULADO':
      return `Se anuló el pasto${det.altura ? ` ${String(det.altura).toLowerCase()}` : ''}${det.potrero ? ` de ${det.potrero}` : ''}${del}`;
    case 'LLUVIA_ANULADA': {
      const ps = det.potreros ?? [];
      const f = ps[0]?.fecha ? ` del ${ps[0].fecha.split('-').reverse().join('/')}` : '';
      return ps.length > 1 ? `Se anuló la lluvia${f} en ${ps.length} potreros` : `Se anuló la lluvia${f}${ps[0] ? ` de ${ps[0].potrero} (${ps[0].mm} mm)` : ''}`;
    }
    case 'APARTE_ANULADO':
      return `Se anuló el aparte${det.tamano ? ` (${String(det.tamano).toLowerCase()})` : ''}${det.lote ? ` del lote ${det.lote}` : ''}${del}`;
    default:
      return `Se anuló o revirtió algo (${accion})`;
  }
}

// Lo llama registrar() después de guardar la fila de la auditoría. Si falla,
// no se cae lo que ya se hizo: queda en la auditoría y en el log.
export async function avisarSiCorresponde(auditoria) {
  if (!ACCIONES_CON_AVISO.has(auditoria.accion)) return null;
  try {
    const motivo = typeof auditoria.detalle?.motivo === 'string' ? auditoria.detalle.motivo.slice(0, 255) : null;
    return await prisma.aviso.create({
      data: {
        accion: auditoria.accion,
        que: textoAviso(auditoria.accion, auditoria.entidad, auditoria.detalle).slice(0, 500),
        motivo,
        usuarioId: auditoria.usuarioId ?? null,
        auditoriaId: auditoria.id,
        entidad: auditoria.entidad,
        entidadId: auditoria.entidadId,
      },
    });
  } catch (error) {
    console.error('No se pudo crear el aviso de la anulación', error);
    return null;
  }
}

const incluir = { usuario: { select: { nombre: true } }, vistoPor: { select: { nombre: true } } };
const aAviso = (a) => ({
  id: a.id,
  accion: a.accion,
  que: a.que,
  motivo: a.motivo,
  quien: a.usuario?.nombre ?? null,
  cuando: a.creadoEn,
  entidad: a.entidad,
  entidadId: a.entidadId,
  visto: Boolean(a.vistoEn),
  vistoEn: a.vistoEn,
  vistoPor: a.vistoPor?.nombre ?? null,
});

// Los nuevos (sin ver), o los vistos de los últimos 90 días.
export async function listarAvisos({ ver = 'nuevos' } = {}) {
  const vistos = ver === 'vistos';
  const desde = new Date(Date.now() - 90 * 24 * 3600 * 1000);
  const rows = await prisma.aviso.findMany({
    where: vistos ? { vistoEn: { not: null }, creadoEn: { gte: desde } } : { vistoEn: null },
    orderBy: [{ creadoEn: 'desc' }, { id: 'desc' }],
    take: 200,
    include: incluir,
  });
  return rows.map(aAviso);
}

export const contarNuevos = () => prisma.aviso.count({ where: { vistoEn: null } });

export async function marcarVisto(idTexto, usuarioId) {
  const id = Number(idTexto);
  const a = Number.isInteger(id) && id > 0 && (await prisma.aviso.findUnique({ where: { id } }));
  if (!a) throw notFound('Aviso no encontrado');
  if (a.vistoEn) return aAviso(await prisma.aviso.findUnique({ where: { id }, include: incluir }));
  return aAviso(await prisma.aviso.update({ where: { id }, data: { vistoEn: new Date(), vistoPorId: usuarioId }, include: incluir }));
}

// Para el resumen semanal (todavía no existe): todos los de un período, vistos o no.
export async function avisosEntre(desde, hasta) {
  const rows = await prisma.aviso.findMany({
    where: { creadoEn: { gte: desde, lt: hasta } },
    orderBy: [{ creadoEn: 'asc' }, { id: 'asc' }],
    include: incluir,
  });
  return rows.map(aAviso);
}
