// @vitest-environment jsdom
// Agregar potrero (07/12): estancia, nombre, hectáreas (vacío = a confirmar) y uso.
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ crearPotrero: vi.fn(), cambiarUso: vi.fn(), getUsosSuelo: vi.fn() }));
vi.mock('../../api/pecuaria', () => api);
const estancia = vi.hoisted(() => ({ campoId: 1 }));
vi.mock('../../context/EstanciaContext', () => ({
  useEstancia: () => ({
    campoId: estancia.campoId,
    campos: [
      { id: 1, sigla: 'EJ', nombre: 'Estancia Ejemplo', tipo: 'ESTANCIA', activo: true },
      { id: 2, sigla: 'OT', nombre: 'Otra Estancia', tipo: 'ESTANCIA', activo: true },
      { id: 3, sigla: 'FE', nombre: 'Feedlot Ejemplo', tipo: 'CONFINAMIENTO', estanciaId: 1, activo: true },
    ],
  }),
}));

const { default: PotreroNuevoPage, cuerpoPotrero } = await import('./PotreroNuevoPage.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const escribir = async (el, valor) => {
  await act(async () => {
    const proto = el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, valor);
    el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
  });
};

describe('lo que se manda', () => {
  it('sin hectáreas, a confirmar; con coma, número; sin nombre o con un número malo, nada', () => {
    expect(cuerpoPotrero({ nombre: ' 61 ', hectareas: '' })).toEqual({ nombre: '61', hectareas: null, hectareasAConfirmar: true });
    expect(cuerpoPotrero({ nombre: '73', hectareas: '42,5' })).toEqual({ nombre: '73', hectareas: 42.5, hectareasAConfirmar: false });
    expect(cuerpoPotrero({ nombre: '', hectareas: '10' })).toBeNull();
    expect(cuerpoPotrero({ nombre: '62', hectareas: 'abc' })).toBeNull();
    expect(cuerpoPotrero({ nombre: '62', hectareas: '0' })).toBeNull();
  });
});

describe('Agregar potrero', () => {
  let contenedor;
  let root;
  beforeEach(() => {
    contenedor = document.createElement('div');
    document.body.appendChild(contenedor);
    root = createRoot(contenedor);
    estancia.campoId = 1;
    for (const f of Object.values(api)) f.mockReset();
    api.getUsosSuelo.mockResolvedValue({ data: [{ id: 4, nombre: 'Campo natural', activo: true }, { id: 5, nombre: 'Sorgo', activo: true }, { id: 6, nombre: 'Viejo', activo: false }] });
    api.cambiarUso.mockResolvedValue({ data: {} });
  });
  afterEach(() => {
    act(() => root.unmount());
    contenedor.remove();
  });
  const montar = async () => {
    act(() =>
      root.render(
        <MemoryRouter>
          <PotreroNuevoPage />
        </MemoryRouter>,
      ),
    );
    await act(async () => {});
  };
  const campo = (etiqueta) => contenedor.querySelector(`[aria-label="${etiqueta}"]`);
  const agregar = () => [...contenedor.querySelectorAll('button')].find((b) => b.textContent === 'Agregar');

  it('crea el potrero a confirmar, le pone el uso y queda listo para el siguiente con la misma estancia y uso', async () => {
    let n = 100;
    api.crearPotrero.mockImplementation(async (_campo, datos) => ({ data: { id: ++n, nombre: datos.nombre } }));
    await montar();
    // Las estancias, sin los feedlots; arranca con la elegida arriba. Los usos activos.
    expect([...campo('Estancia').options].map((o) => o.textContent)).toEqual(['Elegí la estancia…', 'Estancia Ejemplo', 'Otra Estancia']);
    expect(campo('Estancia').value).toBe('1');
    expect([...campo('Uso de suelo').options].map((o) => o.textContent)).toEqual(['Sin uso por ahora', 'Campo natural', 'Sorgo']);
    expect(agregar().disabled).toBe(true);

    await escribir(campo('Nombre'), '61');
    await escribir(campo('Uso de suelo'), '5');
    await act(async () => agregar().click());
    expect(api.crearPotrero).toHaveBeenCalledWith(1, { nombre: '61', hectareas: null, hectareasAConfirmar: true });
    expect(api.cambiarUso).toHaveBeenCalledWith(101, { usoSueloId: 5 });
    expect(contenedor.querySelector('[data-testid="potreros-agregados"]').textContent).toContain('EJ 61 · Sorgo · ha a confirmar');
    expect(campo('Nombre').value).toBe('');
    expect(campo('Uso de suelo').value).toBe('5');

    await escribir(campo('Nombre'), '73');
    await escribir(campo('Hectáreas'), '20');
    await act(async () => agregar().click());
    expect(api.crearPotrero).toHaveBeenLastCalledWith(1, { nombre: '73', hectareas: 20, hectareasAConfirmar: false });
    const filas = [...contenedor.querySelectorAll('[data-testid="potreros-agregados"] li')].map((li) => li.textContent);
    expect(filas[0]).toContain('EJ 73 · Sorgo · 20 ha');
    expect(contenedor.querySelector('[data-testid="potreros-agregados"] a').getAttribute('href')).toBe('/pecuaria/potreros/102');
  });

  it('con "Todas", pide la estancia; si ya existe, dice el error del servidor y no agrega', async () => {
    estancia.campoId = null;
    api.crearPotrero.mockRejectedValue({ response: { status: 409, data: { errors: ['Ya existe el potrero "4" en este campo'] } } });
    await montar();
    expect(campo('Estancia').value).toBe('');
    await escribir(campo('Nombre'), '4');
    expect(agregar().disabled).toBe(true);
    await escribir(campo('Estancia'), '2');
    await act(async () => agregar().click());
    expect(api.crearPotrero).toHaveBeenCalledWith(2, expect.objectContaining({ nombre: '4' }));
    expect(contenedor.textContent).toContain('Ya existe el potrero "4" en este campo');
    expect(api.cambiarUso).not.toHaveBeenCalled();
    expect(contenedor.querySelector('[data-testid="potreros-agregados"]')).toBeNull();
    expect(campo('Nombre').value).toBe('4');
  });
});
