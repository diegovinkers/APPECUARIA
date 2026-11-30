// Lluvia de los potreros (docs/superpowers/specs/2026-11-30-lluvia-design.md):
// las cuentas puras. Sin base de datos.
import { describe, expect, it } from 'vitest';
import { aguaCaidaM3, llevaLluvia, lluviaEntre, lunesDe, mediaEstancia, MM_MAXIMO, periodos } from '../src/pecuaria/lluvia.js';

describe('fechas', () => {
  it('lunesDe: el domingo es de la semana que empezó el lunes anterior', () => {
    expect(lunesDe('2026-11-30')).toBe('2026-11-30'); // lunes
    expect(lunesDe('2026-11-29')).toBe('2026-11-23'); // domingo
    expect(lunesDe('2027-01-02')).toBe('2026-12-28'); // cruza el año
  });

  it('periodos: ejercicio de julio a junio, año y mes', () => {
    const p = periodos('2026-11-30');
    expect(p.semana).toEqual({ desde: '2026-11-30', hasta: '2026-11-30' });
    expect(p.mes).toMatchObject({ desde: '2026-11-01', hasta: '2026-11-30', nombre: 'noviembre' });
    expect(p.ejercicio).toEqual({ desde: '2026-07-01', hasta: '2026-11-30', nombre: '2026-27' });
    expect(p.anio).toEqual({ desde: '2026-01-01', hasta: '2026-11-30', nombre: '2026' });
    expect(periodos('2026-06-30').ejercicio).toMatchObject({ desde: '2025-07-01', nombre: '2025-26' });
    expect(periodos('2026-07-01').ejercicio).toMatchObject({ desde: '2026-07-01', nombre: '2026-27' });
    expect(periodos('2026-11-29').semana).toEqual({ desde: '2026-11-23', hasta: '2026-11-29' });
  });
});

describe('lluviaEntre', () => {
  const L = [
    { fecha: '2026-11-04', mm: 50 },
    { fecha: '2026-11-04', mm: 20 }, // dos lecturas el mismo día
    { fecha: '2026-11-12', mm: 0 },
    { fecha: '2026-11-20', mm: 15, anulada: true },
    { fecha: '2026-10-30', mm: 8 }, // fuera de noviembre
  ];

  it('suma el período, sin las anuladas, y dice la última lluvia', () => {
    expect(lluviaEntre(L, '2026-11-01', '2026-11-30')).toEqual({
      mm: 70,
      conDato: true,
      semanas: 6,
      semanasConDato: 2,
      diasConLluvia: 1,
      ultima: { fecha: '2026-11-04', mm: 70 },
    });
  });

  it('el 0 es dato; sin lecturas es sin dato', () => {
    expect(lluviaEntre(L, '2026-11-09', '2026-11-15')).toMatchObject({ mm: 0, conDato: true, diasConLluvia: 0, ultima: null });
    expect(lluviaEntre(L, '2026-11-16', '2026-11-22')).toMatchObject({ mm: null, conDato: false, semanas: 1, semanasConDato: 0 });
  });

  it('una semana cortada por el mes solo cuenta lo que cae adentro', () => {
    // 26/10 al 01/11 es una semana; la lectura del 30/10 no es de noviembre.
    expect(lluviaEntre([{ fecha: '2026-10-30', mm: 8 }], '2026-11-01', '2026-11-30')).toMatchObject({ conDato: false, semanasConDato: 0, semanas: 6 });
  });

  it('redondea a un decimal (sin arrastrar errores de los decimales)', () => {
    expect(lluviaEntre([{ fecha: '2026-11-02', mm: 0.1 }, { fecha: '2026-11-03', mm: 0.2 }], '2026-11-01', '2026-11-30').mm).toBe(0.3);
  });
});

describe('estancia y agua', () => {
  it('mediaEstancia pondera por hectáreas y deja afuera a los sin dato', () => {
    expect(
      mediaEstancia([
        { hectareas: 100, mm: 30, conDato: true },
        { hectareas: 50, mm: 15, conDato: true },
        { hectareas: 80, mm: null, conDato: false },
      ]),
    ).toEqual({ mm: 25, min: 15, max: 30, potrerosConDato: 2 });
  });

  it('un potrero sin hectáreas cuenta para min/max pero no pesa', () => {
    expect(
      mediaEstancia([
        { hectareas: 100, mm: 30, conDato: true },
        { hectareas: null, mm: 60, conDato: true },
      ]),
    ).toEqual({ mm: 30, min: 30, max: 60, potrerosConDato: 2 });
    expect(
      mediaEstancia([
        { hectareas: null, mm: 10, conDato: true },
        { hectareas: 0, mm: 20, conDato: true },
      ]).mm,
    ).toBe(15);
    expect(mediaEstancia([{ hectareas: 10, mm: null, conDato: false }])).toEqual({ mm: null, min: null, max: null, potrerosConDato: 0 });
  });

  it('aguaCaidaM3: 1 mm en 1 ha = 10 m³', () => {
    expect(aguaCaidaM3(70, 100)).toBe(70000);
    expect(aguaCaidaM3(null, 100)).toBeNull();
    expect(aguaCaidaM3(70, null)).toBeNull();
  });

  it('llevaLluvia: los corrales y los feedlots no; el tope es 500 mm', () => {
    expect(llevaLluvia({ tipo: 'POTRERO', campo: { tipo: 'ESTANCIA' } })).toBe(true);
    expect(llevaLluvia({ tipo: 'CORRAL', campo: { tipo: 'ESTANCIA' } })).toBe(false);
    expect(llevaLluvia({ tipo: 'POTRERO', campo: { tipo: 'CONFINAMIENTO' } })).toBe(false);
    expect(MM_MAXIMO).toBe(500);
  });
});
