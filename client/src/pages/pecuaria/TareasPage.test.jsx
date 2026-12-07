// @vitest-environment jsdom
// La página del capataz (vistas por rol, 06/12): clima simulado, objetivos y
// tareas; qué puede hacer cada rol.
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  getTareas: vi.fn(),
  crearTarea: vi.fn(),
  editarTarea: vi.fn(),
  estadoTarea: vi.fn(),
  borrarTarea: vi.fn(),
}));
vi.mock('../../api/tareas', () => api);
vi.mock('../../hooks/usePotreros', () => ({ default: () => ({ potreros: [{ id: 81, nombre: '8.1' }], errors: [] }) }));
const EG = { id: 1, sigla: 'EG', nombre: 'La Gateada', tipo: 'ESTANCIA' };
const ES = { id: 2, sigla: 'ES', nombre: 'El Silencio', tipo: 'ESTANCIA' };
const estado = vi.hoisted(() => ({ todas: false }));
vi.mock('../../context/EstanciaContext', () => ({
  useEstancia: () => ({ campoId: estado.todas ? null : 1, todas: estado.todas, campo: estado.todas ? null : EG, grupo: 'estancias', camposDelGrupo: [EG, ES] }),
}));
const sesion = vi.hoisted(() => ({ user: null }));
vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ user: sesion.user }) }));

const { default: TareasPage } = await import('./TareasPage.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let contenedor;
let root;

const CAPATAZ = { esSuperadmin: false, permisos: ['pecuaria:VER', 'pecuaria:CREAR', 'tareas:VER', 'tareas:EDITAR'] };
const ENCARGADO = {
  esSuperadmin: false,
  permisos: ['pecuaria:VER', 'pecuaria:CREAR', 'pecuaria-resumen:VER', 'pecuaria-valor:VER', 'tareas:VER', 'tareas:CREAR', 'tareas:EDITAR', 'tareas:ANULAR'],
};

const TAREAS = [
  { id: 1, tipo: 'TAREA', titulo: 'Recorrer el 8.1', fecha: '2026-12-05', estado: 'PENDIENTE', campo: EG, potrero: { id: 81, nombre: '8.1' } },
  { id: 2, tipo: 'OBJETIVO', titulo: 'Destetar antes de fin de mes', fecha: '2026-12-31', estado: 'PENDIENTE', campo: EG, potrero: null },
  { id: 3, tipo: 'TAREA', titulo: 'Arreglar el bebedero', fecha: '2026-12-04', estado: 'HECHA', hechaEn: '2026-12-05T12:00:00Z', hechaPor: 'Capataz Test', campo: EG, potrero: null },
  { id: 4, tipo: 'TAREA', titulo: 'En El Silencio', fecha: '2026-12-07', estado: 'PENDIENTE', campo: ES, potrero: null },
];

beforeEach(() => {
  contenedor = document.createElement('div');
  document.body.appendChild(contenedor);
  root = createRoot(contenedor);
  localStorage.clear();
  estado.todas = false;
  sesion.user = CAPATAZ;
  for (const f of Object.values(api)) f.mockReset();
  api.getTareas.mockResolvedValue({ data: { hoy: '2026-12-06', tareas: TAREAS } });
  api.estadoTarea.mockResolvedValue({ data: {} });
  api.crearTarea.mockResolvedValue({ data: {} });
});
afterEach(() => {
  act(() => root.unmount());
  contenedor.remove();
});

async function montar(ruta = '/pecuaria/tareas') {
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={[ruta]}>
        <TareasPage />
      </MemoryRouter>,
    );
  });
}
const texto = () => contenedor.textContent;
const boton = (t) => [...contenedor.querySelectorAll('button')].find((b) => b.textContent.trim() === t || b.getAttribute('aria-label') === t);
const click = async (el) => act(async () => el.click());

