// @vitest-environment jsdom
// El filtro de raza de toda la app (04/12): el cuadrado T / G / R de la barra
// de arriba (donde estaba el botón claro / oscuro) y su lista. Lo elegido se
// recuerda en este celular, como la estancia.
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RazaProvider, useRaza } from '../context/RazaContext.jsx';

vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { nombre: 'Prueba', permisos: [] } }) }));
vi.mock('../context/EstanciaContext', () => ({ useEstancia: () => ({ campos: [] }) }));

const { BotonRaza } = await import('./Marco.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let contenedor;
let root;
beforeEach(() => {
  localStorage.clear();
  contenedor = document.createElement('div');
  document.body.appendChild(contenedor);
  root = createRoot(contenedor);
});
afterEach(() => {
  act(() => root.unmount());
  contenedor.remove();
});

// Lo que ve otra pantalla (el Resumen, Potreros…): el mismo filtro.
function Otra() {
  const { raza } = useRaza();
  return <p data-testid="otra">{raza ?? 'todo'}</p>;
}

const montar = (props = {}) =>
  act(() =>
    root.render(
      <RazaProvider>
        <BotonRaza {...props} />
        <Otra />
      </RazaProvider>,
    ),
  );
const boton = () => contenedor.querySelector('button[aria-haspopup]');
const opciones = () => [...contenedor.querySelectorAll('[role="menuitemradio"]')];
const click = (el) => act(() => el.click());
const otra = () => contenedor.querySelector('[data-testid="otra"]').textContent;

describe('el botón de raza (T / G / R)', () => {
  it('por defecto muestra la T (Todo) y no se pinta', () => {
    montar();
    expect(boton().textContent).toBe('T');
    expect(boton().getAttribute('aria-label')).toBe('Raza: Todo. Cambiar');
    expect(boton().className).not.toContain('bg-trigo-500');
    expect(otra()).toBe('todo');
  });

  it('tocarlo abre la lista: Todo, General y Raza, con lo elegido marcado', () => {
    montar();
    expect(opciones()).toHaveLength(0);
    click(boton());
    expect(boton().getAttribute('aria-expanded')).toBe('true');
    expect(opciones().map((o) => o.textContent)).toEqual([
      'TTodoGeneral y de raza, juntos',
      'GGeneralSin los animales de raza',
      'RRazaSolo los animales de raza (Wagyu)',
    ]);
    expect(opciones().map((o) => o.getAttribute('aria-checked'))).toEqual(['true', 'false', 'false']);
  });

  it('elegir Raza: la R, pintada de trigo; vale en toda la app y se recuerda', () => {
    montar();
    click(boton());
    click(opciones()[2]);
    expect(opciones()).toHaveLength(0);
    expect(boton().textContent).toBe('R');
    expect(boton().className).toContain('bg-trigo-500');
    expect(otra()).toBe('WAGYU');
    expect(localStorage.getItem('sapsa.raza')).toBe('WAGYU');

    // Al volver a abrir la app, sigue en R.
    act(() => root.unmount());
    root = createRoot(contenedor);
    montar();
    expect(boton().textContent).toBe('R');
  });

  it('General es la G; volver a Todo borra lo guardado', () => {
    montar();
    click(boton());
    click(opciones()[1]);
    expect(boton().textContent).toBe('G');
    expect(otra()).toBe('GENERAL');
    click(boton());
    click(opciones()[0]);
    expect(boton().textContent).toBe('T');
    expect(localStorage.getItem('sapsa.raza')).toBeNull();
  });

  it('algo guardado que no es una raza arranca en Todo', () => {
    localStorage.setItem('sapsa.raza', 'ANGUS');
    montar();
    expect(boton().textContent).toBe('T');
  });

  it('en la compu es más ancho: la letra y la palabra', () => {
    localStorage.setItem('sapsa.raza', 'GENERAL');
    montar({ ancho: true });
    expect(boton().textContent).toBe('GGeneral');
  });

  it('tocar fuera o Escape cierra la lista sin cambiar nada', () => {
    montar();
    click(boton());
    act(() => document.body.dispatchEvent(new Event('pointerdown', { bubbles: true })));
    expect(opciones()).toHaveLength(0);
    click(boton());
    act(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
    expect(opciones()).toHaveLength(0);
    expect(boton().textContent).toBe('T');
  });
});
