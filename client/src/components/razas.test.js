import { describe, expect, it } from 'vitest';
import { categoriasDeRaza, coincideRaza, conRaza, filtrosRaza, mangaDeRaza, filtroDeRaza, razaSegunLista, motivoRaza, paraElegir, razasDelPotrero, hayDeRaza, marcaRaza, nombreFiltro, nombreRaza, potrerosConRaza, razaValida, stockDeRaza, textoRaza } from './razas';

const lote = (raza, cabezas) => ({ loteId: cabezas, raza, cabezas });

describe('razas (04/12)', () => {
  it('lo guardado: con forma de raza o null (todos); con la lista, solo las que existen', () => {
    expect(razaValida('WAGYU')).toBe('WAGYU');
    expect(razaValida('cualquier cosa')).toBeNull();
    expect(razaValida(null)).toBeNull();
    expect(razaSegunLista('ANGUS')).toBeNull();
    expect(razaSegunLista('WAGYU')).toBe('WAGYU');
    // RAZA con una sola raza de raza es esa raza.
    expect(razaSegunLista('RAZA')).toBe('WAGYU');
    expect(nombreRaza('GENERAL')).toBe('General');
  });

  it('el filtro de toda la app: Todos (verde), General (ocre) y Raza (azul)', () => {
    expect([null, 'GENERAL', 'WAGYU'].map((r) => filtroDeRaza(r).texto)).toEqual(['Todas', 'General', 'Wagyu']);
    expect([null, 'GENERAL', 'WAGYU'].map((r) => filtroDeRaza(r).tono)).toEqual(['todos', 'general', 'raza']);
    expect(filtroDeRaza('').texto).toBe('Todas');
    expect(nombreFiltro('WAGYU')).toBe('Wagyu');
    expect(nombreFiltro('GENERAL')).toBe('General');
  });

  it('con una segunda raza (ficticia): Raza = las dos, y cada una suelta', () => {
    const lista = [
      { clave: 'GENERAL', nombre: 'General' },
      { clave: 'WAGYU', nombre: 'Wagyu' },
      { clave: 'RAZA_PRUEBA', nombre: 'Raza Prueba' },
    ];
    expect(filtrosRaza(lista).map((f) => [f.valor, f.texto, f.tono])).toEqual([
      [null, 'Todas', 'todos'],
      ['GENERAL', 'General', 'general'],
      ['RAZA', 'Raza', 'raza'],
      ['WAGYU', 'Wagyu', 'raza'],
      ['RAZA_PRUEBA', 'Raza Prueba', 'raza'],
    ]);
    expect(coincideRaza('RAZA_PRUEBA', 'RAZA')).toBe(true);
    expect(coincideRaza('GENERAL', 'RAZA')).toBe(false);
    expect(razaSegunLista('RAZA', lista)).toBe('RAZA');
    const lotes = [lote('GENERAL', 10), lote('WAGYU', 5), lote('RAZA_PRUEBA', 3)];
    expect(stockDeRaza({ lotes, porRaza: { RAZA: { cabezas: 8 } } }, 'RAZA')).toMatchObject({ cabezas: 8, ocultos: 1 });
    expect(categoriasDeRaza([{ raza: 'GENERAL' }, { raza: 'WAGYU' }, { raza: 'RAZA_PRUEBA' }], 'RAZA')).toHaveLength(2);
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

describe('Wagyu y General nunca juntos: las listas para elegir (04/12)', () => {
  const pot = (id, ...lotes) => ({ id, nombre: String(id), stock: { cabezas: lotes.reduce((s, l) => s + l.cabezas, 0), lotes } });
  const G = pot(1, lote('GENERAL', 50));
  const W = pot(2, lote('WAGYU', 20));
  const V = pot(3);

  it('las razas de un potrero y el motivo para no llevar otra', () => {
    expect(razasDelPotrero(G)).toEqual(['GENERAL']);
    expect(razasDelPotrero(V)).toEqual([]);
    expect(motivoRaza(G, 'WAGYU')).toBe('tiene General');
    expect(motivoRaza(W, 'GENERAL')).toBe('tiene Wagyu');
    expect(motivoRaza(W, 'WAGYU')).toBeNull();
    expect(motivoRaza(V, 'WAGYU')).toBeNull();
    // Sin raza conocida, no se bloquea nada.
    expect(motivoRaza(G, undefined)).toBeNull();
  });

  it('con el filtro: los de esa raza y los vacíos; sin filtro, todos', () => {
    expect(paraElegir([G, W, V], 'WAGYU').map((p) => p.id)).toEqual([2, 3]);
    expect(paraElegir([G, W, V], 'GENERAL').map((p) => p.id)).toEqual([1, 3]);
    expect(paraElegir([G, W, V], null)).toEqual([G, W, V]);
    expect(paraElegir(null, 'WAGYU')).toBeNull();
  });

  it('las categorías de una raza (lo que no dice raza es General)', () => {
    const cats = [{ id: 1, nombre: 'Vacas', raza: 'GENERAL' }, { id: 2, nombre: 'Vacas Wagyu', raza: 'WAGYU' }, { id: 3, nombre: 'Toros' }];
    expect(categoriasDeRaza(cats, 'WAGYU').map((c) => c.id)).toEqual([2]);
    expect(categoriasDeRaza(cats, 'GENERAL').map((c) => c.id)).toEqual([1, 3]);
    expect(categoriasDeRaza(cats, null)).toBe(cats);
  });
});

describe('la Manga con el filtro de raza (04/12)', () => {
  const manga = {
    cabezas: 130,
    operaciones: [
      { id: 45, cabezas: 100, lotes: [{ id: 1, cabezas: 100, raza: 'GENERAL' }] },
      { id: 46, cabezas: 30, lotes: [{ id: 2, cabezas: 30, raza: 'WAGYU' }] },
    ],
  };
  it('sin filtro, igual', () => {
    expect(mangaDeRaza(manga, null)).toBe(manga);
  });
  it('con Wagyu, solo esa operación y sus cabezas', () => {
    const m = mangaDeRaza(manga, 'WAGYU');
    expect(m.cabezas).toBe(30);
    expect(m.operaciones.map((o) => o.id)).toEqual([46]);
  });
  it('un lote sin raza cuenta como General', () => {
    const m = mangaDeRaza({ operaciones: [{ id: 1, lotes: [{ cabezas: 5 }] }] }, 'GENERAL');
    expect(m.cabezas).toBe(5);
  });
});
