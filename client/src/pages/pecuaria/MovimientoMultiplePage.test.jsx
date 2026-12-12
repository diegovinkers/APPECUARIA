// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ getCategorias: vi.fn(), vistaPreviaMultiple: vi.fn(), registrarMultiple: vi.fn() }));
vi.mock('../../api/pecuaria', () => api);
vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ user: { id: 7 } }) }));
vi.mock('../../context/EstanciaContext', () => ({
  useEstancia: () => ({ campoId: 1, campo: { id: 1, nombre: 'La Gateada' }, todas: false, campos: [], setCampoId: vi.fn() }),
}));
// Potrero 1: 100 terneros (lote A). Potrero 2: 80 vacas (lote B). Potrero 3: vacío.
vi.mock('../../hooks/usePotreros', () => ({
  ordenNatural: new Intl.Collator('es', { numeric: true }),
  default: () => ({
    errors: [],
    potreros: [
      { id: 1, nombre: '1', stock: { cabezas: 100, lotes: [{ loteId: 11, lote: 'A', categoriaId: 1, categoria: 'Terneros', cabezas: 100 }] } },
      { id: 2, nombre: '2', stock: { cabezas: 80, lotes: [{ loteId: 22, lote: 'B', categoriaId: 2, categoria: 'Vacas', cabezas: 80 }] } },
      { id: 3, nombre: '3', stock: { cabezas: 0, lotes: [] } },
    ],
  }),
}));

const { default: MovimientoMultiplePage, pasoParaApi } = await import('./MovimientoMultiplePage.jsx');
const { leerBorrador } = await import('../../borrador');
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let contenedor;
let root;
beforeEach(() => {
  for (const f of Object.values(api)) f.mockReset();
  api.getCategorias.mockResolvedValue({ data: [{ id: 1, nombre: 'Terneros', activo: true }, { id: 2, nombre: 'Vacas', activo: true }] });
  api.vistaPreviaMultiple.mockResolvedValue({ data: { pasos: [], potreros: [] } });
  contenedor = document.createElement('div');
  document.body.appendChild(contenedor);
  root = createRoot(contenedor);
});
afterEach(() => {
  act(() => root.unmount());
  contenedor.remove();
  localStorage.clear();
});

