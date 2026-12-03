// @vitest-environment jsdom
// Mover entre campos (lotes en grupos, 02/12): los que van siguen siendo del
// mismo lote; nunca un lote nuevo con nombre.
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../api/pecuaria', () => ({}));
const { comoLlegan } = await import('./MoverEntreCamposPage.jsx');

describe('mover entre campos: cómo llegan', () => {
  const lote = { loteId: 11, categoriaId: 1, cabezas: 100 };
  it('todas: el grupo entero; una parte: un grupo del mismo lote', () => {
    expect(comoLlegan(lote, 100, '')).toEqual({ modo: 'ENTERO' });
    expect(comoLlegan(lote, 40, '')).toEqual({ modo: 'NUEVO', mismoLote: true });
  });
  it('la categoría va solo si cambia', () => {
    expect(comoLlegan(lote, 40, '1')).toEqual({ modo: 'NUEVO', mismoLote: true });
    expect(comoLlegan(lote, 40, '2')).toEqual({ modo: 'NUEVO', mismoLote: true, categoriaId: 2 });
    expect(comoLlegan(lote, 100, '2')).toEqual({ modo: 'ENTERO', categoriaId: 2 });
  });
});
