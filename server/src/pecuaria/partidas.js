// Partidas y composición en la base (plan 2026-12-02-partidas-fase1,
// docs/PECUARIA.md §11). Las cuentas puras están en composicion.js; acá se
// leen y se guardan. Lo usa crearVersion (lotes.js), la única puerta por la
// que se escriben fotos del stock.
import { badRequest } from '../errors.js';
import { ErrorComposicion, agrandar, diferencia, normalizar, repartir, sumar, total, validar } from './composicion.js';

// Un error de composición que viene de lo que mandó el usuario (un reparto a
// mano que no cuadra) es un 400 con su mensaje.
export function comoPedido(fn) {
  try {
    return fn();
  } catch (e) {
    if (e instanceof ErrorComposicion) throw badRequest(e.message);
    throw e;
  }
}

// La partida "existencia inicial" de un lote (una por lote, Diego 02/12): la
// crea la primera vez. Es lo que se sabe de los animales que ya estaban cuando
// se cargó la planilla o se corrigió el stock.
export async function partidaInicial(db, loteId, usuarioId = null) {
  const ya = await db.partida.findUnique({ where: { loteInicialId: loteId }, select: { id: true } });
  if (ya) return ya.id;
  const p = await db.partida.create({ data: { origen: 'EXISTENCIA_INICIAL', loteInicialId: loteId, usuarioId }, select: { id: true } });
  return p.id;
}

// La zafra de los animales nacidos en esa fecha (la crea si no existe; no toca
// el número de los lotes).
async function zafraIdDe(db, zafra) {
  await db.$executeRaw`INSERT INTO zafra (nombre, inicio, fin) VALUES (${zafra.nombre}, ${zafra.inicio}::date, ${zafra.fin}::date) ON CONFLICT (nombre) DO NOTHING`;
  const [{ id }] = await db.$queryRaw`SELECT id FROM zafra WHERE nombre = ${zafra.nombre}`;
  return id;
}

// La partida nueva de una entrada: nacimiento → NACIDO (fecha real, de la
// parición), compra → COMPRADO (fecha de compra; el nacimiento, "no sé"),
// otra entrada (traslado desde otro campo) → TRASLADO. zafraDe: la de lotes.js.
export async function partidaDeEntrada(db, { tipo, fecha, usuarioId, zafraDe }) {
  if (tipo.clave === 'NACIMIENTO') {
    return db.partida.create({
      data: {
        origen: 'NACIDO',
        zafraId: await zafraIdDe(db, zafraDe(fecha)),
        nacimientoDesde: fecha,
        nacimientoHasta: fecha,
        certeza: 'REAL',
        fuente: 'PARICION',
        usuarioId,
      },
    });
  }
  if (tipo.clave === 'COMPRA') return db.partida.create({ data: { origen: 'COMPRADO', fechaCompra: fecha, usuarioId } });
  return db.partida.create({ data: { origen: 'TRASLADO', usuarioId } });
}

const selectLinea = {
  id: true,
  loteId: true,
  categoriaId: true,
  cabezas: true,
  composicion: { select: { partidaId: true, cabezas: true, estimado: true }, orderBy: { partidaId: 'asc' } },
};

// Lo cargado antes de las partidas (o creado a mano en los tests) puede no
// tener composición: se completa con la existencia inicial del lote (lo mismo
// que hace la migración de lo ya cargado con la primera aparición de un lote).
async function completar(db, l, usuarioId) {
  if (total(l.composicion) === l.cabezas) return l;
  if (l.composicion.length) throw new Error(`La composición de la línea ${l.id} no suma sus cabezas`);
  const partidaId = await partidaInicial(db, l.loteId, usuarioId);
  await db.versionStockComposicion.create({ data: { lineaId: l.id, partidaId, cabezas: l.cabezas } });
  l.composicion = [{ partidaId, cabezas: l.cabezas, estimado: false }];
  return l;
}

