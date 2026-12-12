// @vitest-environment jsdom
// Tareas (vistas por rol, 06/12; separadas de los objetivos el 11/12): clima
// simulado y las tareas sueltas; los objetivos van en el Inicio, con el Resumen.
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

const DATOS = {
  hoy: '2026-12-12',
  semana: { desde: '2026-12-07', hasta: '2026-12-13' },
  mes: { desde: '2026-12-01', hasta: '2026-12-12' },
  estancias: [
    {
      campo: EG,
      pasto: { potreros: 58, semana: 12, mes: 30, ultima: '2026-12-10', dias: 2, atrasado: false },
      lluvia: { ultima: '2026-12-10', dias: 2, atrasado: false },
      recuento: { lotes: 32, contados: 5, ultima: '2026-12-05', dias: 7, atrasado: false },
    },
    {
      campo: ES,
      pasto: { potreros: 20, semana: 0, mes: 0, ultima: '2026-11-10', dias: 32, atrasado: true },
      lluvia: { ultima: null, dias: null, atrasado: true },
      recuento: { lotes: 6, contados: 0, ultima: null, dias: null, atrasado: true },
    },
  ],
};
const apiPecuaria = vi.hoisted(() => ({ getDatosAlDia: vi.fn() }));
vi.mock('../../api/pecuaria', () => ({
  getManga: vi.fn(() => Promise.resolve({ data: { operaciones: [] } })),
  getMangas: vi.fn(() => Promise.resolve({ data: [] })),
  getDatosAlDia: apiPecuaria.getDatosAlDia,
}));
// El Resumen tiene su propio test: acá alcanza con saber que se ve.
vi.mock('./ResumenPage', () => ({ default: ({ arriba }) => <main>{arriba}<p data-testid="resumen">Resumen del rodeo</p></main> }));
const { default: TareasPage } = await import('./TareasPage.jsx');
const { default: InicioPage, pestanasDeInicio } = await import('./InicioPage.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let contenedor;
let root;

const CAPATAZ = { esSuperadmin: false, campoIds: [1, 2], permisos: ['pecuaria:VER', 'pecuaria:CREAR', 'tareas:VER', 'tareas:EDITAR'] };
// El jefe pecuario: configura Pecuaria (EDITAR). En el Inicio, Datos al día.
const JEFE = {
  esSuperadmin: false,
  todasLasEstancias: true,
  permisos: ['pecuaria:VER', 'pecuaria:CREAR', 'pecuaria:EDITAR', 'pecuaria-resumen:VER', 'tareas:VER', 'tareas:CREAR', 'tareas:EDITAR', 'tareas:ANULAR'],
};
const ENCARGADO = {
  esSuperadmin: false,
  todasLasEstancias: true,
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
  apiPecuaria.getDatosAlDia.mockReset();
  apiPecuaria.getDatosAlDia.mockResolvedValue({ data: DATOS });
});
afterEach(() => {
  act(() => root.unmount());
  contenedor.remove();
});

async function montar(ruta = '/pecuaria/tareas', Pagina = TareasPage) {
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={[ruta]}>
        <Pagina />
      </MemoryRouter>,
    );
  });
}
const inicio = (ruta = '/pecuaria/inicio') => montar(ruta, InicioPage);
const texto = () => contenedor.textContent;
const boton = (t) => [...contenedor.querySelectorAll('button')].find((b) => b.textContent.trim() === t || b.getAttribute('aria-label') === t);
const click = async (el) => act(async () => el.click());

