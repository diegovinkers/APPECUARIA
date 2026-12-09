// @vitest-environment jsdom
// El "+" para agregar un potrero (09/12, Diego): solo para quien configura
// (pecuaria:EDITAR: jefe pecuario, encargado). El capataz registra, pero no
// crea potreros.
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const sesion = vi.hoisted(() => ({ user: null }));
vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ user: sesion.user }) }));
vi.mock('../../context/EstanciaContext', () => ({
  useEstancia: () => ({ campoId: 1, todas: false, grupo: 'estancias', esFeedlot: false }),
}));
vi.mock('../../hooks/usePotreros', () => ({ default: () => ({ potreros: [], errors: [] }) }));
// La lista de verdad tiene su propio test: acá solo importa qué "agregar" recibe.
vi.mock('../../components/PotrerosLista', () => ({
  default: ({ agregar }) => <p data-testid="agregar">{agregar ?? 'sin +'}</p>,
  EsqueletoPotreros: () => null,
}));
vi.mock('./comun', () => ({ PantallaTabla: ({ children }) => <div>{children}</div>, SinEstancia: () => null }));

import PotrerosPage from './PotrerosPage.jsx';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let contenedor;
let raiz;

beforeEach(() => {
  contenedor = document.createElement('div');
  document.body.appendChild(contenedor);
  raiz = createRoot(contenedor);
});

afterEach(() => {
  act(() => raiz.unmount());
  contenedor.remove();
});

const agregarCon = (permisos) => {
  sesion.user = { esSuperadmin: false, permisos };
  act(() => raiz.render(<PotrerosPage />));
  return contenedor.querySelector('[data-testid="agregar"]').textContent;
};

describe('PotrerosPage: el + para agregar un potrero', () => {
  it('el capataz (VER, CREAR) no lo ve', () => {
    expect(agregarCon(['pecuaria:VER', 'pecuaria:CREAR'])).toBe('sin +');
  });

  it('quien configura (EDITAR) sí', () => {
    expect(agregarCon(['pecuaria:VER', 'pecuaria:CREAR', 'pecuaria:EDITAR'])).toBe('/pecuaria/potreros/nuevo');
  });
});
