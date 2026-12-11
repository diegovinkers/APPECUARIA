// @vitest-environment jsdom
// Lluvia con el borrador en el celular (11/12, cambios del sábado §7): con
// "Todas", "Seguir" vuelve a la estancia y a lo escrito; Cancelar lo borra.
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  getPotrero: vi.fn(),
  registrarLluvia: vi.fn(),
  getLluviaDelDia: vi.fn(),
}));
vi.mock('../../api/pecuaria', () => api);
vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ user: { id: 7 } }) }));
const CAMPOS = vi.hoisted(() => [
  { id: 1, nombre: 'Estancia Ejemplo' },
  { id: 2, nombre: 'Otra Estancia' },
]);
const estado = vi.hoisted(() => ({ todas: false, esFeedlot: false }));
vi.mock('../../context/EstanciaContext', () => ({
  useEstancia: () => ({
    todas: estado.todas,
    esFeedlot: estado.esFeedlot,
    campoId: estado.todas ? null : 1,
    campo: estado.todas ? null : CAMPOS[0],
    camposDelGrupo: CAMPOS,
  }),
}));
const POTREROS = vi.hoisted(() => [
  { id: 10, nombre: '1', tipo: 'POTRERO', llevaPasto: true, usoActual: null },
  { id: 11, nombre: '2', tipo: 'POTRERO', llevaPasto: true, usoActual: null },
  { id: 12, nombre: '3', tipo: 'POTRERO', llevaPasto: true, usoActual: null },
  { id: 13, nombre: 'Corral 1', tipo: 'CORRAL', llevaPasto: false, usoActual: null },
]);
vi.mock('../../hooks/usePotreros', () => ({
  default: (campoId) => ({ potreros: campoId ? POTREROS : null, errors: [] }),
}));

const { default: LluviaPage } = await import('./LluviaPage.jsx');
const { leerBorrador } = await import('../../borrador');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const hoy = () => new Date().toLocaleDateString('sv-SE');

describe('lluvia: el borrador', () => {
  let contenedor;
  let root;
  beforeEach(() => {
    contenedor = document.createElement('div');
    document.body.appendChild(contenedor);
    root = createRoot(contenedor);
    estado.todas = true;
    estado.esFeedlot = false;
    api.registrarLluvia.mockReset().mockResolvedValue({ data: {} });
    api.getLluviaDelDia.mockReset().mockResolvedValue({ data: { lecturas: [] } });
  });
  afterEach(() => {
    act(() => root.unmount());
    contenedor.remove();
    localStorage.clear();
  });
  const montar = async (entrada = '/pecuaria/lluvia/nueva') => {
    act(() =>
      root.render(
        <MemoryRouter initialEntries={[entrada]}>
          <Routes>
            <Route path="/pecuaria/lluvia/nueva" element={<LluviaPage />} />
            <Route path="*" element={<p>otra</p>} />
          </Routes>
        </MemoryRouter>,
      ),
    );
    await act(async () => {});
  };
  const escribir = async (input, valor) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    await act(async () => {
      setter.call(input, valor);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  };
  const paraTodos = () => contenedor.querySelector('input[aria-label="mm para todos"]');
  const boton = (texto) => [...contenedor.querySelectorAll('button')].find((b) => b.textContent.trim() === texto);

  it('con "Todas": se guarda con la estancia, y "Seguir" vuelve a ella y a lo escrito', async () => {
    await montar();
    await act(async () => boton('Otra Estancia').click());
    expect(leerBorrador(7)).toBeNull();
    await escribir(paraTodos(), '25');
    expect(leerBorrador(7)).toMatchObject({ ruta: '/pecuaria/lluvia/nueva', tipo: 'lluvia', titulo: 'Lluvia · Otra Estancia · 25 mm' });
    act(() => root.unmount());
    root = createRoot(contenedor);
    await montar({ pathname: '/pecuaria/lluvia/nueva', state: { borrador: true } });
    expect(contenedor.textContent).toContain('Otra Estancia');
    expect(paraTodos().value).toBe('25');
  });

  it('Cancelar lo borra; guardar también', async () => {
    await montar();
    await act(async () => boton('Estancia Ejemplo').click());
    await escribir(paraTodos(), '10');
    await act(async () => boton('Cancelar').click());
    expect(leerBorrador(7)).toBeNull();
    act(() => root.unmount());
    root = createRoot(contenedor);
    await montar();
    await act(async () => boton('Estancia Ejemplo').click());
    await escribir(paraTodos(), '10');
    expect(leerBorrador(7)).not.toBeNull();
    await act(async () => [...contenedor.querySelectorAll('button')].find((b) => /^Guardar/.test(b.textContent)).click());
    expect(api.registrarLluvia).toHaveBeenCalled();
    expect(leerBorrador(7)).toBeNull();
  });
});