describe('Tareas (las sueltas y el clima)', () => {
  it('el capataz ve las tareas pendientes de su estancia; los objetivos no están acá', async () => {
    await montar();
    expect(api.getTareas).toHaveBeenCalledWith(1);
    const tareas = contenedor.querySelector('section[aria-label="Tareas"]');
    expect(tareas.textContent).toContain('Recorrer el 8.1');
    expect(tareas.textContent).toContain('8.1 · atrasada 1 d');
    expect(contenedor.querySelector('section[aria-label="Objetivos"]')).toBeNull();
    expect(texto()).not.toContain('Destetar antes de fin de mes');
    // Lo de otra estancia y lo hecho no están en Pendientes.
    expect(texto()).not.toContain('En El Silencio');
    expect(texto()).not.toContain('Arreglar el bebedero');
    expect(texto()).toContain('Pendientes(1)');
    expect(texto()).toContain('Hechas(1)');
    // No crea ni edita, y no hay pestañas.
    expect(boton('+ Agregar')).toBeUndefined();
    expect(boton('Editar: Recorrer el 8.1')).toBeUndefined();
    expect(contenedor.querySelector('[data-testid="pestanas-inicio"]')).toBeNull();
  });

  it('la marca hecha; en Hechas, quién y cuándo (también con la dirección vieja ?ver=hechas)', async () => {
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

  it('la pregunta del clima: una vez por día, sin "de prueba"; "Sí" ofrece anotar la lluvia', async () => {
    await montar();
    const clima = contenedor.querySelector('[data-testid="pregunta-clima"]');
    expect(clima.textContent).toContain('¿Está lloviendo en La Gateada?');
    expect(clima.textContent).not.toContain('de prueba');
    expect(clima.textContent).not.toContain('este teléfono');
    // Sin milímetros ni pronóstico.
    expect(clima.textContent).not.toMatch(/mm|pronóstico/);
    await click(boton('Sí'));
    expect(clima.textContent).toContain('Está lloviendo en La Gateada.');
    expect(clima.querySelector('a').getAttribute('href')).toBe('/pecuaria/lluvia/nueva');
    expect(localStorage.getItem('clima:1:2026-12-06')).toBe('si');
    await click(boton('Cambiar'));
    expect(clima.textContent).toContain('¿Está lloviendo en La Gateada?');
  });

  it('con el clima de MET Norway (11/12): pregunta solo donde el servidor dice, sin "de prueba"', async () => {
    estado.todas = true;
    api.getTareas.mockResolvedValue({
      data: {
        hoy: '2026-12-06',
        tareas: TAREAS,
        clima: [
          { campoId: 1, preguntar: false, conPronostico: true },
          { campoId: 2, preguntar: true, conPronostico: true },
        ],
      },
    });
    await montar();
    const clima = contenedor.querySelector('[data-testid="pregunta-clima"]');
    expect(clima.textContent).toContain('¿Está lloviendo en El Silencio?');
    expect(clima.textContent).not.toContain('La Gateada');
    expect(clima.textContent).not.toContain('de prueba');
    expect(clima.textContent).not.toMatch(/mm|pronóstico/);
  });

  it('el jefe (ve todas las estancias) no ve la pregunta; quien registra, solo la de sus estancias (noche del 12/12)', async () => {
    sesion.user = ENCARGADO;
    estado.todas = true;
    await montar();
    expect(contenedor.querySelector('[data-testid="pregunta-clima"]')).toBeNull();
    sesion.user = { ...CAPATAZ, campoIds: [2] };
    act(() => root.unmount());
    root = createRoot(contenedor);
    await montar();
    const clima = contenedor.querySelector('[data-testid="pregunta-clima"]');
    expect(clima.textContent).toContain('El Silencio');
    expect(clima.textContent).not.toContain('La Gateada');
  });

  it('si ninguna estancia lleva pregunta hoy, no aparece', async () => {
    api.getTareas.mockResolvedValue({ data: { hoy: '2026-12-06', tareas: TAREAS, clima: [{ campoId: 1, preguntar: false, conPronostico: true }] } });
    await montar();
    expect(contenedor.querySelector('[data-testid="pregunta-clima"]')).toBeNull();
  });

  it('el encargado crea una tarea (sin elegir el tipo) y edita', async () => {
    sesion.user = ENCARGADO;
    estado.todas = true;
    await montar();
    expect(api.getTareas).toHaveBeenCalledWith(null);
    // Con todas las estancias: la sigla adelante y lo de las dos.
    expect(texto()).toContain('EG · 8.1');
    expect(texto()).toContain('En El Silencio');
    // El jefe no ve la pregunta del clima (noche del 12/12).
    expect(contenedor.querySelector('[data-testid="pregunta-clima"]')).toBeNull();

    await click(boton('+ Agregar'));
    const form = contenedor.querySelector('form[aria-label="Nueva tarea"]');
    expect(form.querySelector('[aria-label="Tipo"]')).toBeNull();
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
    await click(boton('Crear'));
    expect(api.crearTarea).toHaveBeenCalledWith({ tipo: 'TAREA', titulo: 'Contar los terneros', potreroId: null, fecha: '2026-12-06', campoId: 1 });

    await click(boton('Editar: Recorrer el 8.1'));
    expect(contenedor.querySelector('form[aria-label="Editar"]')).not.toBeNull();
    expect(boton('Borrar')).not.toBeUndefined();
  });
});

describe('Inicio: Objetivos y Resumen (11/12)', () => {
  const DUENO = { esSuperadmin: false, permisos: ['pecuaria:VER', 'pecuaria-resumen:VER', 'pecuaria-valor:VER'] };

  it('las pestañas según los permisos: Resumen primero, Objetivos después (noche del 12/12)', () => {
    expect(pestanasDeInicio(CAPATAZ)).toEqual(['objetivos']);
    expect(pestanasDeInicio({ ...CAPATAZ, permisos: [...CAPATAZ.permisos, 'pecuaria-resumen:VER'] })).toEqual(['resumen', 'objetivos']);
    expect(pestanasDeInicio(ENCARGADO)).toEqual(['resumen', 'objetivos']);
    expect(pestanasDeInicio(DUENO)).toEqual(['resumen']);
    // Quien configura (el jefe, el superadmin): Datos al día en lugar de Objetivos (bloque 8).
    expect(pestanasDeInicio(JEFE)).toEqual(['resumen', 'datos']);
    expect(pestanasDeInicio({ esSuperadmin: true, permisos: [] })).toEqual(['resumen', 'datos']);
  });

  it('el capataz (sin el Resumen) ve sus objetivos, sin pestañas', async () => {
    await inicio();
    expect(contenedor.querySelector('[data-testid="pestanas-inicio"]')).toBeNull();
    const objetivos = contenedor.querySelector('section[aria-label="Objetivos"]');
    expect(objetivos.textContent).toContain('Destetar antes de fin de mes');
    expect(objetivos.textContent).toContain('plazo 31/12/2026');
    expect(texto()).not.toContain('Recorrer el 8.1');
    expect(contenedor.querySelector('[data-testid="pregunta-clima"]')).toBeNull();
    expect(contenedor.querySelector('[data-testid="resumen"]')).toBeNull();
  });

  it('el encargado: Objetivos / Resumen; crea un objetivo', async () => {
    sesion.user = ENCARGADO;
    await inicio('/pecuaria/inicio?ver=objetivos');
    const pestanas = contenedor.querySelector('[data-testid="pestanas-inicio"]');
    expect([...pestanas.querySelectorAll('a')].map((a) => [a.textContent, a.getAttribute('aria-current')])).toEqual([
      ['Resumen', null],
      ['Objetivos', 'page'],
    ]);
    await click(boton('+ Agregar'));
    const form = contenedor.querySelector('form[aria-label="Nuevo objetivo"]');
    const titulo = form.querySelector('input:not([type="date"])');
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      set.call(titulo, 'Destetar todo');
      titulo.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await click(boton('Crear'));
    expect(api.crearTarea).toHaveBeenCalledWith({ tipo: 'OBJETIVO', titulo: 'Destetar todo', potreroId: null, fecha: '2026-12-06', campoId: 1 });

    act(() => root.unmount());
    root = createRoot(contenedor);
    await inicio();
    expect(contenedor.querySelector('[data-testid="resumen"]')).not.toBeNull();
    expect(contenedor.querySelector('[data-testid="pestanas-inicio"] [aria-current="page"]').textContent).toBe('Resumen');
  });

  it('el objetivo de pasto (11/12): el avance de la semana, sin marcar ni "vencido"; el encargado lo crea con la meta', async () => {
    const PASTO = {
      id: 9,
      tipo: 'OBJETIVO',
      titulo: 'Pasto en 5 potreros por semana',
      // La fecha es la de creación: ya pasó, pero no está "vencido".
      fecha: '2026-11-30',
      estado: 'PENDIENTE',
      medida: 'PASTO_SEMANAL',
      meta: 5,
      avance: { hechos: 3, meta: 5, desde: '2026-11-30', hasta: '2026-12-06', cumplido: false },
      campo: EG,
      potrero: null,
    };
    api.getTareas.mockResolvedValue({ data: { hoy: '2026-12-06', tareas: [...TAREAS, PASTO] } });
    await inicio();
    const item = contenedor.querySelector('[data-testid="tarea-9"]');
    expect(item.querySelector('[data-testid="avance"]').textContent).toBe('3 de 5 potreros esta semana');
    expect(item.textContent).toContain('del lunes 30/11 al domingo 06/12');
    expect(item.textContent).not.toMatch(/vencido|atrasad/);
    expect(item.innerHTML).not.toMatch(/red-/);
    // Va primero y no se marca a mano (el capataz no tiene el círculo).
    expect(contenedor.querySelector('section[aria-label="Objetivos"] li').dataset.testid).toBe('tarea-9');
    expect(boton('Marcar hecha: Pasto en 5 potreros por semana')).toBeUndefined();

    act(() => root.unmount());
    root = createRoot(contenedor);
    sesion.user = ENCARGADO;
    await inicio('/pecuaria/inicio?ver=objetivos');
    await click(boton('+ Agregar'));
    await click(boton('Pasto por semana (se cuenta solo)'));
    const form = contenedor.querySelector('form[aria-label="Nuevo objetivo"]');
    expect(form.querySelector('input[type="date"]')).toBeNull();
    const meta = form.querySelector('input[type="number"]');
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      set.call(meta, '6');
      meta.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await click(boton('Crear'));
    expect(api.crearTarea).toHaveBeenCalledWith({ tipo: 'OBJETIVO', medida: 'PASTO_SEMANAL', meta: 6, campoId: 1 });
  });

  it('el dueño (sin tareas): solo el Resumen', async () => {
    sesion.user = DUENO;
    await inicio();
    expect(contenedor.querySelector('[data-testid="resumen"]')).not.toBeNull();
    expect(contenedor.querySelector('[data-testid="pestanas-inicio"]')).toBeNull();
  });
});

describe('Datos al día, para el jefe (bloque 8, noche del 12/12)', () => {
  it('en el Inicio, en lugar de Objetivos: una fila por estancia; lo que no se anota va en gris, sin rojo', async () => {
    sesion.user = JEFE;
    await inicio('/pecuaria/inicio?ver=datos');
    const pestanas = contenedor.querySelector('[data-testid="pestanas-inicio"]');
    expect([...pestanas.querySelectorAll('a')].map((a) => [a.textContent, a.getAttribute('aria-current')])).toEqual([
      ['Resumen', null],
      ['Datos al día', 'page'],
    ]);
    expect(contenedor.querySelector('section[aria-label="Objetivos"]')).toBeNull();
    // Con "Todas las estancias" no se elige una; con una elegida, solo esa.
    expect(apiPecuaria.getDatosAlDia).toHaveBeenCalledWith(1);
    const filas = [...contenedor.querySelectorAll('[data-testid="fila-datos"]')];
    expect(filas.map((f) => [...f.children].map((c) => c.textContent))).toEqual([
      ['EG', '12 de 5830 en el mes', 'Hace 2 días10/12', '5 de 32lotes'],
      ['ES', '0 de 20Hace 4 semanas', 'Sin anotar', '0 de 6Sin anotar'],
    ]);
    expect(filas[0].querySelectorAll('[data-atrasado]')).toHaveLength(0);
    expect(filas[1].querySelectorAll('[data-atrasado]')).toHaveLength(3);
    expect(contenedor.querySelector('[data-testid="datos-al-dia"]').innerHTML).not.toMatch(/red-|rojo/);
    expect(texto()).toContain('Semana del 07/12 al 13/12');
  });

  it('con "Todas", las estancias de todas; el capataz y el encargado sin EDITAR no lo tienen', async () => {
    estado.todas = true;
    sesion.user = JEFE;
    await inicio('/pecuaria/inicio?ver=datos');
    expect(apiPecuaria.getDatosAlDia).toHaveBeenCalledWith(null);
    act(() => root.unmount());
    root = createRoot(contenedor);
    sesion.user = CAPATAZ;
    await inicio('/pecuaria/inicio?ver=datos');
    expect(contenedor.querySelector('[data-testid="datos-al-dia"]')).toBeNull();
    expect(apiPecuaria.getDatosAlDia).toHaveBeenCalledTimes(1);
  });

  it('el jefe ve los Objetivos en Tareas, en su pestaña', async () => {
    sesion.user = JEFE;
    await montar('/pecuaria/tareas?lista=objetivos');
    const pestanas = contenedor.querySelector('[data-testid="pestanas-tareas"]');
    expect([...pestanas.querySelectorAll('a')].map((a) => [a.textContent, a.getAttribute('aria-current')])).toEqual([
      ['Tareas', null],
      ['Objetivos', 'page'],
    ]);
    expect(contenedor.querySelector('section[aria-label="Objetivos"]').textContent).toContain('Destetar antes de fin de mes');
    act(() => root.unmount());
    root = createRoot(contenedor);
    await montar('/pecuaria/tareas');
    expect(texto()).toContain('Recorrer el 8.1');
    expect(texto()).not.toContain('Destetar antes de fin de mes');
    // El capataz, como antes: sin pestañas.
    act(() => root.unmount());
    root = createRoot(contenedor);
    sesion.user = CAPATAZ;
    await montar('/pecuaria/tareas');
    expect(contenedor.querySelector('[data-testid="pestanas-tareas"]')).toBeNull();
  });
});
