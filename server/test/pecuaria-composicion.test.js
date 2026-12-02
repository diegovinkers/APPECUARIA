// Composición por partida (plan 2026-12-02-partidas-fase1): las cuentas puras.
import { describe, expect, it } from 'vitest';
import {
  agrandar,
  aplanar,
  diferencia,
  ErrorComposicion,
  etiqueta,
  normalizar,
  reconstruir,
  repartir,
  restar,
  sumar,
  total,
  validar,
} from '../src/pecuaria/composicion.js';

const P = (partidaId, cabezas, estimado = false) => ({ partidaId, cabezas, estimado });

describe('normalizar, validar, sumar, restar', () => {
  it('junta la misma partida, saca los ceros y ordena', () => {
    expect(normalizar([P(2, 5), P(1, 3), P(2, 1, true), P(3, 0)])).toEqual([P(1, 3), P(2, 6, true)]);
  });

  it('validar: tiene que sumar las cabezas de la línea', () => {
    expect(validar([P(1, 30), P(2, 10)], 40)).toEqual([P(1, 30), P(2, 10)]);
    expect(() => validar([P(1, 30)], 40)).toThrow('La composición suma 30 y el lote tiene 40');
    expect(() => validar([P(1, 50), P(2, -10)], 40)).toThrow(ErrorComposicion);
  });

  it('sumar y restar', () => {
    expect(sumar([P(1, 30)], [P(1, 5), P(2, 10)])).toEqual([P(1, 35), P(2, 10)]);
    expect(restar([P(1, 30), P(2, 10, true)], [P(1, 30)])).toEqual([P(2, 10, true)]);
    expect(() => restar([P(1, 3)], [P(1, 4)])).toThrow('Se sacan más cabezas de una partida que las que tiene');
  });
});

describe('repartir', () => {
  it('una sola partida: exacto', () => {
    expect(repartir([P(1, 100)], 30)).toEqual({ sale: [P(1, 30)], queda: [P(1, 70)] });
  });

  it('se van todas: exacto, aunque haya varias partidas', () => {
    expect(repartir([P(1, 30), P(2, 10)], 40)).toEqual({ sale: [P(1, 30), P(2, 10)], queda: [] });
  });

  it('varias partidas: proporcional y marcado estimado', () => {
    // 30 y 10, salen 20 → 15 y 5.
    expect(repartir([P(1, 30), P(2, 10)], 20)).toEqual({ sale: [P(1, 15, true), P(2, 5, true)], queda: [P(1, 15, true), P(2, 5, true)] });
  });

  it('resto mayor; los empates van a la partida más vieja', () => {
    // 10/10/10, salen 2 → 0,67 cada una: el resto va a las dos más viejas.
    expect(repartir([P(3, 10), P(1, 10), P(2, 10)], 2).sale).toEqual([P(1, 1, true), P(2, 1, true)]);
    // 7 y 3, sale 1 → 0,7 y 0,3: la de más resto.
    expect(repartir([P(1, 7), P(2, 3)], 1).sale).toEqual([P(1, 1, true)]);
    // Siempre suma lo que sale.
    for (const n of [1, 5, 13, 29, 37]) expect(total(repartir([P(1, 17), P(2, 13), P(3, 7)], n).sale)).toBe(n);
  });

  it('a mano: exacto, y controla lo que hay', () => {
    expect(repartir([P(1, 30), P(2, 10)], 12, [{ partidaId: 2, cabezas: 10 }, { partidaId: 1, cabezas: 2 }])).toEqual({
      sale: [P(1, 2), P(2, 10)],
      queda: [P(1, 28)],
    });
    expect(() => repartir([P(1, 30)], 5, [{ partidaId: 1, cabezas: 4 }])).toThrow('El reparto suma 4 y salen 5');
    expect(() => repartir([P(1, 30)], 5, [{ partidaId: 9, cabezas: 5 }])).toThrow('El lote no tiene animales de esa partida');
    expect(() => repartir([P(1, 3), P(2, 30)], 5, [{ partidaId: 1, cabezas: 5 }])).toThrow(ErrorComposicion);
  });

  it('no saca más de lo que hay', () => {
    expect(() => repartir([P(1, 3)], 4)).toThrow('Se quieren sacar 4 y hay 3');
  });

  it('agrandar (recuento con más cabezas): proporcional y estimado', () => {
    expect(agrandar([P(1, 30)], 33)).toEqual([P(1, 33)]);
    expect(agrandar([P(1, 30), P(2, 10)], 44)).toEqual([P(1, 33, true), P(2, 11, true)]);
    expect(total(agrandar([P(1, 17), P(2, 13), P(3, 7)], 41))).toBe(41);
    expect(() => agrandar([], 3)).toThrow(ErrorComposicion);
  });

  it('lo estimado sigue estimado', () => {
    expect(repartir([P(1, 30, true)], 10)).toEqual({ sale: [P(1, 10, true)], queda: [P(1, 20, true)] });
  });
});

