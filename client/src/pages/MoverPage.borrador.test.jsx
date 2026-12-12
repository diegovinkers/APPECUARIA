// @vitest-environment jsdom
// Mover con el borrador en el celular (11/12, cambios del sábado §7): lo
// cargado se guarda mientras se completa, "Seguir" lo vuelve a poner, y
// Cancelar o Confirmar lo borran.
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
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { id: 7 } }) }));

const { default: MoverPage } = await import('./MoverPage.jsx');
const { leerBorrador } = await import('../borrador');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const linea = { loteId: 7, lote: '26-07', familiaId: 7, categoriaId: 3, categoria: 'Terneros', cabezas: 100, pesoPromedioKg: 180 };
const P1 = { id: 1, nombre: '1', campoId: 1, tipo: 'POTRERO', llevaPasto: true, usoActual: null, stock: { cabezas: 100, lineas: [linea] } };
const P2 = { id: 2, nombre: '2', campoId: 1, tipo: 'POTRERO', llevaPasto: true, usoActual: null, stock: null };
const POTREROS = { 1: P1, 2: P2 };
const lado = (potrero) => ({ potrero, antes: { cabezas: 0, cabHa: null }, despues: { cabezas: 0, cabHa: null }, lineas: [] });
const RUTA = '/pecuaria/mover?potrero=1&lote=7';

let dondeEsta;
function Donde() {
  dondeEsta = useLocation();
  return null;
}

describe('mover: el borrador', () => {
  let contenedor;
  let root;
  beforeEach(() => {
    contenedor = document.createElement('div');
    document.body.appendChild(contenedor);
    root = createRoot(contenedor);
    api.getPotrero.mockImplementation((id) => Promise.resolve({ data: POTREROS[Number(id)] }));
    api.getPotreros.mockResolvedValue({ data: Object.values(POTREROS) });
    api.getCategorias.mockResolvedValue({ data: [{ id: 3, nombre: 'Terneros', activo: true }] });
    api.vistaPreviaMovimiento.mockReset().mockResolvedValue({ data: { origen: lado('1'), destino: lado('2'), avisos: [] } });
    api.registrarMovimiento.mockReset().mockResolvedValue({
      data: { movimiento: { cabezas: 100, categoriaOrigen: 'Terneros', loteOrigen: '26-07', potreroDestino: '2', potreroDestinoId: 2, modo: 'ENTERO' }, operacion: { id: 1, tipo: 'SIMPLE' } },
    });
  });
  afterEach(() => {
    act(() => root.unmount());
    contenedor.remove();
    localStorage.clear();
  });
  const montar = async (entrada = RUTA) => {
    act(() =>
      root.render(
        <MemoryRouter initialEntries={[entrada]}>
          <Routes>
            <Route path="/pecuaria/mover" element={<MoverPage />} />
            <Route path="*" element={<Donde />} />
          </Routes>
        </MemoryRouter>,
      ),
    );
    await act(async () => {});
  };
  const desmontar = () => {
    act(() => root.unmount());
    root = createRoot(contenedor);
  };
  const boton = (texto) => [...contenedor.querySelectorAll('button')].find((b) => b.textContent === texto);
  const destino = async (id) => {
    const select = contenedor.querySelector('[aria-label="Potrero de destino"]');
    await act(async () => {
      select.value = String(id);
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await act(async () => {});
  };
  const esperarPrevia = () => act(() => new Promise((r) => setTimeout(r, 450)));

  it('abrir no deja borrador; lo que se elige se guarda con la pantalla', async () => {
    await montar();
    expect(leerBorrador(7)).toBeNull();
    act(() => boton('Todas').click());
    await destino(2);
    expect(leerBorrador(7)).toMatchObject({ ruta: RUTA, tipo: 'mover', estado: { cabezas: '100', destinoId: '2' } });
    expect(leerBorrador(7).titulo).toBe('Mover de potrero · Terneros de 1 · 26-07 · 100 cab');
  });

  it('"Seguir" vuelve a poner lo cargado (también el destino) y pide la vista previa', async () => {
    await montar();
    act(() => boton('Todas').click());
    await destino(2);
    desmontar();
    await montar({ pathname: '/pecuaria/mover', search: '?potrero=1&lote=7', state: { borrador: true } });
    await act(async () => {});
    expect(contenedor.querySelector('[aria-label="Cabezas a mover"]').value).toBe('100');
    expect(contenedor.querySelector('[aria-label="Potrero de destino"]').value).toBe('2');
    await esperarPrevia();
    expect(api.vistaPreviaMovimiento).toHaveBeenLastCalledWith(expect.objectContaining({ cabezas: 100, destinoPotreroId: 2 }));
  });

  it('Cancelar borra el borrador y vuelve al potrero', async () => {
    await montar();
    act(() => boton('Todas').click());
    expect(leerBorrador(7)).not.toBeNull();
    await act(async () => boton('Cancelar').click());
    expect(leerBorrador(7)).toBeNull();
    expect(dondeEsta.pathname).toBe('/pecuaria/potreros/1');
  });

  it('Confirmar manda al servidor como siempre y borra el borrador', async () => {
    await montar();
    act(() => boton('Todas').click());
    await destino(2);
    await esperarPrevia();
    await act(async () => boton('Confirmar movimiento').click());
    expect(api.registrarMovimiento).toHaveBeenCalledWith(expect.objectContaining({ cabezas: 100, destinoPotreroId: 2 }));
    expect(leerBorrador(7)).toBeNull();
  });
});
