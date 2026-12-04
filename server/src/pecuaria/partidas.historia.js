// Lo ya cargado (plan 2026-12-02-partidas-fase1, paso 3): rehace la
// composición de cada foto de la historia y el detalle de cada cambio, como
// los habría guardado crearVersion si las partidas hubieran existido desde el
// principio. Todo puro (lo llama partidas.migracion.js con los datos leídos).
//
// Se recorren las fotos en el orden en que se guardaron (id). La anterior de
// cada una es la última del potrero por (fecha, id) entre las ya guardadas:
// lo mismo que mira crearVersion. Las pistas de cada foto salen de sus
// movimientos:
//   - lo que sale de un lote (mover, salida) se reparte proporcional y eso es
//     lo que llega al destino;
//   - una entrada es una partida nueva (nacimiento, compra o traslado);
//   - una reversión o una anulación vuelve a la foto de antes: copia su
//     composición (en la Manga, solo los lotes del movimiento o del evento);
//   - lo demás sigue la regla de crearVersion (copia, reparto, existencia
//     inicial en la planilla y la corrección, proporcional en un recuento).
// Lo que no cierra (datos viejos raros) no frena: va a la existencia inicial
// del lote y queda en `avisos`.
import { ErrorComposicion, agrandar, diferencia, normalizar, repartir, sumar, total, validar } from './composicion.js';

const ES_CONTEO = new Set(['PLANILLA', 'MANUAL']);
const despues = (a, b) => a.fecha > b.fecha || (a.fecha === b.fecha && a.id > b.id);

const agrupar = (lista, clave) => {
  const m = new Map();
  for (const x of lista) {
    const k = clave(x);
    if (k == null) continue;
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(x);
  }
  return m;
};

