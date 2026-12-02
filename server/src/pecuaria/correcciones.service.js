// Corregir sin revertir (regla d de la fase 4 de las mejoras de diseño,
// 02/12/2026; docs/superpowers/specs/2026-12-02-revertir-hoy-y-despues.md).
//
// Un error chico (el peso de una pesada o de un movimiento, el conteo de un
// recuento) no obliga a revertir todo: se anota una corrección con fecha de
// hoy que dice qué corrige (G3: el pasado no se reescribe). Lo original se
// sigue viendo, tachado, con la corrección al lado. Pide el permiso ANULAR.
import { prisma } from '../db.js';
import { badRequest, conflict, notFound, parseId } from '../errors.js';
import { fechaISO } from './importaciones.service.js';
import { guardarEventoEnOperaciones, listarEventos, planificar } from './eventos.service.js';
import { tipoPorClave } from './tipos.repository.js';

const fechaUY = (iso) => (iso ? iso.split('-').reverse().join('/') : '');
const OPCIONES = { timeout: 60_000, maxWait: 10_000 };

// Una pesada del lote después de `despues` (un registro o un momento): si la
// hay, el peso de hoy ya no es el que se quiere corregir.
async function pesadaPosterior(tx, loteId, { idMayorQue, creadoDespuesDe }) {
  return tx.eventoRegistro.findFirst({
    where: {
      loteId,
      anulado: false,
      tipo: { clave: 'PESADA' },
      ...(idMayorQue != null && { id: { gt: idMayorQue } }),
      ...(creadoDespuesDe && { creadoEn: { gt: creadoDespuesDe } }),
    },
    orderBy: { id: 'desc' },
    select: { id: true, fecha: true },
  });
}

async function guardar(tx, body, usuarioId, extraDatos = null) {
  const plan = await planificar(tx, body);
  if (extraDatos) for (const r of plan.registros) Object.assign(r.datos, extraDatos);
  const { grupoId } = await guardarEventoEnOperaciones(tx, plan, usuarioId);
  return { plan, grupoId };
}

// Corrige una pesada (el peso) o un recuento (el conteo).
//   body: { motivo, pesoPromedioKg } | { motivo, contadas }
export async function corregirRegistro(id, body, usuarioId) {
  const rid = parseId(id);
  if (!rid) throw notFound('Evento no encontrado');
  const r = await prisma.$transaction(async (tx) => {
    const original = await tx.eventoRegistro.findUnique({
      where: { id: rid },
      include: { tipo: true, lote: { select: { id: true, nombre: true, activo: true } }, correcciones: { where: { anulado: false }, select: { id: true } } },
    });
    if (!original) throw notFound('Evento no encontrado');
    if (original.anulado) throw conflict('Este evento está anulado: no hay nada para corregir');
    if (original.procesoId != null) throw badRequest('Es parte de un proceso: se corrige desde el proceso');
    if (original.correcciones.length) throw conflict(`Este evento ya se corrigió: corregí la corrección (#${original.correcciones[0].id})`);
    const clave = original.tipo.clave;
    if (clave !== 'PESADA' && clave !== 'RECUENTO') throw badRequest('Solo se corrige el peso de una pesada o el conteo de un recuento');
    if (!original.lote?.activo) throw conflict(`El lote ${original.lote?.nombre ?? ''} ya no tiene animales: no se puede corregir`);
    const comun = { tipoId: original.tipoId, corrigeAId: original.id, nota: body.motivo };
    const fecha = fechaUY(fechaISO(original.fecha));

    if (clave === 'PESADA') {
      if (body.pesoPromedioKg == null) throw badRequest('Escribí el peso nuevo');
      const despues = await pesadaPosterior(tx, original.loteId, { idMayorQue: original.id });
      if (despues) throw conflict(`Después hubo otra pesada de este lote (${fechaUY(fechaISO(despues.fecha))}): corregí esa`);
      if (Number(body.pesoPromedioKg) === Number(original.datos?.pesoPromedioKg)) throw badRequest('Es el mismo peso');
      const hecho = await guardar(tx, { ...comun, lineas: [{ loteId: original.loteId, pesoPromedioKg: body.pesoPromedioKg }] }, usuarioId);
      return { ...hecho, original, antes: `${original.datos?.pesoPromedioKg} kg`, despues: `${body.pesoPromedioKg} kg`, que: `la pesada del ${fecha}` };
    }

    // Un recuento: la diferencia entre el conteo de antes y el nuevo se suma a
    // las cabezas de hoy (el lote pudo cambiar después).
    if (body.contadas == null) throw badRequest('Escribí cuántas se contaron');
    const contadasAntes = Number(original.datos?.contadas ?? original.cabezas);
    const diferencia = body.contadas - contadasAntes;
    if (diferencia === 0) throw badRequest('Es el mismo conteo');
    const hoy = await planificar(tx, { tipoId: original.tipoId, lineas: [{ loteId: original.loteId }] });
    const cabezasHoy = hoy.registros[0].antes.cabezas;
    const nuevas = cabezasHoy + diferencia;
    if (nuevas < 0) throw badRequest(`El lote ${original.lote.nombre} tiene hoy ${cabezasHoy} cabezas: no se le pueden sacar ${-diferencia}`);
    const motivo = `Corrige el recuento del ${fecha}: ${body.motivo}`.slice(0, 120);
    const hecho = await guardar(tx, { ...comun, lineas: [{ loteId: original.loteId, contadas: nuevas, motivo }] }, usuarioId);
    return { ...hecho, original, antes: `${contadasAntes} contadas`, despues: `${body.contadas} contadas`, que: `el recuento del ${fecha}` };
  }, OPCIONES);
  const eventos = await listarEventos(undefined, { grupoId: r.grupoId });
  return {
    eventos,
    auditoria: {
      corrige: { que: 'registro', id: r.original.id, fecha: fechaISO(r.original.fecha) },
      tipo: r.original.tipo.nombre,
      lote: r.original.lote.nombre,
      antes: r.antes,
      despues: r.despues,
      motivo: body.motivo,
      grupoId: r.grupoId,
      registroId: eventos[0]?.id ?? null,
    },
  };
}

