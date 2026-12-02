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

const { default: MoverPage, repartoListo } = await import('./MoverPage.jsx');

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
    expect(caja).toContain('Se suman a la operación #45.');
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
    expect(lugar().dataset.aviso).toBe('En la Manga: 100 Terneros (Operación #45). Ahora, la salida.');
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
