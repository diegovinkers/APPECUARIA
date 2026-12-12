// @vitest-environment jsdom
// Entradas y salidas con la Manga (operaciones, fase 3): una entrada por la
// Manga no pide potrero y forma lotes nuevos; una salida desde la Manga.
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  getCampos: vi.fn(),
  getCategorias: vi.fn(),
  getCausas: vi.fn(),
  getManga: vi.fn(),
  getPotrero: vi.fn(),
  getPotreros: vi.fn(),
  getTiposMovimiento: vi.fn(),
  registrarEntradaSalida: vi.fn(),
  vistaPreviaEntradaSalida: vi.fn(),
}));
vi.mock('../api/pecuaria', () => api);
// Sin usuario (null) ve el valor; el test del capataz pone uno sin el permiso.
const auth = vi.hoisted(() => ({ user: null }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => auth }));

const { default: RegistrarPage, comoLoteDeEntrada, loteDeLinea } = await import('./RegistrarPage.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const MANGA = {
  id: 99,
  nombre: 'Manga',
  campoId: 1,
  tipo: 'MANGA',
  stock: { cabezas: 30, lineas: [{ loteId: 991, lote: '8.1 · Manga', categoriaId: 3, categoria: 'Terneros', cabezas: 30, pesoPromedioKg: null }] },
};
const P1 = { id: 1, nombre: '1', campoId: 1, tipo: 'POTRERO', stock: { cabezas: 0, lineas: [] } };

let contenedor;
let root;

function Lugar() {
  const { pathname, search } = useLocation();
  return <p data-testid="lugar">{pathname + search}</p>;
}

beforeEach(() => {
  contenedor = document.createElement('div');
  document.body.appendChild(contenedor);
  root = createRoot(contenedor);
  api.getCampos.mockResolvedValue({ data: [{ id: 1, sigla: 'EJ', nombre: 'Estancia Ejemplo', tipo: 'ESTANCIA' }] });
  api.getCategorias.mockResolvedValue({ data: [{ id: 3, nombre: 'Terneros', activo: true, sexo: 'MACHO' }] });
  api.getCausas.mockResolvedValue({ data: [] });
  api.getTiposMovimiento.mockResolvedValue({
    data: [
      { id: 5, clave: 'COMPRA', nombre: 'Compra', efecto: 'ENTRA', activo: true },
      { id: 6, clave: 'VENTA', nombre: 'Venta', efecto: 'SALE', activo: true },
    ],
  });
  api.getManga.mockResolvedValue({ data: { mangaId: 99, campo: { id: 1 }, operaciones: [] } });
  api.getPotrero.mockImplementation((id) => Promise.resolve({ data: Number(id) === 99 ? MANGA : P1 }));
  api.getPotreros.mockResolvedValue({ data: [P1] });
  api.vistaPreviaEntradaSalida.mockResolvedValue({ data: { potrero: 'Manga', antes: { cabezas: 0 }, despues: { cabezas: 10 }, lineas: [], avisos: ['En la Manga ya hay 30 Terneros de otro trabajo'] } });
});
afterEach(() => {
  act(() => root.unmount());
  contenedor.remove();
  vi.clearAllMocks();
  auth.user = null;
});

async function montar(ruta) {
  act(() =>
    root.render(
      <MemoryRouter initialEntries={[ruta]}>
        <Routes>
          <Route path="/pecuaria/registrar" element={<RegistrarPage />} />
          <Route path="*" element={<Lugar />} />
        </Routes>
      </MemoryRouter>,
    ),
  );
  await act(async () => {});
  await act(async () => {});
}
const esperarPrevia = () => act(() => new Promise((r) => setTimeout(r, 450)));
const boton = (t) => [...contenedor.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(t));
const escribir = async (el, valor) => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, valor);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
};

