// Operaciones (docs/superpowers/specs/2026-11-30-operaciones-design.md §5.2 y §6):
// la operación es un EventoMovimiento. Todo lo que se registra pasa por
// enOperacion: elige (o abre) la operación, numera el paso, corre el registro
// y deja la operación abierta mientras tenga animales en una Manga.
import { prisma } from '../db.js';
import { categoriasDeRaza } from './razas.js';
import { HttpError, badRequest, conflict, notFound, parseId } from '../errors.js';
import { aFecha, fechaISO, hoyISO } from './importaciones.service.js';
import { fotoActual } from './lotes.js';
import { esManga } from './manga.js';
import { stockManga } from './manga.service.js';
import { aItems, aplicar, auditoriaPaso, datosOperacion, deshacer, incluir } from './movimientos.service.js';
import { EN_LA_MANGA, estanciasDe, tituloDe } from './operaciones.js';
import { aplicarEntradaSalida } from './entradas-salidas.service.js';
import { anularVarios, guardarEvento, incluirAnular, planificar as planificarEvento } from './eventos.service.js';
import { tipoPorClave } from './tipos.repository.js';
import { errorPosterior, operacionDeVersion } from './revertir.js';

export async function abrirOperacion(
  tx,
  { tipo, campoId, fecha, usuarioId, porManga = false, estado = 'CERRADA', titulo = null, nota = null, motivo = null, campoDestinoId = null, camposDestino = null },
) {
  return tx.eventoMovimiento.create({
    data: {
      tipo,
      campoId,
      fecha,
      usuarioId,
      porManga,
      estado,
      titulo,
      nota,
      motivo,
      campoDestinoId,
      camposDestino: camposDestino ?? (campoDestinoId != null ? [campoDestinoId] : []),
      ...(estado === 'CERRADA' && { cerradaEn: new Date(), cerradaPorId: usuarioId }),
    },
  });
}

// La operación abierta, bloqueada hasta el final de la transacción (dos
// cargas a la vez no numeran el mismo paso ni la cierran dos veces).
export async function bloquearOperacion(tx, id) {
  await tx.$queryRaw`SELECT id FROM evento_movimiento WHERE id = ${id} FOR UPDATE`;
  const op = await tx.eventoMovimiento.findUnique({ where: { id } });
  if (!op) throw notFound('No se encontró ese trabajo en la Manga');
  if (op.estado !== 'ABIERTA') throw conflict('Ese trabajo en la Manga ya terminó');
  return op;
}

// El número del paso siguiente: el más alto de los vigentes (sin lo
// revertido ni lo anulado) más uno.
export async function siguientePaso(tx, operacionId) {
  const [m, r] = await Promise.all([
    tx.movimiento.aggregate({ where: { eventoId: operacionId, modo: { not: 'REVERSION' }, revertidoPor: null }, _max: { paso: true } }),
    tx.eventoRegistro.aggregate({ where: { eventoId: operacionId, anulado: false }, _max: { paso: true } }),
  ]);
  return Math.max(m._max.paso ?? 0, r._max.paso ?? 0) + 1;
}

// Los lotes de la operación que hoy tienen cabezas en una Manga.
export async function lotesEnManga(tx, operacionId) {
  const lotes = await tx.lote.findMany({
    where: { operacionId, activo: true, potrero: { tipo: 'MANGA' } },
    select: { id: true, potreroId: true },
  });
  const fotos = new Map();
  const res = [];
  for (const l of lotes) {
    if (!fotos.has(l.potreroId)) fotos.set(l.potreroId, await fotoActual(tx, l.potreroId));
    const linea = fotos.get(l.potreroId).lineas.find((x) => x.loteId === l.id);
    if (linea?.cabezas > 0) res.push({ loteId: l.id, potreroId: l.potreroId, cabezas: linea.cabezas });
  }
  return res;
}

// Abierta si pasó por la Manga y le quedan animales ahí; si no, cerrada.
export async function actualizarEstado(tx, operacionId, usuarioId) {
  const op = await tx.eventoMovimiento.findUnique({ where: { id: operacionId }, select: { estado: true, porManga: true } });
  const abierta = op.porManga && (await lotesEnManga(tx, operacionId)).length > 0;
  const despues = abierta ? 'ABIERTA' : 'CERRADA';
  if (despues !== op.estado) {
    await tx.eventoMovimiento.update({
      where: { id: operacionId },
      data: abierta ? { estado: 'ABIERTA', cerradaEn: null, cerradaPorId: null } : { estado: 'CERRADA', cerradaEn: new Date(), cerradaPorId: usuarioId },
    });
  }
  return { antes: op.estado, despues };
}

