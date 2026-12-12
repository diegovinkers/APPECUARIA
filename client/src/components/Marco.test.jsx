// @vitest-environment jsdom
import { act, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Lo que devuelven los contextos y la API, a mano en cada test.
const estado = vi.hoisted(() => ({ user: null, campos: [], potreros: [], todas: false, grupo: 'estancias', setCampoId: null, manga: null }));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: estado.user, logout: vi.fn() }),
}));
vi.mock('../context/EstanciaContext', () => ({
  TODAS: 'todas',
  useEstancia: () => ({
    campos: estado.campos,
    todas: estado.todas,
    campoId: estado.todas ? null : (estado.campos[0]?.id ?? null),
    campo: estado.todas ? null : (estado.campos[0] ?? null),
    grupo: estado.grupo,
    esFeedlot: estado.grupo === 'feedlots',
    camposDelGrupo: estado.campos.filter((c) => (c.tipo === 'CONFINAMIENTO') === (estado.grupo === 'feedlots')),
    setCampoId: estado.setCampoId ?? vi.fn(),
    errors: [],
  }),
}));
vi.mock('../hooks/usePotreros', () => ({
  default: (campoId) => ({ potreros: campoId ? estado.potreros : null, errors: [] }),
}));
// Los tipos del catálogo (la hoja "Eventos").
const TIPOS = vi.hoisted(() => [
  { id: 1, clave: 'SUMAR_LOTE', nombre: 'Sumar a otro lote', efecto: 'MUEVE', activo: true, orden: 10 },
  { id: 15, clave: 'PESADA', nombre: 'Pesada', efecto: 'REGISTRO', activo: true, orden: 150 },
  { id: 16, clave: 'ECOGRAFIA', nombre: 'Ecografía', efecto: 'REGISTRO', sexo: 'HEMBRA', activo: true, orden: 160 },
  { id: 24, clave: 'VACUNA_AFTOSA', nombre: 'Vacuna aftosa', efecto: 'REGISTRO', activo: true, orden: 240 },
  { id: 27, clave: 'RECUENTO', nombre: 'Recuento', efecto: 'REGISTRO', activo: true, orden: 270 },
  { id: 30, clave: 'BANO', nombre: 'Baño', efecto: 'REGISTRO', activo: true, orden: 300 },
  { id: 31, clave: 'DOSIS', nombre: 'Dosificación', efecto: 'REGISTRO', activo: false, orden: 310 },
]);
vi.mock('../api/pecuaria', () => ({
  getTiposMovimiento: () => Promise.resolve({ data: TIPOS }),
  // Lo que hay en la Manga (operaciones, fase 3).
  getManga: () => Promise.resolve({ data: estado.manga ?? { operaciones: [] } }),
  getMangas: () => Promise.resolve({ data: estado.manga ? [estado.manga] : [] }),
}));
// Avisos al superadmin (11/12): cuántos no vio.
const avisos = vi.hoisted(() => ({ nuevos: 0, pedidos: 0 }));
vi.mock('../api/avisos', () => ({
  EVENTO_AVISOS: 'sapsa:avisos',
  getCuantosAvisos: () => {
    avisos.pedidos++;
    return Promise.resolve({ data: { nuevos: avisos.nuevos } });
  },
}));
vi.mock('../api/asistente', () => ({
  estadoAsistente: () => Promise.resolve({ configurado: true }),
  listarConversaciones: () => Promise.resolve([]),
  preguntarAlAsistente: () => Promise.resolve(),
}));