// Las líneas de una foto, cada una con su composición.
export async function lineasConComposicion(db, versionId, usuarioId = null) {
  const lineas = await db.versionStockLinea.findMany({ where: { versionId }, select: selectLinea, orderBy: { id: 'asc' } });
  for (const l of lineas) await completar(db, l, usuarioId);
  return lineas;
}

// La composición de una línea guardada (para volver a una foto de antes).
async function composicionDeLinea(db, lineaId, usuarioId) {
  const l = await db.versionStockLinea.findUnique({ where: { id: lineaId }, select: selectLinea });
  if (!l) throw new Error(`No existe la línea ${lineaId}`);
  return (await completar(db, l, usuarioId)).composicion;
}

// La composición de un lote en una foto ([] si no está).
export async function composicionDelLote(db, versionId, loteId, usuarioId = null) {
  if (versionId == null) return [];
  const l = (await lineasConComposicion(db, versionId, usuarioId)).find((x) => x.loteId === loteId);
  return l?.composicion ?? [];
}

// La planilla y la corrección son conteos: lo que aparece de más es de la
// existencia inicial del lote.
const ES_CONTEO = new Set(['PLANILLA', 'MANUAL']);

// De qué partidas es una línea nueva. La línea puede traer:
//   composicion  exacta (la valida);
//   desdeLineaId vuelve a una foto de antes (anular, revertir): la de esa línea;
//   entran       lo que se suma a lo que el lote tenía en este potrero;
//   salen        el reparto a mano de lo que sale (si no, proporcional).
// Sin nada (la regla que cuida todo, plan §"Los que escriben fotos"):
//   - mismas cabezas que en la foto anterior → copia;
//   - menos → reparto proporcional (estimado si hay varias partidas);
//   - más → en un conteo (planilla, corrección), a la existencia inicial; en
//     un recuento (EVENTO), proporcional y estimado; si no, es un error;
//   - lote nuevo → existencia inicial en un conteo; si no, es un error.
async function resolver(db, l, { base, origen, usuarioId }) {
  if (l.composicion) return comoPedido(() => validar(l.composicion, l.cabezas));
  if (l.desdeLineaId) return validar(await composicionDeLinea(db, l.desdeLineaId, usuarioId), l.cabezas);
  if (l.entran) return comoPedido(() => validar(sumar(base?.composicion, l.entran), l.cabezas));
  if (base) {
    const hay = total(base.composicion);
    if (l.cabezas === hay) return normalizar(base.composicion);
    if (l.cabezas < hay) return comoPedido(() => repartir(base.composicion, hay - l.cabezas, l.salen ?? null).queda);
    if (ES_CONTEO.has(origen)) return sumar(base.composicion, [{ partidaId: await partidaInicial(db, l.loteId, usuarioId), cabezas: l.cabezas - hay }]);
    if (origen === 'EVENTO') return agrandar(base.composicion, l.cabezas);
    throw new Error(`No se sabe de qué partidas son las ${l.cabezas - hay} cabezas que se suman al lote ${l.loteId}`);
  }
  if (ES_CONTEO.has(origen)) return [{ partidaId: await partidaInicial(db, l.loteId, usuarioId), cabezas: l.cabezas, estimado: false }];
  throw new Error(`No se sabe de qué partidas son los animales del lote ${l.loteId}`);
}

// Las líneas de la foto nueva con su composición, y el detalle del cambio
// contra la foto anterior del potrero (anteriorId; null si estaba vacío).
export async function componer(db, { anteriorId, lineas, origen, usuarioId }) {
  const antes = anteriorId == null ? [] : await lineasConComposicion(db, anteriorId, usuarioId);
  const porLote = new Map(antes.map((l) => [l.loteId, l]));
  const nuevas = [];
  for (const l of lineas) nuevas.push({ ...l, composicion: await resolver(db, l, { base: porLote.get(l.loteId), origen, usuarioId }) });
  return { lineas: nuevas, cambios: diferencia(antes, nuevas) };
}