// Corre `fn({ operacion, paso })` dentro de la operación que corresponde:
//   1. la que se pidió (operacionId), abierta;
//   2. la del lote que está en la Manga (loteEnManga.operacionId);
//   3. una nueva por la Manga (porManga), abierta;
//   4. una nueva cerrada (tipoNuevo, por defecto SIMPLE).
// `fn` devuelve lo suyo más `paso: { clase, nombre }` (para el título).
export async function enOperacion(
  tx,
  { campoId, fecha, usuarioId, operacionId = null, porManga = false, tipoNuevo = 'SIMPLE', loteEnManga = null, campoDestinoId = null, nota = null },
  fn,
) {
  if (operacionId && loteEnManga?.operacionId && loteEnManga.operacionId !== operacionId) {
    throw badRequest('Ese lote está en la Manga por otro trabajo');
  }
  let operacion;
  let abrio = false;
  const deLote = loteEnManga?.operacionId ?? null;
  if (operacionId || deLote) {
    operacion = await bloquearOperacion(tx, operacionId ?? deLote);
    if (!estanciasDe(operacion).includes(campoId)) {
      throw badRequest('Ese trabajo en la Manga es de otra estancia');
    }
  } else if (porManga) {
    operacion = await abrirOperacion(tx, { tipo: 'MANGA', campoId, fecha, usuarioId, porManga: true, estado: 'ABIERTA', titulo: EN_LA_MANGA, nota, campoDestinoId });
    abrio = true;
  } else {
    operacion = await abrirOperacion(tx, { tipo: tipoNuevo, campoId, fecha, usuarioId, nota, campoDestinoId });
  }

  const paso = await siguientePaso(tx, operacion.id);
  const r = await fn({ operacion, paso });

  const tieneTitulo = operacion.titulo && operacion.titulo !== EN_LA_MANGA;
  const titulo = tieneTitulo ? operacion.titulo : tituloDe({ pasos: [r?.paso] });
  if (titulo !== operacion.titulo) await tx.eventoMovimiento.update({ where: { id: operacion.id }, data: { titulo } });
  const estado = await actualizarEstado(tx, operacion.id, usuarioId);

  return {
    ...r,
    operacion: {
      id: operacion.id,
      tipo: operacion.tipo,
      titulo,
      estado: estado.despues,
      porManga: operacion.porManga,
      abrio,
      cerro: estado.antes === 'ABIERTA' && estado.despues === 'CERRADA',
    },
  };
}

// --- Pasos desde la Manga ---

// El lote tiene que estar hoy en la Manga, en esta operación.
async function loteDeLaManga(tx, loteId, operacionId) {
  const lote = await tx.lote.findUnique({ where: { id: loteId }, select: { activo: true, operacionId: true, potreroId: true, potrero: { select: { tipo: true } } } });
  if (!lote || !lote.activo || !esManga(lote.potrero) || lote.operacionId !== operacionId) throw badRequest('Ese lote ya no está en la Manga');
  const linea = (await fotoActual(tx, lote.potreroId)).lineas.find((l) => l.loteId === loteId);
  return { ...lote, cabezas: linea?.cabezas ?? 0 };
}

// Sacar de la Manga en un paso (diseño §6.2): una o varias partes a potreros
// de la estancia, todas con el mismo número de paso. Sin modo: con todas las
// cabezas del lote, el lote entero; con una parte, "sigue siendo el mismo lote".
export async function sacarDeLaManga(id, body, usuarioId) {
  const operacionId = parseId(id);
  if (!operacionId) throw notFound('No se encontró ese trabajo en la Manga');
  const r = await prisma.$transaction(
    async (tx) => {
      const op = await tx.eventoMovimiento.findUnique({ where: { id: operacionId }, select: { campoId: true } });
      if (!op) throw notFound('No se encontró ese trabajo en la Manga');
      const fecha = aFecha(body.fecha ?? hoyISO());
      return enOperacion(tx, { campoId: op.campoId, fecha, usuarioId, operacionId }, async ({ operacion, paso }) => {
        const planes = [];
        for (const [i, parte] of body.partes.entries()) {
          try {
            const lote = await loteDeLaManga(tx, parte.loteId, operacion.id);
            const todas = parte.cabezas >= lote.cabezas;
            const { loteId, ...resto } = parte;
            const cuerpo = {
              ...resto,
              loteOrigenId: loteId,
              modo: parte.modo ?? (todas ? 'ENTERO' : 'NUEVO'),
              ...(!parte.modo && !todas && { mismoLote: true }),
              fecha: body.fecha,
              nota: body.nota,
            };
            planes.push(await aplicar(tx, cuerpo, usuarioId, { eventoId: operacion.id, paso, porManga: true }));
          } catch (error) {
            if (error instanceof HttpError) error.message = `Parte ${i + 1}: ${error.message}`;
            throw error;
          }
        }
        return { planes, numero: paso, paso: { clase: 'DE_MANGA', nombre: 'De la Manga' } };
      });
    },
    { timeout: 60_000, maxWait: 10_000 },
  );
  const ids = r.planes.map((p) => p.movimiento.id);
  return {
    operacion: datosOperacion(r.operacion),
    movimientos: await aItems(prisma, await prisma.movimiento.findMany({ where: { id: { in: ids } }, include: incluir, orderBy: { id: 'asc' } })),
    auditorias: r.planes.map((p) => ({ id: p.movimiento.id, detalle: { ...auditoriaPaso(p), operacionId: r.operacion.id, paso: r.numero } })),
    operacionAuditoria: r.operacion,
  };
}

