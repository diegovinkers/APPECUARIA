// @vitest-environment jsdom
// El hook del borrador (11/12): guarda lo cargado al cambiar algo, nunca al
// abrir; con "Seguir" vuelve a poner lo guardado; cancelar o confirmar lo borra.
import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { id: 7 } }) }));
const { default: useBorrador, useBorradorARestaurar } = await import('./useBorrador');
const { borradorAbierto, guardarBorrador, leerBorrador } = await import('../borrador');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let api;
function Formulario() {
  const guardado = useBorradorARestaurar();
  const [cabezas, setCabezas] = useState(guardado?.cabezas ?? '');
  const { inicial, borrar } = useBorrador({ tipo: 'mover', titulo: 'Mover · Lote 26-07', estado: { cabezas }, listo: true });
  api = { setCabezas, borrar, inicial };
  return <p data-testid="valor">{cabezas}</p>;
}

describe('useBorrador', () => {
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
  });
  const montar = (entrada) =>
    act(() =>
      root.render(
        <MemoryRouter initialEntries={[entrada]}>
          <Routes>
            <Route path="/pecuaria/mover" element={<Formulario />} />
          </Routes>
        </MemoryRouter>,
      ),
    );

  it('abrir y salir no deja borrador; cambiar algo sí, con la pantalla y el título', () => {
    montar('/pecuaria/mover?potrero=1&lote=7');
    expect(leerBorrador(7)).toBeNull();
    act(() => api.setCabezas('20'));
    expect(leerBorrador(7)).toMatchObject({ ruta: '/pecuaria/mover?potrero=1&lote=7', tipo: 'mover', titulo: 'Mover · Lote 26-07', estado: { cabezas: '20' } });
    // Mientras la pantalla está abierta, el borrador es suyo.
    expect(borradorAbierto()).toBe(leerBorrador(7).token);
    // Si vuelve a como arrancó, no queda nada sin terminar.
    act(() => api.setCabezas(''));
    expect(leerBorrador(7)).toBeNull();
  });

  it('al salir de la pantalla el borrador queda, y deja de ser de nadie', () => {
    montar('/pecuaria/mover?potrero=1&lote=7');
    act(() => api.setCabezas('20'));
    act(() => root.unmount());
    root = createRoot(contenedor);
    expect(leerBorrador(7)?.estado).toEqual({ cabezas: '20' });
    expect(borradorAbierto()).toBeNull();
  });

  it('con "Seguir" (state.borrador) y la misma pantalla, vuelve lo guardado', () => {
    guardarBorrador(7, { ruta: '/pecuaria/mover?potrero=1&lote=7', tipo: 'mover', estado: { cabezas: '35' }, token: 'viejo' });
    montar({ pathname: '/pecuaria/mover', search: '?potrero=1&lote=7', state: { borrador: true } });
    expect(contenedor.querySelector('[data-testid="valor"]').textContent).toBe('35');
    // La pantalla lo toma como suyo (sin perder lo guardado).
    expect(leerBorrador(7)).toMatchObject({ estado: { cabezas: '35' } });
    expect(leerBorrador(7).token).not.toBe('viejo');
  });

  it('sin "Seguir", o de otra pantalla, no vuelve nada', () => {
    guardarBorrador(7, { ruta: '/pecuaria/mover?potrero=1&lote=7', estado: { cabezas: '35' }, token: 'viejo' });
    montar('/pecuaria/mover?potrero=1&lote=7');
    expect(api.inicial).toBeNull();
    act(() => root.unmount());
    root = createRoot(contenedor);
    montar({ pathname: '/pecuaria/mover', search: '?potrero=2&lote=9', state: { borrador: true } });
    expect(api.inicial).toBeNull();
  });

  it('cancelar o confirmar lo borra; lo que cambia después se guarda de nuevo', () => {
    montar('/pecuaria/mover?potrero=1&lote=7');
    act(() => api.setCabezas('20'));
    act(() => api.borrar());
    expect(leerBorrador(7)).toBeNull();
    // Lo de ahora es el punto de partida: otro igual, recién cuando cambia algo.
    act(() => api.setCabezas('21'));
    expect(leerBorrador(7)).toBeNull();
    act(() => api.setCabezas('22'));
    expect(leerBorrador(7)?.estado).toEqual({ cabezas: '22' });
  });

  it('borrar no se lleva el borrador de otra carga sin terminar', () => {
    guardarBorrador(7, { ruta: '/pecuaria/lluvia/nueva', estado: { paraTodos: '20' }, token: 'otra' });
    montar('/pecuaria/mover?potrero=1&lote=7');
    act(() => api.borrar());
    expect(leerBorrador(7)?.ruta).toBe('/pecuaria/lluvia/nueva');
  });
});
