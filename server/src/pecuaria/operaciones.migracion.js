// Lo ya cargado pasa a operaciones cerradas (diseño 2026-11-30-operaciones
// §5.3): cada movimiento suelto, cada reversión suelta y cada carga de
// eventos queda en su operación de un paso; los movimientos de los eventos
// de antes (múltiple, entre campos, reversión) se numeran. No toca el stock:
// solo pone eventoId, paso y títulos. Se puede repetir (lo corre runSeed).
import { nombreEntrada, nombreViaje } from './operaciones.js';

const TANDA = 200;
const TX = { timeout: 120_000, maxWait: 10_000 };

const tituloMovimiento = (m) => (m.modo === 'ENTRADA' ? nombreEntrada(m.tipo) : m.tipo.nombre);

async function envolverMovimientos(db) {
  let total = 0;
  for (;;) {
    const movs = await db.movimiento.findMany({
      where: { eventoId: null, modo: { not: 'REVERSION' } },
      include: { tipo: { select: { nombre: true } } },
      orderBy: { id: 'asc' },
      take: TANDA,
    });
    if (!movs.length) return total;
    await db.$transaction(async (tx) => {
      for (const m of movs) {
        const op = await tx.eventoMovimiento.create({
          data: {
            tipo: 'SIMPLE',
            campoId: m.campoId,
            fecha: m.fecha,
            usuarioId: m.usuarioId,
            titulo: tituloMovimiento(m).slice(0, 80),
            creadoEn: m.creadoEn,
            cerradaEn: m.creadoEn,
            cerradaPorId: m.usuarioId,
          },
        });
        await tx.movimiento.update({ where: { id: m.id }, data: { eventoId: op.id, paso: 1 } });
      }
    }, TX);
    total += movs.length;
  }
}

async function envolverReversiones(db) {
  let total = 0;
  for (;;) {
    const movs = await db.movimiento.findMany({
      where: { eventoId: null, modo: 'REVERSION' },
      include: { revierteA: { select: { eventoId: true, evento: { select: { revertidoPor: { select: { id: true } } } } } } },
      orderBy: { id: 'asc' },
      take: TANDA,
    });
    if (!movs.length) return total;
    await db.$transaction(async (tx) => {
      for (const m of movs) {
        const original = m.revierteA?.eventoId ?? null;
        // Una operación tiene una sola reversión (revierteAId es único).
        const libre = original != null && !(await tx.eventoMovimiento.findFirst({ where: { revierteAId: original }, select: { id: true } }));
        const op = await tx.eventoMovimiento.create({
          data: {
            tipo: 'REVERSION',
            campoId: m.campoId,
            fecha: m.fecha,
            usuarioId: m.usuarioId,
            titulo: 'Reversión',
            revierteAId: libre ? original : null,
            creadoEn: m.creadoEn,
            cerradaEn: m.creadoEn,
            cerradaPorId: m.usuarioId,
          },
        });
        await tx.movimiento.update({ where: { id: m.id }, data: { eventoId: op.id, paso: 1 } });
      }
    }, TX);
    total += movs.length;
  }
}

async function envolverEventos(db) {
  let total = 0;
  for (;;) {
    const grupos = await db.eventoRegistro.findMany({
      where: { eventoId: null, procesoId: null },
      distinct: ['grupoId'],
      select: { grupoId: true },
      orderBy: { grupoId: 'asc' },
      take: TANDA,
    });
    if (!grupos.length) return total;
    await db.$transaction(async (tx) => {
      for (const { grupoId } of grupos) {
        const primero = await tx.eventoRegistro.findFirst({
          where: { grupoId, eventoId: null, procesoId: null },
          include: { tipo: { select: { nombre: true } } },
          orderBy: { id: 'asc' },
        });
        const op = await tx.eventoMovimiento.create({
          data: {
            tipo: 'SIMPLE',
            campoId: primero.campoId,
            fecha: primero.fecha,
            usuarioId: primero.usuarioId,
            titulo: primero.tipo.nombre.slice(0, 80),
            creadoEn: primero.creadoEn,
            cerradaEn: primero.creadoEn,
            cerradaPorId: primero.usuarioId,
          },
        });
        await tx.eventoRegistro.updateMany({ where: { grupoId, eventoId: null, procesoId: null }, data: { eventoId: op.id, paso: 1 } });
      }
    }, TX);
    total += grupos.length;
  }
}

// Los eventos de antes (múltiple, entre campos, reversión): pasos y título.
async function numerarEventosViejos(db) {
  const ops = await db.eventoMovimiento.findMany({
    where: { tipo: { in: ['MULTIPLE', 'ENTRE_CAMPOS', 'REVERSION'] }, OR: [{ titulo: null }, { movimientos: { some: { paso: null } } }] },
    include: {
      campo: { select: { sigla: true } },
      movimientos: { select: { id: true, paso: true, campoOtro: { select: { sigla: true } } }, orderBy: { id: 'asc' } },
    },
  });
  let pasos = 0;
  for (const op of ops) {
    await db.$transaction(async (tx) => {
      for (const [i, m] of op.movimientos.entries()) {
        if (m.paso != null) continue;
        await tx.movimiento.update({ where: { id: m.id }, data: { paso: i + 1 } });
        pasos++;
      }
      if (op.titulo == null) {
        const destino = op.movimientos.find((m) => m.campoOtro)?.campoOtro?.sigla;
        const titulo = op.tipo === 'MULTIPLE' ? 'Movimiento múltiple' : op.tipo === 'REVERSION' ? 'Reversión' : nombreViaje(op.campo.sigla, destino ?? '?');
        await tx.eventoMovimiento.update({ where: { id: op.id }, data: { titulo } });
      }
    }, TX);
  }
  return pasos;
}

export async function envolverLoYaCargado(db, log = console.log) {
  const movimientos = await envolverMovimientos(db);
  const reversiones = await envolverReversiones(db);
  const eventos = await envolverEventos(db);
  const pasos = await numerarEventosViejos(db);
  if (movimientos || reversiones || eventos || pasos) {
    log(`Operaciones: ${movimientos} movimientos, ${reversiones} reversiones y ${eventos} cargas de eventos envueltos; ${pasos} pasos numerados.`);
  }
  return { movimientos, reversiones, eventos, pasos };
}
