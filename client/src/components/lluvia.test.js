// Lluvia de los potreros (30/11): lo puro del front.
import { describe, expect, it } from 'vitest';
import { fechaDeAtajo, lecturasParaGuardar, mesesDeLluvia, numeroMm, resumenCarga, textoComparacion, textoMm, textoSemanasSinDato } from './lluvia';
import { rutaLluvia } from '../navegacion/menu';

const P = [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }];

describe('números', () => {
  it('numeroMm acepta coma decimal; vacío es null; lo inválido es NaN', () => {
    expect(numeroMm('12,5')).toBe(12.5);
    expect(numeroMm(' 20 ')).toBe(20);
    expect(numeroMm('0')).toBe(0);
    expect(numeroMm('')).toBeNull();
    expect(numeroMm('abc')).toBeNaN();
    expect(numeroMm('-3')).toBeNaN();
    expect(numeroMm('501')).toBeNaN();
  });

  it('textoMm', () => {
    expect(textoMm(20)).toBe('20 mm');
    expect(textoMm(12.5)).toBe('12,5 mm');
    expect(textoMm(null)).toBe('sin dato');
  });
});

describe('la carga', () => {
  it('lecturasParaGuardar: el para todos en los no corregidos; lo corregido manda; lo vaciado no se manda', () => {
    expect(lecturasParaGuardar(P, '20', { 2: '12,5', 3: '' })).toEqual([
      { potreroId: 1, mm: 20 },
      { potreroId: 2, mm: 12.5 },
      { potreroId: 4, mm: 20 },
    ]);
    // Sin para todos, solo los corregidos.
    expect(lecturasParaGuardar(P, '', { 4: '0' })).toEqual([{ potreroId: 4, mm: 0 }]);
  });

  it('resumenCarga: anotan, corregidos y sin dato (lo vaciado cuenta como sin dato)', () => {
    expect(resumenCarga(P, '20', { 2: '12,5', 3: '' })).toEqual({ anotan: 3, corregidos: 1, sinDato: 1 });
    expect(resumenCarga(P, '', {})).toEqual({ anotan: 0, corregidos: 0, sinDato: 4 });
    // Corregido al mismo valor que el para todos: no cuenta como corregido.
    expect(resumenCarga(P, '20', { 1: '20' })).toEqual({ anotan: 4, corregidos: 0, sinDato: 0 });
  });

  it('fechaDeAtajo', () => {
    expect(fechaDeAtajo('hoy', '2026-12-01')).toBe('2026-12-01');
    expect(fechaDeAtajo('ayer', '2026-12-01')).toBe('2026-11-30');
    expect(fechaDeAtajo('ayer', '2027-01-01')).toBe('2026-12-31');
  });
});

describe('la ficha', () => {
  it('textoComparacion: menos, más, igual; sin datos, null', () => {
    expect(textoComparacion(120, 141, 'La Gateada')).toBe('15 % menos que La Gateada (141 mm)');
    expect(textoComparacion(108, 100, 'Estancia Ejemplo')).toBe('8 % más que Estancia Ejemplo (100 mm)');
    expect(textoComparacion(101, 100, 'Estancia Ejemplo')).toBe('igual que Estancia Ejemplo (100 mm)');
    expect(textoComparacion(null, 100, 'X')).toBeNull();
    expect(textoComparacion(10, null, 'X')).toBeNull();
    expect(textoComparacion(10, 0, 'X')).toBeNull();
  });

  it('textoSemanasSinDato', () => {
    expect(textoSemanasSinDato({ semanas: 5, semanasConDato: 4 })).toBe('(1 semana sin dato)');
    expect(textoSemanasSinDato({ semanas: 5, semanasConDato: 3 })).toBe('(2 semanas sin dato)');
    expect(textoSemanasSinDato({ semanas: 5, semanasConDato: 5 })).toBe('');
  });

  it('rutaLluvia', () => {
    expect(rutaLluvia()).toBe('/pecuaria/lluvia/nueva');
    expect(rutaLluvia({ potrero: 8 })).toBe('/pecuaria/lluvia/nueva?potrero=8');
  });
});

describe('la sección de la ficha', () => {
  it('mesesDeLluvia agrupa por mes (lo más nuevo primero) con el total sin las anuladas', () => {
    const l = [
      { id: 4, fecha: '2026-11-30', mm: 50, anulada: false },
      { id: 3, fecha: '2026-11-30', mm: 99, anulada: true },
      { id: 2, fecha: '2026-11-04', mm: 20, anulada: false },
      { id: 1, fecha: '2026-10-28', mm: 0, anulada: false },
    ];
    expect(mesesDeLluvia(l).map((m) => [m.nombre, m.mm, m.lecturas.map((x) => x.id)])).toEqual([
      ['noviembre 2026', 70, [4, 3, 2]],
      ['octubre 2026', 0, [1]],
    ]);
    expect(mesesDeLluvia([])).toEqual([]);
  });
});
