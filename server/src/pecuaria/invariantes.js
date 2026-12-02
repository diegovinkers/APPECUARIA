// Invariantes del stock con partidas (plan 2026-12-02-partidas-fase1, tabla
// "Invariantes"). Solo lee. Lo usan los tests y scripts/invariantes.mjs (para
// la base local y la copia de producción). Los textos llevan ids, nunca datos
// de personas.
//
// 1. Cada línea de cada foto tiene composición y suma sus cabezas.
// 2. Por potrero: sumar todos sus cambio_stock da su foto de hoy (por lote,
//    partida y categoría).
// 3. Cada movimiento cuadra: los cambios de sus fotos suman 0 si es adentro,
//    + sus cabezas si es una entrada y − si es una salida (una reversión, al
//    revés de lo que revierte).
// (El stock nunca negativo lo cuida la base: CHECK cabezas > 0.)

const sumaEsperada = (modo, cabezas, revierte) => {
  if (modo === 'ENTRADA') return cabezas;
  if (modo === 'SALIDA') return -cabezas;
  if (modo === 'REVERSION' && revierte) return -sumaEsperada(revierte.modo, revierte.cabezas, null);
  return 0;
};

export async function controlarInvariantes(db, { campoId = null } = {}) {
  const errores = [];
  const filtro = campoId == null ? '' : `AND p.campo_id = ${Number(campoId)}`;

  // 1. Composición de cada línea.
  const lineas = await db.$queryRawUnsafe(`
    SELECT l.id, l.version_id AS "versionId", l.cabezas, COALESCE(SUM(c.cabezas), 0)::int AS suma
    FROM version_stock_linea l
    JOIN version_stock v ON v.id = l.version_id
    JOIN potrero p ON p.id = v.potrero_id
    LEFT JOIN version_stock_composicion c ON c.linea_id = l.id
    WHERE TRUE ${filtro}
    GROUP BY l.id
    HAVING COALESCE(SUM(c.cabezas), 0) <> l.cabezas`);
  for (const l of lineas) {
    errores.push(`Línea ${l.id} (foto ${l.versionId}): ${l.suma === 0 ? 'sin composición' : `la composición suma ${l.suma} y tiene ${l.cabezas}`}`);
  }

  // 2. Los cambios de cada potrero dan su foto de hoy.
  const diferencias = await db.$queryRawUnsafe(`
    WITH ultima AS (
      SELECT DISTINCT ON (v.potrero_id) v.potrero_id, v.id
      FROM version_stock v JOIN potrero p ON p.id = v.potrero_id
      WHERE TRUE ${filtro}
      ORDER BY v.potrero_id, v.fecha DESC, v.id DESC
    ),
    foto AS (
      SELECT u.potrero_id, l.lote_id, c.partida_id, l.categoria_id, SUM(c.cabezas)::int AS cabezas
      FROM ultima u
      JOIN version_stock_linea l ON l.version_id = u.id
      JOIN version_stock_composicion c ON c.linea_id = l.id
      GROUP BY 1, 2, 3, 4
    ),
    suma AS (
      SELECT v.potrero_id, s.lote_id, s.partida_id, s.categoria_id, SUM(s.cabezas)::int AS cabezas
      FROM cambio_stock s
      JOIN version_stock v ON v.id = s.version_id
      JOIN potrero p ON p.id = v.potrero_id
      WHERE TRUE ${filtro}
      GROUP BY 1, 2, 3, 4
    )
    SELECT COALESCE(f.potrero_id, s.potrero_id) AS "potreroId", COALESCE(f.lote_id, s.lote_id) AS "loteId",
           COALESCE(f.partida_id, s.partida_id) AS "partidaId", COALESCE(f.categoria_id, s.categoria_id) AS "categoriaId",
           COALESCE(f.cabezas, 0) AS foto, COALESCE(s.cabezas, 0) AS cambios
    FROM foto f
    FULL JOIN suma s ON s.potrero_id = f.potrero_id AND s.lote_id = f.lote_id AND s.partida_id = f.partida_id AND s.categoria_id = f.categoria_id
    WHERE COALESCE(f.cabezas, 0) <> COALESCE(s.cabezas, 0)`);
  for (const d of diferencias) {
    errores.push(
      `Potrero ${d.potreroId}, lote ${d.loteId}, partida ${d.partidaId}, categoría ${d.categoriaId}: la foto tiene ${d.foto} y los cambios suman ${d.cambios}`,
    );
  }

  // 3. Cada movimiento cuadra.
  const movimientos = await db.$queryRawUnsafe(`
    SELECT m.id, m.modo, m.cabezas, m.version_origen_id AS "vo", m.version_destino_id AS "vd",
           r.modo AS "revModo", r.cabezas AS "revCabezas"
    FROM movimiento m
    LEFT JOIN movimiento r ON r.id = m.revierte_a_id
    JOIN campo p ON p.id = m.campo_id
    WHERE (m.version_origen_id IS NOT NULL OR m.version_destino_id IS NOT NULL)
      ${campoId == null ? '' : `AND (m.campo_id = ${Number(campoId)} OR m.campo_otro_id = ${Number(campoId)})`}`);
  const porVersion = new Map();
  for (const m of movimientos) for (const v of new Set([m.vo, m.vd].filter((x) => x != null))) porVersion.set(v, (porVersion.get(v) ?? 0) + 1);
  const ids = [...porVersion.keys()];
  const netos = new Map();
  if (ids.length) {
    const filas = await db.$queryRawUnsafe(`SELECT version_id AS v, SUM(cabezas)::int AS n FROM cambio_stock WHERE version_id = ANY($1::int[]) GROUP BY version_id`, ids);
    for (const f of filas) netos.set(f.v, f.n);
  }
  for (const m of movimientos) {
    const versiones = [...new Set([m.vo, m.vd].filter((x) => x != null))];
    // Una foto que comparten varios movimientos no se puede repartir entre ellos.
    if (versiones.some((v) => porVersion.get(v) > 1)) continue;
    const neto = versiones.reduce((s, v) => s + (netos.get(v) ?? 0), 0);
    const esperado = sumaEsperada(m.modo, m.cabezas, m.revModo ? { modo: m.revModo, cabezas: m.revCabezas } : null);
    if (neto !== esperado) errores.push(`Movimiento ${m.id} (${m.modo}): los cambios suman ${neto} y tendrían que sumar ${esperado}`);
  }

  return { errores, movimientosControlados: movimientos.length };
}
