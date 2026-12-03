// Lotes en grupos, fase 3: lo ya cargado pasa a la regla nueva (plan
// 2026-12-02-lotes-grupos, "Fase 3"). Se corre a mano, base por base (Render
// primero; Railway solo con el OK de Diego), con scripts/lotes-a-grupos.mjs.
//
// 1. Cada parte (raiz_id no null) es un grupo de su lote: lleva el nombre, la
//    zafra y el número del lote (el suyo de antes queda en la auditoría).
// 2. P4: un lote creado al mover "como lote nuevo" (un movimiento NUEVO desde
//    otro lote) también es un grupo del lote del que salió.
//    En cadena: el lote de un grupo es siempre la raíz de todo.
// 3. Los grupos del mismo lote que hoy están juntos (mismo lugar, categoría,
//    estado en los procesos y, en la Manga, operación) se suman en una foto de
//    hoy. Las fotos viejas no se tocan: el historial queda igual.
// 4. Control: cabezas por potrero y por categoría iguales antes y después, y
//    las invariantes del stock. Si algo no da, tira error (la transacción se
//    deshace y la base queda como estaba).
// Se puede repetir: la segunda vez no cambia nada.
import { aFecha, fechaISO, hoyISO } from './importaciones.service.js';
import { crearVersion, fotoActual } from './lotes.js';
import { composicionDelLote } from './partidas.js';
import { estadosDe } from './movimientos.service.js';
import { controlarInvariantes } from './invariantes.js';

export const ACCION_GRUPOS = 'LOTES_A_GRUPOS';
export const NOTA_JUNTAR = 'Lotes con número fijo: se juntan los grupos iguales del mismo lote';

const r2 = (n) => Math.round(n * 100) / 100;

// Cabezas de hoy por potrero y por categoría (la última foto de cada potrero).
export async function conteo(db) {
  const filas = await db.$queryRaw`
    WITH ultima AS (
      SELECT DISTINCT ON (potrero_id) potrero_id, id FROM version_stock ORDER BY potrero_id, fecha DESC, id DESC
    )
    SELECT u.potrero_id AS "potreroId", l.categoria_id AS "categoriaId", SUM(l.cabezas)::int AS cabezas
    FROM ultima u JOIN version_stock_linea l ON l.version_id = u.id
    GROUP BY 1, 2`;
  const porPotrero = {};
  const porCategoria = {};
  let total = 0;
  for (const f of filas) {
    porPotrero[f.potreroId] = (porPotrero[f.potreroId] ?? 0) + f.cabezas;
    porCategoria[f.categoriaId] = (porCategoria[f.categoriaId] ?? 0) + f.cabezas;
    total += f.cabezas;
  }
  const [lotes] = await db.$queryRaw`
    SELECT COUNT(*) FILTER (WHERE raiz_id IS NULL)::int AS lotes, COUNT(*) FILTER (WHERE raiz_id IS NOT NULL)::int AS grupos,
           COUNT(*) FILTER (WHERE raiz_id IS NULL AND activo)::int AS "lotesActivos", COUNT(*) FILTER (WHERE raiz_id IS NOT NULL AND activo)::int AS "gruposActivos"
    FROM lote`;
  return { total, porPotrero, porCategoria, ...lotes };
}

// Lo que no coincide entre dos conteos (por potrero y por categoría).
export function diferencias(antes, despues) {
  const out = [];
  if (antes.total !== despues.total) out.push(`Total: ${antes.total} antes y ${despues.total} después`);
  for (const [clave, titulo] of [['porPotrero', 'Potrero'], ['porCategoria', 'Categoría']]) {
    const ids = new Set([...Object.keys(antes[clave]), ...Object.keys(despues[clave])]);
    for (const id of ids) {
      const a = antes[clave][id] ?? 0;
      const d = despues[clave][id] ?? 0;
      if (a !== d) out.push(`${titulo} ${id}: ${a} antes y ${d} después`);
    }
  }
  return out;
}

