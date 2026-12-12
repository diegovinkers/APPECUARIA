// @vitest-environment jsdom
// Mover con el pasto (26/11): opcional, del potrero que dejan y del que
// llegan; no en el mismo potrero ni en los corrales.
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  getPotrero: vi.fn(),
  getPotreros: vi.fn(),
  getCategorias: vi.fn(),
  vistaPreviaMovimiento: vi.fn(),
  registrarMovimiento: vi.fn(),
}));
vi.mock('../api/pecuaria', () => api);

const { default: MoverPage, repartoListo, modoDe, juntosEnDestino, fraseMover, botonMover } = await import('./MoverPage.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const linea = { loteId: 7, lote: 'A', familiaId: 7, categoriaId: 3, categoria: 'Terneros', cabezas: 100, pesoPromedioKg: 180 };
const P1 = { id: 1, nombre: '1', campoId: 1, tipo: 'POTRERO', llevaPasto: true, usoActual: null, stock: { cabezas: 100, lineas: [linea] } };
const P2 = { id: 2, nombre: '2', campoId: 1, tipo: 'POTRERO', llevaPasto: true, usoActual: null, stock: null };
const C3 = { id: 3, nombre: 'Corral 1', campoId: 1, tipo: 'CORRAL', llevaPasto: false, usoActual: null, stock: null };
const POTREROS = { 1: P1, 2: P2, 3: C3 };
const lado = (potrero) => ({ potrero, antes: { cabezas: 0, cabHa: null }, despues: { cabezas: 0, cabHa: null }, lineas: [] });

describe('mover: el pasto', () => {
  let contenedor;
  let root;
  beforeEach(() => {
    contenedor = document.createElement('div');
    document.body.appendChild(contenedor);
    root = createRoot(contenedor);
    api.getPotrero.mockImplementation((id) => Promise.resolve({ data: POTREROS[Number(id)] }));
    api.getPotreros.mockResolvedValue({ data: Object.values(POTREROS) });
    api.getCategorias.mockResolvedValue({ data: [{ id: 3, nombre: 'Terneros', activo: true }, { id: 4, nombre: 'Novillos', activo: true }] });
    api.vistaPreviaMovimiento.mockReset().mockImplementation((cuerpo) =>
      Promise.resolve({
        data: {
          origen: lado('1'),
          destino: cuerpo.destinoPotreroId === 1 ? null : lado('2'),
          loteDestino: 'A',
          avisos: [],
          pasto: cuerpo.pastoOrigen || cuerpo.pastoDestino ? { ...(cuerpo.pastoOrigen && { salida: 'Bajo en 1' }), ...(cuerpo.pastoDestino && { entrada: 'Alto en 2' }) } : null,
        },
      }),
    );
  });
  afterEach(() => {
    act(() => root.unmount());
    contenedor.remove();
  });
  const montar = async (ruta = '/pecuaria/mover?potrero=1&lote=7') => {
    act(() =>
      root.render(
        <MemoryRouter initialEntries={[ruta]}>
          <Routes>
            <Route path="/pecuaria/mover" element={<MoverPage />} />
          </Routes>
        </MemoryRouter>,
      ),
    );
    await act(async () => {});
  };
  // Espera la vista previa (se pide 350 ms después del último cambio).
  const esperarPrevia = () => act(() => new Promise((r) => setTimeout(r, 450)));
  const todas = () => act(() => [...contenedor.querySelectorAll('button')].find((b) => b.textContent === 'Todas').click());
  const destino = async (id) => {
    const select = contenedor.querySelector('[aria-label="Potrero de destino"]');
    await act(async () => {
      select.value = String(id);
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await act(async () => {});
  };
  const grupo = (etiqueta) => contenedor.querySelector(`[role="group"][aria-label="${etiqueta}"]`);
  const elegir = (etiqueta, t) => act(() => [...grupo(etiqueta).querySelectorAll('button')].find((b) => b.textContent.startsWith(t)).click());

  it('a otro potrero: pide el pasto de los dos (opcional) y lo manda', async () => {
    await montar();
    await todas();
    await destino(2);
    expect(contenedor.querySelector('[aria-label="Pasto"]').textContent).toMatch(/3\. Pasto \(opcional\)/);
    expect(grupo('Pasto en 1 al salir')).not.toBeNull();
    expect(grupo('Pasto en 2 al entrar')).not.toBeNull();
    // Sin tocarlo, no va.
    await esperarPrevia();
    expect(api.vistaPreviaMovimiento.mock.calls.at(-1)[0]).not.toHaveProperty('pastoOrigen');
    elegir('Pasto en 1 al salir', 'Bajo');
    elegir('Pasto en 2 al entrar', 'Alto');
    await esperarPrevia();
    expect(api.vistaPreviaMovimiento.mock.calls.at(-1)[0]).toMatchObject({ modo: 'ENTERO', pastoOrigen: 'BAJO', pastoDestino: 'ALTO' });
    expect(contenedor.querySelector('[data-testid="pasto-previa"]').textContent).toBe('Pasto: Bajo en 1 al salir · Alto en 2 al entrar');
    // Sacarlo (tocar de nuevo) lo saca del cuerpo.
    elegir('Pasto en 2 al entrar', 'Alto');
    await esperarPrevia();
    const ultimo = api.vistaPreviaMovimiento.mock.calls.at(-1)[0];
    expect(ultimo.pastoOrigen).toBe('BAJO');
    expect(ultimo).not.toHaveProperty('pastoDestino');
  });

  it('más cabezas que las del lote: una sola línea y sin pedir la vista previa (revisión del 11/12)', async () => {
    await montar();
    const input = contenedor.querySelector('[aria-label="Cabezas a mover"]');
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    await act(async () => {
      setter.call(input, '250');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await destino(2);
    await esperarPrevia();
    expect(contenedor.querySelector('[data-testid="cabezas-de-mas"]').textContent).toBe('El lote tiene 100 cabezas, pusiste 250');
    expect(contenedor.querySelector('[data-testid="mismo-lote"]')).toBeNull();
    expect(api.vistaPreviaMovimiento).not.toHaveBeenCalled();
    expect(contenedor.textContent.match(/tiene 100/g)).toHaveLength(1);
  });

  it('Wagyu y General nunca juntos: el destino de la otra raza se ve en gris, con el motivo', async () => {
    const W = { id: 4, nombre: 'W', campoId: 1, tipo: 'POTRERO', usoActual: null, stock: { cabezas: 20, lotes: [{ loteId: 9, categoria: 'Vacas Wagyu', raza: 'WAGYU', cabezas: 20 }] } };
    api.getPotreros.mockResolvedValue({ data: [...Object.values(POTREROS), W] });
    POTREROS[1] = { ...P1, stock: { ...P1.stock, lineas: [{ ...linea, raza: 'GENERAL' }] } };
    try {
      await montar();
      const opcion = [...contenedor.querySelectorAll('[aria-label="Potrero de destino"] option')].find((o) => o.value === '4');
      expect(opcion.disabled).toBe(true);
      expect(opcion.textContent).toMatch(/— no: tiene Wagyu$/);
      const libre = [...contenedor.querySelectorAll('[aria-label="Potrero de destino"] option')].find((o) => o.value === '2');
      expect(libre.disabled).toBe(false);
    } finally {
      POTREROS[1] = P1;
    }
  });

  it('a un corral: solo el del potrero que dejan', async () => {
    await montar();
    await todas();
    await destino(3);
    expect(grupo('Pasto en 1 al salir')).not.toBeNull();
    expect(grupo('Pasto en Corral 1 al entrar')).toBeNull();
  });

  it('un cambio de categoría (mismo potrero) no pide pasto', async () => {
    await montar('/pecuaria/mover?potrero=1&lote=7&cambio=categoria');
    await act(async () => {});
    expect(contenedor.querySelector('h1').textContent).toBe('Cambiar categoría');
    expect(contenedor.querySelector('[aria-label="Pasto"]')).toBeNull();
  });
});

// Operaciones, fase 3: el primer paso por la Manga y mover desde la Manga.
describe('mover: la Manga', () => {
  let contenedor;
  let root;
  const enManga = { loteId: 9, lote: 'A · Manga', familiaId: 7, categoriaId: 3, categoria: 'Terneros', cabezas: 30, pesoPromedioKg: 180 };
  const MANGA = { id: 99, nombre: 'Manga', campoId: 1, tipo: 'MANGA', llevaPasto: false, usoActual: null, stock: { cabezas: 30, lineas: [enManga] } };
  const P1 = { id: 1, nombre: '1', campoId: 1, campo: { nombre: 'Estancia Ejemplo' }, tipo: 'POTRERO', llevaPasto: true, usoActual: null, stock: { cabezas: 100, lineas: [linea] } };
  const P2 = { id: 2, nombre: '2', campoId: 1, tipo: 'POTRERO', llevaPasto: true, usoActual: null, stock: null };
  const LUGARES = { 1: P1, 2: P2, 99: MANGA };

  // A dónde fue después de confirmar.
  function Lugar() {
    const { pathname, search, state } = useLocation();
    return (
      <p data-testid="lugar" data-aviso={state?.aviso ?? ''}>
        {pathname + search}
      </p>
    );
  }
  beforeEach(() => {
    contenedor = document.createElement('div');
    document.body.appendChild(contenedor);
    root = createRoot(contenedor);
    api.getPotrero.mockImplementation((id) => Promise.resolve({ data: LUGARES[Number(id)] }));
    api.getPotreros.mockResolvedValue({ data: [P1, P2] });
    api.getCategorias.mockResolvedValue({ data: [{ id: 3, nombre: 'Terneros', activo: true }] });
    api.vistaPreviaMovimiento.mockReset().mockResolvedValue({ data: { origen: lado('1'), destino: lado('Manga'), loteDestino: 'A', avisos: [], pasto: null } });
    api.registrarMovimiento.mockReset();
  });
  afterEach(() => {
    act(() => root.unmount());
    contenedor.remove();
  });
  const montar = async (inicial) => {
    act(() =>
      root.render(
        <MemoryRouter initialEntries={[inicial]}>
          <Routes>
            <Route path="/pecuaria/mover" element={<MoverPage />} />
            <Route path="*" element={<Lugar />} />
          </Routes>
        </MemoryRouter>,
      ),
    );
    await act(async () => {});
  };
  const esperarPrevia = () => act(() => new Promise((r) => setTimeout(r, 450)));
  const boton = (t) => [...contenedor.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(t));
  const lugar = () => contenedor.querySelector('[data-testid="lugar"]');

  it('por la Manga: no elige destino, manda porManga y sigue con lo elegido en el "+"', async () => {
    await montar('/pecuaria/mover?potrero=1&lote=7&manga=1&sigue=salida%3AVENTA&operacion=45');
    expect(contenedor.querySelector('h1').textContent).toBe('Llevar a la Manga');
    expect(contenedor.querySelector('[aria-label="Potrero de destino"]')).toBeNull();
    const caja = contenedor.querySelector('[aria-label="A la Manga"]').textContent;
    expect(caja).toContain('Van a la Manga de Estancia Ejemplo');
    expect(caja).toContain('Se suman a lo que se está haciendo en la Manga.');
    expect(caja).toContain('Después: la salida.');
    // El pasto del potrero que dejan, sí.
    expect(contenedor.querySelector('[role="group"][aria-label="Pasto en 1 al salir"]')).not.toBeNull();
    await act(async () => boton('Todas').click());
    await esperarPrevia();
    expect(api.vistaPreviaMovimiento.mock.calls.at(-1)[0]).toEqual({ fecha: expect.any(String), loteOrigenId: 7, cabezas: 100, pesoPromedioKg: null, nota: '', porManga: true, operacionId: 45 });

    api.registrarMovimiento.mockResolvedValue({
      data: {
        movimiento: { cabezas: 100, categoriaOrigen: 'Terneros', loteDestinoId: 7, potreroDestinoId: 99, aLaManga: true },
        operacion: { id: 45, tipo: 'MANGA', estado: 'ABIERTA', cabezasEnManga: 130 },
      },
    });
    await act(async () => boton('Llevar a la Manga').click());
    await act(async () => {});
    // Siguió a la venta, desde la Manga.
    expect(lugar().textContent).toBe('/pecuaria/registrar?efecto=SALE&potrero=99&lote=7&tipo=VENTA');
    expect(lugar().dataset.aviso).toBe('En la Manga: 100 Terneros. Ahora, la salida.');
  });

  it('por la Manga sin nada que seguir: a la ficha de la operación', async () => {
    await montar('/pecuaria/mover?potrero=1&lote=7&manga=1');
    await act(async () => boton('Todas').click());
    await esperarPrevia();
    api.registrarMovimiento.mockResolvedValue({
      data: { movimiento: { cabezas: 100, categoriaOrigen: 'Terneros', loteDestinoId: 7, potreroDestinoId: 99 }, operacion: { id: 46, tipo: 'MANGA', estado: 'ABIERTA', cabezasEnManga: 100 } },
    });
    await act(async () => boton('Llevar a la Manga').click());
    await act(async () => {});
    expect(lugar().textContent).toBe('/pecuaria/operaciones/46');
  });

  it('desde la Manga: se puede apartar ahí mismo; no pide pasto de la Manga', async () => {
    await montar('/pecuaria/mover?potrero=99&lote=9');
    expect(contenedor.querySelector('h1').textContent).toBe('Sacar de la Manga');
    const opciones = [...contenedor.querySelectorAll('[aria-label="Potrero de destino"] option')].map((o) => o.textContent);
    expect(opciones[1]).toBe('Manga (apartar acá)');
    const select = contenedor.querySelector('[aria-label="Potrero de destino"]');
    await act(async () => {
      select.value = '2';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await act(async () => {});
    expect(contenedor.querySelector('[role="group"][aria-label="Pasto en Manga al salir"]')).toBeNull();
    expect(contenedor.querySelector('[role="group"][aria-label="Pasto en 2 al entrar"]')).not.toBeNull();
  });
});

describe('mover: el reparto de partidas a mano', () => {
  it('sirve solo si suma lo que sale', () => {
    expect(repartoListo(null, 10)).toBeNull();
    expect(repartoListo({ 1: '4', 2: '6' }, 10)).toEqual([
      { partidaId: 1, cabezas: 4 },
      { partidaId: 2, cabezas: 6 },
    ]);
    expect(repartoListo({ 1: '4', 2: '5' }, 10)).toBeNull();
    expect(repartoListo({ 1: '10', 2: '' }, 10)).toEqual([{ partidaId: 1, cabezas: 10 }]);
  });
});

// Lotes en grupos (02/12): mover nunca crea un lote ni junta dos lotes. Los
// que van siguen siendo del mismo lote; la categoría se puede cambiar.
describe('mover: los que van siguen siendo del mismo lote', () => {
  let contenedor;
  let root;
  const deA = { loteId: 8, lote: 'A', familiaId: 7, categoriaId: 3, categoria: 'Terneros', cabezas: 30, pesoPromedioKg: 180 };
  const otroLote = { loteId: 20, lote: 'B', familiaId: 20, categoriaId: 3, categoria: 'Terneros', cabezas: 50, pesoPromedioKg: 170 };
  const Q1 = { id: 1, nombre: '1', campoId: 1, tipo: 'POTRERO', llevaPasto: true, usoActual: null, stock: { cabezas: 100, lineas: [linea] } };
  const Q2 = { id: 2, nombre: '2', campoId: 1, tipo: 'POTRERO', llevaPasto: true, usoActual: null, stock: { cabezas: 80, lineas: [deA, otroLote] } };
  const LUGARES = { 1: Q1, 2: Q2 };
  beforeEach(() => {
    contenedor = document.createElement('div');
    document.body.appendChild(contenedor);
    root = createRoot(contenedor);
    api.getPotrero.mockImplementation((id) => Promise.resolve({ data: LUGARES[Number(id)] }));
    api.getPotreros.mockResolvedValue({ data: [Q1, Q2] });
    api.getCategorias.mockResolvedValue({ data: [{ id: 3, nombre: 'Terneros', activo: true }, { id: 4, nombre: 'Novillos', activo: true }] });
    api.vistaPreviaMovimiento.mockReset().mockResolvedValue({ data: { origen: lado('1'), destino: lado('2'), avisos: [], pasto: null } });
  });
  afterEach(() => {
    act(() => root.unmount());
    contenedor.remove();
  });
  const montar = async () => {
    act(() =>
      root.render(
        <MemoryRouter initialEntries={['/pecuaria/mover?potrero=1&lote=7']}>
          <Routes>
            <Route path="/pecuaria/mover" element={<MoverPage />} />
          </Routes>
        </MemoryRouter>,
      ),
    );
    await act(async () => {});
  };
  const esperarPrevia = () => act(() => new Promise((r) => setTimeout(r, 450)));
  const cambiar = async (etiqueta, valor) => {
    const el = contenedor.querySelector(`[aria-label="${etiqueta}"]`);
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set;
      set.call(el, String(valor));
      el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
    });
    await act(async () => {});
  };
  const ultimoCuerpo = () => api.vistaPreviaMovimiento.mock.calls.at(-1)?.[0];

  it('una parte a otro potrero: un grupo del mismo lote; los otros lotes no se juntan', async () => {
    await montar();
    await cambiar('Cabezas a mover', 40);
    await cambiar('Potrero de destino', 2);
    expect(contenedor.textContent).not.toMatch(/Sumar al lote|lote nuevo|Formar/);
    expect(contenedor.querySelector('[data-testid="mismo-lote"]').textContent).toBe(
      'Van 40 de 100 a 2. Se juntan con los 30 del mismo lote que ya están ahí.',
    );
    expect(contenedor.querySelector('[data-testid="otros-lotes-destino"]').textContent).toMatch(/También hay en 2:Terneros de 2 · B · 50 cab/);
    await esperarPrevia();
    expect(ultimoCuerpo()).toMatchObject({ modo: 'NUEVO', mismoLote: true, cabezas: 40, destinoPotreroId: 2 });
    expect(ultimoCuerpo()).not.toHaveProperty('categoriaId');
    expect(ultimoCuerpo()).not.toHaveProperty('nuevoLote');
    // Con otra categoría: va en el cuerpo y ya no se juntan con los de 2.
    await cambiar('Categoría de los que van', 4);
    await esperarPrevia();
    expect(ultimoCuerpo()).toMatchObject({ modo: 'NUEVO', mismoLote: true, categoriaId: 4 });
    expect(contenedor.querySelector('[data-testid="mismo-lote"]').textContent).not.toMatch(/Se juntan/);
  });

  it('todos a otro potrero: el grupo entero (ENTERO)', async () => {
    await montar();
    await cambiar('Cabezas a mover', 100);
    await cambiar('Potrero de destino', 2);
    expect(contenedor.querySelector('[data-testid="mismo-lote"]').textContent).toMatch(/^Va el lote entero a 2\./);
    await esperarPrevia();
    expect(ultimoCuerpo()).toMatchObject({ modo: 'ENTERO', cabezas: 100 });
  });

  it('en el mismo potrero solo se cambia la categoría: sin elegirla no hay vista previa', async () => {
    await montar();
    await cambiar('Cabezas a mover', 40);
    await cambiar('Potrero de destino', 1);
    await esperarPrevia();
    expect(api.vistaPreviaMovimiento).not.toHaveBeenCalled();
    await cambiar('Categoría nueva', 4);
    await esperarPrevia();
    expect(ultimoCuerpo()).toMatchObject({ modo: 'NUEVO', mismoLote: true, categoriaId: 4, destinoPotreroId: 1 });
  });

  it('separar de otro lote que estaba junto: lleva a la Manga', async () => {
    api.vistaPreviaMovimiento.mockRejectedValue({ response: { data: { errors: ['El lote A está junto con el B (Terneros) en 1: para separarlos, pasalos por la Manga'] } } });
    await montar();
    await cambiar('Cabezas a mover', 40);
    await cambiar('Potrero de destino', 2);
    await esperarPrevia();
    const link = [...contenedor.querySelectorAll('a')].find((a) => a.textContent === 'Llevarlos a la Manga');
    expect(link.getAttribute('href')).toBe('/pecuaria/mover?potrero=1&lote=7&manga=1');
  });

  it('las cuentas: el modo y lo que hay en el destino', () => {
    expect(modoDe({ destino: null })).toBe('');
    expect(modoDe({ destino: {}, mismoPotrero: false, todos: true })).toBe('ENTERO');
    expect(modoDe({ destino: {}, mismoPotrero: false, todos: false })).toBe('MISMO');
    expect(modoDe({ destino: {}, mismoPotrero: true, todos: true })).toBe('CATEGORIA');
    expect(modoDe({ destino: {}, mismoPotrero: true, todos: false })).toBe('MISMO');
    // Un grupo del mismo lote en otro estado del proceso no se junta.
    const preñadas = { ...deA, estados: [{ rol: 'PRENADAS', proceso: { id: 5 } }] };
    expect(juntosEnDestino([preñadas, otroLote], linea, '')).toEqual({ igual: null, otros: [otroLote] });
    expect(juntosEnDestino([deA], linea, '').igual).toBe(deA);
    expect(juntosEnDestino([deA], linea, '4').igual).toBeNull();
  });
});

describe('mover: la frase y el botón (12/12)', () => {
  it('una sola frase con lo que va a pasar', () => {
    expect(fraseMover({ n: 45, categoria: 'Vacas invernar', origen: '46', destino: '46.1' })).toBe('Vas a mover 45 Vacas invernar de 46 a 46.1.');
    expect(fraseMover({ n: 10, categoria: 'Vacas', origen: '8.1', porManga: true })).toBe('Vas a llevar 10 Vacas de 8.1 a la Manga.');
    expect(fraseMover({ n: 40, categoria: 'Terneras', origen: '3', mismoPotrero: true, categoriaNueva: 'Vaquillonas' })).toBe('Vas a pasar 40 Terneras de 3 a Vaquillonas.');
    expect(fraseMover({ n: 30, categoria: 'Terneros', origen: '2', destino: '5', destete: true })).toBe('Vas a destetar 30 Terneros de 2 a 5.');
  });
  it('el botón dice lo que hace', () => {
    expect(botonMover({ porManga: true })).toBe('Llevar a la Manga');
    expect(botonMover({ destete: true })).toBe('Guardar destete');
    expect(botonMover({ mismoPotrero: true, categoriaNueva: '7' })).toBe('Guardar cambio de categoría');
    expect(botonMover({})).toBe('Guardar movimiento');
  });
});
