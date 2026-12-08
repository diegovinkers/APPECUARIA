// La tabla única de la ficha del potrero (08/12): lo puro.
import { describe, expect, it } from 'vitest';
import { filasDelPotrero, filtrarFilas, filtroValido } from './filasPotrero';

const v = (id, fecha, creadoEn) => ({ clase: 'VERSION', id, fecha, creadoEn });
const historial = {
  // Como lo manda el servidor (ya ordenado): la versión 2 sin hora va después de la 3.
  filas: [v(3, '2026-11-20', '2026-11-20T15:00:00Z'), v(2, '2026-11-20'), { clase: 'EVENTO', id: 9, fecha: '2026-11-19' }, v(1, '2026-11-13')],
  lluvia: [{ id: 5, fecha: '2026-11-20', mm: 10, creadoEn: '2026-11-20T18:00:00Z' }, { id: 4, fecha: '2026-11-15', mm: 3 }],
  pasto: [
    { id: 8, fecha: '2026-11-21', altura: 'ALTO', momento: 'RECORRIDA' },
    { id: 7, fecha: '2026-11-20', altura: 'BAJO', momento: 'SALIDA' },
  ],
  usos: [{ uso: { nombre: 'Sorgo' }, desde: '2026-11-13', hasta: null }],
};
const claves = (filas) => filas.map((f) => `${f.clase}-${f.id}`);

describe('filasDelPotrero', () => {
  it('intercala lluvia, pasto (solo recorridas) y usos por fecha, sin cambiar el orden del servidor', () => {
    expect(claves(filasDelPotrero(historial))).toEqual([
      'PASTO-8',
      'LLUVIA-5',
      'VERSION-3',
      'VERSION-2',
      'EVENTO-9',
      'LLUVIA-4',
      'VERSION-1',
      'USO-2026-11-13',
    ]);
  });

  it('sin filas (servidor viejo) usa las versiones; sin historial, nada', () => {
    expect(claves(filasDelPotrero({ versiones: [{ id: 1, fecha: '2026-11-13' }] }))).toEqual(['VERSION-1']);
    expect(filasDelPotrero(null)).toEqual([]);
  });

  it('los filtros: movimientos, eventos y campo (lluvia, pasto y usos); otro valor = todo', () => {
    const filas = filasDelPotrero(historial);
    expect(filtrarFilas(filas, 'movimientos')).toHaveLength(3);
    expect(filtrarFilas(filas, 'eventos')).toHaveLength(1);
    expect(claves(filtrarFilas(filas, 'campo'))).toEqual(['PASTO-8', 'LLUVIA-5', 'LLUVIA-4', 'USO-2026-11-13']);
    expect(filtroValido('cualquiera')).toBe('');
    expect(filtrarFilas(filas, '')).toHaveLength(8);
  });
});