// La raíz de cada lote: sigue raiz_id o, si no tiene, el movimiento NUEVO que
// lo creó desde otro lote (P4). Devuelve Map(id → raíz).
async function raices(db, lotes) {
  const movs = await db.movimiento.findMany({
    where: { modo: 'NUEVO', loteOrigenId: { not: null }, loteDestinoId: { not: null } },
    select: { id: true, loteOrigenId: true, loteDestinoId: true },
    orderBy: { id: 'asc' },
  });
  const creadoDesde = new Map();
  for (const m of movs) {
    if (m.loteOrigenId !== m.loteDestinoId && !creadoDesde.has(m.loteDestinoId)) creadoDesde.set(m.loteDestinoId, m.loteOrigenId);
  }
  const porId = new Map(lotes.map((l) => [l.id, l]));
  const raiz = new Map();
  const buscar = (id) => {
    if (raiz.has(id)) return raiz.get(id);
    const vistos = new Set();
    let actual = id;
    for (;;) {
      if (raiz.has(actual)) break;
      if (vistos.has(actual)) throw new Error(`Lotes en ciclo: ${[...vistos].join(', ')}`);
      vistos.add(actual);
      const l = porId.get(actual);
      const padre = l?.raizId ?? creadoDesde.get(actual) ?? null;
      if (padre == null || !porId.has(padre)) {
        raiz.set(actual, actual);
        break;
      }
      actual = padre;
    }
    const r = raiz.get(actual);
    for (const v of vistos) raiz.set(v, r);
    return r;
  };
  for (const l of lotes) buscar(l.id);
  return { raiz, creadoDesde };
}

// Pasos 1 y 2: cada grupo apunta a la raíz y lleva su nombre, zafra y número.
async function colgarDeSuLote(tx) {
  const lotes = await tx.lote.findMany({ select: { id: true, raizId: true, nombre: true, zafraId: true, numero: true, campoId: true }, orderBy: { id: 'asc' } });
  const { raiz, creadoDesde } = await raices(tx, lotes);
  const porId = new Map(lotes.map((l) => [l.id, l]));
  const cambiados = [];
  for (const l of lotes) {
    const r = raiz.get(l.id);
    if (r === l.id) continue;
    const lote = porId.get(r);
    if (l.raizId === r && l.nombre === lote.nombre && l.zafraId === lote.zafraId && l.numero === lote.numero) continue;
    await tx.lote.update({ where: { id: l.id }, data: { raizId: r, nombre: lote.nombre, zafraId: lote.zafraId, numero: lote.numero } });
    cambiados.push({
      loteId: l.id,
      antes: l.nombre,
      ahora: lote.nombre,
      raizAntes: l.raizId,
      raiz: r,
      ...(l.raizId == null && { comoLoteNuevo: true, salioDe: creadoDesde.get(l.id) }),
    });
  }
  // El vínculo terneros → madres, entre lotes (raíces).
  const madres = await tx.loteMadres.findMany({ select: { id: true, loteId: true, loteMadresId: true } });
  const vistos = new Set(madres.map((m) => `${m.loteId}|${m.loteMadresId}`));
  for (const m of madres) {
    const lote = raiz.get(m.loteId) ?? m.loteId;
    const de = raiz.get(m.loteMadresId) ?? m.loteMadresId;
    if (lote === m.loteId && de === m.loteMadresId) continue;
    await tx.loteMadres.delete({ where: { id: m.id } });
    const clave = `${lote}|${de}`;
    if (!vistos.has(clave)) {
      vistos.add(clave);
      await tx.loteMadres.create({ data: { loteId: lote, loteMadresId: de } });
    }
  }
  return cambiados;
}

