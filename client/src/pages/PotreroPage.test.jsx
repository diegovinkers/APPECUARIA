// @vitest-environment jsdom
// La ficha del potrero (24/11; en una sola tabla, 08/12): arriba la grilla
// de lo de hoy; "Lotes hoy" solo en corrales y la Manga; la tabla del
// historial con movimientos, eventos, lluvia, pasto y usos de suelo; las
// correcciones en el menú "⋯".
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { textoCambio } from '../components/HistorialPotrero.jsx';
import { RazaProvider } from '../context/RazaContext.jsx';

const api = vi.hoisted(() => ({
  getPotrero: vi.fn(),
  getHistorial: vi.fn(),
  cambiarUso: vi.fn(),
  editarPotrero: vi.fn(),
  getCategorias: vi.fn(),
  getUsosSuelo: vi.fn(),
  guardarStock: vi.fn(),
  registrarMovimiento: vi.fn(),
  renombrarLote: vi.fn(),
  anularPasto: vi.fn(),
  anularLluvia: vi.fn(),
  anularCargaLluvia: vi.fn(),
}));
vi.mock('../api/pecuaria', () => api);
const permisos = vi.hoisted(() => ({ lista: ['pecuaria:VER', 'pecuaria:CREAR', 'pecuaria:EDITAR', 'pecuaria-valor:VER'], superadmin: false }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { esSuperadmin: permisos.superadmin, permisos: permisos.lista } }) }));
// Al feedlot / Sacar a campo (07/12): la dirección según el campo (null = sin pareja).
const pareja = vi.hoisted(() => ({ dir: null, campos: [] }));
vi.mock('../hooks/useFeedlotCampo', () => ({
  default: () => (campoId) => {
    pareja.campos.push(campoId);
    return pareja.dir;
  },
}));

const { default: PotreroPage } = await import('./PotreroPage.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// Toda anulación pide el motivo (11/12): la ventana de la app, no el cartel del navegador.
async function conMotivo(contenedor, texto = 'Se cargó mal') {
  const ventana = contenedor.querySelector('[data-testid="confirmar-con-motivo"]');
  if (!ventana) throw new Error('No apareció la ventana del motivo');
  const t = ventana.querySelector('textarea');
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(t, texto);
    t.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () => ventana.querySelector('button[type="submit"]').click());
}


const linea = { loteId: 7, lote: '8.1 · Terneros chicos', familiaId: 7, categoriaId: 3, categoria: 'Terneros chicos', cabezas: 272, pesoPromedioKg: 250, desde: '2026-11-13', dias: 18 };
const potrero = {
  id: 1,
  nombre: '8.1',
  tipo: 'POTRERO',
  campo: { id: 1, sigla: 'EG', nombre: 'La Gateada' },
  hectareas: 85.47,
  hectareasAConfirmar: false,
  areaUtilizable: null,
  subdivisiones: [],
  usoActual: { id: 1, nombre: 'Festuca nueva', grupo: 'VERDEO', desde: '2026-11-13' },
  stock: { fecha: '2026-11-20', origen: 'MOVIMIENTO', cabezas: 272, kilos: 68000, cabHa: 3.18, kgPvHa: 795.6, kilosCompletos: true, kilosEstimados: false, valorUsd: 279480, valorCompleto: true, lineas: [linea] },
};
const version = (id, fecha, titulo, detalle, carga, cambio, extra = {}) => ({
  id,
  fecha,
  origen: 'MOVIMIENTO',
  titulo,
  detalle,
  usuario: 'diego',
  lineas: [{ ...linea, cabezas: carga.cabezas }],
  cabezas: carga.cabezas,
  carga: { kilosEstimados: false, ...carga },
  cambio,
  ...extra,
});
const historial = {
  versiones: [
    version(3, '2026-11-20', 'Reversión', 'Terneros chicos de 44.1', { cabezas: 272, pesoPromedio: 250, kgPvHa: 796, cabHa: 3.18 }, { cabezas: 5, pesoPromedio: 0, kgPvHa: 14.6, cabHa: 0.06 }, { movimiento: 'Llegaron 5 Terneros chicos desde 44.1', nota: 'Reversión del movimiento del 19/11/2026' }),
    version(2, '2026-11-19', 'Salieron 5', 'Terneros chicos a 44.1', { cabezas: 267, pesoPromedio: 250, kgPvHa: 781, cabHa: 3.12 }, { cabezas: -5, pesoPromedio: 0, kgPvHa: -14.6, cabHa: -0.06 }),
    version(1, '2026-11-13', 'Planilla', 'Carga inicial (13/11)', { cabezas: 272, pesoPromedio: 250, kgPvHa: 796, cabHa: 3.18 }, null, { origen: 'PLANILLA' }),
  ],
  usos: [],
  eventos: [],
};
const corral = { ...potrero, nombre: 'C3', tipo: 'CORRAL', metrosComedero: 40, hectareas: null, usoActual: null };
// Las celdas de la grilla de arriba (sin los rellenos del celular).
const celdasHoy = (c) => [...c.querySelectorAll('[data-testid="numeros-hoy"] > :not([aria-hidden])')];

describe('textoCambio', () => {
  it('con signo, sin el cero y con los decimales pedidos', () => {
    expect(textoCambio(5)).toBe('+5');
    expect(textoCambio(-100)).toBe('−100');
    expect(textoCambio(0.06, 2)).toBe('+0,06');
    expect(textoCambio(-1250)).toBe('−1.250');
    expect(textoCambio(0)).toBeNull();
    expect(textoCambio(0.001, 2)).toBeNull();
    expect(textoCambio(null)).toBeNull();
  });
});

