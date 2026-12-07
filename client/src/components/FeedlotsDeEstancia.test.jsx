// @vitest-environment jsdom
// Configuración → Feedlot (07/12): de qué estancia es cada feedlot.
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ getCampos: vi.fn(), editarCampo: vi.fn() }));
vi.mock('../api/pecuaria', () => api);
const { FeedlotsDeEstancia } = await import('./FeedlotsDeEstancia.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const CAMPOS = [
  { id: 1, nombre: 'Estancia Ejemplo', tipo: 'ESTANCIA', activo: true },
  { id: 2, nombre: 'Granja Ejemplo', tipo: 'GRANJA', activo: true },
  { id: 3, nombre: 'Feedlot Ejemplo', tipo: 'CONFINAMIENTO', estanciaId: 1, activo: true },
  { id: 4, nombre: 'Feedlot Nuevo', tipo: 'CONFINAMIENTO', estanciaId: null, activo: true },
];

describe('de qué estancia es cada feedlot', () => {
  let contenedor;
  let root;
  beforeEach(() => {
    contenedor = document.createElement('div');
    document.body.appendChild(contenedor);
    root = createRoot(contenedor);
    api.getCampos.mockReset().mockResolvedValue({ data: CAMPOS });
    api.editarCampo.mockReset().mockResolvedValue({ data: {} });
  });
  afterEach(() => {
    act(() => root.unmount());
    contenedor.remove();
  });

  it('un selector por feedlot con las estancias y granjas; elegir guarda y avisa', async () => {
    act(() => root.render(<FeedlotsDeEstancia />));
    await act(async () => {});
    const sel = contenedor.querySelector('[aria-label="Estancia de Feedlot Nuevo"]');
    expect(contenedor.querySelector('[aria-label="Estancia de Feedlot Ejemplo"]').value).toBe('1');
    expect([...sel.options].map((o) => o.textContent)).toEqual(['Sin estancia', 'Estancia Ejemplo', 'Granja Ejemplo']);
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(sel, '2');
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(api.editarCampo).toHaveBeenCalledWith(4, { estanciaId: 2 });
    expect(contenedor.textContent).toContain('Listo: Feedlot Nuevo es de Granja Ejemplo.');
  });

  it('de una estancia que el usuario no ve: no dice "Sin estancia"', async () => {
    api.getCampos.mockResolvedValue({ data: [CAMPOS[0], { ...CAMPOS[3], estanciaId: 99 }] });
    act(() => root.render(<FeedlotsDeEstancia />));
    await act(async () => {});
    const sel = contenedor.querySelector('[aria-label="Estancia de Feedlot Nuevo"]');
    expect(sel.value).toBe('99');
    expect(sel.selectedOptions[0].textContent).toBe('Una estancia que no tenés asignada');
  });

  it('sin feedlots no muestra nada', async () => {
    api.getCampos.mockResolvedValue({ data: CAMPOS.slice(0, 2) });
    act(() => root.render(<FeedlotsDeEstancia />));
    await act(async () => {});
    expect(contenedor.querySelector('[data-testid="feedlots-de-estancia"]')).toBeNull();
  });
});
