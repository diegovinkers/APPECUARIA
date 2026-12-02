// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PantallaTabla } from './comun';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let contenedor;
let root;
beforeEach(() => {
  contenedor = document.createElement('div');
  document.body.appendChild(contenedor);
  root = createRoot(contenedor);
});
afterEach(() => {
  act(() => root.unmount());
  contenedor.remove();
});

// Pedido de Diego (02/12): en la compu, las páginas usan todo el ancho (antes
// quedaban en una columna angosta al centro).
describe('el ancho de las páginas', () => {
  it('las pantallas de tabla (Potreros, Historial, Operaciones) ocupan todo el ancho', () => {
    act(() => root.render(<PantallaTabla>tabla</PantallaTabla>));
    const main = contenedor.querySelector('main');
    expect(main.className).toContain('w-full');
    expect(main.className).not.toMatch(/max-w-|mx-auto/);
  });
});