describe('la ficha del potrero', () => {
  let contenedor;
  let root;
  beforeEach(() => {
    contenedor = document.createElement('div');
    document.body.appendChild(contenedor);
    root = createRoot(contenedor);
    api.getPotrero.mockResolvedValue({ data: potrero });
    api.getHistorial.mockResolvedValue({ data: historial });
    permisos.lista = ['pecuaria:VER', 'pecuaria:CREAR', 'pecuaria:EDITAR', 'pecuaria-valor:VER'];
    permisos.superadmin = false;
  });
  afterEach(() => {
    act(() => root.unmount());
    contenedor.remove();
  });
  const montar = async () => {
    act(() =>
      root.render(
        <RazaProvider>
          <MemoryRouter initialEntries={['/pecuaria/potreros/1']}>
            <Routes>
              <Route path="/pecuaria/potreros/:id" element={<PotreroPage />} />
            </Routes>
          </MemoryRouter>
        </RazaProvider>,
      ),
    );
    await act(async () => {});
  };
  const texto = () => contenedor.textContent;

  it('un potrero ya no tiene "Lotes hoy" (08/12); un corral sí, con el botón de su feedlot y la marca de raza', async () => {
    await montar();
    expect(contenedor.querySelector('[data-testid="lotes-hoy"]')).toBeNull();
    expect(contenedor.querySelector('[data-testid="boton-feedlot"]')).toBeNull();
    pareja.dir = 'SALIDA';
    try {
      act(() => root.unmount());
      root = createRoot(contenedor);
      const wagyu = { ...linea, loteId: 8, familiaId: 8, lote: '26-08', categoria: 'Vacas Wagyu', raza: 'WAGYU', cabezas: 30 };
      api.getPotrero.mockResolvedValue({ data: { ...corral, stock: { ...potrero.stock, lineas: [{ ...linea, raza: 'GENERAL' }, wagyu] } } });
      await montar();
      expect(contenedor.querySelector('[data-testid="boton-feedlot"]').getAttribute('href')).toBe('/pecuaria/sacar-a-campo?lote=7');
      expect([...contenedor.querySelectorAll('[data-testid="raza-lote"]')].map((e) => e.textContent)).toEqual(['Wagyu']);
    } finally {
      pareja.dir = null;
    }
  });

  it('raza (04/12): con R (filtro de toda la app), los lotes y los números de arriba son solo de raza, y avisa que hay más', async () => {
    const wagyu = { ...linea, loteId: 8, familiaId: 8, lote: '26-08', categoria: 'Vacas Wagyu', raza: 'WAGYU', cabezas: 30 };
    const porRaza = { GENERAL: { cabezas: linea.cabezas, cabHa: 9 }, WAGYU: { cabezas: 30, kilos: 12000, kilosCompletos: true, cabHa: 0.3, valorUsd: 0 } };
    api.getPotrero.mockResolvedValue({ data: { ...potrero, stock: { ...potrero.stock, lineas: [{ ...linea, raza: 'GENERAL' }, wagyu], porRaza } } });
    localStorage.setItem('sapsa.raza', 'WAGYU');
    try {
      await montar();
      expect(contenedor.querySelector('[data-testid="lotes-ocultos"]').textContent).toBe(
        'Mostrando solo Wagyu: hay 1 lote más que no se cuenta (se cambia con el botón de arriba).',
      );
      const numeros = contenedor.querySelector('[data-testid="numeros-hoy"]').textContent;
      expect(numeros).toBe('30cabezas400kg promedio0,3cab/ha');
    } finally {
      localStorage.removeItem('sapsa.raza');
    }
  });
  it('no repite las tarjetas de la tabla de Potreros ni los botones grandes', async () => {
    await montar();
    expect(texto()).not.toMatch(/kg PV\/ha/);
    expect(texto()).not.toMatch(/Stock al/);
    expect([...contenedor.querySelectorAll('button')].map((b) => b.textContent)).not.toContain('Editar stock');
    expect(contenedor.querySelector('[data-testid="valor-potrero"]').textContent).toBe('279.480USD de valor');
  });

  // Ficha con una sola tabla (01/12), task 4.
  it('arriba, una grilla con cabezas, peso, cab/ha y valor (08/12)', async () => {
    await montar();
    expect(celdasHoy(contenedor).map((c) => c.textContent)).toEqual(['272cabezas', '250kg promedio', '3,18cab/ha', '279.480USD de valor']);
  });

  it('sin hectáreas confirmadas, el cab/ha avisa que faltan', async () => {
    api.getPotrero.mockResolvedValue({ data: { ...potrero, hectareasAConfirmar: true, stock: { ...potrero.stock, cabHa: null } } });
    await montar();
    expect(celdasHoy(contenedor)[2].textContent).toBe('—cab/ha · faltan las ha');
  });

  // Ficha más prolija (01/12, plan nombres-de-lote-y-ficha, task 5).
  it('los números de hoy; sin precio, sin "valor"', async () => {
    await montar();
    expect(celdasHoy(contenedor)).toHaveLength(4);
    act(() => root.unmount());
    root = createRoot(contenedor);
    api.getPotrero.mockResolvedValue({ data: { ...potrero, stock: { ...potrero.stock, valorUsd: 0 } } });
    await montar();
    expect(contenedor.querySelector('[data-testid="valor-potrero"]')).toBeNull();
    expect(celdasHoy(contenedor)).toHaveLength(3);
  });

  it('el capataz (06/12) no ve el valor del potrero', async () => {
    permisos.lista = ['pecuaria:VER', 'pecuaria:CREAR'];
    await montar();
    expect(contenedor.querySelector('[data-testid="valor-potrero"]')).toBeNull();
    expect(celdasHoy(contenedor)).toHaveLength(3);
  });

  it('ya no dice "con ganado hace" (lo dicen los días de los lotes)', async () => {
    api.getPotrero.mockResolvedValue({ data: { ...potrero, llevaPasto: true, pasto: { altura: 'ALTO', fecha: '2026-11-20', momento: 'SALIDA' }, descanso: { conGanado: true, dias: 18 } } });
    await montar();
    expect(texto()).not.toMatch(/con ganado (desde )?hace/);
    expect(contenedor.querySelector('[data-testid="pasto-potrero"]')).not.toBeNull();
  });

  it('en un corral, los lotes de hoy en tabla con sus días', async () => {
    api.getPotrero.mockResolvedValue({ data: corral });
    await montar();
    const tabla = contenedor.querySelector('[data-testid="lotes-hoy"] table');
    expect([...tabla.querySelectorAll('th')].map((th) => th.textContent)).toEqual(['Lote', 'Categoría', 'Cab.', 'Peso', 'Días']);
    const fila = tabla.querySelector('tbody tr');
    expect(fila.querySelector('[data-testid="dias-lote"]').textContent).toBe('18');
    expect(fila.querySelector('a[href="/pecuaria/lotes/7"]')).not.toBeNull();
    // El nombre se cambia desde la ficha del lote (01/12): acá no hay ✎.
    expect(fila.querySelector('button[aria-label="Cambiar el nombre de 8.1 · Terneros chicos"]')).toBeNull();
  });

  it('un renglón por grupo: dos grupos del mismo lote, cada uno con su estado en el proceso; ya no hay "Unirlas"', async () => {
    const grupo = (loteId, estado, cabezas) => ({ ...linea, loteId, lote: '26-07', cabezas, estados: [{ rol: estado.rol, nombre: estado.nombre, proceso: { id: 3, nombre: 'Entore' } }] });
    api.getPotrero.mockResolvedValue({
      data: { ...corral, stock: { ...potrero.stock, lineas: [grupo(7, { rol: 'PRENADAS', nombre: 'Preñada' }, 200), grupo(8, { rol: 'VACIAS', nombre: 'Vacía' }, 72)] } },
    });
    await montar();
    const filas = [...contenedor.querySelectorAll('[data-testid="lotes-hoy"] tbody tr')];
    expect(filas.map((f) => [f.querySelector('a').textContent, f.querySelector('[data-testid="partidas-lote"]').textContent])).toEqual([
      ['26-07', 'Preñada'],
      ['26-07', 'Vacía'],
    ]);
    expect(texto()).not.toMatch(/Unirlas/);
  });

  it('la tabla de movimientos: qué pasó, el valor después y cuánto cambió', async () => {
    await montar();
    const filas = contenedor.querySelectorAll('[data-testid="fila-historial"]');
    expect(filas).toHaveLength(3);
    expect(filas[0].textContent).toMatch(/Reversión/);
    expect(filas[0].textContent).toMatch(/Terneros chicos de 44\.1/);
    expect(filas[0].querySelector('[data-testid="cambio-cabezas"]').textContent).toBe('+5');
    expect(filas[0].querySelector('[data-testid="cambio-cabHa"]').textContent).toBe('+0,06');
    // El peso no cambió: no se muestra nada.
    expect(filas[0].querySelector('[data-testid="cambio-pesoPromedio"]')).toBeNull();
    expect(filas[1].querySelector('[data-testid="cambio-cabezas"]').textContent).toBe('−5');
    // La primera carga no tiene contra qué compararse.
    expect(filas[2].querySelector('[data-testid^="cambio-"]')).toBeNull();
  });

  it('el título lleva el color del cambio de cabezas: verde si entraron, tierra si salieron', async () => {
    await montar();
    const titulos = [...contenedor.querySelectorAll('[data-testid="titulo-historial"]')];
    expect(titulos[0].className).toMatch(/text-campo-700/);
    expect(titulos[1].textContent).toBe('Salieron 5');
    expect(titulos[1].className).toMatch(/text-tierra-600/);
    // Sin cambio de cabezas (la planilla), sin color.
    expect(titulos[2].className).not.toMatch(/text-(campo|tierra)-/);
  });

  it('tocar una fila la despliega con el texto completo, los lotes y la nota', async () => {
    await montar();
    expect(contenedor.querySelector('[data-testid="detalle-historial"]')).toBeNull();
    const fila = contenedor.querySelector('[data-testid="fila-historial"]');
    act(() => fila.click());
    const detalle = contenedor.querySelector('[data-testid="detalle-historial"]');
    expect(detalle.textContent).toMatch(/Llegaron 5 Terneros chicos desde 44\.1/);
    expect(detalle.textContent).toMatch(/Nota: Reversión del movimiento/);
    expect(detalle.textContent).toMatch(/272 Terneros chicos · 8\.1 · Terneros chicos/);
    // Sin "Lotes hoy", el lote se abre desde acá.
    expect(detalle.querySelector('a[href="/pecuaria/lotes/7"]').textContent).toBe('8.1 · Terneros chicos');
    act(() => fila.click());
    expect(contenedor.querySelector('[data-testid="detalle-historial"]')).toBeNull();
  });

  it('lo que se les hizo en la Manga: en la fila del movimiento (al desplegarla) y como fila propia, con su operación (Diego, 01/12)', async () => {
    const versiones = historial.versiones.map((v) => (v.id === 2 ? { ...v, enLaManga: ['Vacuna aftosa', 'Pesada'] } : v));
    const evento = { clase: 'EVENTO', id: 9, fecha: '2026-11-19', tipo: { nombre: 'Vacuna aftosa' }, cabezas: 5, categoria: 'Terneros chicos', lote: { id: 7, nombre: 'Lote A' }, enLaManga: true, operacionId: 45 };
    api.getHistorial.mockResolvedValue({
      data: { ...historial, versiones, filas: [{ clase: 'VERSION', ...versiones[0] }, evento, { clase: 'VERSION', ...versiones[1] }, { clase: 'VERSION', ...versiones[2] }] },
    });
    await montar();
    const filas = () => [...contenedor.querySelectorAll('[data-testid="fila-historial"]')];
    await act(async () => filas()[2].click());
    expect(contenedor.querySelector('[data-testid="en-la-manga-historial"]').textContent).toBe('En la Manga: Vacuna aftosa, Pesada');
    expect(contenedor.querySelector('[data-testid="evento-en-la-manga"]').textContent).toBe('en la Manga');
    await act(async () => filas()[1].click());
    expect([...contenedor.querySelectorAll('a')].find((a) => a.textContent === 'Ver lo que se hizo en la Manga').getAttribute('href')).toBe('/pecuaria/operaciones/45');
  });

  it('las correcciones están en el menú "⋯" y abren su formulario', async () => {
    api.getCategorias.mockResolvedValue({ data: [] });
    await montar();
    act(() => contenedor.querySelector('[aria-label="Más opciones"]').click());
    const opciones = [...contenedor.querySelectorAll('[role="menuitem"]')].map((b) => b.textContent);
    // Editar el stock a mano: solo el superadmin (02/12).
    expect(opciones).toEqual(['Cambiar uso de suelo', 'Corregir hectáreas']);
  });

  it('el superadmin corrige el stock, y el motivo es obligatorio', async () => {
    permisos.superadmin = true;
    api.getCategorias.mockResolvedValue({ data: [] });
    await montar();
    act(() => contenedor.querySelector('[aria-label="Más opciones"]').click());
    const opciones = [...contenedor.querySelectorAll('[role="menuitem"]')].map((b) => b.textContent);
    expect(opciones).toEqual(['Editar stock', 'Cambiar uso de suelo', 'Corregir hectáreas']);
    act(() => contenedor.querySelector('[role="menuitem"]').click());
    await act(async () => {});
    expect(contenedor.querySelector('h2').textContent).toBe('Editar stock');
    expect(contenedor.textContent).toContain('Motivo de la corrección');
    const guardar = [...contenedor.querySelectorAll('button')].find((b) => b.textContent === 'Guardar');
    expect(guardar?.disabled ?? true).toBe(true);
  });

  it('el capataz (registra, no configura): no cambia el uso de suelo (noche del 12/12)', async () => {
    permisos.lista = ['pecuaria:VER', 'pecuaria:CREAR'];
    api.getCategorias.mockResolvedValue({ data: [] });
    await montar();
    const menu = contenedor.querySelector('[aria-label="Más opciones"]');
    if (menu) act(() => menu.click());
    const opciones = [...contenedor.querySelectorAll('[role="menuitem"]')].map((b) => b.textContent);
    expect(opciones).not.toContain('Cambiar uso de suelo');
  });

  it('quien solo ve no tiene el menú', async () => {
    permisos.lista = ['pecuaria:VER'];
    await montar();
    expect(contenedor.querySelector('[aria-label="Más opciones"]')).toBeNull();
  });

  it('con más de 15 movimientos, "Ver más"', async () => {
    const muchas = Array.from({ length: 20 }, (_, i) =>
      version(100 + i, '2026-11-20', `Entraron ${i}`, '', { cabezas: 10, pesoPromedio: 250, kgPvHa: 30, cabHa: 0.1 }, null),
    );
    api.getHistorial.mockResolvedValue({ data: { ...historial, versiones: muchas } });
    await montar();
    expect(contenedor.querySelectorAll('[data-testid="fila-historial"]')).toHaveLength(15);
    const boton = [...contenedor.querySelectorAll('button')].find((b) => b.textContent.startsWith('Ver más'));
    expect(boton.textContent).toBe('Ver más (5 más)');
    act(() => boton.click());
    expect(contenedor.querySelectorAll('[data-testid="fila-historial"]')).toHaveLength(20);
  });
});