describe('diferencia y reconstruir', () => {
  const L = (loteId, categoriaId, composicion) => ({ loteId, categoriaId, cabezas: total(composicion), composicion });

  it('salen 20 de un lote con dos partidas', () => {
    const antes = [L(7, 1, [P(1, 30), P(2, 10)])];
    const despues = [L(7, 1, [P(1, 15), P(2, 5)])];
    expect(diferencia(antes, despues)).toEqual([
      { loteId: 7, partidaId: 1, categoriaId: 1, cabezas: -15, estimado: false },
      { loteId: 7, partidaId: 2, categoriaId: 1, cabezas: -5, estimado: false },
    ]);
  });

  it('un cambio de categoría son dos renglones de la misma partida', () => {
    expect(diferencia([L(7, 1, [P(1, 30)])], [L(7, 2, [P(1, 30)])])).toEqual([
      { loteId: 7, partidaId: 1, categoriaId: 1, cabezas: -30, estimado: false },
      { loteId: 7, partidaId: 1, categoriaId: 2, cabezas: 30, estimado: false },
    ]);
  });

  it('una pesada (mismas cabezas) no deja detalle', () => {
    expect(diferencia([L(7, 1, [P(1, 30)])], [L(7, 1, [P(1, 30)])])).toEqual([]);
  });

  it('sumar todos los detalles da la foto de hoy', () => {
    const fotos = [
      [],
      [L(7, 1, [P(1, 40)])], // planilla
      [L(7, 1, [P(1, 30)]), L(8, 1, [P(1, 10)])], // se separan 10
      [L(7, 1, [P(1, 30), P(2, 5, true)]), L(8, 1, [P(1, 10)])], // entran 5 comprados
      [L(7, 2, [P(1, 30), P(2, 5, true)]), L(8, 1, [P(1, 10)])], // cambio de categoría
    ];
    const cambios = fotos.slice(1).flatMap((f, i) => diferencia(fotos[i], f));
    expect(reconstruir(cambios)).toEqual(aplanar(fotos.at(-1)));
  });
});

describe('etiqueta', () => {
  const partidas = new Map([
    [1, { origen: 'NACIDO', zafra: { nombre: '26' } }],
    [2, { origen: 'COMPRADO', zafra: { nombre: '27' } }],
    [3, { origen: 'EXISTENCIA_INICIAL', zafra: null }],
    [4, { origen: 'NACIDO', zafra: { nombre: '26' } }],
    [5, { origen: 'COMPRADO', zafra: null }],
    [6, { origen: 'EXISTENCIA_INICIAL', zafra: { nombre: '25' } }],
  ]);

  it('una sola zafra: sin números', () => {
    expect(etiqueta([P(1, 30), P(4, 5)], partidas)).toBe('del 26');
    expect(etiqueta([P(5, 30)], partidas)).toBe('comprados');
    expect(etiqueta([P(6, 30)], partidas)).toBe('del 25');
  });

  it('lo que ya estaba, sin datos: no se muestra', () => {
    expect(etiqueta([P(3, 30)], partidas)).toBeNull();
    expect(etiqueta([], partidas)).toBeNull();
  });

  it('varias: "30 del 26 y 10 del 27", primero las zafras', () => {
    expect(etiqueta([P(1, 30), P(2, 10)], partidas)).toBe('30 del 26 y 10 del 27');
    expect(etiqueta([P(3, 4), P(1, 30), P(2, 10)], partidas)).toBe('30 del 26, 10 del 27 y 4 sin dato');
  });

  it('"≈" en lo estimado', () => {
    expect(etiqueta([P(1, 24, true), P(5, 6)], partidas)).toBe('≈24 del 26 y 6 comprados');
  });
});