// Paso 3: en cada potrero, los grupos iguales se juntan en una foto de hoy.
async function juntarGruposIguales(tx, { hoy }) {
  const ultimas = await tx.$queryRaw`
    SELECT DISTINCT ON (potrero_id) potrero_id AS "potreroId" FROM version_stock ORDER BY potrero_id, fecha DESC, id DESC`;
  const juntados = [];
  for (const { potreroId } of ultimas) {
    const foto = await fotoActual(tx, potreroId);
    if (foto.lineas.length < 2) continue;
    const ids = foto.lineas.map((l) => l.loteId);
    const filas = await tx.lote.findMany({ where: { id: { in: ids } }, select: { id: true, raizId: true, operacionId: true } });
    const lote = new Map(filas.map((f) => [f.id, f]));
    const estado = await estadosDe(tx, ids);
    const grupos = new Map();
    for (const l of foto.lineas) {
      const f = lote.get(l.loteId);
      const raiz = f.raizId ?? f.id;
      const clave = `${raiz}|${l.categoriaId}|${estado.get(l.loteId)}|${f.operacionId ?? ''}`;
      if (!grupos.has(clave)) grupos.set(clave, { raiz, lineas: [] });
      grupos.get(clave).lineas.push(l);
    }
    const aJuntar = [...grupos.values()].filter((g) => g.lineas.length > 1);
    if (!aJuntar.length) continue;

    const quitar = new Set();
    const queda = new Map(); // loteId → línea que queda (con lo que entra)
    for (const g of aJuntar) {
      const sigue = g.lineas.find((l) => l.loteId === g.raiz) ?? g.lineas.reduce((a, b) => (b.loteId < a.loteId ? b : a));
      const otras = g.lineas.filter((l) => l !== sigue);
      const cabezas = g.lineas.reduce((s, l) => s + l.cabezas, 0);
      const conPeso = g.lineas.every((l) => l.pesoPromedioKg != null);
      const peso = conPeso ? r2(g.lineas.reduce((s, l) => s + l.cabezas * l.pesoPromedioKg, 0) / cabezas) : null;
      const entran = [];
      for (const o of otras) entran.push(...(await composicionDelLote(tx, foto.version.id, o.loteId)));
      queda.set(sigue.loteId, { cabezas, pesoPromedioKg: peso, entran });
      for (const o of otras) quitar.add(o.loteId);
      juntados.push({ potreroId, raiz: g.raiz, queda: sigue.loteId, juntados: otras.map((o) => o.loteId), cabezas, lote: sigue.lote });
    }
    const lineas = foto.lineas
      .filter((l) => !quitar.has(l.loteId))
      .map((l) => ({ loteId: l.loteId, categoriaId: l.categoriaId, cabezas: l.cabezas, pesoPromedioKg: l.pesoPromedioKg, ...queda.get(l.loteId) }));
    const ultima = fechaISO(foto.version.fecha);
    const dia = ultima > hoy ? ultima : hoy;
    await crearVersion(tx, { potreroId, fecha: aFecha(dia), origen: 'MANUAL', lineas, usuarioId: null, nota: NOTA_JUNTAR });
    await tx.lote.updateMany({ where: { id: { in: [...quitar] } }, data: { activo: false, operacionId: null } });
  }
  return juntados;
}

// Todo el pase, dentro de una transacción ya abierta. Devuelve el resumen.
export async function pasarAGrupos(tx, { hoy = hoyISO() } = {}) {
  const antes = await conteo(tx);
  // Lo que ya estaba mal antes no frena el pase: solo lo que aparece nuevo.
  const yaEstaban = new Set((await controlarInvariantes(tx)).errores);
  const lotes = await colgarDeSuLote(tx);
  const juntados = await juntarGruposIguales(tx, { hoy });
  const despues = await conteo(tx);
  const distinto = diferencias(antes, despues);
  if (distinto.length) throw new Error(`Las cabezas no dan igual: ${distinto.slice(0, 10).join('; ')}`);
  const errores = (await controlarInvariantes(tx)).errores.filter((e) => !yaEstaban.has(e));
  if (errores.length) throw new Error(`Invariantes del stock: ${errores.slice(0, 10).join('; ')}`);
  const resumen = {
    antes: { cabezas: antes.total, lotes: antes.lotes, grupos: antes.grupos, lotesActivos: antes.lotesActivos, gruposActivos: antes.gruposActivos },
    despues: { cabezas: despues.total, lotes: despues.lotes, grupos: despues.grupos, lotesActivos: despues.lotesActivos, gruposActivos: despues.gruposActivos },
    potreros: Object.keys(antes.porPotrero).length,
    categorias: Object.keys(antes.porCategoria).length,
    erroresDeAntes: yaEstaban.size,
  };
  if (lotes.length || juntados.length) {
    await tx.auditoria.create({ data: { accion: ACCION_GRUPOS, entidad: 'lote', detalle: { ...resumen, lotes, juntados } } });
  }
  return { ...resumen, lotes, juntados };
}
