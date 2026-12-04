// Ver las partidas (plan 2026-12-02-partidas-fase2, paso 1): de qué son los
// animales de cada lote, para las pantallas. Solo lee: lo cargado antes de las
// partidas sin composición (no debería quedar después de la migración) se ve
// como "sin dato" y no se completa acá.
import { etiqueta, gruposDePartidas, textoDeGrupos } from './composicion.js';
import { etiquetaAparte, zafraPrincipal } from './apartes.js';

const fechaUY = (d) => (d ? d.toISOString().slice(0, 10).split('-').reverse().join('/') : null);

// Lo que se lee de cada partida.
export const PARTIDA_SELECT = {
  id: true,
  origen: true,
  zafra: { select: { nombre: true } },
  nacimientoDesde: true,
  nacimientoHasta: true,
  certeza: true,
  fuente: true,
  fechaCompra: true,
  loteInicialId: true,
};

// Para sumar a un select de VersionStockLinea.
export const COMPOSICION_SELECT = {
  composicion: { select: { partidaId: true, cabezas: true, estimado: true, partida: { select: PARTIDA_SELECT } }, orderBy: { partidaId: 'asc' } },
};

// Cuándo nacieron, en texto ("el 15/09/2026", "entre el 01/09/2026 y el 30/09/2026").
function nacimiento(p) {
  if (!p.nacimientoDesde) return null;
  const desde = fechaUY(p.nacimientoDesde);
  const hasta = fechaUY(p.nacimientoHasta ?? p.nacimientoDesde);
  return desde === hasta ? `el ${desde}` : `entre el ${desde} y el ${hasta}`;
}

// De dónde vienen, en una línea, para la ficha del lote.
export function describirPartida(p) {
  const partes = [];
  const nac = nacimiento(p);
  if (p.loteInicialId != null) {
    partes.push('Ya estaban');
    if (p.origen === 'NACIDO') partes.push('nacidos acá');
    if (p.origen === 'COMPRADO') partes.push('comprados');
  } else if (p.origen === 'NACIDO') partes.push(nac ? `Nacidos acá ${nac}` : 'Nacidos acá');
  else if (p.origen === 'COMPRADO') partes.push(p.fechaCompra ? `Comprados el ${fechaUY(p.fechaCompra)}` : 'Comprados');
  else if (p.origen === 'TRASLADO') partes.push('Traídos de otro campo');
  if (nac && !(p.loteInicialId == null && p.origen === 'NACIDO')) partes.push(`nacidos ${nac}`);
  if (p.zafra?.nombre) partes.push(`zafra ${p.zafra.nombre}`);
  if (p.loteInicialId != null && partes.length === 1) partes.push('sin dato');
  return partes.join(' · ');
}

// Qué le falta a una partida (para "Completar"): los campos en "no sé".
export function faltaDe(p) {
  const falta = [];
  if (p.origen === 'EXISTENCIA_INICIAL') falta.push('origen');
  if (!p.zafra) falta.push('zafra');
  if (!p.nacimientoDesde) falta.push('nacimiento');
  if (p.origen === 'COMPRADO' && !p.fechaCompra) falta.push('compra');
  return falta;
}

const iso = (d) => (d ? d.toISOString().slice(0, 10) : null);

// Las partidas de una línea leída con COMPOSICION_SELECT:
// { partidas: [{ id, origen, zafra, cabezas, estimado, texto, ... }], partidasTexto }.
export function partidasDeLinea(linea) {
  const comp = linea.composicion ?? [];
  const mapa = new Map(comp.map((c) => [c.partidaId, c.partida]));
  return {
    partidas: comp.map(({ partida: p, cabezas, estimado }) => ({
      id: p.id,
      origen: p.origen,
      yaEstaban: p.loteInicialId != null,
      zafra: p.zafra?.nombre ?? null,
      nacimientoDesde: iso(p.nacimientoDesde),
      nacimientoHasta: iso(p.nacimientoHasta),
      certeza: p.certeza,
      fechaCompra: iso(p.fechaCompra),
      cabezas,
      estimado,
      texto: describirPartida(p),
      falta: faltaDe(p),
    })),
    partidasTexto: etiqueta(comp, mapa),
  };
}

// La línea de un lote en una foto, con su composición y cada partida (solo
// lee; null si no está).
export async function lineaConPartidas(db, versionId, loteId) {
  if (versionId == null) return null;
  const l = await db.versionStockLinea.findFirst({ where: { versionId, loteId }, select: { cabezas: true, ...COMPOSICION_SELECT } });
  return l ?? null;
}

// Lo que sale en un movimiento, en texto: "Salen ≈24 del 26 y ≈6 del 27".
// comp: la composición del lote (con partida); sale: [{ partidaId, cabezas, estimado }].
export function textoSale(comp, sale) {
  const partes = gruposDePartidas(sale, new Map(comp.map((c) => [c.partidaId, c.partida])));
  return partes.length ? `Salen ${textoDeGrupos(partes)}` : null;
}

// Suma el aparte vigente (fase 2) a lo que da partidasDeLinea: { aparte, aparteTexto }
// ("punta del 27": con la zafra de la partida más grande).
export function conAparte(conPartidas, aparte) {
  return { ...conPartidas, aparte: aparte ?? null, aparteTexto: aparte ? etiquetaAparte(aparte.tamano, zafraPrincipal(conPartidas.partidas)) : null };
}
