// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { ConPanel, textoCompu } from '../test-utils.jsx';
import { RazaProvider, useRaza } from '../context/RazaContext.jsx';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const estado = vi.hoisted(() => ({ user: null }));
const api = vi.hoisted(() => ({
  getMovimientos: vi.fn(),
  getMovimientosTodas: vi.fn(),
  getTiposMovimiento: vi.fn(),
  revertirEvento: vi.fn(),
  revertirMovimiento: vi.fn(),
  anularEventoRegistro: vi.fn(),
  anularGrupoEventos: vi.fn(),
}));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: estado.user }) }));
vi.mock('../api/pecuaria', () => api);

const { default: MovimientosLista, armarFilas, operacionDeFila, ordenarFilas, tiposDe } = await import('./MovimientosLista.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// Historial, fase 3 del diseño (02/12/2026): una fila por movimiento suelto,
// por operación o por carga de eventos; columnas Fecha | Movimiento | Dónde |
// Cab. | Peso | Estancia | Lotes | Quién; sin la columna de revertir.
const EG = { id: 1, sigla: 'EG', nombre: 'La Gateada' };
const p = (id, nombre, campoId = 1, tipo = 'COMUN') => ({ id, nombre, campoId, tipo, campo: { sigla: campoId === 1 ? 'EG' : 'ELS', nombre: campoId === 1 ? 'La Gateada' : 'La Seda' } });
const L = (id, nombre, campoId = 1, extra = {}) => ({ id, nombre, campoId, sigla: campoId === 1 ? 'EG' : 'ELS', estancia: campoId === 1 ? 'La Gateada' : 'La Seda', manga: false, ...extra });
const lote = (id, nombre) => ({ id, nombre });
const base = {
  causa: null,
  guia: null,
  campo: EG,
  campoOtro: null,
  nota: null,
  usuario: 'Encargado',
  revertido: false,
  puedeRevertir: true,
  pesoPromedioKg: null,
  operacion: null,
  tipo: { clave: 'LOTE_ENTERO', nombre: 'Lote entero' },
};

// Un entre campos (15/11), un múltiple de 2 pasos (14/11) y una muerte suelta (12/11).
const OP_MULTIPLE = { id: 7, tipo: 'MULTIPLE', titulo: null, estado: 'CERRADA', porManga: false };
const OP_ENTRE = { id: 8, tipo: 'ENTRE_CAMPOS', titulo: 'Entre campos · EG → ELS', estado: 'CERRADA', porManga: true };
const MOVIMIENTOS = [
  {
    ...base,
    id: 30,
    fecha: '2026-11-15',
    modo: 'ENTERO',
    cabezas: 100,
    categoriaOrigen: 'Terneros',
    categoriaDestino: 'Terneros',
    potreroOrigen: p(1, '10.3'),
    loteOrigen: lote(5, 'A'),
    potreroDestino: p(9, 'Feedlot', 2),
    loteDestino: lote(5, 'A'),
    guia: 'G-1',
    operacion: OP_ENTRE,
    puedeRevertir: false,
  },
  {
    ...base,
    id: 21,
    fecha: '2026-11-14',
    modo: 'ENTERO',
    cabezas: 80,
    categoriaOrigen: 'Vacas',
    categoriaDestino: 'Vacas',
    potreroOrigen: p(2, '2'),
    loteOrigen: lote(6, 'B'),
    potreroDestino: p(3, '3'),
    loteDestino: lote(6, 'B'),
    operacion: OP_MULTIPLE,
    puedeRevertir: false,
    nota: 'Liberar el 2',
  },
  {
    ...base,
    id: 20,
    fecha: '2026-11-14',
    modo: 'NUEVO',
    cabezas: 50,
    categoriaOrigen: 'Terneros',
    categoriaDestino: 'Terneros',
    potreroOrigen: p(1, '10.3'),
    loteOrigen: lote(5, 'A'),
    potreroDestino: p(2, '2'),
    loteDestino: lote(9, 'Pesados'),
    operacion: OP_MULTIPLE,
    puedeRevertir: false,
  },
  {
    ...base,
    id: 10,
    fecha: '2026-11-12',
    modo: 'SALIDA',
    cabezas: 3,
    tipo: { clave: 'MUERTE', nombre: 'Muerte' },
    categoriaOrigen: 'Vacas',
    categoriaDestino: null,
    potreroOrigen: p(2, '2'),
    loteOrigen: lote(6, 'B'),
    potreroDestino: null,
    loteDestino: null,
    pesoPromedioKg: 450,
    operacion: { id: 3, tipo: 'SIMPLE' },
  },
];
const paso = (clase, id, n, nombre, desde, hasta, cabezas, extra = {}) => ({ clase, id, paso: n, nombre, desde, hasta, cabezas, lote: lote(5, 'A'), revertido: false, ...extra });
const OPERACIONES = {
  7: {
    id: 7,
    tipo: 'MULTIPLE',
    titulo: null,
    proceso: null,
    etapa: null,
    eventos: [],
    movimientos: [],
    cantidadLotes: 2,
    recorrido: { origenes: [L(1, '10.3'), L(2, '2')], manga: null, destinos: [L(2, '2'), L(3, '3')] },
    estancias: ['EG'],
    lotes: ['A', 'Pesados', 'B'],
    categorias: ['Terneros', 'Vacas'],
    cabezas: 130,
    revertida: false,
    puedeRevertir: true,
    pasos: [
      paso('movimiento', 20, 1, 'Cambio de potrero', L(1, '10.3'), L(2, '2'), 50, { categoria: 'Terneros' }),
      paso('movimiento', 21, 2, 'Cambio de potrero', L(2, '2'), L(3, '3'), 80, { categoria: 'Vacas', lote: lote(6, 'B') }),
    ],
  },
  8: {
    id: 8,
    tipo: 'ENTRE_CAMPOS',
    titulo: 'Entre campos · EG → ELS',
    proceso: null,
    etapa: null,
    eventos: [],
    movimientos: [],
    destinoTraslado: 'La Seda',
    cantidadLotes: 1,
    recorrido: { origenes: [L(1, '10.3')], manga: null, destinos: [L(9, 'Feedlot', 2)] },
    estancias: ['EG', 'ELS'],
    lotes: ['A'],
    categorias: ['Terneros'],
    cabezas: 100,
    revertida: false,
    puedeRevertir: true,
    pasos: [],
  },
};
const RESUMEN = { movimientos: 4, cabezas: 230, entradas: 0, salidas: 3 };

describe('armarFilas', () => {
  it('una fila por operación y una por movimiento suelto; nunca "Lote entero" ni "Múltiple · 2 pasos"', () => {
    const filas = armarFilas(MOVIMIENTOS, EG.id, [], OPERACIONES);
    expect(filas.map((f) => [f.clave, f.tipo, f.cabezas, f.donde])).toEqual([
      ['o8', 'Traslado a La Seda', 100, '10.3 → ELS Feedlot'],
      ['o7', 'Cambio de potrero (2 lotes)', 130, '10.3, 2 → 2, 3'],
      ['m10', 'Muerte', 3, '2 →'],
    ]);
    expect(filas[1]).toMatchObject({ nota: 'Liberar el 2', sub: 'Terneros, Vacas', lotes: 'A, Pesados, B' });
    expect(filas[2]).toMatchObject({ signo: '−', peso: 450, sub: 'Vacas' });
  });

  it('el detalle dice de qué operación es (con el link); un movimiento derecho, no', () => {
    const [entre, , suelto] = armarFilas(MOVIMIENTOS, EG.id, [], OPERACIONES);
    expect(operacionDeFila(entre).id).toBe(8);
    expect(operacionDeFila(suelto)).toBeNull();
  });
});

describe('ordenarFilas', () => {
  const filas = armarFilas(MOVIMIENTOS, EG.id, [], OPERACIONES);
  it('por cabezas, de mayor a menor y al revés', () => {
    expect(ordenarFilas(filas, { col: 'cabezas', dir: 'desc' }).map((f) => f.cabezas)).toEqual([130, 100, 3]);
    expect(ordenarFilas(filas, { col: 'cabezas', dir: 'asc' }).map((f) => f.cabezas)).toEqual([3, 100, 130]);
  });
  it('por fecha, de la más vieja a la más nueva', () => {
    expect(ordenarFilas(filas, { col: 'fecha', dir: 'asc' }).map((f) => f.fecha)).toEqual(['2026-11-12', '2026-11-14', '2026-11-15']);
  });
});

describe('la tabla', () => {
  let contenedor;
  let root;

  beforeEach(() => {
    estado.user = { esSuperadmin: true, permisos: [] };
    for (const f of Object.values(api)) f.mockReset();
    api.getMovimientos.mockResolvedValue({ data: { movimientos: MOVIMIENTOS, operaciones: OPERACIONES, resumen: RESUMEN } });
    api.getTiposMovimiento.mockResolvedValue({ data: [] });
    api.revertirEvento.mockResolvedValue({ data: {} });
    api.revertirMovimiento.mockResolvedValue({ data: {} });
    contenedor = document.createElement('div');
    document.body.appendChild(contenedor);
    root = createRoot(contenedor);
  });
  afterEach(() => {
    act(() => root.unmount());
    contenedor.remove();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  // Un botón de prueba que cambia el filtro de raza de toda la app (como el T / G / R).
  let ponerRaza;
  function Raza() {
    ponerRaza = useRaza().setRaza;
    return null;
  }
  async function montar({ todas = false, potreros = [] } = {}) {
    act(() =>
      root.render(
        <RazaProvider>
          <Raza />
          <MemoryRouter>
            <ConPanel>
              <MovimientosLista campoId={todas ? null : EG.id} potreros={potreros} todas={todas} />
            </ConPanel>
          </MemoryRouter>
        </RazaProvider>,
      ),
    );
    await act(async () => {});
  }
  const filasDelCuerpo = () => [...contenedor.querySelectorAll('tbody tr')].map(textoCompu);
  const boton = (texto) => [...contenedor.querySelectorAll('button')].find((b) => b.textContent.includes(texto) || b.getAttribute('aria-label') === texto);
  const titulos = () => [...contenedor.querySelectorAll('thead th')].map((th) => th.textContent.replace(/[↕▲▼]/g, '').trim());
  const filasTabla = () => contenedor.querySelectorAll('[data-testid="fila-historial"]');

  it('raza (04/12): el filtro de toda la app va a la API como ?raza=; no hay selector en el panel', async () => {
    localStorage.clear();
    const conWagyu = [{ id: 1, nombre: '1', stock: { lotes: [{ loteId: 1, categoriaId: 5, categoria: 'Vacas Wagyu', raza: 'WAGYU', cabezas: 30 }] } }];
    await montar({ potreros: conWagyu });
    expect([...contenedor.querySelectorAll('label')].some((l) => l.textContent.startsWith('Raza'))).toBe(false);
    expect(api.getMovimientos).toHaveBeenLastCalledWith(EG.id, expect.not.objectContaining({ raza: expect.anything() }));
    await act(async () => ponerRaza('WAGYU'));
    expect(api.getMovimientos).toHaveBeenLastCalledWith(EG.id, expect.objectContaining({ raza: 'WAGYU' }));
    expect(contenedor.querySelector('[data-testid="total-historial"]').textContent).toContain('Total filtrado');
    await act(async () => ponerRaza(null));
    expect(api.getMovimientos).toHaveBeenLastCalledWith(EG.id, expect.not.objectContaining({ raza: expect.anything() }));
    localStorage.clear();
  });

  it('una fila por operación, con los totales de lo filtrado abajo (cuenta las filas)', async () => {
    await montar();
    expect(filasDelCuerpo()).toHaveLength(3);
    expect(contenedor.querySelector('[data-testid="total-historial"]').textContent).toMatch(/3 movimientos · 230 cabezas movidas · \+0 entraron · −3 salieron/);
  });

  it('las fechas: "12/11" las de este año; "20/12/25" las de otro', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-02T12:00:00'));
    const viejo = { ...MOVIMIENTOS[3], id: 11, fecha: '2025-12-20' };
    api.getMovimientos.mockResolvedValue({ data: { movimientos: [MOVIMIENTOS[3], viejo], operaciones: {}, resumen: RESUMEN } });
    await montar();
    expect([...contenedor.querySelectorAll('tbody tr td:first-child')].map((td) => td.textContent)).toEqual(['12/11', '20/12/25']);
  });

  it('las columnas: Fecha, Movimiento, Dónde, Cab., Peso, Lotes y Quién; sin la de revertir; Peso desde la tablet, Lotes y Quién si hay lugar', async () => {
    await montar();
    expect(titulos()).toEqual(['Fecha', 'Movimiento', 'Dónde', 'Cab.', 'Peso', 'Lotes', 'Quién']);
    const clase = (t) => [...contenedor.querySelectorAll('thead th')].find((th) => th.textContent.includes(t)).className;
    expect(clase('Peso')).toMatch(/hidden md:table-cell/);
    expect(clase('Lotes')).toMatch(/hidden @min-\[62rem\]:table-cell/);
    expect(clase('Quién')).toMatch(/hidden @min-\[70rem\]:table-cell/);
    // En el celular: Fecha, Movimiento, Dónde y Cab.
    const enCelular = [...contenedor.querySelectorAll('thead th')]
      .filter((th) => !/(^|\s)hidden(\s|$)/.test(th.className))
      .map((th) => th.textContent.replace(/[↕▲▼]/g, '').trim());
    expect(enCelular).toEqual(['Fecha', 'Movimiento', 'Dónde', 'Cab.']);
    // Sin ícono de revertir en las filas.
    expect(contenedor.querySelector('tbody button[aria-label="Revertir"]')).toBeNull();
    expect(filasTabla()[0].children).toHaveLength(7);
  });

  it('la categoría va debajo del movimiento (una sola vez); Dónde con el recorrido entero, sin "…"', async () => {
    await montar();
    const [traslado, multiple, muerte] = filasTabla();
    expect(muerte.querySelector('td:nth-child(2)').textContent).toBe('MuerteVacas');
    expect(muerte.querySelector('td:nth-child(3)').textContent).toBe('2 →');
    expect(multiple.querySelector('td:nth-child(2)').textContent).toBe('Cambio de potrero (2 lotes)Terneros, Vacas');
    expect(multiple.querySelector('td:nth-child(3)').textContent).toBe('10.3, 2 → 2, 3');
    // El recorrido baja de renglón (hasta dos): no se corta con "…".
    const recorrido = traslado.querySelector('[data-testid="recorrido"]');
    expect(recorrido.className).toMatch(/line-clamp-3 .*md:line-clamp-2/);
    // El nombre baja de renglón en el celular (nunca "Cambio de p…").
    expect(multiple.querySelector("td:nth-child(2) button span").className).toMatch(/line-clamp-2 .*md:line-clamp-1/);
    expect(recorrido.className).not.toMatch(/truncate|text-ellipsis/);
    expect(recorrido.textContent).toBe('10.3 → ELSFeedlot');
  });

  it('con "Todas las estancias": pide los de todas, suma la columna Estancia y la sigla en Dónde se va cuando se ve la columna', async () => {
    api.getMovimientosTodas.mockResolvedValue({ data: { movimientos: MOVIMIENTOS, operaciones: OPERACIONES, resumen: RESUMEN } });
    const potreros = [
      { id: 1, nombre: '10.3', campo: { sigla: 'EG' } },
      { id: 9, nombre: 'Feedlot', campo: { sigla: 'ELS' } },
    ];
    await montar({ todas: true, potreros });
    expect(api.getMovimientosTodas).toHaveBeenCalled();
    expect(api.getMovimientos).not.toHaveBeenCalled();
    expect(titulos()).toEqual(['Fecha', 'Movimiento', 'Dónde', 'Cab.', 'Peso', 'Estancia', 'Lotes', 'Quién']);
    expect([...contenedor.querySelectorAll('thead th')].find((th) => th.textContent.includes('Estancia')).className).toMatch(/hidden @min-\[56rem\]:table-cell/);
    const traslado = filasTabla()[0];
    expect(traslado.querySelector('[data-testid="recorrido"]').textContent).toBe('EG10.3 → ELSFeedlot');
    expect(traslado.querySelector('td:nth-child(6)').textContent).toBe('EG → ELS');
    expect(traslado.querySelector('[data-testid="recorrido"] span span').className).toMatch(/@min-\[56rem\]:hidden/);
    const opciones = [...document.querySelectorAll('option')].map((o) => o.textContent);
    expect(opciones).toEqual(expect.arrayContaining(['EG 10.3', 'ELS Feedlot']));
  });

  // Fase 4 del diseño (02/12): el detalle es una página. La fila lleva a ella
  // (avisando que se vino desde Historial) y al volver la lista queda igual.
  function Detalle() {
    const { pathname, state } = useLocation();
    const navigate = useNavigate();
    return (
      <div data-testid="pagina-detalle" data-desde={String(Boolean(state?.desdeHistorial))}>
        {pathname}
        <button type="button" onClick={() => navigate(-1)}>
          Volver
        </button>
      </div>
    );
  }
  async function montarConRutas(ruta = '/pecuaria/historial') {
    act(() =>
      root.render(
        <MemoryRouter initialEntries={[ruta]}>
          <ConPanel>
            <Routes>
              <Route path="/pecuaria/historial" element={<MovimientosLista campoId={EG.id} potreros={[]} />} />
              <Route path="/pecuaria/historial/*" element={<Detalle />} />
            </Routes>
          </ConPanel>
        </MemoryRouter>,
      ),
    );
    await act(async () => {});
  }
  const pagina = () => contenedor.querySelector('[data-testid="pagina-detalle"]');

  it('"Lo mío" (11/12): con ?mio=1 pide solo lo que cargó el usuario; sin él, todo', async () => {
    await montarConRutas('/pecuaria/historial?mio=1');
    expect(api.getMovimientos).toHaveBeenLastCalledWith(EG.id, expect.objectContaining({ mio: '1' }));
    act(() => root.unmount());
    root = createRoot(contenedor);
    await montarConRutas('/pecuaria/historial');
    expect(api.getMovimientos).toHaveBeenLastCalledWith(EG.id, expect.not.objectContaining({ mio: expect.anything() }));
  });

  it('tocar una fila lleva a la página de su operación (un movimiento suelto también: es una operación SIMPLE)', async () => {
    await montarConRutas();
    act(() => filasTabla()[1].click());
    expect(pagina().textContent).toMatch(/^\/pecuaria\/historial\/operacion\/7/);
    expect(pagina().dataset.desde).toBe('true');
    await act(async () => boton('Volver').click());
    act(() => filasTabla()[2].click());
    expect(pagina().textContent).toMatch(/^\/pecuaria\/historial\/operacion\/3/);
    // En la tabla no hay nada para revertir: eso va en la página.
    expect(contenedor.querySelector('[data-testid="detalle-historial"]')).toBeNull();
  });

  it('al volver del detalle, la lista queda como estaba: mismos filtros, orden, página y lugar del scroll', async () => {
    // jsdom no hace scroll: se guarda el número que se le pone.
    const original = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollTop');
    Object.defineProperty(Element.prototype, 'scrollTop', {
      configurable: true,
      get() {
        return this.__scroll ?? 0;
      },
      set(v) {
        this.__scroll = v;
      },
    });
    try {
      const muchos = Array.from({ length: 120 }, (_, i) => ({ ...MOVIMIENTOS[3], id: 1000 + i, cabezas: i + 1, operacion: { id: 2000 + i, tipo: 'SIMPLE' } }));
      api.getMovimientos.mockResolvedValue({ data: { movimientos: muchos, operaciones: {}, resumen: { movimientos: 120, cabezas: 0, entradas: 0, salidas: 0 } } });
      await montarConRutas('/pecuaria/historial?periodo=7');
      act(() => boton('Cab.').click()); // de más a menos cabezas
      const paginas = () => contenedor.querySelector('nav[aria-label="Páginas"]');
      act(() => [...paginas().querySelectorAll('button')].find((b) => b.textContent === '2').click());
      const primeraDeLaPagina = textoCompu(contenedor.querySelector('tbody tr'));
      contenedor.querySelector('[data-testid="tabla-movimientos"]').scrollTop = 300;

      act(() => filasTabla()[4].click());
      expect(pagina()).not.toBeNull();
      await act(async () => boton('Volver').click());

      expect(textoCompu(contenedor.querySelector('tbody tr'))).toBe(primeraDeLaPagina);
      expect(paginas().textContent).toContain('51–100 de 120');
      expect(contenedor.querySelector('[data-testid="tabla-movimientos"]').scrollTop).toBe(300);
      expect(api.getMovimientos).toHaveBeenLastCalledWith(EG.id, expect.objectContaining({ desde: expect.any(String) }));
      // Lo guardado sirve una vez: cambiar el orden después vuelve a la página 1.
      act(() => boton('Cab.').click());
      expect(paginas().textContent).toContain('1–50 de 120');
    } finally {
      if (original) Object.defineProperty(Element.prototype, 'scrollTop', original);
      else delete Element.prototype.scrollTop;
    }
  });

  it('lo revertido queda tachado, con "revertida" debajo (sin fila de la reversión)', async () => {
    const revertido = { ...MOVIMIENTOS[3], id: 31, revertido: true, puedeRevertir: false };
    const reversion = { ...MOVIMIENTOS[3], id: 32, modo: 'REVERSION', operacion: { id: 40, tipo: 'REVERSION' } };
    api.getMovimientos.mockResolvedValue({ data: { movimientos: [reversion, revertido], operaciones: {}, resumen: RESUMEN } });
    await montar();
    expect(filasDelCuerpo()).toHaveLength(1);
    const tipo = filasTabla()[0].querySelector('td:nth-child(2)');
    expect(tipo.querySelector('.line-through').textContent).toBe('Muerte');
    expect(tipo.textContent).toBe('Muerterevertida · Vacas');
  });

  it('mientras carga, la tabla vacía con sus columnas; al llegar, la de verdad', async () => {
    let llegar;
    api.getMovimientos.mockReturnValue(new Promise((r) => (llegar = r)));
    await montar();
    const esqueleto = contenedor.querySelector('[data-testid="esqueleto-historial"]');
    expect(esqueleto.getAttribute('role')).toBe('status');
    expect(esqueleto.querySelectorAll('thead th')).toHaveLength(7);
    expect(esqueleto.querySelector('tbody tr').className).toMatch(/h-\[3\.25rem\]/);
    await act(async () => llegar({ data: { movimientos: MOVIMIENTOS, operaciones: OPERACIONES, resumen: RESUMEN } }));
    expect(contenedor.querySelector('[data-testid="esqueleto-historial"]')).toBeNull();
    expect(filasDelCuerpo()).toHaveLength(3);
  });

  it('sin scroll de costado: ancho fijo, la caja mide su lugar, filas del mismo alto', async () => {
    await montar();
    const caja = contenedor.querySelector('[data-testid="tabla-movimientos"]');
    expect(caja.className).toMatch(/overflow-x-hidden/);
    expect(caja.className).toMatch(/@container/);
    const tabla = caja.querySelector('table');
    expect(tabla.className).toMatch(/table-fixed/);
    expect(tabla.className).not.toMatch(/min-w/);
    expect(tabla.querySelector('[colspan]')).toBeNull();
    for (const tr of filasTabla()) expect(tr.className).toMatch(/h-\[3\.25rem\]/);
  });

  it('ordena tocando el título de la columna', async () => {
    await montar();
    act(() => boton('Cab.').click());
    expect(filasDelCuerpo().map((t) => t.slice(0, 5))).toEqual(['14/11', '15/11', '12/11']);
    act(() => boton('Cab.').click());
    expect(filasDelCuerpo()[0]).toMatch(/^12\/11/);
  });

  it('con más de 50 filas aparece el paginador; la última página trae el resto', async () => {
    const muchos = Array.from({ length: 120 }, (_, i) => ({ ...MOVIMIENTOS[3], id: 1000 + i, cabezas: i + 1 }));
    api.getMovimientos.mockResolvedValue({ data: { movimientos: muchos, operaciones: {}, resumen: { movimientos: 120, cabezas: 0, entradas: 0, salidas: 0 } } });
    await montar();
    expect(filasDelCuerpo()).toHaveLength(50);
    const paginas = contenedor.querySelector('nav[aria-label="Páginas"]');
    expect(paginas.textContent).toContain('1–50 de 120');
    act(() => [...paginas.querySelectorAll('button')].find((b) => b.textContent === '3').click());
    expect(filasDelCuerpo()).toHaveLength(20);
  });

});

// Eventos: una vacuna a dos lotes (una carga) y una pesada suelta.
const SIMPLE = { id: 60, tipo: 'SIMPLE' };
const ev = (id, extra) => ({
  id,
  grupoId: 'g1',
  fecha: '2026-11-16',
  creadoEn: '2026-11-16T10:00:00Z',
  tipo: { id: 24, clave: 'VACUNA_AFTOSA', nombre: 'Vacuna aftosa' },
  nivel: 'LOTE',
  cabezas: 80,
  datos: { producto: 'Bivalente' },
  texto: 'Producto: Bivalente',
  nota: null,
  campo: EG,
  potrero: p(1, '10.3'),
  lote: lote(5, 'A'),
  categoria: 'Terneros',
  usuario: 'Capataz',
  cambiaStock: false,
  anulado: false,
  puedeAnular: true,
  operacion: SIMPLE,
  ...extra,
});
const EVENTOS = [
  ev(41, {}),
  ev(42, { potrero: p(2, '2'), lote: lote(6, 'B'), categoria: 'Vacas', cabezas: 40 }),
  ev(43, {
    grupoId: 'g2',
    fecha: '2026-11-13',
    tipo: { id: 15, clave: 'PESADA', nombre: 'Pesada' },
    datos: { pesoPromedioKg: 262 },
    texto: '262 kg (antes 250)',
    cambiaStock: true,
  }),
];

describe('eventos en la lista', () => {
  it('una carga de eventos es una fila, ordenada con los movimientos por fecha', () => {
    const filas = armarFilas(MOVIMIENTOS, EG.id, EVENTOS, OPERACIONES);
    expect(filas.map((f) => [f.clave, f.tipo, f.cabezas, f.fecha])).toEqual([
      ['gg1', 'Vacuna aftosa (2 lotes)', 120, '2026-11-16'],
      ['o8', 'Traslado a La Seda', 100, '2026-11-15'],
      ['o7', 'Cambio de potrero (2 lotes)', 130, '2026-11-14'],
      ['gg2', 'Pesada', 80, '2026-11-13'],
      ['m10', 'Muerte', 3, '2026-11-12'],
    ]);
    expect(filas[0]).toMatchObject({ donde: '10.3, 2', sub: 'Producto: Bivalente · Terneros, Vacas', puedeRevertir: true });
    expect(filas[3]).toMatchObject({ peso: 262, dato: '262 kg (antes 250)' });
  });

  it('una carga entera anulada queda como anulada y ya no se anula', () => {
    const [fila] = armarFilas([], EG.id, [ev(41, { anulado: true, puedeAnular: false })]);
    expect(fila).toMatchObject({ revertido: true, puedeRevertir: false });
  });

  describe('en la tabla', () => {
    let contenedor;
    let root;
    beforeEach(() => {
      estado.user = { esSuperadmin: true, permisos: [] };
      for (const f of Object.values(api)) f.mockReset();
      api.getMovimientos.mockResolvedValue({
        data: { movimientos: [], eventos: EVENTOS, operaciones: {}, resumen: { movimientos: 0, cabezas: 0, entradas: 0, salidas: 0, eventos: 3 } },
      });
      api.getTiposMovimiento.mockResolvedValue({ data: [] });
      api.anularGrupoEventos.mockResolvedValue({ data: {} });
      api.anularEventoRegistro.mockResolvedValue({ data: {} });
      contenedor = document.createElement('div');
      document.body.appendChild(contenedor);
      root = createRoot(contenedor);
    });
    afterEach(() => {
      act(() => root.unmount());
      contenedor.remove();
      vi.restoreAllMocks();
    });
    async function montar(ruta = '/pecuaria/historial?ver=eventos', ver = 'eventos') {
      act(() =>
        root.render(
          <MemoryRouter initialEntries={[ruta]}>
            <ConPanel>
              <MovimientosLista campoId={EG.id} potreros={[]} ver={ver} />
            </ConPanel>
          </MemoryRouter>,
        ),
      );
      await act(async () => {});
    }
    const titulos = () => [...contenedor.querySelectorAll('thead th')].map((th) => th.textContent.replace(/[↕▲▼]/g, '').trim());

    it('cada pestaña pide lo suyo; las dos tienen las mismas columnas (en Eventos, "Evento")', async () => {
      await montar('/pecuaria/historial', 'movimientos');
      expect(api.getMovimientos).toHaveBeenLastCalledWith(EG.id, expect.objectContaining({ ver: 'movimientos' }));
      expect(titulos()).toEqual(['Fecha', 'Movimiento', 'Dónde', 'Cab.', 'Peso', 'Lotes', 'Quién']);
      act(() => root.unmount());
      root = createRoot(contenedor);
      await montar();
      expect(api.getMovimientos).toHaveBeenLastCalledWith(EG.id, expect.objectContaining({ ver: 'eventos' }));
      expect(titulos()).toEqual(['Fecha', 'Evento', 'Dónde', 'Cab.', 'Peso', 'Lotes', 'Quién']);
      expect(contenedor.querySelector('tbody tr').children).toHaveLength(7);
    });

    it('en Movimientos, un recuento con diferencia va como fila y se cuenta en el total', async () => {
      const recuento = ev(50, {
        grupoId: 'g5',
        tipo: { id: 20, clave: 'RECUENTO', nombre: 'Recuento' },
        datos: { anteriores: 100, contadas: 96 },
        texto: 'había 100, se contaron 96 (abigeato)',
        cambiaStock: true,
        cambiaCabezas: true,
      });
      api.getMovimientos.mockResolvedValue({ data: { movimientos: [], eventos: [recuento], operaciones: {}, resumen: { movimientos: 0, cabezas: 0, entradas: 0, salidas: 0, eventos: 1 } } });
      await montar('/pecuaria/historial', 'movimientos');
      expect(textoCompu(contenedor.querySelector('tbody tr'))).toMatch(/Recuento.*había 100, se contaron 96/);
      expect(contenedor.querySelector('[data-testid="total-historial"]').textContent).toMatch(/1 movimiento.*1 recuento con diferencia/);
    });

    it('el filtro Tipo muestra los de la pestaña', async () => {
      const TIPOS = [
        { id: 1, clave: 'SUMAR_LOTE', nombre: 'Sumar a otro lote', efecto: 'MUEVE' },
        { id: 2, clave: 'MUERTE', nombre: 'Muerte', efecto: 'SALE' },
        { id: 3, clave: 'PESADA', nombre: 'Pesada', efecto: 'REGISTRO' },
        { id: 4, clave: 'RECUENTO', nombre: 'Recuento', efecto: 'REGISTRO' },
      ];
      expect(tiposDe(TIPOS, 'movimientos').map((t) => t.clave)).toEqual(['SUMAR_LOTE', 'MUERTE', 'RECUENTO']);
      expect(tiposDe(TIPOS, 'eventos').map((t) => t.clave)).toEqual(['PESADA', 'RECUENTO']);
      api.getTiposMovimiento.mockResolvedValue({ data: TIPOS });
      await montar();
      const opciones = [...document.querySelectorAll('select')].at(-1).querySelectorAll('option');
      expect([...opciones].map((o) => o.textContent)).toEqual(['Todos', 'Pesada', 'Recuento']);
    });

    it('con ?ver=eventos: las cargas como filas (el dato debajo del nombre) y el total; sin anular en la fila', async () => {
      await montar();
      const filas = [...contenedor.querySelectorAll('tbody tr')].map(textoCompu);
      expect(filas).toHaveLength(2);
      expect(filas[0]).toMatch(/Vacuna aftosa \(2 lotes\).*Producto: Bivalente/);
      expect(contenedor.querySelector('[data-testid="total-historial"]').textContent).toMatch(/3 eventos \(uno por lote\)/);
      expect(contenedor.querySelector('tbody button[aria-label="Anular"]')).toBeNull();
    });
  });
});
