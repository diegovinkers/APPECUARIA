// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import {
  esManga,
  guardarPorManga,
  leerPorManga,
  llevaManga,
  operacionesAbiertas,
  rutaAManga,
  rutaDespues,
  rutaEntradaManga,
  siguienteEnManga,
  textoDesde,
  textoEnLaManga,
  textoSigueAbierta,
} from './manga';

afterEach(() => window.localStorage.clear());

describe('manga', () => {
  it('qué es la Manga y quién la tiene', () => {
    expect(esManga({ tipo: 'MANGA' })).toBe(true);
    expect(esManga({ tipo: 'POTRERO' })).toBe(false);
    expect(llevaManga({ tipo: 'ESTANCIA' })).toBe(true);
    expect(llevaManga({ tipo: 'GRANJA' })).toBe(true);
    expect(llevaManga({ tipo: 'CONFINAMIENTO' })).toBe(false);
    expect(llevaManga(null)).toBe(false);
  });

  it('recuerda la última respuesta', () => {
    expect(leerPorManga()).toBeNull();
    guardarPorManga('manga');
    expect(leerPorManga()).toBe('manga');
    guardarPorManga('derecho');
    expect(leerPorManga()).toBe('derecho');
    window.localStorage.setItem('por-manga', 'otra cosa');
    expect(leerPorManga()).toBeNull();
  });

  it('las rutas', () => {
    expect(rutaAManga({ potreroId: 3, loteId: 7, sigue: 'mover' })).toBe('/pecuaria/mover?potrero=3&lote=7&manga=1&sigue=mover');
    expect(rutaAManga({ potreroId: 3, loteId: 7, sigue: 'salida:VENTA', operacionId: 45 })).toBe('/pecuaria/mover?potrero=3&lote=7&manga=1&sigue=salida%3AVENTA&operacion=45');
    expect(rutaEntradaManga({ campoId: 2, tipo: 'COMPRA' })).toBe('/pecuaria/registrar?efecto=ENTRA&manga=1&campo=2&tipo=COMPRA');
    expect(siguienteEnManga('mover', { mangaId: 9, loteId: 7 })).toBe('/pecuaria/mover?potrero=9&lote=7');
    expect(siguienteEnManga('categoria', { mangaId: 9, loteId: 7 })).toBe('/pecuaria/mover?potrero=9&lote=7&cambio=categoria');
    expect(siguienteEnManga('salida:MUERTE', { mangaId: 9, loteId: 7 })).toBe('/pecuaria/registrar?efecto=SALE&potrero=9&lote=7&tipo=MUERTE');
    expect(siguienteEnManga(null, { mangaId: 9, loteId: 7 })).toBeNull();
    expect(rutaDespues({ id: 45, tipo: 'MANGA' }, '/x')).toBe('/pecuaria/operaciones/45');
    expect(rutaDespues({ id: 46, tipo: 'SIMPLE' }, '/x')).toBe('/x');
    expect(rutaDespues(null, '/x')).toBe('/x');
  });

  it('los textos', () => {
    expect(textoDesde('2026-11-28', '2026-12-01')).toBe('hace 3 d');
    expect(textoDesde('2026-11-30', '2026-12-01')).toBe('desde ayer');
    expect(textoDesde('2026-12-01', '2026-12-01')).toBe('desde hoy');
    expect(textoDesde(null, '2026-12-01')).toBe('');
    expect(textoEnLaManga([{ categoria: 'Terneros', cabezas: 100 }, { categoria: 'Vacas', cabezas: 12 }, { categoria: 'Terneros', cabezas: 20 }])).toBe('120 Terneros · 12 Vacas');
    expect(textoSigueAbierta({ id: 45, estado: 'ABIERTA', cabezasEnManga: 100 })).toBe('La operación #45 sigue abierta: quedan 100 en la Manga.');
    expect(textoSigueAbierta({ id: 45, estado: 'CERRADA', cabezasEnManga: 0 })).toBe('');
  });

  it('las operaciones abiertas de una Manga o de varias', () => {
    const una = {
      campo: { id: 1, sigla: 'EJ', nombre: 'Estancia Ejemplo' },
      operaciones: [
        { operacion: { id: 45, titulo: 'Vacunación', estado: 'ABIERTA', creadoEn: '2026-11-28T12:40:00Z' }, desde: '2026-11-28', cabezas: 120, lotes: [{ categoria: 'Terneros', cabezas: 120 }] },
        { operacion: null, desde: null, cabezas: 5, lotes: [{ categoria: 'Vacas', cabezas: 5 }] },
      ],
    };
    // abierta y lotes: para "Manga abierta: 1 lote, desde las 09:40" del Inicio (11/12).
    expect(operacionesAbiertas(una)).toEqual([
      { id: 45, titulo: 'Vacunación', campo: una.campo, desde: '2026-11-28', abierta: '2026-11-28T12:40:00Z', cabezas: 120, lotes: 1, texto: '120 Terneros' },
    ]);
    expect(operacionesAbiertas([una, { campo: { id: 2 }, operaciones: [] }])).toHaveLength(1);
    expect(operacionesAbiertas(null)).toEqual([]);
  });
});
