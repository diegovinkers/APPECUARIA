// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConPanel } from '../../test-utils.jsx';

vi.mock('../../context/EstanciaContext', () => ({
  useEstancia: () => ({ campoId: 1, campo: { id: 1, nombre: 'La Gateada' }, todas: false, grupo: 'estancias', campos: [] }),
}));
const cargados = vi.hoisted(() => ({ potreros: [] }));
vi.mock('../../hooks/usePotreros', () => ({ default: () => ({ errors: [], potreros: cargados.potreros }) }));
// La lista se prueba aparte: acá solo importa qué pestaña recibe.
vi.mock('../../components/MovimientosLista', () => ({
  default: ({ ver }) => <p data-testid="lista">{ver}</p>,
  EsqueletoHistorial: ({ todas }) => <p data-testid="esqueleto">{todas ? 'todas' : 'una estancia'}</p>,
}));

// La lista de operaciones se prueba aparte (OperacionesPage.test.jsx).
vi.mock('./OperacionesPage', () => ({ ListaOperaciones: () => <p data-testid="lista">operaciones</p> }));

const { default: RegistroPage } = await import('./RegistroPage.jsx');
const { RedirigirA } = await import('./comun.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

function Donde() {
  const l = useLocation();
  return <p data-testid="donde">{`${l.pathname}${l.search}`}</p>;
}

let contenedor;
let root;
beforeEach(() => {
  cargados.potreros = [];
  contenedor = document.createElement('div');
  document.body.appendChild(contenedor);
  root = createRoot(contenedor);
});
afterEach(() => {
  act(() => root.unmount());
  contenedor.remove();
});

function montar(ruta) {
  act(() =>
    root.render(
      <MemoryRouter initialEntries={[ruta]}>
        <ConPanel>
          <Routes>
            <Route path="/pecuaria/historial" element={<RegistroPage />} />
            <Route path="/pecuaria/movimientos" element={<RedirigirA ruta="/pecuaria/historial" />} />
            <Route path="/pecuaria/registro" element={<RedirigirA ruta="/pecuaria/historial" />} />
            <Route path="/pecuaria/procesos" element={<p data-testid="lista">página procesos</p>} />
          </Routes>
          <Donde />
        </ConPanel>
      </MemoryRouter>,
    ),
  );
}
const pestanias = () => [...contenedor.querySelectorAll('nav[aria-label="Pestañas del historial"] a')];
const nombre = (a) => a.getAttribute('aria-label') ?? a.textContent;
const pestania = (texto) => pestanias().find((a) => nombre(a) === texto);
const lista = () => contenedor.querySelector('[data-testid="lista"]').textContent;
const donde = () => contenedor.querySelector('[data-testid="donde"]').textContent;

describe('Historial (antes Registro): pestañas Movimientos y Eventos (20/11)', () => {
  it('sin ?ver arranca en Movimientos; con ?ver=eventos, en Eventos', () => {
    montar('/pecuaria/historial');
    expect(pestania('Movimientos').getAttribute('aria-current')).toBe('page');
    expect(pestania('Eventos').getAttribute('aria-current')).toBeNull();
    expect(lista()).toBe('movimientos');
    act(() => root.unmount());
    root = createRoot(contenedor);
    montar('/pecuaria/historial?ver=eventos');
    expect(pestania('Eventos').getAttribute('aria-current')).toBe('page');
    expect(lista()).toBe('eventos');
  });

  it('mientras llegan los potreros, el esqueleto de la tabla (las dos pestañas tienen las mismas columnas), con las pestañas abajo', () => {
    cargados.potreros = null;
    montar('/pecuaria/historial?ver=eventos');
    expect(contenedor.querySelector('[data-testid="esqueleto"]').textContent).toBe('una estancia');
    expect(contenedor.querySelector('[data-testid="lista"]')).toBeNull();
    expect(pestania('Eventos').getAttribute('aria-current')).toBe('page');
  });

  it('cambiar de pestaña conserva el período y el potrero, pero no el tipo', () => {
    montar('/pecuaria/historial?periodo=7&mpotrero=3&mtipo=9');
    act(() => pestania('Eventos').dispatchEvent(new MouseEvent('click', { bubbles: true, button: 0 })));
    expect(donde()).toBe('/pecuaria/historial?periodo=7&mpotrero=3&ver=eventos');
    expect(lista()).toBe('eventos');
    act(() => pestania('Movimientos').dispatchEvent(new MouseEvent('click', { bubbles: true, button: 0 })));
    expect(donde()).toBe('/pecuaria/historial?periodo=7&mpotrero=3');
  });

  it('la dirección vieja /pecuaria/movimientos lleva a Historial con sus filtros', () => {
    montar('/pecuaria/movimientos?ver=eventos&periodo=mes');
    expect(donde()).toBe('/pecuaria/historial?ver=eventos&periodo=mes');
    expect(lista()).toBe('eventos');
  });

  it('"Registro" se llama "Historial": la dirección vieja lleva a la nueva, con sus filtros (25/11)', () => {
    montar('/pecuaria/registro?ver=eventos&periodo=7');
    expect(donde()).toBe('/pecuaria/historial?ver=eventos&periodo=7');
    expect(lista()).toBe('eventos');
  });

  it('Procesos ya no es una pestaña: ?ver=procesos lleva a /pecuaria/procesos con sus filtros (23/11)', () => {
    montar('/pecuaria/historial?ver=procesos&pestado=CERRADO');
    expect(donde()).toBe('/pecuaria/procesos?pestado=CERRADO');
    expect(lista()).toBe('página procesos');
  });

  it('"Todo" / "Lo mío" arriba (11/12): arranca en Todo, va en la URL y se queda al cambiar de pestaña', () => {
    montar('/pecuaria/historial');
    const opciones = () => [...contenedor.querySelectorAll('[data-testid="quien-cargo"] button')];
    expect(opciones().map((b) => [b.textContent, b.getAttribute('aria-pressed')])).toEqual([
      ['Todo', 'true'],
      ['Lo mío', 'false'],
    ]);
    act(() => opciones()[1].click());
    expect(donde()).toBe('/pecuaria/historial?mio=1');
    act(() => pestania('Eventos').dispatchEvent(new MouseEvent('click', { bubbles: true, button: 0 })));
    expect(donde()).toBe('/pecuaria/historial?mio=1&ver=eventos');
    expect(opciones()[1].getAttribute('aria-pressed')).toBe('true');
    act(() => opciones()[0].click());
    expect(donde()).toBe('/pecuaria/historial?ver=eventos');
  });

  it('Operaciones es la tercera pestaña (11/12): la lista de operaciones, sin el botón de filtros; el período no pasa a las otras', () => {
    montar('/pecuaria/historial?ver=operaciones&periodo=7&pagina=2');
    expect(pestania('Operaciones').getAttribute('aria-current')).toBe('page');
    expect(pestania('Operaciones').textContent).toBe('Operac.Operaciones');
    expect(lista()).toBe('operaciones');
    act(() => pestania('Eventos').dispatchEvent(new MouseEvent('click', { bubbles: true, button: 0 })));
    expect(donde()).toBe('/pecuaria/historial?ver=eventos');
  });

  it('las pestañas son tres y la barra no cambia al pasar a Eventos: anotar va en el "+" (24/11)', () => {
    montar('/pecuaria/historial');
    expect(pestanias().map(nombre)).toEqual(['Movimientos', 'Eventos', 'Operaciones']);
    const barra = () => contenedor.querySelector('[data-testid="barra-registro"]');
    const hijos = () => [...barra().querySelectorAll('button, a')].map((c) => c.textContent);
    const antes = hijos();
    act(() => pestania('Eventos').dispatchEvent(new MouseEvent('click', { bubbles: true, button: 0 })));
    expect(hijos()).toEqual(antes);
    expect(contenedor.textContent).not.toMatch(/Anotar/);
  });

  it('las pestañas van arriba de la lista; abajo, Todo / Lo mío y los filtros, con el hueco de los flotantes (noche del 12/12)', () => {
    montar('/pecuaria/historial?ver=eventos');
    const main = contenedor.querySelector('main');
    const pestanas = contenedor.querySelector('nav[aria-label="Pestañas del historial"]');
    // Lo primero que se ve (después del título escondido).
    expect([...main.children].filter((c) => !c.classList.contains('sr-only'))[0]).toBe(pestanas);
    const barra = contenedor.querySelector('[data-testid="barra-registro"]');
    expect(barra.contains(pestanas)).toBe(false);
    expect(barra.querySelector('[data-testid="quien-cargo"]')).not.toBeNull();
    expect(barra.className).toMatch(/acostado:hidden/);
    expect(barra.className).toMatch(/pr-\[7\.5rem\]/);
    // La barra es lo último de la pantalla.
    expect(barra.nextElementSibling).toBeNull();
  });
});
