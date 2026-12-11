// @vitest-environment jsdom
// "Tenés una carga sin terminar, ¿seguís?" (11/12, cambios del sábado §7).
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import BorradorPendiente from './BorradorPendiente';
import { abrirBorrador, cerrarBorrador, guardarBorrador, leerBorrador } from '../borrador';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

describe('BorradorPendiente', () => {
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
    localStorage.clear();
    cerrarBorrador('t1');
  });
  const cartel = () => contenedor.querySelector('[data-testid="borrador-pendiente"]');
  const boton = (texto) => [...contenedor.querySelectorAll('button')].find((b) => b.textContent === texto);

  it('sin borrador, nada', () => {
    act(() => root.render(<BorradorPendiente usuarioId={7} onSeguir={() => {}} />));
    expect(cartel()).toBeNull();
  });

  it('con un borrador: pregunta, con qué era; Seguir vuelve a la pantalla', () => {
    guardarBorrador(7, { ruta: '/pecuaria/mover?potrero=1&lote=7', titulo: 'Mover animales · Lote 26-07 · 20 cab', estado: { cabezas: '20' }, token: 't1' });
    const onSeguir = vi.fn();
    act(() => root.render(<BorradorPendiente usuarioId={7} onSeguir={onSeguir} />));
    expect(cartel().textContent).toContain('Tenés una carga sin terminar, ¿seguís?');
    expect(cartel().textContent).toContain('Mover animales · Lote 26-07 · 20 cab');
    act(() => boton('Seguir').click());
    expect(onSeguir).toHaveBeenCalledWith('/pecuaria/mover?potrero=1&lote=7');
  });

  it('Descartar lo borra', () => {
    guardarBorrador(7, { ruta: '/x', estado: {}, token: 't1' });
    act(() => root.render(<BorradorPendiente usuarioId={7} onSeguir={() => {}} />));
    act(() => boton('Descartar').click());
    expect(leerBorrador(7)).toBeNull();
    expect(cartel()).toBeNull();
  });

  it('mientras la pantalla que lo llena está abierta, no pregunta', () => {
    guardarBorrador(7, { ruta: '/x', estado: {}, token: 't1' });
    act(() => root.render(<BorradorPendiente usuarioId={7} onSeguir={() => {}} />));
    expect(cartel()).not.toBeNull();
    act(() => abrirBorrador('t1'));
    expect(cartel()).toBeNull();
    act(() => cerrarBorrador('t1'));
    expect(cartel()).not.toBeNull();
  });

  it('el de otra persona no se ve', () => {
    guardarBorrador(8, { ruta: '/x', estado: {}, token: 't1' });
    act(() => root.render(<BorradorPendiente usuarioId={7} onSeguir={() => {}} />));
    expect(cartel()).toBeNull();
  });
});