// versiones:   [{ id, potreroId, fecha: 'AAAA-MM-DD', origen, manga, lineas: [{ id, loteId, categoriaId, cabezas }] }]
// movimientos: [{ id, modo, tipoClave, cabezas, fecha, loteOrigenId, loteDestinoId, versionOrigenId, versionDestinoId, revierteAId }]
// anulaciones: [{ versionAnulacionId, versionId, loteIds }] (cargas de eventos anuladas)
// primeraPartidaId: el id de la primera partida nueva (se guardan con ese id).
// Devuelve { partidas, composiciones, cambios, avisos }.
export function rehacerHistoria({ versiones, movimientos, anulaciones = [], primeraPartidaId = 1 }) {
  let siguiente = primeraPartidaId;
  const partidas = [];
  const iniciales = new Map(); // loteId → partidaId
  const avisos = [];

  const inicial = (loteId) => {
    if (!iniciales.has(loteId)) {
      const id = siguiente++;
      iniciales.set(loteId, id);
      partidas.push({ id, origen: 'EXISTENCIA_INICIAL', loteInicialId: loteId });
    }
    return iniciales.get(loteId);
  };
  const deEntrada = (m) => {
    const id = siguiente++;
    const origen = m.tipoClave === 'NACIMIENTO' ? 'NACIDO' : m.tipoClave === 'COMPRA' ? 'COMPRADO' : 'TRASLADO';
    partidas.push({ id, origen, movimientoId: m.id, fecha: m.fecha });
    return id;
  };

  const porId = new Map(versiones.map((v) => [v.id, v]));
  const movPorId = new Map(movimientos.map((m) => [m.id, m]));
  const porOrigen = agrupar(movimientos, (m) => m.versionOrigenId);
  const porDestino = agrupar(movimientos, (m) => m.versionDestinoId);
  const anulPorVersion = agrupar(anulaciones, (a) => a.versionAnulacionId);
  const guardadas = new Map(); // potreroId → [{ id, fecha }] ya recorridas
  const compuestas = new Map(); // versionId → líneas con composición
  const sales = new Map(); // movimientoId → lo que salió

  const ultimaAntes = (potreroId, tope = null) => {
    let mejor = null;
    for (const x of guardadas.get(potreroId) ?? []) {
      if (tope && !despues(tope, x)) continue;
      if (!mejor || despues(x, mejor)) mejor = x;
    }
    return mejor;
  };

  const composiciones = [];
  const cambios = [];
  for (const v of [...versiones].sort((a, b) => a.id - b.id)) {
    const avisar = (t) => avisos.push(`Foto ${v.id}: ${t}`);
    const ant = ultimaAntes(v.potreroId);
    const antes = ant ? compuestas.get(ant.id) : [];
    const base = new Map(antes.map((l) => [l.loteId, l]));
    const pistas = new Map(); // loteId → { composicion } | { entran }

    // Volver a una foto de antes: la de justo antes de la foto que se deshace.
    const volverA = (versionDeshecha, loteIds) => {
      const x = porId.get(versionDeshecha);
      if (!x || x.potreroId !== v.potreroId) return;
      const a = ultimaAntes(v.potreroId, x);
      for (const l of a ? compuestas.get(a.id) : []) {
        if (v.manga && !loteIds.includes(l.loteId)) continue;
        if (v.lineas.some((n) => n.loteId === l.loteId)) pistas.set(l.loteId, { composicion: l.composicion });
      }
    };
    for (const m of [...(porOrigen.get(v.id) ?? []), ...(porDestino.get(v.id) ?? [])]) {
      if (m.modo !== 'REVERSION') continue;
      const r = movPorId.get(m.revierteAId);
      if (!r) continue;
      for (const vr of new Set([r.versionOrigenId, r.versionDestinoId])) if (vr != null) volverA(vr, [r.loteOrigenId, r.loteDestinoId]);
    }
    for (const a of anulPorVersion.get(v.id) ?? []) volverA(a.versionId, a.loteIds);

    // Lo que sale de esta foto.
    for (const m of porOrigen.get(v.id) ?? []) {
      if (m.modo === 'REVERSION' || m.modo === 'CATEGORIA' || m.loteOrigenId == null) continue;
      try {
        const { sale, queda } = repartir(base.get(m.loteOrigenId)?.composicion ?? [], m.cabezas);
        sales.set(m.id, sale);
        if (v.lineas.some((l) => l.loteId === m.loteOrigenId)) pistas.set(m.loteOrigenId, { composicion: queda });
      } catch (e) {
        if (!(e instanceof ErrorComposicion)) throw e;
        avisar(`movimiento ${m.id}: ${e.message}`);
      }
    }
    // Lo que llega a esta foto.
    for (const m of porDestino.get(v.id) ?? []) {
      if (m.modo === 'REVERSION' || m.modo === 'CATEGORIA' || m.loteDestinoId == null) continue;
      let entran;
      if (m.versionOrigenId != null) {
        entran = sales.get(m.id);
        if (!entran) {
          avisar(`movimiento ${m.id}: no se sabe qué salió del origen`);
          continue;
        }
      } else {
        entran = [{ partidaId: deEntrada(m), cabezas: m.cabezas, estimado: false }];
      }
      const prev = pistas.get(m.loteDestinoId);
      pistas.set(m.loteDestinoId, { entran: sumar(prev?.entran ?? [], entran) });
    }

    const nuevas = v.lineas.filter((l) => l.cabezas > 0).map((l) => {
      const p = pistas.get(l.loteId);
      const b = base.get(l.loteId);
      let comp = null;
      try {
        if (p?.composicion) comp = validar(p.composicion, l.cabezas);
        else if (p?.entran) comp = validar(sumar(b?.composicion, p.entran), l.cabezas);
      } catch (e) {
        if (!(e instanceof ErrorComposicion)) throw e;
        avisar(`lote ${l.loteId}: ${e.message}`);
      }
      return { ...l, composicion: comp ?? porRegla(l, b, v.origen, inicial, avisar) };
    });

    compuestas.set(v.id, nuevas);
    if (!guardadas.has(v.potreroId)) guardadas.set(v.potreroId, []);
    guardadas.get(v.potreroId).push({ id: v.id, fecha: v.fecha });
    for (const l of nuevas) {
      for (const c of l.composicion) composiciones.push({ lineaId: l.id, partidaId: c.partidaId, cabezas: c.cabezas, estimado: Boolean(c.estimado) });
    }
    // Una foto guardada con fecha más vieja que la última del potrero (antes se
    // podía: la corrección y la planilla) no pasó a ser el stock: no deja
    // detalle, así los cambios siguen sumando la foto de hoy.
    if (ant && !despues(v, ant)) {
      avisar('tiene fecha anterior al último dato del potrero: no cambió el stock');
      continue;
    }
    for (const c of diferencia(antes, nuevas)) cambios.push({ versionId: v.id, ...c });
  }
  return { partidas, composiciones, cambios, avisos };
}

// La regla de crearVersion (partidas.js), con salida para lo que no cierra.
function porRegla(l, b, origen, inicial, avisar) {
  if (b) {
    const hay = total(b.composicion);
    if (l.cabezas === hay) return normalizar(b.composicion);
    if (l.cabezas < hay) return repartir(b.composicion, hay - l.cabezas).queda;
    if (ES_CONTEO.has(origen)) return sumar(b.composicion, [{ partidaId: inicial(l.loteId), cabezas: l.cabezas - hay }]);
    if (origen === 'EVENTO') return agrandar(b.composicion, l.cabezas);
    avisar(`lote ${l.loteId}: aparecen ${l.cabezas - hay} cabezas sin saber de dónde (van a su existencia inicial)`);
    return sumar(b.composicion, [{ partidaId: inicial(l.loteId), cabezas: l.cabezas - hay }]);
  }
  if (!ES_CONTEO.has(origen)) avisar(`lote ${l.loteId}: aparece sin saber de dónde (va a su existencia inicial)`);
  return [{ partidaId: inicial(l.loteId), cabezas: l.cabezas, estimado: false }];
}
