// @vitest-environment jsdom
// Operaciones: la lista (desde el 11/12, la pestaña Operaciones de Historial:
// abiertas y cerradas; las direcciones viejas redirigen) y la ficha de una
// operación (pasos, lo que hay en la Manga, salidas rápidas, deshacer).
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const estancia = vi.hoisted(() => ({ todas: false, grupo: 'estancias', masCampos: [] }));
const EJ = { id: 1, sigla: 'EJ', nombre: 'Estancia Ejemplo', tipo: 'ESTANCIA' };
vi.mock('../../context/EstanciaContext', () => ({
  useEstancia: () => ({
    campoId: estancia.todas ? null : 1,
    campo: estancia.todas ? null : EJ,
    todas: estancia.todas,
    grupo: estancia.grupo,
    esFeedlot: estancia.grupo === 'feedlots',
    campos: [EJ, ...estancia.masCampos],
    errors: [],
  }),
}));
const api = vi.hoisted(() => ({
  getOperaciones: vi.fn(),
  getOperacion: vi.fn(),
  getManga: vi.fn(),
  getMangas: vi.fn(),
  salidaRapida: vi.fn(),
  revertirOperacion: vi.fn(),
  anularUltimoPaso: vi.fn(),
  getCausas: vi.fn(),
  getTiposMovimiento: vi.fn(),
}));
vi.mock('../../api/pecuaria', () => api);
// Por defecto, un encargado de todas las estancias; capataz = solo la estancia 1.
const permisos = vi.hoisted(() => ({ lista: ['pecuaria:VER', 'pecuaria:CREAR', 'pecuaria:ANULAR'], todas: true, campoIds: [] }));
vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({ user: { esSuperadmin: false, permisos: permisos.lista, todasLasEstancias: permisos.todas, campoIds: permisos.campoIds } }),
}));
const { ListaOperaciones, RedirigirOperaciones, rangoPeriodo } = await import('./OperacionesPage.jsx');
const { RazaProvider } = await import('../../context/RazaContext.jsx');
const { default: OperacionPage, accionesDelLote } = await import('./OperacionPage.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const ABIERTA = { id: 45, tipo: 'MANGA', titulo: 'Vacunación', estado: 'ABIERTA', porManga: true, fecha: '2026-11-28', campo: { id: 1, sigla: 'EJ' }, campoDestino: null, pasos: 2, cabezasEnManga: 120, desde: '2026-11-28' };
const CERRADA = { id: 44, tipo: 'ENTRE_CAMPOS', titulo: 'Entre campos · EJ → OT', estado: 'CERRADA', porManga: true, fecha: '2026-11-27', campo: { id: 1, sigla: 'EJ' }, campoDestino: { id: 2, sigla: 'OT' }, pasos: 3, cabezasEnManga: 0, desde: null };
const MANGA = {
  campo: { id: 1, sigla: 'EJ', nombre: 'Estancia Ejemplo' },
  mangaId: 99,
  cabezas: 120,
  operaciones: [{ operacion: { id: 45, titulo: 'Vacunación', estado: 'ABIERTA' }, desde: '2026-11-28', cabezas: 120, lotes: [{ loteId: 7, categoria: 'Terneros', cabezas: 120 }] }],
};

let contenedor;
let root;
function Donde() {
  const { pathname, search } = useLocation();
  return <p data-testid="donde">{pathname + search}</p>;
}
async function montar(ruta) {
  act(() =>
    root.render(
      <MemoryRouter initialEntries={[ruta]}>
        <Routes>
          <Route path="/pecuaria/operaciones" element={<RedirigirOperaciones />} />
          <Route path="/pecuaria/historial" element={<ListaOperaciones />} />
          <Route path="/pecuaria/operaciones/:id" element={<OperacionPage />} />
          <Route path="*" element={<Donde />} />
        </Routes>
      </MemoryRouter>,
    ),
  );
  await act(async () => {});
  await act(async () => {});
}
const boton = (t) => [...contenedor.querySelectorAll('button, a')].find((b) => b.textContent.trim().startsWith(t));
const click = (el) => act(async () => el.click());

beforeEach(() => {
  estancia.todas = false;
  estancia.grupo = 'estancias';
  estancia.masCampos = [];
  permisos.lista = ['pecuaria:VER', 'pecuaria:CREAR', 'pecuaria:ANULAR'];
  permisos.todas = true;
  permisos.campoIds = [];
  for (const f of Object.values(api)) f.mockReset();
  api.getOperaciones.mockResolvedValue({ data: { abiertas: [ABIERTA], cerradas: [CERRADA], pagina: 1, paginas: 1, total: 1 } });
  api.getManga.mockResolvedValue({ data: MANGA });
  api.getMangas.mockResolvedValue({ data: [MANGA, { campo: { id: 2, sigla: 'OT' }, mangaId: 98, cabezas: 0, operaciones: [] }] });
  contenedor = document.createElement('div');
  document.body.appendChild(contenedor);
  root = createRoot(contenedor);
});
afterEach(() => {
  act(() => root.unmount());
  contenedor.remove();
});

describe('la lista de operaciones (pestaña de Historial, 11/12)', () => {
  it('con el filtro Wagyu, la lista lo pide (04/12)', async () => {
    localStorage.setItem('sapsa.raza', 'WAGYU');
    act(() =>
      root.render(
        <RazaProvider>
          <MemoryRouter initialEntries={['/pecuaria/historial?ver=operaciones']}>
            <Routes>
              <Route path="/pecuaria/historial" element={<ListaOperaciones />} />
            </Routes>
          </MemoryRouter>
        </RazaProvider>,
      ),
    );
    await act(async () => {});
    await act(async () => {});
    expect(api.getOperaciones).toHaveBeenCalledWith({ campoId: 1, pagina: 1, raza: 'WAGYU' }, 'estancias');
    localStorage.clear();
  });

  it('abiertas y cerradas, sin la Manga arriba (va en Inicio)', async () => {
    await montar('/pecuaria/historial?ver=operaciones');
    expect(api.getOperaciones).toHaveBeenCalledWith({ campoId: 1, pagina: 1 }, 'estancias');
    expect(contenedor.querySelector('[data-testid="manga-arriba"]')).toBeNull();
    const filas = [...contenedor.querySelectorAll('[data-testid="fila-operacion"]')];
    expect(filas.map((f) => f.getAttribute('href'))).toEqual(['/pecuaria/operaciones/45', '/pecuaria/operaciones/44']);
    expect(filas[0].textContent).toContain('Vacunación en la Manga');
    expect(filas[0].textContent).not.toMatch(/#45|[Oo]peración/);
    expect(filas[0].textContent).toContain('120 en la Manga');
    expect(filas[1].textContent).toContain('EJ → OT · 3 pasos');
    // "cerrada" va solo como título de la sección (12/12).
    expect(filas[1].textContent).not.toContain('cerrada');
  });

  it('el período filtra', async () => {
    await montar('/pecuaria/historial?ver=operaciones');
    await click(boton('7 días'));
    expect(api.getOperaciones.mock.calls.at(-1)[0]).toMatchObject({ campoId: 1, desde: expect.any(String), hasta: expect.any(String) });
  });

  it('con "Todas las estancias", las de todas', async () => {
    estancia.todas = true;
    await montar('/pecuaria/historial?ver=operaciones');
    expect(api.getOperaciones).toHaveBeenCalledWith({ pagina: 1 }, 'estancias');
  });

  it('las direcciones viejas: /pecuaria/operaciones → Historial; ?pestana=procesos → Procesos', async () => {
    await montar('/pecuaria/operaciones?periodo=7');
    expect(contenedor.querySelector('[data-testid="lista-operaciones"]')).not.toBeNull();
    expect(api.getOperaciones.mock.calls.at(-1)[0]).toMatchObject({ desde: expect.any(String) });
    root.unmount();
    root = createRoot(contenedor);
    await montar('/pecuaria/operaciones?pestana=procesos');
    expect(contenedor.querySelector('[data-testid="donde"]').textContent).toBe('/pecuaria/procesos');
  });

  it('el período: 7 días y este mes', () => {
    expect(rangoPeriodo('7', '2026-12-01')).toEqual({ desde: '2026-11-25', hasta: '2026-12-01' });
    expect(rangoPeriodo('mes', '2026-12-01')).toEqual({ desde: '2026-12-01', hasta: '2026-12-01' });
    expect(rangoPeriodo('', '2026-12-01')).toEqual({});
  });
});

const FICHA = {
  ...ABIERTA,
  campo: { id: 1, sigla: 'EJ', nombre: 'Estancia Ejemplo' },
  revertida: false,
  pasos: [
    { paso: 1, fecha: '2026-11-28', clase: 'A_MANGA', texto: 'Lote entero', cabezas: 120, anulado: false, renglones: [{ desde: '8.1', hasta: 'Manga', lote: 'Terneros 8.1', categoria: 'Terneros', cabezas: 120, anulado: false }] },
    { paso: 2, fecha: '2026-11-28', clase: 'EVENTO', texto: 'Vacuna aftosa', cabezas: 120, anulado: false, renglones: [{ desde: 'Manga', hasta: null, lote: 'Terneros 8.1', categoria: 'Terneros', cabezas: 120, anulado: false }] },
  ],
  enManga: [{ campo: { id: 1, sigla: 'EJ', nombre: 'Estancia Ejemplo' }, mangaId: 99, desde: '2026-11-28', cabezas: 120, lotes: [{ loteId: 7, lote: 'Terneros 8.1', categoriaId: 3, categoria: 'Terneros', cabezas: 120, pesoPromedioKg: 180 }] }],
  acciones: { puedeRevertir: true, puedeAnularUltimo: true, salidas: [{ loteId: 7, volverA: { potreroId: 81, nombre: '8.1' } }] },
};

describe('la ficha de una operación', () => {
  beforeEach(() => {
    api.getOperacion.mockResolvedValue({ data: FICHA });
  });

  it('los pasos, lo que hay en la Manga y sus acciones (cada una a su pantalla, con el lote elegido)', async () => {
    await montar('/pecuaria/operaciones/45');
    // Sin la palabra "operación" ni el número (12/12).
    expect(contenedor.querySelector('h1').textContent).toMatch(/^Vacunación en la Manga del \d{2}\/\d{2}$/);
    expect(contenedor.textContent).not.toMatch(/#45|[Oo]peración|← /);
    expect(contenedor.textContent).toContain('Lo que se hizo');
    expect(contenedor.querySelector('[data-testid="estado-operacion"]').textContent).toBe('en curso');
    const pasos = [...contenedor.querySelectorAll('[data-testid="paso-operacion"]')].map((p) => p.textContent);
    expect(pasos[0]).toContain('Lote entero');
    expect(pasos[0]).toContain('8.1 → Manga: 120 Terneros · Terneros 8.1');
    expect(pasos[1]).toContain('Vacuna aftosa');
    expect(pasos[1]).toContain('En la Manga: 120 Terneros · Terneros 8.1');
    // "Venta o muerte" es un solo botón: no hay "Murió" aparte.
    expect(boton('Murió')).toBeUndefined();
    const lote = contenedor.querySelector('[data-testid="lote-manga"]');
    const enlaces = [...lote.querySelectorAll('a')].map((a) => [a.textContent, a.getAttribute('href')]);
    expect(enlaces).toEqual([
      ['Terneros · Terneros 8.1', '/pecuaria/lotes/7'],
      ...accionesDelLote({ mangaId: 99, campoId: 1, loteId: 7 }).map((a) => [a.texto, a.ruta]),
    ]);
    expect(enlaces.at(-1)[1]).toBe('/pecuaria/mover-entre-campos?campo=1&potrero=99&lote=7');
  });

  it('Al feedlot (07/12): solo si la estancia tiene feedlot, después de "Sacar a un potrero"', () => {
    expect(accionesDelLote({ mangaId: 99, campoId: 1, loteId: 7 }).map((a) => a.clave)).not.toContain('feedlot');
    const con = accionesDelLote({ mangaId: 99, campoId: 1, loteId: 7, feedlot: true });
    expect(con.map((a) => a.clave).slice(0, 2)).toEqual(['sacar', 'feedlot']);
    expect(con[1]).toMatchObject({ texto: 'Al feedlot', ruta: '/pecuaria/al-feedlot?lote=7' });
  });

  it('volver a su potrero: confirma, manda la salida rápida y vuelve a cargar', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    api.salidaRapida.mockResolvedValue({ data: {} });
    await montar('/pecuaria/operaciones/45');
    await click(boton('Volver a 8.1'));
    expect(api.salidaRapida).toHaveBeenCalledWith(45, { loteId: 7, como: 'VOLVER', cabezas: 120 });
    expect(api.getOperacion).toHaveBeenCalledTimes(2);
    expect(contenedor.textContent).toContain('Volvieron 120 a 8.1.');
    window.confirm.mockRestore();
  });

  it('"No está": cuántas y por qué', async () => {
    api.salidaRapida.mockResolvedValue({ data: {} });
    await montar('/pecuaria/operaciones/45');
    await click(boton('No está'));
    const caja = contenedor.querySelector('[data-testid="salida-NO_ESTA"]');
    const escribir = async (el, valor) =>
      act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, valor);
        el.dispatchEvent(new Event('input', { bubbles: true }));
      });
    await escribir(caja.querySelector('[aria-label="Cabezas que no están"]'), '2');
    const anotar = () => [...caja.querySelectorAll('button')].find((b) => b.textContent === 'Anotar');
    expect(anotar().disabled).toBe(true);
    await escribir(caja.querySelector('[aria-label="Motivo"]'), 'no aparecieron');
    await click(anotar());
    expect(api.salidaRapida).toHaveBeenCalledWith(45, { loteId: 7, como: 'NO_ESTA', cabezas: 2, motivo: 'no aparecieron' });
  });

  it('anular el último paso y revertir toda la operación: la ventana de la app pide el motivo (fase 4 del diseño)', async () => {
    const confirmar = vi.spyOn(window, 'confirm');
    api.anularUltimoPaso.mockResolvedValue({ data: {} });
    api.revertirOperacion.mockResolvedValue({ data: {} });
    await montar('/pecuaria/operaciones/45');
    const ventana = () => contenedor.querySelector('[data-testid="confirmar-con-motivo"]');
    const motivo = async (texto) =>
      act(async () => {
        const t = ventana().querySelector('textarea');
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(t, texto);
        t.dispatchEvent(new Event('input', { bubbles: true }));
      });
    const enVentana = (texto) => [...ventana().querySelectorAll('button')].find((b) => b.textContent === texto);

    await click(boton('Anular el último paso'));
    expect(ventana().textContent).toContain('Se deshace el paso 2: Vacuna aftosa');
    // Sin motivo no se puede.
    expect(enVentana('Anular el paso').disabled).toBe(true);
    await motivo('Se cargó dos veces');
    await click(enVentana('Anular el paso'));
    // Manda cuál es el último paso que se ve (un doble toque no anula dos) y el motivo.
    expect(api.anularUltimoPaso).toHaveBeenCalledWith(45, 2, 'Se cargó dos veces');
    expect(ventana()).toBeNull();
    expect(contenedor.textContent).toContain('Se anuló el último paso.');

    await click(boton('Revertir todo'));
    expect(ventana().textContent).toContain('Todos sus pasos vuelven a como estaban.');
    await motivo('Era otro lote');
    await click(enVentana('Revertir'));
    expect(api.revertirOperacion).toHaveBeenCalledWith(45, 'Era otro lote');
    // Nunca el cartel del navegador.
    expect(confirmar).not.toHaveBeenCalled();
  });

  it('si no se puede (hubo otra después), la ventana dice cuál va primero, con el enlace', async () => {
    api.revertirOperacion.mockRejectedValue({
      response: { data: { errors: ['Primero hay que revertir la operación #50 del 29/11/2026 (Pesada), que cambió estos animales después.'], code: 'HAY_UNA_POSTERIOR', primero: { id: 50, tipo: 'MANGA', titulo: 'Pesada', fecha: '2026-11-29' } } },
    });
    await montar('/pecuaria/operaciones/45');
    await click(boton('Revertir todo'));
    const ventana = contenedor.querySelector('[data-testid="confirmar-con-motivo"]');
    await act(async () => {
      const t = ventana.querySelector('textarea');
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(t, 'Prueba');
      t.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await click([...ventana.querySelectorAll('button')].find((b) => b.textContent === 'Revertir'));
    expect(ventana.textContent).toContain('Primero hay que revertir la operación #50');
    const enlace = ventana.querySelector('[data-testid="va-primero"] a');
    expect(enlace.getAttribute('href')).toBe('/pecuaria/historial/operacion/50');
    expect(enlace.textContent).toBe('Ir a lo que va primero: Pesada en la Manga del 29/11');
  });

  it('la ecografía de un proceso por la Manga: sin deshacer acá, se anula desde el proceso (fase 5)', async () => {
    api.getOperacion.mockResolvedValue({
      data: {
        ...FICHA,
        titulo: 'Ecografía · IATF EJ',
        procesoId: 9,
        pasos: [FICHA.pasos[0], { ...FICHA.pasos[1], clase: 'PROCESO', texto: 'Ecografía' }],
        acciones: { ...FICHA.acciones, puedeRevertir: false, puedeAnularUltimo: false, procesoId: 9 },
      },
    });
    await montar('/pecuaria/operaciones/45');
    expect(boton('Anular el último paso')).toBeUndefined();
    expect(boton('Revertir todo')).toBeUndefined();
    const nota = contenedor.querySelector('[data-testid="carga-del-proceso"]');
    expect(nota.textContent).toContain('Ecografía es una carga del proceso: se anula desde el proceso');
    expect(nota.querySelector('a').getAttribute('href')).toBe('/pecuaria/procesos/9');
  });

  it('el capataz actúa en su estancia, sin viaje a otra; en una operación entre estancias no deshace (Diego, 01/12)', async () => {
    permisos.todas = false;
    permisos.campoIds = [1];
    await montar('/pecuaria/operaciones/45');
    // Su Manga (estancia 1): actúa, pero sin "Viaje a otra estancia".
    expect(boton('Sacar a un potrero')).toBeDefined();
    expect(boton('Viaje a otra estancia')).toBeUndefined();
    expect(boton('Anular el último paso')).toBeDefined();
    act(() => root.unmount());
    root = createRoot(contenedor);

    // Una operación entre estancias que espera en la Manga de la estancia 2: mira, no toca ni deshace.
    api.getOperacion.mockResolvedValue({
      data: {
        ...FICHA,
        tipo: 'ENTRE_CAMPOS',
        campoDestino: { id: 2, sigla: 'OT', nombre: 'Estancia Otra' },
        enManga: [{ ...FICHA.enManga[0], campo: { id: 2, sigla: 'OT', nombre: 'Estancia Otra' }, mangaId: 98 }],
      },
    });
    await montar('/pecuaria/operaciones/45');
    expect(contenedor.querySelector('[data-testid="lote-manga"]')).not.toBeNull();
    expect(boton('Sacar a un potrero')).toBeUndefined();
    expect(boton('Anular el último paso')).toBeUndefined();
    expect(boton('Revertir todo')).toBeUndefined();
  });

  it('una estancia y su feedlot (07/12): quien tiene los dos deshace sin ver todas', async () => {
    permisos.todas = false;
    permisos.campoIds = [1, 3];
    estancia.masCampos = [{ id: 3, sigla: 'FE', nombre: 'Feedlot Ejemplo', tipo: 'CONFINAMIENTO', estanciaId: 1 }];
    api.getOperacion.mockResolvedValue({ data: { ...FICHA, tipo: 'FEEDLOT', campoDestino: { id: 3, sigla: 'FE', nombre: 'Feedlot Ejemplo' } } });
    await montar('/pecuaria/operaciones/45');
    expect(boton('Anular el último paso')).toBeDefined();
    expect(boton('Revertir todo')).toBeDefined();
    estancia.masCampos = [];
  });

  it('sin permiso de registrar ni de anular: solo mira', async () => {
    permisos.lista = ['pecuaria:VER'];
    await montar('/pecuaria/operaciones/45');
    expect(contenedor.querySelector('[data-testid="lote-manga"]').querySelectorAll('a')).toHaveLength(1);
    expect(boton('Volver a 8.1')).toBeUndefined();
    expect(boton('Revertir todo')).toBeUndefined();
  });
});