describe('el pasto en la ficha del potrero (26/11)', () => {
  let contenedor;
  let root;
  const hoyISO = new Date().toLocaleDateString('sv-SE');
  const conPasto = {
    ...potrero,
    llevaPasto: true,
    pasto: { altura: 'MEDIO', fecha: hoyISO, momento: 'ENTRADA' },
    descanso: { conGanado: true, dias: 5, masDe: false },
  };
  const lecturas = [
    { id: 3, fecha: '2026-11-22', altura: 'BAJO', momento: 'RECORRIDA', anulada: false, usuario: 'capataz', nota: 'después de la lluvia' },
    { id: 2, fecha: '2026-11-20', altura: 'MEDIO', momento: 'ENTRADA', anulada: false, usuario: 'capataz' },
    { id: 1, fecha: '2026-11-18', altura: 'ALTO', momento: 'RECORRIDA', anulada: true, usuario: 'capataz' },
  ];
  const conMovimiento = {
    ...historial,
    versiones: historial.versiones.map((v, i) => (i === 1 ? { ...v, pasto: { salida: 'BAJO', entrada: 'ALTO' } } : v)),
    pasto: lecturas,
  };
  beforeEach(() => {
    contenedor = document.createElement('div');
    document.body.appendChild(contenedor);
    root = createRoot(contenedor);
    api.getPotrero.mockResolvedValue({ data: conPasto });
    api.getHistorial.mockResolvedValue({ data: conMovimiento });
    api.anularPasto.mockReset().mockResolvedValue({ data: {} });
    permisos.lista = ['pecuaria:VER', 'pecuaria:CREAR', 'pecuaria:EDITAR', 'pecuaria:ANULAR'];
  });
  afterEach(() => {
    act(() => root.unmount());
    contenedor.remove();
    vi.restoreAllMocks();
  });
  function Donde() {
    const { pathname, search } = useLocation();
    return <p data-testid="donde">{pathname + search}</p>;
  }
  const montar = async () => {
    act(() =>
      root.render(
        <MemoryRouter initialEntries={['/pecuaria/potreros/1']}>
          <Routes>
            <Route path="/pecuaria/potreros/:id" element={<PotreroPage />} />
            <Route path="/pecuaria/pasto/nuevo" element={<Donde />} />
          </Routes>
        </MemoryRouter>,
      ),
    );
    await act(async () => {});
  };

  // "Con ganado hace N días" se fue (01/12): lo dicen los Días de los lotes.
  it('arriba, el último pasto en su celda (sin "con ganado hace")', async () => {
    await montar();
    expect(contenedor.querySelector('[data-testid="pasto-potrero"]').textContent).toBe('Mediopasto, hoy');
    expect(contenedor.querySelector('[data-testid="descanso-potrero"]')).toBeNull();
  });

  it('vacío: el descanso en su celda', async () => {
    api.getPotrero.mockResolvedValue({ data: { ...conPasto, descanso: { conGanado: false, dias: 12, masDe: false } } });
    await montar();
    expect(contenedor.querySelector('[data-testid="descanso-potrero"]').textContent).toBe('12 dde descanso');
  });

  it('sin pasto anotado, la celda lo dice; un corral no tiene la celda', async () => {
    api.getPotrero.mockResolvedValue({ data: { ...conPasto, pasto: null, descanso: null } });
    await montar();
    expect(contenedor.querySelector('[data-testid="pasto-potrero"]').textContent).toBe('—pasto sin anotar');
    act(() => root.unmount());
    root = createRoot(contenedor);
    api.getPotrero.mockResolvedValue({ data: { ...conPasto, tipo: 'CORRAL', llevaPasto: false } });
    await montar();
    expect(contenedor.querySelector('[data-testid="pasto-potrero"]')).toBeNull();
    act(() => contenedor.querySelector('[aria-label="Más opciones"]').click());
    expect([...contenedor.querySelectorAll('[role="menuitem"]')].map((b) => b.textContent)).not.toContain('Anotar pasto');
  });

  it('"Anotar pasto" en el menú lleva a la recorrida con este potrero', async () => {
    await montar();
    act(() => contenedor.querySelector('[aria-label="Más opciones"]').click());
    const opciones = [...contenedor.querySelectorAll('[role="menuitem"]')];
    expect(opciones[0].textContent).toBe('Anotar pasto');
    act(() => opciones[0].click());
    expect(contenedor.querySelector('[data-testid="donde"]').textContent).toBe('/pecuaria/pasto/nuevo?potrero=1');
  });

  it('el movimiento desplegado dice el pasto al salir y al entrar', async () => {
    await montar();
    const fila = [...contenedor.querySelectorAll('[data-testid="fila-historial"]')].find((f) => f.textContent.includes('Salieron 5'));
    act(() => fila.click());
    expect(contenedor.querySelector('[data-testid="pasto-historial"]').textContent).toBe('Pasto al salir: Bajo · al entrar: Alto');
  });

  it('cada recorrida de pasto es una fila del historial (las de un movimiento, no) y se anula al desplegarla (08/12)', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    await montar();
    expect(contenedor.querySelector('[data-testid="pasto-lecturas"]')).toBeNull();
    const filas = [...contenedor.querySelectorAll('[data-testid="fila-historial"]')];
    // 22/11 recorrida, 20/11 y 19/11 movimientos, 18/11 recorrida anulada, 13/11 planilla.
    expect(filas.map((f) => f.querySelector('[data-testid="titulo-historial"]').textContent)).toEqual(['Pasto', 'Reversión', 'Salieron 5', 'Pasto', 'Planilla']);
    expect(filas[0].textContent).toContain('Bajo');
    expect(filas[0].textContent).toContain('después de la lluvia');
    expect(filas[3].textContent).toContain('anulado');
    act(() => filas[0].click());
    const detalle = contenedor.querySelector('[data-testid="detalle-historial"]');
    expect(detalle.textContent).toContain('Pasto bajo (menos de 10 cm), anotado en una recorrida.');
    await act(async () => [...detalle.querySelectorAll('button')].find((b) => b.textContent === 'Anular').click());
    expect(contenedor.querySelector('[data-testid="confirmar-con-motivo"]').textContent).toContain('¿Anular el pasto?');
    await conMotivo(contenedor, 'Era otro potrero');
    expect(api.anularPasto).toHaveBeenCalledWith(3, 'Era otro potrero');
    expect(window.confirm).not.toHaveBeenCalled();
  });

  it('una lectura anulada o sin el permiso de anular, no hay "Anular"', async () => {
    await montar();
    act(() => contenedor.querySelectorAll('[data-testid="fila-historial"]')[3].click());
    expect(contenedor.querySelector('[data-testid="detalle-historial"] button')).toBeNull();
    act(() => root.unmount());
    root = createRoot(contenedor);
    permisos.lista = ['pecuaria:VER', 'pecuaria:CREAR'];
    await montar();
    act(() => contenedor.querySelector('[data-testid="fila-historial"]').click());
    expect(contenedor.querySelector('[data-testid="detalle-historial"] button')).toBeNull();
  });
});