// --- Salidas rápidas (diseño §3.1) ---

// A dónde vuelve un lote de la Manga: el potrero del que vino, dentro de
// esta operación (si vino de un aparte en la Manga, el de su lote de origen).
// null si llegó de afuera (una compra, otra estancia) o el potrero ya no está.
export async function volverA(tx, operacionId, loteId) {
  let id = loteId;
  for (let i = 0; i < 10; i++) {
    const m = await tx.movimiento.findFirst({
      where: { eventoId: operacionId, loteDestinoId: id, potreroDestino: { tipo: 'MANGA' }, modo: { not: 'REVERSION' }, revertidoPor: null },
      orderBy: { id: 'desc' },
      select: { loteOrigenId: true, potreroDestino: { select: { campoId: true } }, potreroOrigen: { select: { id: true, nombre: true, tipo: true, campoId: true, activo: true } } },
    });
    const origen = m?.potreroOrigen;
    if (!origen) return null;
    if (esManga(origen)) {
      id = m.loteOrigenId;
      continue;
    }
    return origen.campoId === m.potreroDestino.campoId && origen.activo ? { potreroId: origen.id, nombre: origen.nombre } : null;
  }
  return null;
}

// "Volver a su potrero": el lote entero o un grupo del mismo lote. Si ahí
// quedó el grupo igual (misma categoría y estado), se junta con él solo
// (plan 2026-12-02-lotes-grupos: reglasDeGrupos en movimientos.service.js).
async function cuerpoVolver(tx, operacionId, lote, body) {
  const destino = await volverA(tx, operacionId, body.loteId);
  if (!destino) throw badRequest('Este lote no tiene a dónde volver: sacalo a un potrero, o usá "No está" o "Murió"');
  const base = { loteOrigenId: body.loteId, cabezas: body.cabezas, destinoPotreroId: destino.potreroId, fecha: body.fecha };
  return body.cabezas >= lote.cabezas ? { ...base, modo: 'ENTERO' } : { ...base, modo: 'NUEVO', mismoLote: true };
}

// Lo que queda en la Manga: volver a su potrero, "no está" (un recuento) o
// "murió" (una salida MUERTE). Las tres son pasos de la operación y no le
// cambian el título.
export async function salidaRapida(id, body, usuarioId) {
  const operacionId = parseId(id);
  if (!operacionId) throw notFound('No se encontró ese trabajo en la Manga');
  if (body.como === 'NO_ESTA' && !body.motivo?.trim()) throw badRequest('Escribí por qué no están');
  const r = await prisma.$transaction(
    async (tx) => {
      const op = await tx.eventoMovimiento.findUnique({ where: { id: operacionId }, select: { campoId: true } });
      if (!op) throw notFound('No se encontró ese trabajo en la Manga');
      const fecha = aFecha(body.fecha ?? hoyISO());
      return enOperacion(tx, { campoId: op.campoId, fecha, usuarioId, operacionId }, async ({ operacion, paso }) => {
        const lote = await loteDeLaManga(tx, body.loteId, operacion.id);
        const { raizId } = await tx.lote.findUnique({ where: { id: body.loteId }, select: { raizId: true } });
        if (body.cabezas > lote.cabezas) throw badRequest(`El lote solo tiene ${lote.cabezas} cabezas en la Manga`);
        const marca = { paso: { clase: 'DE_MANGA', nombre: 'De la Manga' }, numero: paso };
        if (body.como === 'VOLVER') {
          const cuerpo = await cuerpoVolver(tx, operacion.id, { ...lote, raizId }, body);
          const plan = await aplicar(tx, cuerpo, usuarioId, { eventoId: operacion.id, paso, porManga: true });
          return { ...marca, auditorias: [{ accion: 'MOVIMIENTO_REGISTRADO', entidad: 'movimiento', entidadId: plan.movimiento.id, detalle: auditoriaPaso(plan) }] };
        }
        if (body.como === 'NO_ESTA') {
          const recuento = await tipoPorClave(tx, 'RECUENTO');
          const motivo = body.motivo.trim();
          const plan = await planificarEvento(tx, { tipoId: recuento.id, fecha: body.fecha, lineas: [{ loteId: body.loteId, contadas: lote.cabezas - body.cabezas, motivo }] });
          const grupoId = await guardarEvento(tx, plan, usuarioId, () => ({ id: operacion.id, paso }));
          const detalle = { tipo: 'Recuento', loteId: body.loteId, noEstan: body.cabezas, motivo };
          return { ...marca, auditorias: [{ accion: 'EVENTO_REGISTRADO', entidad: 'evento_registro', entidadId: grupoId, detalle }] };
        }
        const muerte = await tipoPorClave(tx, 'MUERTE');
        const { ids } = await aplicarEntradaSalida(
          tx,
          { tipoId: muerte.id, loteId: body.loteId, cabezas: body.cabezas, causaId: body.causaId, fecha: body.fecha },
          usuarioId,
          { eventoId: operacion.id, paso, porManga: true },
        );
        const detalle = { tipo: 'Muerte', loteId: body.loteId, cabezas: body.cabezas, causaId: body.causaId };
        return { ...marca, auditorias: ids.map((mid) => ({ accion: 'MOVIMIENTO_REGISTRADO', entidad: 'movimiento', entidadId: mid, detalle })) };
      });
    },
    { timeout: 60_000, maxWait: 10_000 },
  );
  return {
    operacion: datosOperacion(r.operacion),
    auditorias: r.auditorias.map((a) => ({ ...a, detalle: { ...a.detalle, operacionId: r.operacion.id, paso: r.numero } })),
    operacionAuditoria: r.operacion,
  };
}

