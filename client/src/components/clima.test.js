import { describe, expect, it } from 'vitest';
import { debePreguntar, estanciasParaClima, estanciasQueAnota } from './clima.js';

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

  it('solo quien anota la lluvia en esa estancia: registra y la tiene asignada; el jefe (todas) no (noche del 12/12)', () => {
    const campos = [{ id: 1, tipo: 'ESTANCIA' }, { id: 2, tipo: 'ESTANCIA' }, { id: 3, tipo: 'CONFINAMIENTO' }];
    const capataz = { permisos: ['pecuaria:VER', 'pecuaria:CREAR'], campoIds: [2, 3] };
    expect(estanciasQueAnota(capataz, campos)).toEqual([{ id: 2, tipo: 'ESTANCIA' }]);
    expect(estanciasQueAnota({ ...capataz, todasLasEstancias: true }, campos)).toEqual([]);
    expect(estanciasQueAnota({ esSuperadmin: true, permisos: [] }, campos)).toEqual([]);
    expect(estanciasQueAnota({ permisos: ['pecuaria:VER'], campoIds: [1] }, campos)).toEqual([]);
    expect(estanciasQueAnota(null, campos)).toEqual([]);
  });

  it('los feedlots no tienen pregunta', () => {
    expect(estanciasParaClima([{ id: 1, tipo: 'ESTANCIA' }, { id: 2, tipo: 'CONFINAMIENTO' }])).toEqual([{ id: 1, tipo: 'ESTANCIA' }]);
  });
});
