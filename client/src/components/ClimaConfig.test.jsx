// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Configuración → Clima (MET Norway, 11/12/2026). Datos ficticios.
const api = vi.hoisted(() => ({ getClima: vi.fn(), guardarCoordenadas: vi.fn(), setParametro: vi.fn() }));
vi.mock('../api/pecuaria', () => api);

const { ClimaConfig, aCoordenada, problemaCoordenadas, separarPar } = await import('./ClimaConfig.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let contenedor;
let root;

const DATOS = {
  activo: false,
  fuente: 'MET Norway',
  umbralMm: 2,
  estancias: [
    { id: 1, sigla: 'EJ', nombre: 'Estancia Ejemplo', latitud: -32.1234, longitud: -55.9876, ultimoDato: '2026-12-10' },
    { id: 2, sigla: 'OT', nombre: 'Otra Estancia', latitud: null, longitud: null, ultimoDato: null },
  ],
};

beforeEach(() => {
  vi.clearAllMocks();
  api.getClima.mockResolvedValue({ data: DATOS });
  api.guardarCoordenadas.mockResolvedValue({ data: {} });
  api.setParametro.mockResolvedValue({ data: {} });
  contenedor = document.createElement('div');
  document.body.appendChild(contenedor);
  root = createRoot(contenedor);
});

afterEach(() => {
  act(() => root.unmount());
  contenedor.remove();
});

const montar = () => act(async () => root.render(<ClimaConfig />));
const escribir = (el, valor) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, valor);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
const campo = (nombre) => contenedor.querySelector(`[aria-label="${nombre}"]`);
const botonDe = (form) => form.querySelector('button[type="submit"]');

describe('coordenadas (puras)', () => {
  it('un número con punto o coma; vacío es null', () => {
    expect(aCoordenada('-32.5')).toBe(-32.5);
    expect(aCoordenada('-32,5')).toBe(-32.5);
    expect(aCoordenada('  ')).toBeNull();
    expect(aCoordenada('32°S')).toBeNaN();
  });

  it('el par copiado de un mapa', () => {
    expect(separarPar('-32.123456, -55.987654')).toEqual([-32.123456, -55.987654]);
    expect(separarPar('-32.1 -55.9')).toEqual([-32.1, -55.9]);
    // Un número con coma decimal no es un par.
    expect(separarPar('-32,5')).toBeNull();
  });

  it('las dos o ninguna, en rango', () => {
    expect(problemaCoordenadas(null, null)).toBeNull();
    expect(problemaCoordenadas(-32, null)).toMatch(/las dos/);
    expect(problemaCoordenadas(-95, -55)).toMatch(/latitud/);
    expect(problemaCoordenadas(-32, -190)).toMatch(/longitud/);
    expect(problemaCoordenadas(Number.NaN, -55)).toMatch(/números/);
    expect(problemaCoordenadas(-32, -55)).toBeNull();
  });
});

describe('ClimaConfig', () => {
  it('apagado, con el último dato (sin milímetros) y el crédito a MET Norway', async () => {
    await montar();
    expect(contenedor.querySelector('[data-testid="clima-estado"]').textContent).toContain('apagadas');
    expect(contenedor.textContent).toContain('Último dato: 10/12');
    expect(contenedor.textContent).toContain('Sin coordenadas: se pregunta todos los días');
    expect(contenedor.querySelector('[data-testid="credito-clima"]').textContent).toBe('Datos del clima: MET Norway (CC BY 4.0)');
  });

  it('pegar las dos juntas y guardar', async () => {
    await montar();
    await escribir(campo('Latitud de Otra Estancia'), '-31.5, -54.25');
    expect(campo('Longitud de Otra Estancia').value).toBe('-54.25');
    await act(async () => botonDe(contenedor.querySelector('form[aria-label="Coordenadas de Otra Estancia"]')).click());
    expect(api.guardarCoordenadas).toHaveBeenCalledWith(2, -31.5, -54.25);
    expect(contenedor.textContent).toContain('Listo: coordenadas de Otra Estancia guardadas.');
  });

  it('una sola no se guarda', async () => {
    await montar();
    await escribir(campo('Latitud de Otra Estancia'), '-31.5');
    const form = contenedor.querySelector('form[aria-label="Coordenadas de Otra Estancia"]');
    expect(botonDe(form).disabled).toBe(true);
    expect(contenedor.textContent).toContain('Completá la latitud y la longitud');
  });

  it('el umbral', async () => {
    await montar();
    await escribir(campo('Umbral de lluvia (mm)'), '5');
    await act(async () => campo('Umbral de lluvia (mm)').closest('form').querySelector('button').click());
    expect(api.setParametro).toHaveBeenCalledWith('CLIMA_UMBRAL_MM', 5);
  });
});