// --- Revertir la operación entera y anular el último paso (diseño §6.6) ---

// Los pasos vigentes (sin lo revertido ni lo anulado), del primero al último:
// [{ paso, movs, regs }].
export async function pasosVigentes(tx, operacionId) {
  const [movs, regs] = await Promise.all([
    tx.movimiento.findMany({
      where: { eventoId: operacionId, modo: { not: 'REVERSION' }, revertidoPor: null },
      include: { ...incluir, versionOrigen: true, versionDestino: true },
      orderBy: { id: 'asc' },
    }),
    tx.eventoRegistro.findMany({ where: { eventoId: operacionId, anulado: false }, include: incluirAnular, orderBy: { id: 'asc' } }),
  ]);
  const pasos = new Map();
  const de = (n) => {
    if (!pasos.has(n)) pasos.set(n, { paso: n, movs: [], regs: [] });
    return pasos.get(n);
  };
  for (const m of movs) de(m.paso ?? 0).movs.push(m);
  for (const r of regs) de(r.paso ?? 0).regs.push(r);
  return [...pasos.values()].sort((a, b) => a.paso - b.paso);
}

const ladosDe = (m) =>
  [
    [m.potreroOrigen, m.versionOrigenId, m.loteOrigenId],
    [m.potreroDestino, m.versionDestinoId, m.loteDestinoId],
  ].filter(([p]) => p != null);

// Se puede deshacer si después nada cambió: en un potrero común, su última
// versión es la que dejaron estos pasos; en la Manga, ningún lote de estos
// pasos tuvo después movimientos ni eventos que no sean de estos pasos.
//   ignorarRegistros: ids de eventos que se anulan junto con los pasos (los
//   anclas de la carga de un proceso por la Manga, que no cuelgan de la operación).
export async function controlarDeshacer(tx, pasos, { ignorarRegistros = [] } = {}) {
  const movs = pasos.flatMap((p) => p.movs);
  const regs = pasos.flatMap((p) => p.regs);
  const ultimaPorPotrero = new Map(); // potreroId → { versionId, nombre }
  const propias = new Map(); // potreroId → versiones que dejaron estos pasos
  const lotesManga = new Set();
  const marcar = (potrero, versionId) => {
    const ya = ultimaPorPotrero.get(potrero.id);
    if (!ya || versionId > ya.versionId) ultimaPorPotrero.set(potrero.id, { versionId, nombre: potrero.nombre });
    if (!propias.has(potrero.id)) propias.set(potrero.id, new Set());
    propias.get(potrero.id).add(versionId);
  };
  for (const m of movs) {
    for (const [potrero, versionId, loteId] of ladosDe(m)) {
      if (esManga(potrero)) lotesManga.add(loteId);
      else marcar(potrero, versionId);
    }
  }
  for (const r of regs) {
    if (esManga(r.potrero)) lotesManga.add(r.loteId);
    else if (r.versionId) marcar(r.potrero, r.versionId);
  }
  // Regla b (fase 4 del diseño): si no se puede, el error dice qué operación
  // vino después (la que hay que revertir primero).
  const posterior = async (versionId, nombre) => errorPosterior(tx, await operacionDeVersion(tx, versionId), nombre);
  for (const [potreroId, { versionId, nombre }] of ultimaPorPotrero) {
    const ultima = await tx.versionStock.findFirst({ where: { potreroId }, orderBy: [{ fecha: 'desc' }, { id: 'desc' }], select: { id: true } });
    if (ultima?.id !== versionId) throw await posterior(ultima?.id, nombre);
    // Una operación por la Manga dura días: entre sus pasos pudo entrar otra
    // cosa al potrero. Cada paso vuelve a la foto de antes de él, así que
    // deshacer el primero pisaría eso (revisión de la fase 6): no se deja.
    const suyas = [...propias.get(potreroId)];
    const ajena = await tx.versionStock.findFirst({ where: { potreroId, id: { gt: Math.min(...suyas), notIn: suyas } }, select: { id: true } });
    if (ajena) throw await posterior(ajena.id, nombre);
  }
  lotesManga.delete(null);
  if (!lotesManga.size) return;
  const desde = new Date(Math.min(...[...movs, ...regs].map((x) => x.creadoEn.getTime())));
  const lotes = [...lotesManga];
  const otroMov = await tx.movimiento.findFirst({
    orderBy: { id: 'desc' },
    where: {
      id: { notIn: movs.map((m) => m.id) },
      modo: { not: 'REVERSION' },
      revertidoPor: null,
      creadoEn: { gt: desde },
      OR: [{ loteOrigenId: { in: lotes } }, { loteDestinoId: { in: lotes } }],
    },
    select: { eventoId: true, loteOrigen: { select: { nombre: true } } },
  });
  const otroReg = otroMov
    ? null
    : await tx.eventoRegistro.findFirst({
        where: { id: { notIn: [...regs.map((r) => r.id), ...ignorarRegistros] }, anulado: false, creadoEn: { gt: desde }, loteId: { in: lotes } },
        orderBy: { id: 'desc' },
        select: { eventoId: true, lote: { select: { nombre: true } } },
      });
  const lote = otroMov?.loteOrigen?.nombre ?? otroReg?.lote?.nombre;
  if (otroMov || otroReg) throw await errorPosterior(tx, (otroMov ?? otroReg).eventoId, `el lote ${lote ?? ''}`);
}