const { default: Marco, iniciales } = await import('./Marco.jsx');
const { default: PanelFiltros } = await import('./PanelFiltros.jsx');
const { RedirigirPecuaria } = await import('../pages/pecuaria/comun.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let contenedor;
let root;

const EG = { id: 1, sigla: 'EG', nombre: 'La Gateada' };
const superadmin = { nombre: 'Superadmin', esSuperadmin: true, roles: [], permisos: [] };
const capataz = { nombre: 'Capataz', esSuperadmin: false, roles: [{ nombre: 'Capataz' }], permisos: ['pecuaria:CREAR', 'pecuaria:VER', 'tareas:EDITAR', 'tareas:VER'] };
const direccion = { nombre: 'Dirección', esSuperadmin: false, roles: [{ nombre: 'Dirección' }], permisos: ['pecuaria:VER', 'pecuaria-procesos:VER', 'pecuaria-resumen:VER', 'pecuaria-valor:VER'] };

// Cuántas veces se armó la pantalla (tirar para actualizar la vuelve a armar).
let montajes = 0;
function Donde() {
  const { pathname, search } = useLocation();
  useEffect(() => {
    montajes++;
  }, []);
  return <p data-testid="donde">{pathname + search}</p>;
}

function montar(ruta = '/pecuaria/resumen') {
  act(() =>
    root.render(
      <MemoryRouter initialEntries={[ruta]}>
        <Routes>
          <Route element={<Marco />}>
            <Route path="/pecuaria" element={<RedirigirPecuaria />} />
            <Route path="*" element={<Donde />} />
          </Route>
        </Routes>
      </MemoryRouter>,
    ),
  );
}

const texto = () => contenedor.textContent;
const donde = () => contenedor.querySelector('[data-testid="donde"]').textContent;
const boton = (nombre) =>
  [...contenedor.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === nombre || b.textContent.trim() === nombre);
const click = (el) => act(() => el.click());
const links = () => [...contenedor.querySelectorAll('a')].map((a) => a.textContent.trim());

beforeEach(() => {
  estado.user = superadmin;
  estado.campos = [EG];
  estado.potreros = [];
  estado.todas = false;
  estado.grupo = 'estancias';
  estado.setCampoId = null;
  estado.manga = null;
  avisos.nuevos = 0;
  avisos.pedidos = 0;
  window.localStorage.clear();
  window.sessionStorage.clear();
  contenedor = document.createElement('div');
  document.body.appendChild(contenedor);
  root = createRoot(contenedor);
});

afterEach(() => {
  act(() => root.unmount());
  contenedor.remove();
});

describe('Marco: barras y panel', () => {
  it('la barra de abajo del jefe (noche del 12/12): Inicio · Potreros · Procesos · Historial; el "+" flota aparte', () => {
    montar();
    const abajo = contenedor.querySelector('nav[aria-label="Barra de abajo"]');
    const partes = [...abajo.children].map((el) => el.textContent.trim());
    expect(partes).toEqual(['Inicio', 'Potreros', 'Procesos', 'Historial']);
    // El "+" flota fuera de la barra: verde, un poco transparente, símbolo blanco.
    const mas = contenedor.querySelector('[data-testid="boton-mas"]');
    expect(abajo.contains(mas)).toBe(false);
    expect(mas.className).toMatch(/fixed/);
    expect(mas.className).toMatch(/bg-boton\/90/);
    expect(mas.className).toMatch(/text-white/);
  });

  it('el capataz (noche del 12/12): Inicio · Tareas · Potreros · Historial, sin Procesos', () => {
    estado.user = capataz;
    montar();
    const abajo = contenedor.querySelector('nav[aria-label="Barra de abajo"]');
    const partes = [...abajo.children].map((el) => el.textContent.trim());
    expect(partes).toEqual(['Inicio', 'Tareas', 'Potreros', 'Historial']);
    expect(contenedor.querySelector('[data-testid="boton-mas"]')).not.toBeNull();
  });

  it('en una carga no flotan el "+" ni el asistente; la barra marca de dónde se entró (noche del 12/12)', () => {
    estado.user = capataz;
    montar('/pecuaria/potreros/12');
    const marcada = () => contenedor.querySelector('nav[aria-label="Barra de abajo"] [aria-current="page"]')?.textContent.trim();
    expect(marcada()).toBe('Potreros');
    act(() => root.unmount());
    root = createRoot(contenedor);
    montar('/pecuaria/mover?potrero=12&lote=3');
    expect(contenedor.querySelector('[data-testid="boton-mas"]')).toBeNull();
    expect(contenedor.querySelector('[data-testid="boton-asistente"]')).toBeNull();
    // Se entró desde Potreros (quedó anotado al pasar por la ficha).
    expect(marcada()).toBe('Potreros');
    act(() => root.unmount());
    root = createRoot(contenedor);
    window.sessionStorage.clear();
    montar('/pecuaria/eventos/nuevo');
    expect(marcada()).toBe('Inicio');
  });

  it('la ficha de un lote marca Potreros y la de la Manga, Historial (noche del 12/12)', () => {
    estado.user = capataz;
    montar('/pecuaria/lotes/7');
    const marcada = () => contenedor.querySelector('nav[aria-label="Barra de abajo"] [aria-current="page"]')?.textContent.trim();
    expect(marcada()).toBe('Potreros');
    act(() => root.unmount());
    root = createRoot(contenedor);
    montar('/pecuaria/operaciones/45');
    expect(marcada()).toBe('Historial');
  });

  it('irse de una carga con borrador tocando otra sección: "La carga queda guardada para seguirla después"', async () => {
    estado.user = { ...capataz, id: 7 };
    const { abrirBorrador, guardarBorrador } = await import('../borrador.js');
    montar('/pecuaria/pasto/nuevo');
    act(() => {
      abrirBorrador('t1');
      guardarBorrador(7, { ruta: '/pecuaria/pasto/nuevo', titulo: 'Pasto', estado: { a: 1 }, token: 't1' });
    });
    const potreros = [...contenedor.querySelectorAll('nav[aria-label="Barra de abajo"] a')].find((a) => a.textContent.trim() === 'Potreros');
    await act(async () => potreros.click());
    // La pantalla de la carga se cerró (en la app lo hace su useBorrador).
    const { cerrarBorrador } = await import('../borrador.js');
    act(() => cerrarBorrador('t1'));
    expect(donde()).toBe('/pecuaria/potreros');
    expect(contenedor.querySelector('[data-testid="borrador-pendiente"]').textContent).toContain('La carga queda guardada para seguirla después');
  });

  it('Inicio (11/12): el capataz lo tiene, y queda marcado también en /pecuaria/resumen', () => {
    estado.user = capataz;
    montar('/pecuaria/tareas');
    const abajo = contenedor.querySelector('nav[aria-label="Barra de abajo"]');
    expect([...abajo.children].map((el) => el.textContent.trim()).slice(0, 2)).toEqual(['Inicio', 'Tareas']);
    act(() => root.unmount());
    root = createRoot(contenedor);
    estado.user = superadmin;
    montar('/pecuaria/resumen');
    const inicio = [...contenedor.querySelectorAll('nav[aria-label="Barra de abajo"] a')].find((a) => a.textContent.trim() === 'Inicio');
    expect(inicio.getAttribute('href')).toBe('/pecuaria/inicio');
    expect(inicio.className).toContain('font-semibold');
  });

  it('el superadmin ve Usuarios en el menú; el capataz no', () => {
    montar();
    click(boton('Menú'));
    expect(links()).toContain('Usuarios');
    act(() => root.unmount());
    root = createRoot(contenedor);
    estado.user = capataz;
    montar();
    click(boton('Menú'));
    expect(links()).not.toContain('Usuarios');
    // El capataz no importa ni configura.
    expect(links()).not.toContain('Configuración');
    // "Mi perfil" lleva las iniciales y el nombre en la misma fila (28/11).
    expect(links().some((t) => t.includes('Mi perfil'))).toBe(true);
  });

  it('Dirección no tiene el botón + (no registra)', () => {
    estado.user = direccion;
    montar();
    expect(boton('Registrar')).toBeUndefined();
    const abajo = contenedor.querySelector('nav[aria-label="Barra de abajo"]');
    expect([...abajo.children].map((el) => el.textContent.trim())).toEqual(['Inicio', 'Potreros', 'Procesos', 'Historial', 'Menú']);
  });

  it('con una sola estancia, la muestra fija (sin selector)', () => {
    montar();
    expect(contenedor.querySelector('select[aria-label="Estancia"]')).toBeNull();
    expect(texto()).toContain('La Gateada');
  });

  it('arriba, después de las estancias: el filtro de raza (compu al lado, celular donde estaba el tema), las iniciales y por último el ☰', () => {
    estado.campos = [EG, { id: 2, sigla: 'ES', nombre: 'Otra estancia' }];
    montar();
    const header = contenedor.querySelector('header');
    const orden = [
      ...header.querySelectorAll('select, [data-testid^="boton-raza"], [data-testid="boton-tema"], [data-testid="boton-asistente"], [data-testid="avatar-usuario"], button[aria-label="Menú"]'),
    ].map((el) => el.getAttribute('data-testid') ?? el.getAttribute('aria-label'));
    expect(orden).toEqual(['Estancia', 'boton-raza-compu', 'boton-raza', 'avatar-usuario', 'Menú']);
    // El de la compu solo en la compu; el del celular, solo en el celular (los dos con la palabra).
    expect(header.querySelector('[data-testid="boton-raza-compu"]').className).toContain('hidden lg:block');
    expect(header.querySelector('[data-testid="boton-raza"]').className).toContain('lg:hidden');
    expect(header.querySelector('[data-testid="boton-raza-compu"]').textContent).toBe('Raza: Todas▾');
    const avatar = header.querySelector('[data-testid="avatar-usuario"]');
    expect(avatar.textContent).toBe('SU');
    expect(avatar.getAttribute('href')).toBe('/profile');
    // En el celular no va en la barra: va dentro del menú ☰ (28/11).
    expect(avatar.className).toContain('hidden');
    expect(avatar.className).toContain('lg:flex');
    click(avatar);
    expect(donde()).toBe('/profile');
  });

  it('en el celular, el círculo con las iniciales y el nombre van en el menú ☰, en "Mi perfil" (28/11)', () => {
    montar();
    click(contenedor.querySelector('header button[aria-label="Menú"]'));
    const enMenu = contenedor.querySelector('[data-testid="avatar-menu"]');
    expect(enMenu.textContent).toBe('SU');
    expect(enMenu.className).toContain('lg:hidden');
    const fila = enMenu.closest('a');
    expect(fila.getAttribute('href')).toBe('/profile');
    expect(fila.textContent).toContain('Mi perfil');
  });

  it('el botón redondo de abajo a la derecha abre el asistente y se esconde mientras está abierto; Escape lo cierra (05/12)', async () => {
    montar();
    const panel = () => contenedor.querySelector('[data-testid="panel-asistente"]');
    const pestana = () => contenedor.querySelector('[data-testid="boton-asistente"]');
    expect(contenedor.querySelector('[data-testid="pestana-asistente"]')).toBeNull();
    expect(panel().className).toContain('translate-x-full');
    expect(pestana().getAttribute('aria-label')).toBe('Abrir el asistente');
    // En el celular, arriba del "+" (blanco con borde); en la compu, en la esquina.
    expect(pestana().className).toContain('bottom-[calc(9.125rem');
    expect(pestana().className).toContain('bg-superficie');
    expect(pestana().className).toContain('lg:bottom-6');
    expect(pestana().className).not.toContain('lg:hidden');
    click(pestana());
    await act(async () => {});
    expect(panel().className).toContain('translate-x-0');
    expect(pestana()).toBeNull();
    await act(async () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
    expect(panel().className).toContain('translate-x-full');
    expect(pestana()).not.toBeNull();
  });

  it('deslizar desde el borde derecho hacia la izquierda abre el asistente; desde el medio, no', async () => {
    montar();
    const panel = () => contenedor.querySelector('[data-testid="panel-asistente"]');
    const deslizar = (desdeX, hastaX) => {
      const toque = (tipo, x) => {
        const e = new Event(tipo, { bubbles: true });
        Object.defineProperty(e, tipo === 'touchend' ? 'changedTouches' : 'touches', { value: [{ clientX: x, clientY: 300 }] });
        document.dispatchEvent(e);
      };
      toque('touchstart', desdeX);
      toque('touchend', hastaX);
    };
    deslizar(window.innerWidth / 2, window.innerWidth / 2 - 100);
    await act(async () => {});
    expect(panel().className).toContain('translate-x-full');
    act(() => deslizar(window.innerWidth - 5, window.innerWidth - 120));
    await act(async () => {});
    expect(panel().className).toContain('translate-x-0');
  });

  it('sin permiso de ver Pecuaria no hay botón del asistente', () => {
    estado.user = { nombre: 'Nadie', esSuperadmin: false, roles: [], permisos: [] };
    montar();
    expect(contenedor.querySelector('[data-testid="boton-asistente"]')).toBeNull();
  });

  it('tirar hacia abajo con el dedo y soltar vuelve a armar la pantalla (como Instagram, 27/11)', async () => {
    montar();
    const antes = montajes;
    const contenido = contenedor.querySelector('[data-testid="contenido"]');
    const dedo = (tipo, y) => {
      const e = new Event(tipo, { bubbles: true, cancelable: true });
      Object.defineProperty(e, 'touches', { value: tipo === 'touchend' ? [] : [{ clientY: y }] });
      contenedor.querySelector('[data-testid="donde"]').dispatchEvent(e);
    };
    act(() => dedo('touchstart', 100));
    act(() => dedo('touchmove', 300));
    expect(contenedor.querySelector('[data-testid="rueda-actualizar"]')).not.toBeNull();
    expect(contenido.style.transform).toMatch(/translateY/);
    act(() => dedo('touchend'));
    expect(montajes).toBe(antes + 1);
    expect(contenido.style.transform).toBe('');
    expect(texto()).toContain('Actualizando…');
    await act(() => new Promise((r) => setTimeout(r, 800)));
    expect(contenedor.querySelector('[data-testid="rueda-actualizar"]')).toBeNull();
  });

  it('las iniciales del usuario', () => {
    expect(iniciales({ nombre: 'Encargado Ejemplo' })).toBe('EE');
    expect(iniciales({ nombre: '  jefe   pecuario de campo ' })).toBe('JP');
    expect(iniciales({ nombre: 'Superadmin' })).toBe('SU');
    expect(iniciales({ nombre: '', usuario: 'carga.inicial' })).toBe('CI');
    expect(iniciales({ nombre: 'Ñandú Último' })).toBe('ÑÚ');
    expect(iniciales(null)).toBe('?');
  });

  it('con varias estancias, aparece el selector', () => {
    estado.campos = [EG, { id: 2, sigla: 'ES', nombre: 'Otra estancia' }];
    montar();
    const select = contenedor.querySelector('select[aria-label="Estancia"]');
    expect([...select.options].map((o) => o.textContent)).toEqual(['Todas las estancias', 'La Gateada', 'Otra estancia']);
  });

  it('con feedlots, dos grupos: Estancias y Feedlots, cada uno con su "Todas / Todos"', () => {
    estado.campos = [
      EG,
      { id: 2, sigla: 'ES', nombre: 'Otra estancia' },
      { id: 7, sigla: 'FA', nombre: 'Feedlot A', tipo: 'CONFINAMIENTO' },
      { id: 8, sigla: 'FB', nombre: 'Feedlot B', tipo: 'CONFINAMIENTO' },
    ];
    estado.setCampoId = vi.fn();
    montar();
    const select = contenedor.querySelector('select[aria-label="Estancia"]');
    const grupos = [...select.querySelectorAll('optgroup')].map((g) => [g.label, [...g.querySelectorAll('option')].map((o) => o.textContent)]);
    expect(grupos).toEqual([
      ['Estancias', ['Todas las estancias', 'La Gateada', 'Otra estancia']],
      ['Feedlots', ['Todos los feedlots', 'Feedlot A', 'Feedlot B']],
    ]);
    act(() => {
      select.value = 'feedlots';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(estado.setCampoId).toHaveBeenCalledWith('feedlots');
    act(() => {
      select.value = '7';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(estado.setCampoId).toHaveBeenLastCalledWith(7);
  });

  it('con "Todos los feedlots" elegido, el selector lo muestra; con un solo feedlot, no hay "Todos"', () => {
    estado.campos = [EG, { id: 7, sigla: 'FA', nombre: 'Feedlot A', tipo: 'CONFINAMIENTO' }];
    montar();
    const select = contenedor.querySelector('select[aria-label="Estancia"]');
    expect([...select.options].map((o) => o.textContent)).toEqual(['La Gateada', 'Feedlot A']);
    act(() => root.unmount());
    root = createRoot(contenedor);
    estado.campos = [EG, { id: 7, sigla: 'FA', nombre: 'Feedlot A', tipo: 'CONFINAMIENTO' }, { id: 8, sigla: 'FB', nombre: 'Feedlot B', tipo: 'CONFINAMIENTO' }];
    estado.todas = true;
    estado.grupo = 'feedlots';
    montar();
    expect(contenedor.querySelector('select[aria-label="Estancia"]').value).toBe('feedlots');
  });

  it('sin feedlots, la lista no tiene grupos', () => {
    estado.campos = [EG, { id: 2, sigla: 'ES', nombre: 'Otra estancia' }];
    montar();
    expect(contenedor.querySelector('select[aria-label="Estancia"] optgroup')).toBeNull();
  });

  it('el botón ☰ de arriba despliega el menú, y tocar afuera lo cierra', () => {
    montar();
    expect(contenedor.querySelector('[role="dialog"][aria-label="Menú"]')).toBeNull();
    click(contenedor.querySelector('header button[aria-label="Menú"]'));
    const panel = contenedor.querySelector('[role="dialog"][aria-label="Menú"]');
    expect(panel.textContent).toContain('Tu estancia');
    // "Parcelas · pronto" salió del menú (12/12): no existe todavía.
    expect(panel.textContent).not.toContain('Parcelas');
    click(boton('Cerrar el menú'));
    expect(contenedor.querySelector('[role="dialog"][aria-label="Menú"]')).toBeNull();
  });

  it('"Menú" de la barra de abajo (quien no registra) abre el mismo menú', () => {
    estado.user = direccion;
    montar();
    click(contenedor.querySelector('nav[aria-label="Barra de abajo"] > button:last-child'));
    expect(contenedor.querySelector('[role="dialog"][aria-label="Menú"]')).not.toBeNull();
  });

  it('una pantalla sin filtros no muestra la flechita ni el panel', () => {
    montar();
    expect(boton('Abrir los filtros')).toBeUndefined();
    expect(contenedor.querySelector('aside[aria-label="Filtros"]').className).toContain('hidden');
  });

  it('una pantalla con filtros los pone en el panel, que abre la flechita', () => {
    act(() =>
      root.render(
        <MemoryRouter initialEntries={['/con-filtros']}>
          <Routes>
            <Route element={<Marco />}>
              <Route
                path="/con-filtros"
                element={
                  <PanelFiltros activos={1}>
                    <p>Filtro de prueba</p>
                  </PanelFiltros>
                }
              />
            </Route>
          </Routes>
        </MemoryRouter>,
      ),
    );
    const panel = contenedor.querySelector('aside[aria-label="Filtros"]');
    expect(panel.className).not.toMatch(/(^| )hidden( |$)/);
    expect(panel.textContent).toContain('Filtro de prueba');
    expect(panel.className).toContain('translate-x-full');
    // En el celular sale de la derecha, con la flechita en el borde derecho (06/12).
    expect(panel.className).toContain('right-0');
    expect(contenedor.querySelector('[data-testid="flechita-filtros"]').className).toMatch(/(^| )right-0 /);
    // Con el símbolo de filtro, en trazo fino.
    const icono = contenedor.querySelector('[data-testid="flechita-filtros"] svg');
    expect(icono.getAttribute('data-icono')).toBe('filtro');
    expect(Number(icono.getAttribute('stroke-width'))).toBeLessThan(1.8);
    click(boton('Abrir los filtros'));
    expect(contenedor.querySelector('aside[aria-label="Filtros"]').className).toContain('translate-x-0');
  });

  it('en la compu el panel también arranca cerrado y se abre y se cierra con la flechita (02/12)', () => {
    act(() =>
      root.render(
        <MemoryRouter initialEntries={['/con-filtros']}>
          <Routes>
            <Route element={<Marco />}>
              <Route
                path="/con-filtros"
                element={
                  <PanelFiltros activos={1}>
                    <p>Filtro de prueba</p>
                  </PanelFiltros>
                }
              />
            </Route>
          </Routes>
        </MemoryRouter>,
      ),
    );
    const panel = () => contenedor.querySelector('aside[aria-label="Filtros"]');
    const flechita = () => contenedor.querySelector('[data-testid="flechita-filtros"]');
    // Cerrado: en la compu no ocupa lugar (lg:hidden); la tabla va a todo el ancho.
    expect(panel().className).toMatch(/ translate-x-full lg:hidden/);
    expect(flechita().getAttribute('aria-expanded')).toBe('false');
    // La flechita se ve en todos los tamaños (antes era solo del celular).
    expect(flechita().className).not.toContain('lg:hidden');
    click(flechita());
    // Abierto: al costado, empujando la tabla (lg:static), y la flechita queda
    // pegada al panel para cerrarlo.
    expect(panel().className).toContain('translate-x-0');
    expect(panel().className).toContain('lg:static');
    expect(flechita().getAttribute('aria-label')).toBe('Cerrar los filtros');
    expect(flechita().className).toContain('lg:left-72');
    // La cruz del panel también cierra en la compu.
    const cruz = [...panel().querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === 'Cerrar');
    expect(cruz.className).not.toContain('lg:hidden');
    click(flechita());
    expect(panel().className).toMatch(/ translate-x-full lg:hidden/);
  });

  it('ocupa justo la pantalla: lo que scrollea es el contenido, no la página', () => {
    montar();
    expect(contenedor.firstElementChild.className).toContain('fixed inset-0');
    expect(contenedor.querySelector('[data-testid="contenido"]').className).toContain('overflow-y-auto');
  });

  it('con el teclado abierto (27/11): el marco ocupa lo que se ve arriba de él y la barra de abajo se queda abajo, tapada', () => {
    montar();
    expect(contenedor.firstElementChild.className).toContain('sigue-teclado');
    expect(contenedor.querySelector('nav[aria-label="Barra de abajo"]').className).toContain('teclado:hidden');
    expect(boton('Abrir los filtros')?.className ?? 'teclado:hidden').toContain('teclado:hidden');
  });

  it('la barra de arriba lleva el logo de Pecuaria (la vaca) con SAPSA y PECUARIA al lado, y vuelve al inicio (27/11)', () => {
    montar();
    const logo = contenedor.querySelector('header img[alt="Pecuaria"]');
    expect(logo.getAttribute('src')).toBe('/logo-pecuaria.png');
    expect(logo.className).toMatch(/bg-white/);
    expect(logo.closest('a').getAttribute('href')).toBe('/');
    expect(logo.closest('a').textContent).toBe('SAPSAPecuaria');
  });

  it('sin sesión no hay menú, solo la barra simple', () => {
    estado.user = null;
    montar('/login');
    expect(contenedor.querySelector('nav[aria-label="Barra de abajo"]')).toBeNull();
    expect(boton('Salir')).toBeUndefined();
    expect(contenedor.querySelector('header img[alt="Pecuaria"]')).toBeTruthy();
  });

  it('con la contraseña por cambiar, solo se puede salir', () => {
    estado.user = { ...capataz, debeCambiarPassword: true };
    montar('/cambiar-password');
    expect(contenedor.querySelector('nav[aria-label="Barra de abajo"]')).toBeNull();
    expect(boton('Salir')).toBeTruthy();
  });
});

describe('Marco: el botón +', () => {
  beforeEach(() => {
    estado.potreros = [
      { id: 10, nombre: '10.3', stock: { cabezas: 120, lotes: [
        { loteId: 101, lote: '10.3 · Terneros', categoria: 'Terneros', cabezas: 80 },
        { loteId: 102, lote: '10.3 · Vacas', categoria: 'Vacas', cabezas: 40 },
      ] } },
      { id: 12, nombre: '12', stock: { cabezas: 50, lotes: [{ loteId: 121, lote: '12 · Novillos', categoria: 'Novillos', cabezas: 50 }] } },
      { id: 14, nombre: '14', stock: { cabezas: 0, lotes: [] } },
    ];
  });

  const elegir = (texto) => click([...contenedor.querySelectorAll('[role="dialog"] button')].find((b) => b.textContent.trim().startsWith(texto)));

  it('Mover: potrero → lote → la pantalla de mover', () => {
    montar();
    click(boton('Registrar'));
    elegir('Mover de potrero');
    // Sin animales no aparece.
    expect(texto()).not.toMatch(/\b14\b.*cab/);
    elegir('10.3');
    expect(texto()).toContain('¿Qué lote de 10.3?');
    elegir('Vacas de 10.3');
    expect(donde()).toBe('/pecuaria/mover?potrero=10&lote=102');
  });

  it('cada potrero dice cabezas de qué (por categoría) y su uso', () => {
    montar();
    click(boton('Registrar'));
    elegir('Compra');
    const opciones = [...contenedor.querySelectorAll('[role="dialog"] li button')].map((b) => b.textContent);
    expect(opciones).toEqual(['10.380 Terneros · 40 Vacas · sin uso120 cab', '1250 Novillos · sin uso50 cab', '14vacío · sin uso0 cab']);
  });

  it('con un solo lote en el potrero, va directo (y la salida lleva su tipo)', () => {
    montar();
    click(boton('Registrar'));
    elegir('Venta');
    elegir('12');
    expect(donde()).toBe('/pecuaria/registrar?efecto=SALE&potrero=12&lote=121&tipo=VENTA');
  });

  it('el "+" en secciones: Mover arriba, Entra y Sale en dos columnas', () => {
    montar();
    click(boton('Registrar'));
    const hoja = contenedor.querySelector('[role="dialog"]');
    expect(hoja.textContent).toMatch(/Mover.*Mover de potrero.*Cambio de categoría.*Mover entre campos.*Movimiento múltiple.*Entra.*Nacimiento.*Compra.*Traslado.*Sale.*Venta.*Muerte.*Traslado.*Consumo.*Pérdida.*Corrección de stock/);
  });

  it('el "+" no tiene Destete (es un evento, va desde su proceso)', () => {
    montar();
    click(boton('Registrar'));
    expect(contenedor.querySelector('[role="dialog"]').textContent).not.toContain('Destete');
  });

  it('Mover entre campos y Movimiento múltiple van directo a su pantalla', () => {
    montar();
    click(boton('Registrar'));
    elegir('Mover entre campos');
    expect(donde()).toBe('/pecuaria/mover-entre-campos');
    click(boton('Registrar'));
    elegir('Movimiento múltiple');
    expect(donde()).toBe('/pecuaria/movimiento-multiple');
  });

  it('Una entrada pide solo el potrero (también los vacíos)', () => {
    montar();
    click(boton('Registrar'));
    elegir('Nacimiento');
    elegir('14');
    expect(donde()).toBe('/pecuaria/registrar?efecto=ENTRA&potrero=14&tipo=NACIMIENTO');
  });

  it('con "Todas las estancias" elegido, primero pregunta en cuál', () => {
    estado.campos = [EG, { id: 2, sigla: 'ES', nombre: 'Otra estancia' }];
    estado.todas = true;
    montar();
    click(boton('Registrar'));
    elegir('Compra');
    expect(texto()).toContain('¿En qué estancia?');
    elegir('La Gateada');
    expect(texto()).toContain('¿A qué potrero entran?');
    elegir('14');
    expect(donde()).toBe('/pecuaria/registrar?efecto=ENTRA&potrero=14&tipo=COMPRA');
  });

  it('con "Todos los feedlots" elegido, pregunta en qué feedlot (solo los feedlots)', () => {
    estado.campos = [EG, { id: 7, sigla: 'FA', nombre: 'Feedlot A', tipo: 'CONFINAMIENTO' }, { id: 8, sigla: 'FB', nombre: 'Feedlot B', tipo: 'CONFINAMIENTO' }];
    estado.todas = true;
    estado.grupo = 'feedlots';
    montar();
    click(boton('Registrar'));
    elegir('Compra');
    expect(texto()).toContain('¿En qué feedlot?');
    const opciones = [...contenedor.querySelectorAll('[role="dialog"] li button')].map((b) => b.textContent);
    expect(opciones).toEqual(['Feedlot A', 'Feedlot B']);
  });

  it('la búsqueda filtra los potreros', () => {
    montar();
    click(boton('Registrar'));
    elegir('Compra');
    const input = contenedor.querySelector('input[aria-label="Buscar potrero"]');
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    act(() => {
      setter.call(input, '10');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const opciones = [...contenedor.querySelectorAll('[role="dialog"] li button')].map((b) => b.textContent);
    expect(opciones).toHaveLength(1);
    expect(opciones[0]).toContain('10.3');
  });
});

describe('Marco: el "+" con la Manga (operaciones, fase 3)', () => {
  // Una estancia (tiene Manga) con la Manga primera, como la trae la API con conManga.
  const EJ = { id: 1, sigla: 'EJ', nombre: 'Estancia Ejemplo', tipo: 'ESTANCIA' };
  const MANGA = { id: 99, nombre: 'Manga', tipo: 'MANGA', stock: { cabezas: 30, lotes: [{ loteId: 991, lote: '8.1 · Manga', categoria: 'Terneros', cabezas: 30, operacionId: 45 }] } };
  beforeEach(() => {
    estado.campos = [EJ];
    estado.potreros = [
      MANGA,
      { id: 10, nombre: '10.3', stock: { cabezas: 120, lotes: [
        { loteId: 101, lote: '10.3 · Terneros', categoria: 'Terneros', cabezas: 80 },
        { loteId: 102, lote: '10.3 · Vacas', categoria: 'Vacas', cabezas: 40 },
      ] } },
      { id: 12, nombre: '12', stock: { cabezas: 50, lotes: [{ loteId: 121, lote: '12 · Novillos', categoria: 'Novillos', cabezas: 50 }] } },
      { id: 14, nombre: '14', stock: { cabezas: 0, lotes: [] } },
    ];
  });
  const elegir = (inicio) => click([...contenedor.querySelectorAll('[role="dialog"] button')].find((b) => b.textContent.trim().startsWith(inicio)));
  const opcionesPregunta = () => [...contenedor.querySelectorAll('[data-testid="pregunta-manga"] button')];
  const abrir = async () => {
    montar();
    await act(async () => boton('Registrar').click());
  };
  const ABIERTA = {
    campo: EJ,
    operaciones: [{ operacion: { id: 45, titulo: 'Vacunación', estado: 'ABIERTA' }, desde: '2026-11-28', cabezas: 30, lotes: [{ categoria: 'Terneros', cabezas: 30 }] }],
  };

  it('Mover: después del lote, "¿Por la Manga o derecho?" (sin nada marcado); derecho va como siempre', async () => {
    await abrir();
    elegir('Mover de potrero');
    elegir('10.3');
    elegir('Vacas de 10.3');
    expect(texto()).toContain('¿Por la Manga o derecho?');
    expect(texto()).toContain('Mover de potrero: 40 Vacas de 10.3 · 10.3 · Vacas');
    // Sin nada marcado ni texto que explique (revisión del 11/12).
    const [derecho, manga] = opcionesPregunta();
    expect([derecho.textContent, manga.textContent]).toEqual(['Derecho', 'Pasan por la Manga']);
    expect(derecho.hasAttribute('aria-pressed')).toBe(false);
    expect(texto()).not.toContain('Como siempre');
    click(derecho);
    expect(donde()).toBe('/pecuaria/mover?potrero=10&lote=102');
  });

  it('Por la Manga lleva al primer paso, con lo que sigue después', async () => {
    await abrir();
    elegir('Venta');
    elegir('12');
    const [, manga] = opcionesPregunta();
    click(manga);
    expect(donde()).toBe('/pecuaria/mover?potrero=12&lote=121&manga=1&sigue=salida%3AVENTA');
  });

  it('un lote que ya está en la Manga no pregunta: sigue en su operación', async () => {
    await abrir();
    elegir('Cambio de categoría');
    // La Manga va primera, con su operación.
    const primero = contenedor.querySelector('[role="dialog"] li button');
    expect(primero.textContent).toContain('Manga');
    expect(primero.textContent).toContain('30 Terneros · en la Manga');
    expect(primero.textContent).not.toContain('#45');
    click(primero);
    expect(donde()).toBe('/pecuaria/mover?potrero=99&lote=991&cambio=categoria');
  });

  it('una entrada pregunta antes del potrero: por la Manga no pide potrero; derecho, sí', async () => {
    await abrir();
    elegir('Compra');
    expect(texto()).toContain('¿Por la Manga o derecho?');
    expect(texto()).toContain('Compra en Estancia Ejemplo');
    elegir('Derecho');
    expect(texto()).toContain('¿A qué potrero entran?');
    // Volver lleva a la pregunta otra vez.
    click(boton('Volver'));
    expect(texto()).toContain('¿Por la Manga o derecho?');
    elegir('Pasan por la Manga');
    expect(donde()).toBe('/pecuaria/registrar?efecto=ENTRA&manga=1&campo=1&tipo=COMPRA');
  });

  it('con una operación abierta: la tarjeta arriba y "sumar a la #45" al elegir por la Manga', async () => {
    estado.manga = ABIERTA;
    await abrir();
    const tarjeta = contenedor.querySelector('[aria-label="Operaciones abiertas"]');
    expect(tarjeta.textContent).toContain('Vacunación en la Manga');
    expect(tarjeta.textContent).not.toMatch(/#45|[Oo]peración/);
    expect(tarjeta.textContent).toContain('30 Terneros');
    expect(tarjeta.textContent).toContain('Seguir en la Manga');
    elegir('Mover de potrero');
    elegir('10.3');
    elegir('Terneros de 10.3');
    expect(texto()).toContain('Pasan por la Manga');
    elegir('Sumar a Vacunación en la Manga');
    expect(donde()).toBe('/pecuaria/mover?potrero=10&lote=101&manga=1&sigue=mover&operacion=45');
  });

  it('la tarjeta de la operación abre su ficha', async () => {
    estado.manga = ABIERTA;
    await abrir();
    click(contenedor.querySelector('[aria-label="Operaciones abiertas"] button'));
    expect(donde()).toBe('/pecuaria/operaciones/45');
  });

  it('entre campos no pregunta; en un feedlot, nada pregunta', async () => {
    await abrir();
    elegir('Mover entre campos');
    expect(donde()).toBe('/pecuaria/mover-entre-campos');
    estado.campos = [{ id: 7, sigla: 'FA', nombre: 'Feedlot A', tipo: 'CONFINAMIENTO' }];
    estado.grupo = 'feedlots';
    estado.potreros = [{ id: 70, nombre: 'Corral 1', stock: { cabezas: 10, lotes: [{ loteId: 701, lote: 'Corral 1 · Novillos', categoria: 'Novillos', cabezas: 10 }] } }];
    await act(async () => boton('Registrar').click());
    elegir('Venta');
    elegir('Corral 1');
    expect(donde()).toBe('/pecuaria/registrar?efecto=SALE&potrero=70&lote=701&tipo=VENTA');
  });

  it('sin la pestaña Procesos (11/12): los procesos se empiezan en su página', async () => {
    await abrir();
    const pestanias = [...contenedor.querySelectorAll('nav[aria-label="Qué registrar"] button')].map((b) => b.textContent);
    expect(pestanias).toEqual(['Movimientos', 'Eventos']);
    expect(contenedor.querySelector('[role="dialog"]').textContent).not.toMatch(/Transferencia de embriones/);
  });
});

describe('Marco: el "+" también anota eventos (24/11)', () => {
  const hoja = () => contenedor.querySelector('[role="dialog"]');
  const pestanias = () => [...hoja().querySelectorAll('nav[aria-label="Qué registrar"] button')];
  const abrirEventos = async () => {
    click(boton('Registrar'));
    await act(async () => pestanias()[1].click());
  };
  const elegir = (nombre) => click([...hoja().querySelectorAll('button')].find((b) => b.textContent.trim() === nombre));

  it('arriba, Movimientos / Eventos; arranca en Movimientos', () => {
    montar();
    click(boton('Registrar'));
    expect(pestanias().map((b) => b.textContent)).toEqual(['Movimientos', 'Eventos']);
    expect(pestanias()[0].getAttribute('aria-pressed')).toBe('true');
    expect(hoja().textContent).toContain('Mover de potrero');
  });

  it('Eventos (fase 5 del diseño): "Del potrero" (Pasto, Lluvia) y "De los animales" por grupos; todos los botones iguales, con ícono', async () => {
    montar();
    await abrirEventos();
    expect(hoja().textContent).not.toContain('Mover de potrero');
    expect(hoja().textContent).toContain('Pesar, vacunar, contar, anotar pasto o lluvia. Los animales no cambian de lugar.');
    expect(hoja().textContent).not.toContain('Les hiciste algo');
    const nombres = (el) => [...el.querySelectorAll('[data-testid="boton-evento"]')].map((b) => b.textContent.trim());
    expect(nombres(hoja().querySelector('[data-testid="del-potrero"]'))).toEqual(['Pasto', 'Lluvia']);
    const grupos = [...hoja().querySelectorAll('[data-testid="grupo-eventos"]')].map((g) => [g.querySelector('p').textContent, nombres(g)]);
    expect(grupos).toEqual([
      ['Control', ['Pesada', 'Recuento']],
      ['Sanidad', ['Vacuna aftosa']],
      ['Reproducción (hembras)', ['Ecografía']],
      ['Otros', ['Baño']],
    ]);
    // Un solo formato: todos con su ícono, en grillas de 3 (4 desde la tablet).
    const botones = [...hoja().querySelectorAll('[data-testid="boton-evento"]')];
    expect(botones.every((b) => b.querySelector('svg[data-icono]'))).toBe(true);
    expect(botones.map((b) => b.querySelector('svg').dataset.icono)).toEqual(['pasto', 'lluvia', 'pesada', 'recuento', 'vacuna', 'ecografia', 'eventos']);
    expect(new Set(botones.map((b) => b.className)).size).toBe(1);
    expect(botones[0].parentElement.className).toMatch(/grid-cols-3 .*md:grid-cols-4/);
    expect(hoja().textContent).not.toContain('Dosificación');
    expect(hoja().textContent).not.toContain('Sumar a otro lote');
  });

  it('el capataz (no carga procesos, 11/12): sin los eventos de reproducción', async () => {
    estado.user = capataz;
    montar();
    await abrirEventos();
    const nombres = [...hoja().querySelectorAll('[data-testid="boton-evento"]')].map((b) => b.textContent.trim());
    expect(nombres).toContain('Pesada');
    expect(nombres).not.toContain('Ecografía');
  });

  it('elegir un evento lleva al camino de 4 pasos', async () => {
    montar();
    await abrirEventos();
    elegir('Pesada');
    expect(donde()).toBe('/pecuaria/eventos/nuevo?tipo=15');
  });

  it('Lluvia (30/11): lleva a anotar la lluvia; desde la ficha de un potrero, con ese potrero', async () => {
    const lluvia = () => [...hoja().querySelectorAll('button')].find((b) => b.textContent.trim().startsWith('Lluvia'));
    montar();
    await abrirEventos();
    click(lluvia());
    expect(donde()).toBe('/pecuaria/lluvia/nueva');
    act(() => root.unmount());
    root = createRoot(contenedor);
    montar('/pecuaria/potreros/10');
    await abrirEventos();
    click(lluvia());
    expect(donde()).toBe('/pecuaria/lluvia/nueva?potrero=10');
  });

  it('desde la ficha de un potrero o de un lote, arranca con eso elegido', async () => {
    montar('/pecuaria/potreros/10');
    await abrirEventos();
    elegir('Vacuna aftosa');
    expect(donde()).toBe('/pecuaria/eventos/nuevo?tipo=24&potrero=10');
    act(() => root.unmount());
    root = createRoot(contenedor);
    montar('/pecuaria/lotes/7');
    await abrirEventos();
    elegir('Recuento');
    expect(donde()).toBe('/pecuaria/eventos/nuevo?tipo=27&lote=7');
  });

  it('desde Historial → Eventos, el "+" abre en Eventos', async () => {
    montar('/pecuaria/historial?ver=eventos');
    await act(async () => boton('Registrar').click());
    expect(pestanias()[1].getAttribute('aria-pressed')).toBe('true');
    expect(hoja().textContent).toContain('Pesada');
  });

  it('quien no registra (Dirección) no tiene el "+"', () => {
    estado.user = direccion;
    montar();
    expect(boton('Registrar')).toBeUndefined();
  });
});

describe('Marco: Procesos en lugar de Eventos (23/11)', () => {
  it('Procesos lleva a su página (11/12; Operaciones ya no está en la barra)', () => {
    montar();
    const link = [...contenedor.querySelectorAll('nav[aria-label="Barra de abajo"] a')].find((a) => a.textContent.trim() === 'Procesos');
    expect(link.getAttribute('href')).toBe('/pecuaria/procesos');
    expect([...contenedor.querySelectorAll('nav[aria-label="Barra de abajo"] a')].some((a) => a.textContent.trim() === 'Operaciones')).toBe(false);
  });

  it('ya no hay botón Eventos en las barras (está adentro del "+")', () => {
    montar();
    expect([...contenedor.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Eventos')).toBe(false);
  });
});

describe('direcciones viejas', () => {
  it('/pecuaria?vista=potreros&q=10 → /pecuaria/potreros?q=10', () => {
    montar('/pecuaria?vista=potreros&q=10');
    expect(donde()).toBe('/pecuaria/potreros?q=10');
  });

  it('/pecuaria sola → Inicio', () => {
    montar('/pecuaria');
    expect(donde()).toBe('/pecuaria/inicio');
  });
});

// El celular acostado (24/11): las barras se esconden (clase acostado:hidden,
// que la pantalla aplica solo horizontal y bajita); el botón flotante las trae
// y tocar la pantalla las vuelve a esconder.
describe('el celular acostado', () => {
  it('las barras se esconden; el botón flotante las trae y tocar el contenido las esconde', () => {
    estado.user = capataz;
    estado.campos = [EG];
    montar('/pecuaria/potreros');
    const arriba = () => contenedor.querySelector('header');
    const abajo = () => contenedor.querySelector('nav[aria-label="Barra de abajo"]');
    expect(arriba().className).toMatch(/acostado:hidden/);
    expect(abajo().className).toMatch(/acostado:hidden/);
    const flotante = contenedor.querySelector('[data-testid="mostrar-barras"]');
    expect(flotante.className).toMatch(/\bhidden\b.*acostado:flex/);
    click(flotante);
    expect(arriba().className).not.toMatch(/acostado:hidden/);
    expect(abajo().className).not.toMatch(/acostado:hidden/);
    expect(contenedor.querySelector('[data-testid="mostrar-barras"]')).toBeNull();
    act(() => contenedor.querySelector('[data-testid="contenido"]').dispatchEvent(new Event('pointerdown', { bubbles: true })));
    expect(arriba().className).toMatch(/acostado:hidden/);
  });
});

// Una carga sin terminar (11/12, cambios del sábado §7): al volver se pregunta.
describe('Marco: la carga sin terminar', () => {
  it('pregunta "¿seguís?"; Seguir vuelve a armar la pantalla de la carga', async () => {
    const { guardarBorrador } = await import('../borrador');
    estado.user = { ...capataz, id: 70 };
    guardarBorrador(70, { ruta: '/pecuaria/mover?potrero=1&lote=7', titulo: 'Mover animales · Lote 26-07', estado: { cabezas: '20' }, token: 'viejo' });
    montar('/pecuaria/inicio');
    const cartel = contenedor.querySelector('[data-testid="borrador-pendiente"]');
    expect(cartel.textContent).toContain('Tenés una carga sin terminar, ¿seguís?');
    const antes = montajes;
    click([...cartel.querySelectorAll('button')].find((b) => b.textContent === 'Seguir'));
    expect(donde()).toBe('/pecuaria/mover?potrero=1&lote=7');
    expect(montajes).toBeGreaterThan(antes);
  });

  it('sin borrador, o de otra persona, nada', async () => {
    const { guardarBorrador } = await import('../borrador');
    estado.user = { ...capataz, id: 70 };
    guardarBorrador(71, { ruta: '/x', estado: {}, token: 'otro' });
    montar('/pecuaria/inicio');
    expect(contenedor.querySelector('[data-testid="borrador-pendiente"]')).toBeNull();
  });
});

describe('Marco: avisos al superadmin (11/12)', () => {
  it('con avisos sin ver, el ☰ lleva el número y el menú también', async () => {
    avisos.nuevos = 3;
    await act(async () => montar());
    expect(contenedor.querySelector('[data-testid="avisos-nuevos"]').textContent).toBe('3');
    click(boton('Menú'));
    expect(links()).toContain('Avisos3');
    expect(contenedor.querySelector('[data-testid="cuenta-avisos"]').textContent).toBe('3');
  });

  it('marcar uno como visto vuelve a pedir el número', async () => {
    avisos.nuevos = 2;
    await act(async () => montar());
    const antes = avisos.pedidos;
    avisos.nuevos = 1;
    await act(async () => window.dispatchEvent(new Event('sapsa:avisos')));
    expect(avisos.pedidos).toBe(antes + 1);
    expect(contenedor.querySelector('[data-testid="avisos-nuevos"]').textContent).toBe('1');
  });

  it('sin avisos, no hay número', async () => {
    await act(async () => montar());
    expect(contenedor.querySelector('[data-testid="avisos-nuevos"]')).toBeNull();
  });

  it('el capataz no pide avisos ni ve el ítem', async () => {
    estado.user = capataz;
    avisos.nuevos = 5;
    await act(async () => montar());
    expect(avisos.pedidos).toBe(0);
    expect(contenedor.querySelector('[data-testid="avisos-nuevos"]')).toBeNull();
    click(boton('Menú'));
    expect(links().some((l) => l.startsWith('Avisos'))).toBe(false);
  });
});
