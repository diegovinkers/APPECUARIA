import { describe, expect, it } from 'vitest';
import { debePreguntar, estanciasParaClima, hayPronostico } from './clima.js';

// La pregunta del clima con MET Norway (11/12): la decide el servidor.
describe('debePreguntar', () => {
  const clima = [
    { campoId: 1, preguntar: false, conPronostico: true },
    { campoId: 2, preguntar: true, conPronostico: true },
    { campoId: 3, preguntar: true, conPronostico: false },
  ];

  it('lo que dice el servidor; sin dato, se pregunta', () => {
    expect(debePreguntar(clima, 1)).toBe(false);
    expect(debePreguntar(clima, 2)).toBe(true);
    expect(debePreguntar(clima, 3)).toBe(true);
    expect(debePreguntar(clima, 9)).toBe(true);
    // Un servidor viejo (sin `clima`): todos los días, como antes.
    expect(debePreguntar(undefined, 1)).toBe(true);
  });

  it('"de prueba" mientras ninguna estancia tenga un dato del clima', () => {
    expect(hayPronostico(clima)).toBe(true);
    expect(hayPronostico([{ campoId: 3, preguntar: true, conPronostico: false }])).toBe(false);
    expect(hayPronostico(undefined)).toBe(false);
  });

  it('los feedlots no tienen pregunta', () => {
    expect(estanciasParaClima([{ id: 1, tipo: 'ESTANCIA' }, { id: 2, tipo: 'CONFINAMIENTO' }])).toEqual([{ id: 1, tipo: 'ESTANCIA' }]);
  });
});