// Deshace los pasos del último al primero: los movimientos (en una
// reversión) y los eventos (anulados). Devuelve los movimientos de la reversión.
//   motivo: por qué (queda en los eventos anulados; el de la reversión, en la operación).
export async function deshacerPasos(tx, pasos, usuarioId, reversionId, { motivo = null } = {}) {
  const hechos = [];
  let n = 1;
  for (const p of [...pasos].reverse()) {
    if (p.movs.length) {
      for (const m of [...p.movs].reverse()) hechos.push(await deshacer(tx, m, usuarioId, reversionId, n));
      n++;
    }
    if (p.regs.length) await anularVarios(tx, p.regs, usuarioId, { motivo });
  }
  return hechos;
}

const PROCESO = (op) => badRequest(`Estos movimientos son parte del proceso "${op.proceso?.nombre ?? ''}": anulalos desde el proceso`);

// Una carga de proceso por la Manga (fase 5) es un paso de una operación MANGA:
// la llegada a la Manga y la carga llevan el proceso en sus movimientos. Esos
// pasos se anulan desde el proceso (así también vuelven los roles), nunca desde
// la operación.
const pasoDeProceso = (pasos) => pasos.find((p) => p.movs.some((m) => m.procesoId != null));
function exigirSinProceso(op, pasos, entera) {
  const p = pasoDeProceso(pasos);
  if (!p) return;
  const nombre = op.proceso?.nombre ?? '';
  throw conflict(
    entera
      ? `Acá está la carga del proceso "${nombre}" (paso ${p.paso}): anulá primero los pasos de después y la carga, desde el proceso`
      : `El paso ${p.paso} es la carga del proceso "${nombre}": anulala desde el proceso`,
  );
}

async function operacionParaDeshacer(tx, id) {
  const op = id && (await tx.eventoMovimiento.findUnique({ where: { id }, include: { revertidoPor: { select: { id: true } }, proceso: { select: { nombre: true } } } }));
  if (!op) throw notFound('No se encontró ese trabajo en la Manga');
  if (op.tipo === 'PROCESO') throw PROCESO(op);
  if (op.tipo === 'REVERSION') throw badRequest('No se puede revertir una reversión: hacé un movimiento nuevo');
  if (op.revertidoPor) throw conflict('Ya se revirtió');
  await tx.$queryRaw`SELECT id FROM evento_movimiento WHERE id = ${op.id} FOR UPDATE`;
  return op;
}

// Revierte la operación entera dentro de una transacción ya abierta.
//   motivo: por qué (obligatorio desde la pantalla; queda en la reversión).
export async function revertirOperacionEn(tx, id, usuarioId, { motivo = null } = {}) {
  const op = await operacionParaDeshacer(tx, id);
  const pasos = await pasosVigentes(tx, op.id);
  if (!pasos.length) throw conflict('Ya no quedan pasos para deshacer');
  exigirSinProceso(op, pasos, true);
  await controlarDeshacer(tx, pasos);
  const reversion = await abrirOperacion(tx, { tipo: 'REVERSION', campoId: op.campoId, fecha: aFecha(hoyISO()), usuarioId, titulo: 'Reversión', motivo, campoDestinoId: op.campoDestinoId, camposDestino: op.camposDestino });
  await tx.eventoMovimiento.update({ where: { id: reversion.id }, data: { revierteAId: op.id } });
  const movimientos = await deshacerPasos(tx, pasos, usuarioId, reversion.id, { motivo });
  const estado = await actualizarEstado(tx, op.id, usuarioId);
  return { op, reversion, movimientos, pasos: pasos.length, estado: estado.despues };
}

