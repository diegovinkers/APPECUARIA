// El descanso de un potrero no cuenta la ida y vuelta a la Manga dentro de una
// misma operación (diseño 2026-11-30-operaciones §6.8).
import { describe, expect, it } from 'vitest';
import { descanso } from '../src/pecuaria/pasto.js';

describe('descanso con la Manga', () => {
  const v = (fecha, cabezas, origen = 'MOVIMIENTO', manga) => ({ fecha, cabezas, origen, ...(manga && { manga }) });

  it('ir a la Manga y volver en la misma operación no es descanso', () => {
    const versiones = [v('2026-11-01', 120, 'PLANILLA'), v('2026-11-20', 0, 'MOVIMIENTO', { operacionId: 7, sentido: 'IDA' }), v('2026-11-22', 115, 'MOVIMIENTO', { operacionId: 7, sentido: 'VUELTA' })];
    expect(descanso(versiones, '2026-11-30')).toMatchObject({ conGanado: true, desde: '2026-11-01', masDe: true });
  });

  it('sin la marca de la ida, como siempre: con ganado desde que volvieron', () => {
    const versiones = [v('2026-11-01', 120, 'PLANILLA'), v('2026-11-20', 0), v('2026-11-22', 115, 'MOVIMIENTO', { operacionId: 7, sentido: 'VUELTA' })];
    expect(descanso(versiones, '2026-11-30')).toMatchObject({ conGanado: true, desde: '2026-11-22', masDe: false });
  });

  it('si siguen en la Manga, el potrero está vacío desde que se fueron', () => {
    const versiones = [v('2026-11-01', 120, 'PLANILLA'), v('2026-11-20', 0, 'MOVIMIENTO', { operacionId: 7, sentido: 'IDA' })];
    expect(descanso(versiones, '2026-11-30')).toMatchObject({ conGanado: false, desde: '2026-11-20', dias: 10 });
  });

  it('volver de otra operación no tapa el vacío', () => {
    const versiones = [v('2026-11-01', 120, 'PLANILLA'), v('2026-11-20', 0, 'MOVIMIENTO', { operacionId: 7, sentido: 'IDA' }), v('2026-11-22', 30, 'MOVIMIENTO', { operacionId: 8, sentido: 'VUELTA' })];
    expect(descanso(versiones, '2026-11-30')).toMatchObject({ conGanado: true, desde: '2026-11-22' });
  });
});