// Corrige el peso con que llegaron los animales en un movimiento: una pesada
// del lote que llegó, con fecha de hoy, que dice qué movimiento corrige.
export async function corregirPesoMovimiento(id, { motivo, pesoPromedioKg }, usuarioId) {
  const mid = parseId(id);
  if (!mid) throw notFound('Movimiento no encontrado');
  const r = await prisma.$transaction(async (tx) => {
    const m = await tx.movimiento.findUnique({
      where: { id: mid },
      include: { revertidoPor: { select: { id: true } }, loteDestino: { select: { id: true, nombre: true, activo: true } } },
    });
    if (!m) throw notFound('Movimiento no encontrado');
    if (m.modo === 'REVERSION' || m.revertidoPor) throw conflict('Este movimiento está revertido: no hay nada para corregir');
    if (m.procesoId != null) throw badRequest('Es parte de un proceso: se corrige desde el proceso');
    if (!m.loteDestino) throw badRequest('Este movimiento no llevó animales a un potrero: no tiene un peso para corregir');
    if (!m.loteDestino.activo) throw conflict(`El lote ${m.loteDestino.nombre} ya no tiene animales: no se puede corregir`);
    const despues = await pesadaPosterior(tx, m.loteDestinoId, { creadoDespuesDe: m.creadoEn });
    if (despues) throw conflict(`Después hubo una pesada de este lote (${fechaUY(fechaISO(despues.fecha))}): corregí esa`);
    if (m.pesoPromedioKg != null && Number(m.pesoPromedioKg) === Number(pesoPromedioKg)) throw badRequest('Es el mismo peso');
    const pesada = await tipoPorClave(tx, 'PESADA');
    const hecho = await guardar(tx, { tipoId: pesada.id, nota: motivo, lineas: [{ loteId: m.loteDestinoId, pesoPromedioKg }] }, usuarioId, {
      corrigeMovimientoId: m.id,
      pesoMovimientoKg: m.pesoPromedioKg == null ? null : Number(m.pesoPromedioKg),
    });
    return { ...hecho, m };
  }, OPCIONES);
  const eventos = await listarEventos(undefined, { grupoId: r.grupoId });
  return {
    eventos,
    auditoria: {
      corrige: { que: 'movimiento', id: r.m.id, fecha: fechaISO(r.m.fecha) },
      tipo: 'Peso del movimiento',
      lote: r.m.loteDestino.nombre,
      antes: r.m.pesoPromedioKg == null ? null : `${Number(r.m.pesoPromedioKg)} kg`,
      despues: `${pesoPromedioKg} kg`,
      motivo,
      grupoId: r.grupoId,
      registroId: eventos[0]?.id ?? null,
    },
  };
}