export async function revertirOperacion(id, usuarioId, { motivo = null } = {}) {
  const r = await prisma.$transaction((tx) => revertirOperacionEn(tx, parseId(id), usuarioId, { motivo }), { timeout: 60_000, maxWait: 10_000 });
  return {
    operacion: datosOperacion({ ...r.op, estado: r.estado }),
    reversion: { id: r.reversion.id },
    movimientos: await aItems(prisma, r.movimientos),
    auditoria: { operacionId: r.op.id, titulo: r.op.titulo, pasos: r.pasos },
  };
}

// Anula solo el último paso. En una operación abierta, o en una cerrada por la
// Manga (la cerró ese paso): si la Manga vuelve a tener animales, se reabre.
//   paso: si viene, tiene que ser el último que queda; si no, alguien (o un
//   doble toque) ya lo anuló y no se anula el anterior por error.
export async function anularUltimoPaso(id, usuarioId, { paso = null, motivo = null } = {}) {
  const r = await prisma.$transaction(
    async (tx) => {
      const op = await operacionParaDeshacer(tx, parseId(id));
      if (!op.porManga) throw badRequest(op.tipo === 'SIMPLE' ? 'Es de un solo paso: se revierte entero' : 'Se revierte todo junto');
      const pasos = await pasosVigentes(tx, op.id);
      if (!pasos.length) throw conflict('No quedan pasos para anular');
      const ultimo = pasos.at(-1);
      if (paso != null && paso !== ultimo.paso) throw conflict(`El paso ${paso} ya no es el último (¿ya se anuló?): actualizá la ficha`);
      exigirSinProceso(op, [ultimo], false);
      await controlarDeshacer(tx, [ultimo]);
      let reversionId = null;
      if (ultimo.movs.length) {
        const nota = `Anulación del paso ${ultimo.paso}${op.titulo ? ` de ${op.titulo}` : ''}`;
        const rev = await abrirOperacion(tx, { tipo: 'REVERSION', campoId: op.campoId, fecha: aFecha(hoyISO()), usuarioId, titulo: 'Anulación de un paso', nota, motivo, campoDestinoId: op.campoDestinoId, camposDestino: op.camposDestino });
        reversionId = rev.id;
      }
      const movimientos = await deshacerPasos(tx, [ultimo], usuarioId, reversionId, { motivo });
      const estado = await actualizarEstado(tx, op.id, usuarioId);
      return { op, paso: ultimo.paso, movimientos, estado };
    },
    { timeout: 60_000, maxWait: 10_000 },
  );
  const reabierta = r.estado.antes === 'CERRADA' && r.estado.despues === 'ABIERTA';
  return {
    operacion: datosOperacion({ ...r.op, estado: r.estado.despues }),
    movimientos: await aItems(prisma, r.movimientos),
    auditoria: { operacionId: r.op.id, titulo: r.op.titulo, paso: r.paso, reabierta },
  };
}

// --- Lista y ficha (diseño §6.10 y §7.2) ---

const POR_PAGINA = 50;
// Cerradas, solo las de varios pasos (decidido por Diego, 30/11): las
// derechas de un paso y las reversiones se ven en Historial.
// Al feedlot y Sacar a campo (07/12) también: son cosas distintas de mover.
const CERRADAS_QUE_SE_LISTAN = ['MANGA', 'ENTRE_CAMPOS', 'MULTIPLE', 'FEEDLOT'];

const incluirItem = {
  campo: { select: { id: true, sigla: true, nombre: true } },
  campoDestino: { select: { id: true, sigla: true, nombre: true } },
  usuario: { select: { nombre: true } },
};

// Cuántas cabezas tiene en la Manga y desde cuándo (el primer paso que llevó
// a la Manga los lotes que siguen ahí).
async function enLaManga(db, operacionId) {
  const lotes = await lotesEnManga(db, operacionId);
  if (!lotes.length) return { cabezasEnManga: 0, desde: null };
  const primero = await db.movimiento.findFirst({
    where: { eventoId: operacionId, potreroDestino: { tipo: 'MANGA' }, modo: { not: 'REVERSION' }, revertidoPor: null },
    orderBy: [{ fecha: 'asc' }, { id: 'asc' }],
    select: { fecha: true },
  });
  return { cabezasEnManga: lotes.reduce((s, l) => s + l.cabezas, 0), desde: primero ? fechaISO(primero.fecha) : null };
}

