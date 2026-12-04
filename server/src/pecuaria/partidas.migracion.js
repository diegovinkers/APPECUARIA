// Lo ya cargado pasa a tener partidas (plan 2026-12-02-partidas-fase1, paso
// 3): la composición de todas las fotos y el detalle de todos los cambios, en
// un solo bloque (si falla, no cambia nada). No crea ni cambia ninguna foto.
// Lo corre runSeed al arrancar, antes de atender a nadie. Se puede repetir:
// si ya hay composiciones o detalle, no hace nada.
import { fechaISO } from './importaciones.service.js';
import { zafraDe } from './lotes.js';
import { rehacerHistoria } from './partidas.historia.js';

const TX = { timeout: 600_000, maxWait: 30_000 };
const TANDA = 5000;

async function enTandas(lista, fn) {
  for (let i = 0; i < lista.length; i += TANDA) await fn(lista.slice(i, i + TANDA));
}

// Lee lo cargado y arma todo en memoria (sin escribir).
export async function planHistoria(db) {
  const versiones = await db.versionStock.findMany({
    select: {
      id: true,
      potreroId: true,
      fecha: true,
      origen: true,
      potrero: { select: { tipo: true } },
      lineas: { select: { id: true, loteId: true, categoriaId: true, cabezas: true }, orderBy: { id: 'asc' } },
    },
  });
  const movimientos = await db.movimiento.findMany({
    select: {
      id: true,
      modo: true,
      cabezas: true,
      fecha: true,
      loteOrigenId: true,
      loteDestinoId: true,
      versionOrigenId: true,
      versionDestinoId: true,
      revierteAId: true,
      tipo: { select: { clave: true } },
    },
  });
  const registros = await db.eventoRegistro.findMany({
    where: { versionAnulacionId: { not: null } },
    select: { versionAnulacionId: true, versionId: true, loteId: true },
  });
  const anulaciones = new Map();
  for (const r of registros) {
    if (r.versionId == null) continue;
    const k = `${r.versionAnulacionId}|${r.versionId}`;
    if (!anulaciones.has(k)) anulaciones.set(k, { versionAnulacionId: r.versionAnulacionId, versionId: r.versionId, loteIds: [] });
    if (r.loteId != null) anulaciones.get(k).loteIds.push(r.loteId);
  }
  const maximo = (await db.partida.aggregate({ _max: { id: true } }))._max.id ?? 0;
  return rehacerHistoria({
    versiones: versiones.map((v) => ({ id: v.id, potreroId: v.potreroId, fecha: fechaISO(v.fecha), origen: v.origen, manga: v.potrero.tipo === 'MANGA', lineas: v.lineas })),
    movimientos: movimientos.map((m) => ({ ...m, fecha: fechaISO(m.fecha), tipoClave: m.tipo?.clave ?? null })),
    anulaciones: [...anulaciones.values()],
    primeraPartidaId: maximo + 1,
  });
}

// Escribe lo armado por planHistoria dentro de una transacción ya abierta.
export async function guardarHistoria(tx, plan) {
  const zafras = new Map();
  const zafraId = async (fecha) => {
    const z = zafraDe(fecha);
    if (!zafras.has(z.nombre)) {
      await tx.$executeRaw`INSERT INTO zafra (nombre, inicio, fin) VALUES (${z.nombre}, ${z.inicio}::date, ${z.fin}::date) ON CONFLICT (nombre) DO NOTHING`;
      const [{ id }] = await tx.$queryRaw`SELECT id FROM zafra WHERE nombre = ${z.nombre}`;
      zafras.set(z.nombre, id);
    }
    return zafras.get(z.nombre);
  };
  const filas = [];
  for (const p of plan.partidas) {
    const dia = p.fecha ? new Date(`${p.fecha}T00:00:00Z`) : null;
    if (p.origen === 'NACIDO') {
      filas.push({ id: p.id, origen: p.origen, movimientoId: p.movimientoId, zafraId: await zafraId(p.fecha), nacimientoDesde: dia, nacimientoHasta: dia, certeza: 'REAL', fuente: 'PARICION' });
    } else if (p.origen === 'COMPRADO') {
      filas.push({ id: p.id, origen: p.origen, movimientoId: p.movimientoId, fechaCompra: dia });
    } else if (p.origen === 'TRASLADO') {
      filas.push({ id: p.id, origen: p.origen, movimientoId: p.movimientoId });
    } else {
      filas.push({ id: p.id, origen: p.origen, loteInicialId: p.loteInicialId });
    }
  }
  await enTandas(filas, (t) => tx.partida.createMany({ data: t }));
  // Las partidas se guardaron con su id: la cuenta sigue desde la última.
  await tx.$executeRawUnsafe(`SELECT setval(pg_get_serial_sequence('partida', 'id'), GREATEST((SELECT MAX(id) FROM partida), 1))`);
  await enTandas(plan.composiciones, (t) => tx.versionStockComposicion.createMany({ data: t }));
  await enTandas(plan.cambios, (t) => tx.cambioStock.createMany({ data: t }));
}

// Lo que corre runSeed. Devuelve el resumen (null si ya estaba hecho o no hay nada).
export async function rellenarPartidas(db, log = () => {}) {
  const [hechas, detalle, fotos] = await Promise.all([db.versionStockComposicion.count(), db.cambioStock.count(), db.versionStock.count()]);
  if (hechas > 0 || detalle > 0 || fotos === 0) {
    // A medias: algo se cargó con la app nueva antes de correr esto. No se
    // rehace (pisaría lo cargado); lo muestra scripts/invariantes.mjs.
    if (fotos > 0) {
      const [{ n }] = await db.$queryRaw`SELECT COUNT(*)::int AS n FROM version_stock_linea l WHERE l.cabezas > 0 AND NOT EXISTS (SELECT 1 FROM version_stock_composicion c WHERE c.linea_id = l.id)`;
      if (n > 0) log(`Partidas: ${n} líneas de fotos viejas sin composición (correr scripts/invariantes.mjs)`);
    }
    return null;
  }
  const plan = await db.$transaction(async (tx) => {
    const armado = await planHistoria(tx);
    await guardarHistoria(tx, armado);
    return armado;
  }, TX);
  const resumen = { fotos, partidas: plan.partidas.length, composiciones: plan.composiciones.length, cambios: plan.cambios.length, avisos: plan.avisos.length };
  log(`Partidas, lo ya cargado: ${resumen.fotos} fotos, ${resumen.partidas} partidas, ${resumen.cambios} cambios (${resumen.avisos} avisos)`);
  return resumen;
}
