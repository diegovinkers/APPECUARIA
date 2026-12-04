import { describe, expect, it } from 'vitest';
import { conRaza, filtroDeRaza, hayDeRaza, marcaRaza, nombreFiltro, nombreRaza, potrerosConRaza, razaValida, stockDeRaza, textoRaza } from './razas';

const lote = (raza, cabezas) => ({ loteId: cabezas, raza, cabezas });

describe('razas (04/12)', () => {
  it('lo guardado: una raza que existe o null (todo)', () => {
    expect(razaValida('WAGYU')).toBe('WAGYU');
    expect(razaValida('ANGUS')).toBeNull();
    expect(razaValida(null)).toBeNull();
    expect(nombreRaza('GENERAL')).toBe('General');
  });

  it('el filtro de toda la app: T (Todo), G (General) y R (Raza)', () => {
    expect([null, 'GENERAL', 'WAGYU'].map((r) => filtroDeRaza(r).letra)).toEqual(['T', 'G', 'R']);
    expect(filtroDeRaza('').letra).toBe('T');
    expect(nombreFiltro('WAGYU')).toBe('Raza');
    expect(nombreFiltro('GENERAL')).toBe('General');
  });

  it('stockDeRaza: la ficha (lineas) con una raza elegida, y cuántos lotes no se ven', () => {
    const stock = { cabezas: 120, lineas: [lote('GENERAL', 80), lote('WAGYU', 40)], porRaza: { WAGYU: { cabezas: 40, cabHa: 0.4 } } };
    expect(stockDeRaza(stock, null, 'lineas')).toBe(stock);
    expect(stockDeRaza(stock, 'WAGYU', 'lineas')).toMatchObject({ cabezas: 40, cabHa: 0.4, lineas: [lote('WAGYU', 40)], ocultos: 1 });
    expect(stockDeRaza(stock, 'GENERAL', 'lineas')).toMatchObject({ cabezas: 0, cabHa: null, lineas: [lote('GENERAL', 80)], ocultos: 1 });
    expect(stockDeRaza(null, 'WAGYU')).toBeNull();
  });

  it('la tarjeta se parte solo si hay cabezas de raza', () => {
    expect(hayDeRaza([{ raza: 'GENERAL', cabezas: 100 }, { raza: 'WAGYU', cabezas: 0 }])).toBe(false);
    expect(hayDeRaza([{ raza: 'GENERAL', cabezas: 100 }, { raza: 'WAGYU', cabezas: 5 }])).toBe(true);
    expect(hayDeRaza(undefined)).toBe(false);
  });

  it('la marca del celular: nada sin Wagyu, W si es todo Wagyu, W 40 si está mezclado', () => {
    expect(marcaRaza([lote('GENERAL', 100)])).toBeNull();
    expect(marcaRaza([lote('WAGYU', 30)])).toBe('W');
    expect(marcaRaza([lote('GENERAL', 80), lote('WAGYU', 40)])).toBe('W 40');
    expect(marcaRaza([])).toBeNull();
  });

  it('la columna de la compu: Wagyu, General o Mixto', () => {
    expect(textoRaza([lote('GENERAL', 100)])).toBe('General');
    expect(textoRaza([lote('WAGYU', 30)])).toBe('Wagyu');
    expect(textoRaza([lote('GENERAL', 80), lote('WAGYU', 1040)])).toBe('Mixto · 1.040 Wagyu');
    expect(textoRaza([])).toBe('');
  });

  it('potrerosConRaza: algún potrero con Wagyu', () => {
    expect(potrerosConRaza([{ stock: { lotes: [lote('GENERAL', 5)] } }, { stock: null }])).toBe(false);
    expect(potrerosConRaza([{ stock: { lotes: [lote('WAGYU', 5)] } }])).toBe(true);
  });

  it('conRaza: el potrero solo con esa raza (lotes y cuentas del servidor); sin ella, vacío', () => {
    const p = {
      id: 1,
      stock: {
        cabezas: 120,
        cabHa: 1.2,
        lotes: [lote('GENERAL', 80), lote('WAGYU', 40)],
        porRaza: { GENERAL: { cabezas: 80, cabHa: 0.8 }, WAGYU: { cabezas: 40, cabHa: 0.4, kgPvHa: 200 } },
      },
    };
    expect(conRaza(p, null)).toBe(p);
    const w = conRaza(p, 'WAGYU');
    expect(w.stock).toMatchObject({ cabezas: 40, cabHa: 0.4, kgPvHa: 200 });
    expect(w.stock.lotes).toEqual([lote('WAGYU', 40)]);
    const solo = conRaza({ id: 2, stock: { cabezas: 10, lotes: [lote('GENERAL', 10)], porRaza: { GENERAL: { cabezas: 10 } } } }, 'WAGYU');
    expect(solo.stock).toMatchObject({ cabezas: 0, lotes: [], cabHa: null });
    expect(conRaza({ id: 3, stock: null }, 'WAGYU').stock).toBeNull();
  });
});