describe('Tareas (vistas por rol, 06/12)', () => {
  it('el capataz ve las pendientes de su estancia, separadas en objetivos y tareas', async () => {
    await montar();
    expect(api.getTareas).toHaveBeenCalledWith(1);
    const objetivos = contenedor.querySelector('section[aria-label="Objetivos"]');
    const tareas = contenedor.querySelector('section[aria-label="Tareas"]');
    expect(objetivos.textContent).toContain('Destetar antes de fin de mes');
    expect(objetivos.textContent).toContain('plazo 31/12/2026');
    expect(tareas.textContent).toContain('Recorrer el 8.1');
    expect(tareas.textContent).toContain('8.1 · atrasada 1 d');
    // Lo de otra estancia y lo hecho no están en Pendientes.
    expect(texto()).not.toContain('En El Silencio');
    expect(texto()).not.toContain('Arreglar el bebedero');
    expect(texto()).toContain('Pendientes(2)');
    expect(texto()).toContain('Hechas(1)');
    // No crea ni edita, y no tiene las pestañas Resumen / Tareas.
    expect(boton('+ Nueva')).toBeUndefined();
    expect(boton('Editar: Recorrer el 8.1')).toBeUndefined();
    expect(contenedor.querySelector('[data-testid="pestanas-inicio"]')).toBeNull();
  });

  it('la marca hecha; en Hechas, quién y cuándo', async () => {
    await montar();
    await click(boton('Marcar hecha: Recorrer el 8.1'));
    expect(api.estadoTarea).toHaveBeenCalledWith(1, 'HECHA');
    expect(api.getTareas).toHaveBeenCalledTimes(2);
    act(() => root.unmount());
    root = createRoot(contenedor);
    await montar('/pecuaria/tareas?ver=hechas');
    expect(texto()).toContain('Arreglar el bebedero');
    expect(texto()).toContain('Hecha el 05/12/2026 por Capataz Test');
    expect(texto()).not.toContain('Recorrer el 8.1');
  });

  it('la pregunta del clima: de prueba, una vez por día; "Sí" ofrece anotar la lluvia', async () => {
    await montar();
    const clima = contenedor.querySelector('[data-testid="pregunta-clima"]');
    expect(clima.textContent).toContain('¿Está lloviendo en La Gateada?');
    expect(clima.textContent).toContain('de prueba');
    // Sin milímetros ni pronóstico.
    expect(clima.textContent).not.toMatch(/mm|pronóstico/);
    await click(boton('Sí'));
    expect(clima.textContent).toContain('Está lloviendo en La Gateada.');
    expect(clima.querySelector('a').getAttribute('href')).toBe('/pecuaria/lluvia/nueva');
    expect(localStorage.getItem('clima:1:2026-12-06')).toBe('si');
    await click(boton('Cambiar'));
    expect(clima.textContent).toContain('¿Está lloviendo en La Gateada?');
  });

  it('el encargado: pestañas Resumen / Tareas, crea y edita', async () => {
    sesion.user = ENCARGADO;
    estado.todas = true;
    await montar();
    expect(api.getTareas).toHaveBeenCalledWith(null);
    const pestanas = contenedor.querySelector('[data-testid="pestanas-inicio"]');
    expect([...pestanas.querySelectorAll('a')].map((a) => [a.textContent, a.getAttribute('aria-current')])).toEqual([
      ['Resumen', null],
      ['Tareas', 'page'],
    ]);
    // Con todas las estancias: la sigla adelante y lo de las dos.
    expect(texto()).toContain('EG · 8.1');
    expect(texto()).toContain('En El Silencio');
    // Clima: una pregunta por estancia.
    expect(contenedor.querySelector('[data-testid="pregunta-clima"]').textContent).toContain('¿Está lloviendo en El Silencio?');

    await click(boton('+ Nueva'));
    const form = contenedor.querySelector('form[aria-label="Nueva"]');
    const titulo = form.querySelector('input:not([type="date"])');
    const [estancia] = form.querySelectorAll('select');
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      set.call(titulo, 'Contar los terneros');
      titulo.dispatchEvent(new Event('input', { bubbles: true }));
      const setS = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
      setS.call(estancia, '1');
      estancia.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await click(boton('Objetivo · con un plazo'));
    await click(boton('Crear'));
    expect(api.crearTarea).toHaveBeenCalledWith({ tipo: 'OBJETIVO', titulo: 'Contar los terneros', potreroId: null, fecha: '2026-12-06', campoId: 1 });

    await click(boton('Editar: Recorrer el 8.1'));
    expect(contenedor.querySelector('form[aria-label="Editar"]')).not.toBeNull();
    expect(boton('Borrar')).not.toBeUndefined();
  });
});
