// @vitest-environment jsdom
// El filtro de raza de toda la app (04/12; rehecho el 05/12): el botón de la
// barra de arriba con la palabra (Todos / General / Raza) y su color, y su
// lista. Lo elegido se mantiene durante la sesión iniciada.
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RazaProvider, useRaza } from '../context/RazaContext.jsx';
import { razasConocidas, setRazasConocidas } from './razas';

vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { nombre: 'Prueba', permisos: [] } }) }));
vi.mock('../context/EstanciaContext', () => ({ useEstancia: () => ({ campos: [] }) }));

const { BotonRaza } = await import('./Marco.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let contenedor;
let root;
const HOY = razasConocidas();
beforeEach(() => {
  localStorage.clear();
  setRazasConocidas(HOY);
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

describe('el botón de raza (Todos / General / Raza)', () => {
  it('por defecto dice Todos, en verde', () => {
    montar();
    expect(boton().textContent).toBe('Raza: Todas▾');
    expect(boton().getAttribute('aria-label')).toBe('Raza: Todas. Cambiar');
    expect(boton().dataset.tono).toBe('todos');
    expect(boton().className).toContain('bg-todos');
    expect(otra()).toBe('todo');
  });

  it('tocarlo abre la lista: Todos, General y Raza, con lo elegido marcado', () => {
    montar();
    expect(opciones()).toHaveLength(0);
    click(boton());
    expect(boton().getAttribute('aria-expanded')).toBe('true');
    expect(opciones().map((o) => o.textContent)).toEqual([
      'Todas✓General y Wagyu, juntos',
      'GeneralSin los animales de raza',
      'WagyuSolo Wagyu',
    ]);
    expect(opciones().map((o) => o.getAttribute('aria-checked'))).toEqual(['true', 'false', 'false']);
  });

  it('elegir Raza: en azul; vale en toda la app y se mantiene en la sesión', () => {
    montar();
    click(boton());
    click(opciones()[2]);
    expect(opciones()).toHaveLength(0);
    expect(boton().textContent).toBe('Wagyu▾');
    expect(boton().dataset.tono).toBe('raza');
    expect(boton().className).toContain('bg-raza');
    expect(otra()).toBe('WAGYU');
    expect(localStorage.getItem('sapsa.raza')).toBe('WAGYU');
    // Al volver a abrir la app (con la sesión iniciada), sigue en Raza.
    act(() => root.unmount());
    root = createRoot(contenedor);
    montar();
    expect(boton().textContent).toBe('Wagyu▾');
  });

  it('General en ocre; volver a Todos borra lo guardado', () => {
    montar();
    click(boton());
    click(opciones()[1]);
    expect(boton().textContent).toBe('General▾');
    expect(boton().className).toContain('bg-general');
    expect(otra()).toBe('GENERAL');
    click(boton());
    click(opciones()[0]);
    expect(boton().textContent).toBe('Raza: Todas▾');
    expect(localStorage.getItem('sapsa.raza')).toBeNull();
  });

  it('algo guardado que no es una raza arranca en Todos', () => {
    localStorage.setItem('sapsa.raza', 'cualquier cosa');
    montar();
    expect(boton().textContent).toBe('Raza: Todas▾');
  });

  it('con una segunda raza (ficticia): Raza junta las dos y cada una se puede elegir suelta', () => {
    setRazasConocidas([
      { clave: 'GENERAL', nombre: 'General' },
      { clave: 'WAGYU', nombre: 'Wagyu' },
      { clave: 'RAZA_PRUEBA', nombre: 'Raza Prueba' },
    ]);
    montar();
    click(boton());
    expect(opciones().map((o) => o.textContent.split(/Sin|Solo|Todos los|General y/)[0])).toEqual(['Todas✓', 'General', 'Raza', 'Wagyu', 'Raza Prueba']);
    click(opciones()[2]);
    expect(otra()).toBe('RAZA');
    expect(boton().textContent).toBe('Raza▾');
    click(boton());
    click(opciones()[4]);
    expect(otra()).toBe('RAZA_PRUEBA');
    expect(boton().textContent).toBe('Raza Prueba▾');
    expect(boton().dataset.tono).toBe('raza');
  });

  it('tocar fuera o Escape cierra la lista sin cambiar nada', () => {
    montar();
    click(boton());
    act(() => document.body.dispatchEvent(new Event('pointerdown', { bubbles: true })));
    expect(opciones()).toHaveLength(0);
    click(boton());
    act(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
    expect(opciones()).toHaveLength(0);
    expect(boton().textContent).toBe('Raza: Todas▾');
  });
});