describe('la lluvia en la ficha (30/11)', () => {
  let contenedor;
  let root;
  const hoyISO = new Date().toLocaleDateString('sv-SE');
  const periodo = (extra) => ({ semanas: 1, semanasConDato: 1, diasConLluvia: 0, aguaM3: null, estancia: { mm: null, min: null, max: null, potrerosConDato: 0 }, ...extra });
  const lluvia = {
    ultima: { fecha: hoyISO, mm: 70 },
    periodos: {
      semana: periodo({ mm: 35, conDato: true }),
      mes: periodo({ nombre: 'noviembre', mm: 120, conDato: true, semanas: 5, semanasConDato: 4, diasConLluvia: 6, aguaM3: 102564, estancia: { mm: 141, min: 90, max: 160, potrerosConDato: 40 } }),
      ejercicio: periodo({ nombre: '2026-27', mm: 410, conDato: true }),
      anio: periodo({ nombre: '2026', mm: 980, conDato: true }),
    },
  };
  const sinDato = {
    ultima: null,
    periodos: Object.fromEntries(['semana', 'mes', 'ejercicio', 'anio'].map((k) => [k, periodo({ mm: null, conDato: false, semanasConDato: 0, nombre: k === 'anio' ? '2026' : k === 'ejercicio' ? '2026-27' : 'noviembre' })])),
  };
  const lecturas = [
    { id: 3, fecha: '2026-11-30', mm: 50, grupoId: 'g2', anulada: false, usuario: 'capataz', nota: 'tormenta' },
    { id: 2, fecha: '2026-11-30', mm: 99, grupoId: 'g1', anulada: true, usuario: 'capataz', nota: null },
    { id: 1, fecha: '2026-10-28', mm: 12.5, grupoId: 'g0', anulada: false, usuario: 'capataz', nota: null },
  ];
  beforeEach(() => {
    contenedor = document.createElement('div');
    document.body.appendChild(contenedor);
    root = createRoot(contenedor);
    localStorage.clear();
    api.getPotrero.mockResolvedValue({ data: { ...potrero, llevaPasto: true, lluvia } });
    api.getHistorial.mockResolvedValue({ data: { ...historial, lluvia: lecturas } });
    api.anularLluvia.mockReset().mockResolvedValue({ data: {} });
    api.anularCargaLluvia.mockReset().mockResolvedValue({ data: {} });
    permisos.lista = ['pecuaria:VER', 'pecuaria:CREAR', 'pecuaria:EDITAR', 'pecuaria:ANULAR'];
    vi.spyOn(window, 'confirm').mockReturnValue(true);
  });
  afterEach(() => {
    act(() => root.unmount());
    contenedor.remove();
    vi.restoreAllMocks();
  });
  function Donde() {
    const { pathname, search } = useLocation();
    return <p data-testid="donde">{pathname + search}</p>;
  }
  const montar = async () => {
    act(() =>
      root.render(
        <MemoryRouter initialEntries={['/pecuaria/potreros/1']}>
          <Routes>
            <Route path="/pecuaria/potreros/:id" element={<PotreroPage />} />
            <Route path="/pecuaria/lluvia/nueva" element={<Donde />} />
          </Routes>
        </MemoryRouter>,
      ),
    );
    await act(async () => {});
  };
  const cuadro = () => contenedor.querySelector('[data-testid="lluvia-potrero"]');
  const abrir = () => act(() => contenedor.querySelector('[data-testid="lluvia-mes"]').click());
  const renglones = () => [...cuadro().querySelectorAll('tr')].map((tr) => [...tr.children].map((c) => c.textContent));

  it('la celda dice la lluvia del mes y, al tocarla, el detalle en una tabla (08/12)', async () => {
    await montar();
    expect(contenedor.querySelector('[data-testid="lluvia-mes"]').textContent).toBe('120 mmlluvia del mes▼');
    expect(cuadro()).toBeNull();
    abrir();
    const r = renglones();
    expect(r.slice(0, 6)).toEqual([
      ['Esta semana', '35 mm'],
      ['Este mes', '120 mm (1 semana sin dato)'],
      ['Ejercicio 2026-27 ⇄', '410 mm'],
      ['Días con lluvia', '6'],
      ['Contra la estancia', '15 % menos que La Gateada (141 mm)'],
      ['Agua caída (mes)', '≈ 102.564 m³'],
    ]);
    expect(r[6][0]).toBe('Última');
    expect(r[6][1]).toMatch(/^hoy \(\d\d\/\d\d\), 70 mm$/);
    expect(cuadro().textContent).toContain('Anotar lluvia');
  });

  it('el total anual cambia a Año y lo recuerda', async () => {
    await montar();
    abrir();
    await act(async () => contenedor.querySelector('[data-testid="lluvia-anual"]').click());
    expect(renglones()[2]).toEqual(['Año 2026 ⇄', '980 mm']);
    expect(localStorage.getItem('lluvia-anual')).toBe('anio');
    act(() => root.unmount());
    root = createRoot(contenedor);
    await montar();
    abrir();
    expect(renglones()[2]).toEqual(['Año 2026 ⇄', '980 mm']);
  });

  it('sin dato; un corral no muestra lluvia', async () => {
    api.getPotrero.mockResolvedValue({ data: { ...potrero, llevaPasto: true, lluvia: sinDato } });
    await montar();
    expect(contenedor.querySelector('[data-testid="lluvia-mes"]').textContent).toBe('—lluvia del mes▼');
    abrir();
    expect(cuadro().textContent).toBe('Todavía no se anotó lluvia en este potrero.Anotar lluvia');
    act(() => root.unmount());
    root = createRoot(contenedor);
    api.getPotrero.mockResolvedValue({ data: { ...potrero, tipo: 'CORRAL', llevaPasto: false, lluvia: null } });
    await montar();
    expect(contenedor.querySelector('[data-testid="lluvia-mes"]')).toBeNull();
  });

  it('cada lluvia es una fila del historial; al desplegarla se anula la lectura o la carga (08/12)', async () => {
    await montar();
    expect(contenedor.querySelector('[data-testid="lluvia-lecturas"]')).toBeNull();
    const filas = () => [...contenedor.querySelectorAll('[data-testid="fila-historial"]')];
    const deLluvia = filas().filter((f) => f.querySelector('[data-testid="mm-lluvia"]'));
    expect(deLluvia.map((f) => f.querySelector('[data-testid="mm-lluvia"]').textContent)).toEqual(['50 mm', '99 mm', '12,5 mm']);
    expect(deLluvia[0].textContent).toContain('tormenta');
    expect(deLluvia[1].textContent).toContain('anulado');
    act(() => deLluvia[1].click());
    expect(contenedor.querySelector('[data-testid="detalle-historial"] button')).toBeNull();
    act(() => deLluvia[1].click());
    act(() => deLluvia[0].click());
    const botones = [...contenedor.querySelectorAll('[data-testid="detalle-historial"] button')];
    await act(async () => botones.find((b) => b.textContent === 'Anular').click());
    await conMotivo(contenedor, 'Se anotó dos veces');
    expect(api.anularLluvia).toHaveBeenCalledWith(3, 'Se anotó dos veces');
    await act(async () => botones.find((b) => b.textContent === 'Anular en toda la estancia').click());
    await conMotivo(contenedor, 'Era de otro día');
    expect(api.anularCargaLluvia).toHaveBeenCalledWith('g2', 'Era de otro día');
  });

  it('el filtro "Lluvia y pasto" deja solo esas filas (y los usos de suelo)', async () => {
    await montar();
    await act(async () => contenedor.querySelector('button[aria-label="Lluvia y pasto"]').click());
    const filas = [...contenedor.querySelectorAll('[data-testid="fila-historial"]')];
    expect(filas).toHaveLength(3);
    expect(filas.every((f) => f.querySelector('[data-testid="mm-lluvia"]'))).toBe(true);
  });

  it('sin el permiso de anular, no hay botones', async () => {
    permisos.lista = ['pecuaria:VER', 'pecuaria:CREAR'];
    await montar();
    act(() => contenedor.querySelector('[data-testid="mm-lluvia"]').closest('tr').click());
    expect(contenedor.querySelector('[data-testid="detalle-historial"] button')).toBeNull();
  });

  it('el ⋯ tiene Anotar lluvia y lleva a la pantalla con este potrero', async () => {
    await montar();
    act(() => contenedor.querySelector('[aria-label="Más opciones"]').click());
    const opcion = [...contenedor.querySelectorAll('[role="menuitem"]')].find((b) => b.textContent === 'Anotar lluvia');
    act(() => opcion.click());
    expect(contenedor.querySelector('[data-testid="donde"]').textContent).toBe('/pecuaria/lluvia/nueva?potrero=1');
  });
});