describe('entradas y salidas con la Manga', () => {
  it('una compra por la Manga: sin potrero, manda porManga y la estancia, y va a la ficha de la operación', async () => {
    await montar('/pecuaria/registrar?efecto=ENTRA&manga=1&campo=1&tipo=COMPRA');
    expect(api.getManga).toHaveBeenCalledWith(1);
    // El tipo vino del "+": el título lo dice y no se vuelve a preguntar (12/12).
    expect(contenedor.querySelector('h1').textContent).toBe('Compra por la Manga');
    expect(contenedor.textContent).not.toContain('Qué pasó');
    expect(contenedor.textContent).toContain('A la Manga de Estancia Ejemplo, en lotes nuevos.');
    expect(contenedor.textContent).not.toMatch(/[Oo]peración/);
    // Sin selector de potrero ni de entrada/salida, y sin sumar a un lote que ya está.
    expect([...contenedor.querySelectorAll('label')].some((l) => l.textContent.startsWith('Potrero'))).toBe(false);
    expect(contenedor.querySelector('[aria-label="Entrada o salida"]')).toBeNull();
    const cabezas = [...contenedor.querySelectorAll('input')].find((i) => i.getAttribute('aria-label')?.startsWith('Cabezas'));
    await escribir(cabezas, '10');
    await esperarPrevia();
    const cuerpo = api.vistaPreviaEntradaSalida.mock.calls.at(-1)[0];
    expect(cuerpo).toMatchObject({ tipoId: 5, porManga: true, campoId: 1, lineas: [{ cabezas: 10, nuevoLote: { categoriaId: 3 } }] });
    expect(cuerpo).not.toHaveProperty('potreroId');
    expect(contenedor.textContent).toContain('En la Manga ya hay 30 Terneros de otro trabajo');

    api.registrarEntradaSalida.mockResolvedValue({ data: { movimientos: [{ cabezas: 10 }], operacion: { id: 47, tipo: 'MANGA', estado: 'ABIERTA', cabezasEnManga: 10 } } });
    await act(async () => boton('Guardar compra').click());
    await act(async () => {});
    expect(contenedor.querySelector('[data-testid="lugar"]').textContent).toBe('/pecuaria/operaciones/47');
  });

  it('una venta desde la Manga: el lote de la Manga, y a la ficha de la operación', async () => {
    await montar('/pecuaria/registrar?efecto=SALE&potrero=99&lote=991&tipo=VENTA');
    expect(contenedor.querySelector('h1').textContent).toBe('Venta desde la Manga');
    // La Manga aparece en el selector (no está en la lista de potreros).
    const potrero = [...contenedor.querySelectorAll('label')].find((l) => l.textContent.startsWith('Potrero')).querySelector('select');
    expect(potrero.value).toBe('99');
    api.registrarEntradaSalida.mockResolvedValue({ data: { movimientos: [{ cabezas: 30 }], operacion: { id: 45, tipo: 'MANGA', estado: 'CERRADA', cabezasEnManga: 0 } } });
    // Sin "Todas": se escribe cuántas salen, con lo que hay al lado (revisión del 11/12).
    expect(boton('Todas')).toBeUndefined();
    expect(contenedor.textContent).toContain('Cabezas (hay 30)');
    await escribir(contenedor.querySelector('[aria-label="Cabezas que salen"]'), '30');
    await esperarPrevia();
    expect(api.vistaPreviaEntradaSalida.mock.calls.at(-1)[0]).toMatchObject({ loteId: 991, cabezas: 30 });
    expect(contenedor.querySelector('[data-testid="frase-confirmar"]').textContent).toMatch(/^Vas a vender 30 /);
    await act(async () => boton('Guardar venta').click());
    await act(async () => {});
    expect(contenedor.querySelector('[data-testid="lugar"]').textContent).toBe('/pecuaria/operaciones/45');
  });
});

// La plata (11/12): quien no ve el valor en USD no anota el precio de la venta.
describe('precio de la venta', () => {
  const precio = () => contenedor.querySelector('[aria-label="Precio de venta en dólares"]');
  it('quien ve el valor lo anota; el capataz no lo ve ni lo manda', async () => {
    await montar('/pecuaria/registrar?efecto=SALE&potrero=99&lote=991&tipo=VENTA');
    expect(precio()).not.toBeNull();
    act(() => root.unmount());
    root = createRoot(contenedor);
    auth.user = { id: 7, permisos: ['pecuaria:VER', 'pecuaria:CREAR'] };
    await montar('/pecuaria/registrar?efecto=SALE&potrero=99&lote=991&tipo=VENTA');
    expect(precio()).toBeNull();
    await escribir(contenedor.querySelector('[aria-label="Cabezas que salen"]'), '30');
    await esperarPrevia();
    expect(api.vistaPreviaEntradaSalida.mock.calls.at(-1)[0]).not.toHaveProperty('precioVentaUsd');
  });
});

// Lotes en grupos (02/12): una compra o un traslado forman siempre un lote
// nuevo; un nacimiento va al lote de terneros del potrero (lo elige el servidor).
describe('entradas: a qué lote van', () => {
  it('cada tipo elige el lote a su manera', () => {
    expect(comoLoteDeEntrada('COMPRA')).toBe('NUEVO');
    expect(comoLoteDeEntrada('TRASLADO_ENTRADA')).toBe('NUEVO');
    expect(comoLoteDeEntrada('NACIMIENTO')).toBe('TERNEROS');
    expect(comoLoteDeEntrada('OTRA_ENTRADA')).toBe('OTRO');
  });
  it('la línea para la API', () => {
    const l = { categoriaId: '3', destino: '9', nombre: '' };
    expect(loteDeLinea(l, 'TERNEROS')).toEqual({ nuevoLote: { categoriaId: 3 } });
    expect(loteDeLinea({ ...l, nombre: ' Del remate ' }, 'NUEVO')).toEqual({ nuevoLote: { nombre: 'Del remate', categoriaId: 3 } });
    expect(loteDeLinea(l, 'NUEVO')).toEqual({ nuevoLote: { categoriaId: 3 } });
    expect(loteDeLinea(l, 'OTRO')).toEqual({ loteId: 9 });
    expect(loteDeLinea({ ...l, destino: 'nuevo' }, 'OTRO')).toEqual({ nuevoLote: { categoriaId: 3 } });
  });
});