async function aItem(db, op) {
  return {
    id: op.id,
    tipo: op.tipo,
    titulo: op.titulo,
    estado: op.estado,
    porManga: op.porManga,
    fecha: fechaISO(op.fecha),
    campo: op.campo,
    campoDestino: op.campoDestino ?? null,
    // Todas las estancias de destino (si repartió a varias).
    camposDestino: op.camposDestino?.length
      ? await db.campo.findMany({ where: { id: { in: op.camposDestino } }, select: { id: true, sigla: true, nombre: true }, orderBy: { orden: 'asc' } })
      : [],
    pasos: (await siguientePaso(db, op.id)) - 1,
    ...(await enLaManga(db, op.id)),
    usuario: op.usuario?.nombre ?? null,
    procesoId: op.procesoId,
  };
}

// filtroCampos: el de alcance.js (con el grupo); se ve si es de una de esas
// estancias, de origen o de destino.
export async function listarOperaciones(filtroCampos, { campoId, estado, desde, hasta, pagina = 1, raza } = {}) {
  const y = [];
  // El filtro de raza (04/12): las operaciones con animales de esa raza (por la
  // categoría de sus movimientos o de sus eventos).
  if (raza) {
    const ids = await categoriasDeRaza(raza);
    y.push({
      OR: [
        { movimientos: { some: { OR: [{ categoriaOrigenId: { in: ids } }, { categoriaDestinoId: { in: ids } }] } } },
        { registros: { some: { categoriaId: { in: ids } } } },
      ],
    });
  }
  // Se ve desde la estancia de origen o desde cualquiera de las de destino.
  const ids = filtroCampos?.id?.in;
  if (filtroCampos) y.push({ OR: [{ campo: filtroCampos }, { campoDestino: filtroCampos }, ...(ids ? [{ camposDestino: { hasSome: ids } }] : [])] });
  if (campoId) y.push({ OR: [{ campoId }, { campoDestinoId: campoId }, { camposDestino: { has: campoId } }] });
  if (desde) y.push({ fecha: { gte: aFecha(desde) } });
  if (hasta) y.push({ fecha: { lte: aFecha(hasta) } });
  const abiertasWhere = { AND: [...y, { estado: 'ABIERTA' }] };
  const cerradasWhere = { AND: [...y, { estado: 'CERRADA', tipo: { in: CERRADAS_QUE_SE_LISTAN } }] };
  const [abiertas, total] = await Promise.all([
    estado === 'CERRADA' ? [] : prisma.eventoMovimiento.findMany({ where: abiertasWhere, include: incluirItem, orderBy: [{ fecha: 'asc' }, { id: 'asc' }] }),
    estado === 'ABIERTA' ? 0 : prisma.eventoMovimiento.count({ where: cerradasWhere }),
  ]);
  const cerradas =
    estado === 'ABIERTA'
      ? []
      : await prisma.eventoMovimiento.findMany({
          where: cerradasWhere,
          include: incluirItem,
          orderBy: [{ fecha: 'desc' }, { id: 'desc' }],
          skip: (pagina - 1) * POR_PAGINA,
          take: POR_PAGINA,
        });
  const items = async (ops) => {
    const res = [];
    for (const op of ops) res.push(await aItem(prisma, op));
    return res;
  };
  return { abiertas: await items(abiertas), cerradas: await items(cerradas), pagina, paginas: Math.max(1, Math.ceil(total / POR_PAGINA)), total };
}

// La clase de un movimiento (operaciones.js), para la ficha.
function claseDe(m) {
  if (m.tipo?.clave === 'ENTRE_CAMPOS') return 'VIAJE';
  if (m.tipo?.clave === 'ENTRADA_FEEDLOT') return 'AL_FEEDLOT';
  if (m.tipo?.clave === 'SALIDA_FEEDLOT') return 'DEL_FEEDLOT';
  if (m.modo === 'ENTRADA') return 'ENTRADA';
  if (m.modo === 'SALIDA') return 'SALIDA';
  const aManga = esManga(m.potreroDestino);
  const deManga = esManga(m.potreroOrigen);
  if (aManga && !deManga) return 'A_MANGA';
  if (deManga && !aManga) return 'DE_MANGA';
  return 'MOVIMIENTO';
}

// ¿Se puede deshacer? (sin tirar: la ficha solo lo muestra).
async function sePuede(pasos) {
  if (!pasos.length) return false;
  try {
    await prisma.$transaction((tx) => controlarDeshacer(tx, pasos), { timeout: 30_000, maxWait: 10_000 });
    return true;
  } catch (error) {
    if (error instanceof HttpError) return false;
    throw error;
  }
}

