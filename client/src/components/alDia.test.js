// Datos al día (bloque 8 de la noche del 12/12): los textos de cada celda.
import { describe, expect, it } from 'vitest';
import { celdasDeEstancia, textoHace, textoSemana } from './alDia';

describe('datos al día', () => {
  it('hace cuánto se anotó', () => {
    expect(textoHace(null)).toBe('Sin anotar');
    expect(textoHace(0)).toBe('Hoy');
    expect(textoHace(1)).toBe('Ayer');
    expect(textoHace(13)).toBe('Hace 13 días');
    expect(textoHace(21)).toBe('Hace 3 semanas');
    expect(textoSemana({ desde: '2026-12-07', hasta: '2026-12-13' })).toBe('Semana del 07/12 al 13/12');
  });

  it('las tres celdas: al día, el número y debajo el mes; atrasado, hace cuánto', () => {
    const alDia = celdasDeEstancia({
      pasto: { potreros: 58, semana: 12, mes: 30, ultima: '2026-12-10', dias: 2, atrasado: false },
      lluvia: { ultima: '2026-12-10', dias: 2, atrasado: false },
      recuento: { lotes: 32, contados: 5, ultima: '2026-12-05', dias: 7, atrasado: false },
    });
    expect(alDia).toEqual({
      pasto: { principal: '12 de 58', debajo: '30 en el mes', atrasado: false },
      lluvia: { principal: 'Hace 2 días', debajo: '10/12', atrasado: false },
      recuento: { principal: '5 de 32', debajo: 'lotes', atrasado: false },
    });
    const atrasado = celdasDeEstancia({
      pasto: { potreros: 10, semana: 0, mes: 0, ultima: '2026-11-10', dias: 32, atrasado: true },
      lluvia: { ultima: null, dias: null, atrasado: true },
      recuento: { lotes: 0, contados: 0, ultima: null, dias: null, atrasado: true },
    });
    expect(atrasado.pasto).toEqual({ principal: '0 de 10', debajo: 'Hace 4 semanas', atrasado: true });
    expect(atrasado.lluvia).toEqual({ principal: 'Sin anotar', debajo: '', atrasado: true });
    expect(atrasado.recuento).toEqual({ principal: 'Sin lotes', debajo: 'Sin anotar', atrasado: true });
  });
});