// Ficha con una sola tabla (01/12), task 5: movimientos y eventos juntos.
describe('un solo historial en la ficha del potrero', () => {
  const vacuna = (extra = {}) => ({
    clase: 'EVENTO',
    id: 9,
    fecha: '2026-11-19',
    creadoEn: '2026-11-19T15:00:00Z',
    tipo: { clave: 'VACUNA_AFTOSA', nombre: 'Vacuna aftosa' },
    cabezas: 272,
    categoria: 'Terneros chicos',
    lote: { id: 7, nombre: '8.1 · Terneros chicos' },
    usuario: 'diego',
    ...extra,
  });
  const conFilas = (filas) => ({ ...historial, filas });
  const filasDe = (evento = vacuna()) => [
    { clase: 'VERSION', ...historial.versiones[0] },
    evento,
    { clase: 'VERSION', ...historial.versiones[1], movimiento: 'Salieron 5 Terneros chicos a 44.1' },
    { clase: 'VERSION', ...historial.versiones[2] },
  ];
  let contenedor;
  let root;
  function Donde() {
    const { pathname, search } = useLocation();
    return <p data-testid="donde">{pathname + search}</p>;
  }
  beforeEach(() => {
    contenedor = document.createElement('div');
    document.body.appendChild(contenedor);
    root = createRoot(contenedor);
    api.getPotrero.mockResolvedValue({ data: potrero });
    permisos.lista = ['pecuaria:VER', 'pecuaria:CREAR', 'pecuaria:EDITAR'];
  });
  afterEach(() => {
    act(() => root.unmount());
    contenedor.remove();
  });
  const montar = async (data) => {
    api.getHistorial.mockResolvedValue({ data });
    act(() =>
      root.render(
        <MemoryRouter initialEntries={['/pecuaria/potreros/1']}>
          <Routes>
            <Route
              path="/pecuaria/potreros/:id"
              element={
                <>
                  <PotreroPage />
                  <Donde />
                </>
              }
            />
            <Route path="*" element={<Donde />} />
          </Routes>
        </MemoryRouter>,
      ),
    );
    await act(async () => {});
  };
  const filas = () => [...contenedor.querySelectorAll('[data-testid="fila-historial"]')];
  const boton = (t) => contenedor.querySelector(`button[aria-label="${t}"]`);

  it('una sola tabla: la fila de un evento tiene su nombre y las cabezas que tocó; los otros números, vacíos', async () => {
    await montar(conFilas(filasDe()));
    expect(filas()).toHaveLength(4);
    const ev = filas()[1];
    expect(ev.querySelector('[data-testid="titulo-historial"]').textContent).toBe('Vacuna aftosa');
    expect(ev.textContent).toContain('(272)');
    expect([...ev.querySelectorAll('td')].slice(-3).map((td) => td.textContent)).toEqual(['', '', '']);
  });

  it('los filtros Todo / Movimientos / Eventos cambian las filas y quedan en la URL (?h=)', async () => {
    await montar(conFilas(filasDe()));
    await act(async () => boton('Eventos').click());
    expect(filas()).toHaveLength(1);
    expect(contenedor.querySelector('[data-testid="donde"]').textContent).toBe('/pecuaria/potreros/1?h=eventos');
    await act(async () => boton('Movimientos').click());
    expect(filas()).toHaveLength(3);
    await act(async () => boton('Todo').click());
    expect(filas()).toHaveLength(4);
    expect(contenedor.querySelector('[data-testid="donde"]').textContent).toBe('/pecuaria/potreros/1');
  });

  it('ya no está la sección plegada Eventos', async () => {
    await montar({ ...conFilas(filasDe()), eventos: [vacuna()] });
    expect(contenedor.querySelector('[data-testid="eventos-potrero"]')).toBeNull();
  });

  it('al desplegar una fila, "Ver en Historial" lleva al Historial con el potrero y la fecha', async () => {
    await montar(conFilas(filasDe()));
    await act(async () => filas()[2].click());
    const link = [...contenedor.querySelectorAll('a')].find((a) => a.textContent === 'Ver en Historial');
    expect(link.getAttribute('href')).toBe('/pecuaria/historial?mpotrero=1&periodo=rango&desde=2026-11-19&hasta=2026-11-19');
    await act(async () => filas()[2].click());
    await act(async () => filas()[1].click());
    const deEvento = [...contenedor.querySelectorAll('a')].find((a) => a.textContent === 'Ver en Historial');
    expect(deEvento.getAttribute('href')).toBe('/pecuaria/historial?mpotrero=1&periodo=rango&desde=2026-11-19&hasta=2026-11-19&ver=eventos');
  });

  it('Descargar Excel apunta al Excel del potrero con el filtro elegido', async () => {
    await montar(conFilas(filasDe()));
    const excel = () => contenedor.querySelector('[data-testid="descargar-excel"]');
    expect(excel().getAttribute('href')).toBe('/api/pecuaria/potreros/1/historial.xlsx?ver=todo');
    await act(async () => boton('Eventos').click());
    expect(excel().getAttribute('href')).toBe('/api/pecuaria/potreros/1/historial.xlsx?ver=eventos');
  });

  it('un evento anulado se ve tachado con "anulado"', async () => {
    await montar(conFilas(filasDe(vacuna({ anulado: true }))));
    const ev = filas()[1];
    expect(ev.querySelector('[data-testid="titulo-historial"]').className).toContain('line-through');
    expect(ev.textContent).toContain('anulado');
  });

  // Revisión final (01/12).
  it('la fila desplegada ocupa las columnas que se ven: 4 en el celular, 6 en la compu', async () => {
    await montar(conFilas(filasDe()));
    await act(async () => filas()[0].click());
    expect(contenedor.querySelector('[data-testid="detalle-historial"] td').getAttribute('colspan')).toBe('4');
    act(() => root.unmount());
    root = createRoot(contenedor);
    const original = window.matchMedia;
    window.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} });
    try {
      await montar(conFilas(filasDe()));
      await act(async () => filas()[0].click());
      expect(contenedor.querySelector('[data-testid="detalle-historial"] td').getAttribute('colspan')).toBe('6');
    } finally {
      window.matchMedia = original;
    }
  });

  it('Ver en Historial: una pesada va a Eventos, un evento de la Manga a la Manga y la planilla no tiene enlace', async () => {
    const pesada = { clase: 'VERSION', ...historial.versiones[1], titulo: 'Pesada', evento: 'Pesada del lote 8.1: de 250 a 262 kg', movimiento: null };
    const deManga = vacuna({ id: 10, enLaManga: true, operacionId: 45, potrero: { id: 99, nombre: 'Manga' } });
    await montar(conFilas([pesada, deManga, { clase: 'VERSION', ...historial.versiones[2] }]));
    const verEn = () => [...contenedor.querySelectorAll('a')].find((a) => a.textContent === 'Ver en Historial');
    await act(async () => filas()[0].click());
    expect(verEn().getAttribute('href')).toBe('/pecuaria/historial?mpotrero=1&periodo=rango&desde=2026-11-19&hasta=2026-11-19&ver=eventos');
    await act(async () => filas()[0].click());
    await act(async () => filas()[1].click());
    expect(verEn().getAttribute('href')).toBe('/pecuaria/historial?mpotrero=99&periodo=rango&desde=2026-11-19&hasta=2026-11-19&ver=eventos');
    await act(async () => filas()[1].click());
    await act(async () => filas()[2].click());
    expect(verEn()).toBeUndefined();
  });

  it('la vacuna lleva su ícono', async () => {
    await montar(conFilas(filasDe()));
    expect(filas()[1].querySelector('svg').getAttribute('data-icono')).toBe('vacuna');
  });

  it('los números usan todo el ancho (el asistente ya no es una pestañita a media altura, 05/12)', async () => {
    await montar(conFilas(filasDe()));
    expect(contenedor.querySelector('[data-testid="numeros-hoy"]').className).not.toContain('mr-7');
  });

  it('el nombre del evento no se corta', async () => {
    await montar(conFilas(filasDe()));
    expect(filas()[1].querySelector('[data-testid="titulo-historial"]').className).not.toContain('truncate');
  });

  it('los usos de suelo son filas: el de hoy y los anteriores con su "hasta" (08/12)', async () => {
    const usos = [
      { uso: { id: 2, nombre: 'Sorgo', grupo: 'VERDEO' }, desde: '2026-11-21', hasta: null, usuario: 'diego' },
      { uso: { id: 1, nombre: 'Festuca nueva', grupo: 'VERDEO' }, desde: '2026-11-13', hasta: '2026-11-20', usuario: 'diego' },
    ];
    await montar({ ...conFilas(filasDe()), usos });
    const titulos = filas().map((f) => f.querySelector('[data-testid="titulo-historial"]').textContent);
    expect(titulos).toEqual(['Uso de suelo', 'Reversión', 'Vacuna aftosa', 'Salieron 5', 'Planilla', 'Uso de suelo']);
    expect(filas()[0].textContent).toContain('Sorgo');
    expect(filas()[0].textContent).toContain('el de hoy');
    expect(filas()[5].textContent).toContain('hasta el 20/11/2026');
    await act(async () => filas()[5].click());
    expect(contenedor.querySelector('[data-testid="detalle-historial"]').textContent).toContain('Festuca nueva desde el 13/11/2026 hasta el 20/11/2026.');
    await act(async () => boton('Movimientos').click());
    expect(filas()).toHaveLength(3);
    await act(async () => boton('Lluvia y pasto').click());
    expect(filas()).toHaveLength(2);
    expect(contenedor.querySelector('[data-testid="descargar-excel"]').getAttribute('href')).toBe('/api/pecuaria/potreros/1/historial.xlsx?ver=campo');
  });

  it('sin historial dice que no hay movimientos ni eventos', async () => {
    await montar({ ...historial, versiones: [], filas: [] });
    expect(contenedor.textContent).toContain('Todavía no hay movimientos ni eventos.');
  });
});