export async function fichaOperacion(id) {
  const operacionId = parseId(id);
  const op =
    operacionId &&
    (await prisma.eventoMovimiento.findUnique({ where: { id: operacionId }, include: { ...incluirItem, revertidoPor: { select: { id: true } } } }));
  if (!op) throw notFound('No se encontró ese trabajo en la Manga');
  const [movs, regs] = await Promise.all([
    prisma.movimiento.findMany({ where: { eventoId: op.id, modo: { not: 'REVERSION' } }, include: incluir, orderBy: { id: 'asc' } }),
    prisma.eventoRegistro.findMany({ where: { eventoId: op.id }, include: incluirAnular, orderBy: { id: 'asc' } }),
  ]);
  const categorias = new Map((await prisma.categoria.findMany({ select: { id: true, nombre: true } })).map((c) => [c.id, c.nombre]));
  // La carga de un proceso por la Manga: el paso se llama por su evento
  // ("Ecografía"), no por los movimientos que la apartaron.
  const idsRegistro = [...new Set(movs.map((m) => m.registroId).filter((r) => r != null))];
  const deCarga = new Map(
    idsRegistro.length
      ? (await prisma.eventoRegistro.findMany({ where: { id: { in: idsRegistro } }, select: { id: true, tipo: { select: { nombre: true } } } })).map((r) => [r.id, r.tipo.nombre])
      : [],
  );
  // Un paso anulado deja libre su número: el que se carga después lleva el
  // mismo (siguientePaso no cuenta lo anulado). Por eso lo anulado va en su
  // propio renglón de la ficha: si no, el paso nuevo repetía el lote y sumaba
  // las cabezas de los dos (revisión del 11/12, operación #79).
  const porPaso = new Map();
  const de = (n, fecha, anulado) => {
    const clave = `${n}${anulado ? '-anulado' : ''}`;
    if (!porPaso.has(clave)) porPaso.set(clave, { paso: n, clave, fecha: fechaISO(fecha), clase: null, texto: null, cabezas: 0, anulado, renglones: [] });
    return porPaso.get(clave);
  };
  for (const m of movs) {
    const p = de(m.paso ?? 0, m.fecha, Boolean(m.revertidoPor));
    if (deCarga.has(m.registroId) && p.clase !== 'PROCESO') Object.assign(p, { clase: 'PROCESO', texto: deCarga.get(m.registroId) });
    p.clase ??= claseDe(m);
    // Entrar y salir de la Manga se dice así, no con el tipo de movimiento
    // ("Mover el lote entero"; revisión del 11/12).
    p.texto ??= p.clase === 'A_MANGA' ? 'Entraron a la Manga' : p.clase === 'DE_MANGA' ? 'Salieron de la Manga' : m.tipo.nombre;
    p.cabezas += m.cabezas;
    p.renglones.push({
      desde: m.potreroOrigen?.nombre ?? null,
      hasta: m.potreroDestino?.nombre ?? null,
      lote: (m.loteDestino ?? m.loteOrigen)?.nombre ?? null,
      categoria: categorias.get(m.categoriaDestinoId ?? m.categoriaOrigenId) ?? null,
      cabezas: m.cabezas,
      anulado: Boolean(m.revertidoPor),
    });
  }
  for (const r of regs) {
    const p = de(r.paso ?? 0, r.fecha, Boolean(r.anulado));
    p.clase ??= 'EVENTO';
    p.texto ??= r.tipo.nombre;
    p.cabezas += r.cabezas;
    p.renglones.push({ desde: r.potrero?.nombre ?? null, hasta: null, lote: r.lote?.nombre ?? null, categoria: r.categoria?.nombre ?? null, cabezas: r.cabezas, anulado: r.anulado });
  }
  // Con el mismo número, primero lo anulado (pasó antes).
  const pasos = [...porPaso.values()].sort((a, b) => a.paso - b.paso || Number(b.anulado) - Number(a.anulado));

  const enManga = [];
  for (const campoId of estanciasDe(op)) {
    if (!(await prisma.potrero.findFirst({ where: { campoId, tipo: 'MANGA' }, select: { id: true } }))) continue;
    const m = await stockManga(campoId);
    for (const g of m.operaciones) if (g.operacion?.id === op.id) enManga.push({ campo: m.campo, mangaId: m.mangaId, desde: g.desde, cabezas: g.cabezas, lotes: g.lotes });
  }

  const vigentes = await prisma.$transaction((tx) => pasosVigentes(tx, op.id), { timeout: 30_000, maxWait: 10_000 });
  const deshacible = !op.revertidoPor && op.tipo !== 'PROCESO' && op.tipo !== 'REVERSION';
  const salidas = [];
  for (const g of enManga) {
    for (const l of g.lotes) salidas.push({ loteId: l.loteId, volverA: await volverA(prisma, op.id, l.loteId) });
  }
  return {
    ...(await aItem(prisma, op)),
    revertida: Boolean(op.revertidoPor),
    pasos,
    enManga,
    acciones: {
      puedeRevertir: deshacible && !pasoDeProceso(vigentes) && (await sePuede(vigentes)),
      puedeAnularUltimo: deshacible && op.porManga && !pasoDeProceso(vigentes.slice(-1)) && (await sePuede(vigentes.slice(-1))),
      // La carga de un proceso se anula desde el proceso (fase 5).
      procesoId: op.procesoId ?? null,
      salidas,
    },
  };
}