const elegir = (etiqueta, valor) => {
  const select = contenedor.querySelector(`select[aria-label="${etiqueta}"]`);
  const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
  act(() => {
    set.call(select, String(valor));
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
};
const boton = (texto) => [...contenedor.querySelectorAll('button')].find((b) => b.textContent.includes(texto));

async function montar() {
  act(() =>
    root.render(
      <MemoryRouter>
        <MovimientoMultiplePage />
      </MemoryRouter>,
    ),
  );
  await act(async () => {});
}

describe('Movimiento múltiple', () => {
  it('guarda un borrador mientras se carga, y Cancelar lo borra (12/12)', async () => {
    await montar();
    expect(leerBorrador(7)).toBeNull();
    elegir('Potrero de origen del movimiento 1', 1);
    elegir('Lote del movimiento 1', 11);
    const b = leerBorrador(7);
    expect(b.tipo).toBe('multiple');
    expect(b.estado.pasos[0]).toMatchObject({ potreroOrigenId: '1', loteOrigenId: '11' });
    await act(async () => boton('Cancelar').click());
    expect(leerBorrador(7)).toBeNull();
  });

  it('avisa si se mezclan categorías y ofrece el movimiento que libera el potrero', async () => {
    await montar();
    elegir('Potrero de origen del movimiento 1', 1);
    elegir('Lote del movimiento 1', 11);
    elegir('Potrero de destino del movimiento 1', 2);
    // En 2 hay vacas: como no hay un lote de terneros, propone el lote entero (van las 100).
    expect(contenedor.textContent).toContain('En 2 hay Vacas: los Terneros se mezclarían.');

    act(() => boton('Agregar movimiento para sacar B').click());
    // El paso nuevo ya viene con el potrero 2, el lote B y sus 80 cabezas.
    expect(contenedor.querySelector('select[aria-label="Potrero de origen del movimiento 2"]').value).toBe('2');
    expect(contenedor.querySelector('select[aria-label="Lote del movimiento 2"]').value).toBe('22');
    expect(contenedor.querySelector('input[aria-label="Cabezas del movimiento 2"]').value).toBe('80');
    elegir('Potrero de destino del movimiento 2', 3);
    // Como las vacas se van enteras de 2, ya no hay mezcla.
    expect(contenedor.textContent).not.toContain('se mezclarían');

    await act(async () => boton('Ver cómo queda').click());
    expect(api.vistaPreviaMultiple).toHaveBeenCalledWith(
      expect.objectContaining({
        pasos: [
          { loteOrigenId: 11, cabezas: 100, destinoPotreroId: 2, modo: 'ENTERO' },
          { loteOrigenId: 22, cabezas: 80, destinoPotreroId: 3, modo: 'ENTERO' },
        ],
      }),
    );
  });

  it('los campos obligatorios van marcados (required: el estilo está en index.css)', async () => {
    await montar();
    for (const etiqueta of ['Potrero de origen del movimiento 1', 'Lote del movimiento 1', 'Potrero de destino del movimiento 1']) {
      expect(contenedor.querySelector(`select[aria-label="${etiqueta}"]`).required).toBe(true);
    }
    expect(contenedor.querySelector('input[aria-label="Cabezas del movimiento 1"]').required).toBe(true);
    expect(contenedor.querySelector('input[aria-label="Peso del movimiento 1"]').required).toBe(false);
  });

  it('"Agregar otro movimiento" está siempre', async () => {
    await montar();
    expect(boton('Agregar otro movimiento')).toBeTruthy();
    act(() => boton('Agregar otro movimiento').click());
    expect(contenedor.textContent).toContain('Movimiento 2');
  });

  it('en cadena: el paso nuevo arranca desde el destino del anterior, con un aviso suave', async () => {
    await montar();
    elegir('Potrero de origen del movimiento 1', 1);
    elegir('Lote del movimiento 1', 11);
    elegir('Potrero de destino del movimiento 1', 2);
    act(() => boton('Agregar otro movimiento').click());
    // 1 → 2, y el 2 arranca desde 2 con su único lote (B, 80 cabezas).
    expect(contenedor.querySelector('select[aria-label="Potrero de origen del movimiento 2"]').value).toBe('2');
    expect(contenedor.querySelector('select[aria-label="Lote del movimiento 2"]').value).toBe('22');
    expect(contenedor.querySelector('input[aria-label="Cabezas del movimiento 2"]').value).toBe('80');
    expect(contenedor.querySelector('[data-testid="en-cadena"]').textContent).toContain('Sigue desde 2');

    // Si se cambia el origen a mano, el aviso se va.
    elegir('Potrero de origen del movimiento 2', 1);
    expect(contenedor.querySelector('[data-testid="en-cadena"]')).toBeNull();
  });

  it('lotes en grupos: sin "sumar" ni "lote nuevo"; una parte sigue siendo del mismo lote', async () => {
    await montar();
    elegir('Potrero de origen del movimiento 1', 1);
    elegir('Lote del movimiento 1', 11);
    elegir('Potrero de destino del movimiento 1', 3);
    expect(contenedor.textContent).not.toMatch(/Sumar al lote|Formar un lote nuevo/);
    expect(contenedor.querySelector('[data-testid="mismo-lote-1"]').textContent).toBe('Va el grupo entero: sigue siendo el lote A.');
    const cabezas = contenedor.querySelector('input[aria-label="Cabezas del movimiento 1"]');
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    act(() => {
      set.call(cabezas, '40');
      cabezas.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(contenedor.querySelector('[data-testid="mismo-lote-1"]').textContent).toBe('Siguen siendo del lote A.');
    elegir('Categoría de los que van del movimiento 1', 2);
    await act(async () => boton('Ver cómo queda').click());
    expect(api.vistaPreviaMultiple.mock.calls[0][0].pasos).toEqual([{ loteOrigenId: 11, cabezas: 40, destinoPotreroId: 3, modo: 'NUEVO', mismoLote: true, categoriaId: 2 }]);
  });

  it('las cuentas de un paso: el grupo entero o una parte; la categoría solo si cambia', () => {
    const lote = { loteId: 11, categoriaId: 1, cabezas: 100 };
    const paso = { cabezas: '100', destinoPotreroId: '3', categoriaId: '', peso: '' };
    expect(pasoParaApi(paso, lote)).toEqual({ loteOrigenId: 11, cabezas: 100, destinoPotreroId: 3, modo: 'ENTERO' });
    expect(pasoParaApi({ ...paso, cabezas: '30', categoriaId: '1', peso: '180' }, lote)).toEqual({ loteOrigenId: 11, cabezas: 30, destinoPotreroId: 3, modo: 'NUEVO', mismoLote: true, pesoPromedioKg: 180 });
    expect(pasoParaApi({ ...paso, cabezas: '120' }, lote)).toBeNull();
    expect(pasoParaApi({ ...paso, destinoPotreroId: '' }, lote)).toBeNull();
  });

  it('en cadena: si en el destino no había nada antes de empezar, el paso nuevo arranca vacío', async () => {
    await montar();
    elegir('Potrero de origen del movimiento 1', 2);
    elegir('Lote del movimiento 1', 22);
    elegir('Potrero de destino del movimiento 1', 3);
    // En 3 no había nada antes de empezar: el paso nuevo arranca vacío.
    act(() => boton('Agregar otro movimiento').click());
    expect(contenedor.querySelector('select[aria-label="Potrero de origen del movimiento 2"]').value).toBe('');
    expect(contenedor.querySelector('[data-testid="en-cadena"]')).toBeNull();
  });
});
