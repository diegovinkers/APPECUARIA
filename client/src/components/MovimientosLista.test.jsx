// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { ConPanel, textoCompu } from '../test-utils.jsx';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const estado = vi.hoisted(() => ({ user: null, datos: null }));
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

const EG = { id: 1, sigla: 'EG', nombre: 'La Gateada' };
const LS = { id: 2, sigla: 'ELS', nombre: 'La Seda' };
const p = (id, nombre, campoId = 1) => ({ id, nombre, campoId, campo: { sigla: campoId === 1 ? 'EG' : 'ELS' } });
const lote = (id, nombre) => ({ id, nombre });
const base = {
  causa: null,
  guia: null,
  campo: EG,
  campoOtro: null,
  loteMadres: null,
  nota: null,
  usuario: 'Encargado',
  revertido: false,
  puedeRevertir: true,
  evento: null,
  pesoPromedioKg: null,
  tipo: { nombre: 'Sumar a otro lote' },
};

// Un movimiento suelto (12/11), un múltiple de 2 pasos (14/11) y uno entre
// campos de La Gateada a La Seda (15/11). Llegan del más nuevo al más viejo.
const MULTIPLE = { id: 7, tipo: 'MULTIPLE', nota: 'Liberar el 2', pasos: 2, revertido: false, puedeRevertir: true };
const ENTRE = { id: 8, tipo: 'ENTRE_CAMPOS', nota: null, pasos: 1, revertido: false, puedeRevertir: true };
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
    campoOtro: LS,
    guia: 'G-1',
    evento: ENTRE,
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
    evento: MULTIPLE,
    puedeRevertir: false,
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
    evento: MULTIPLE,
    puedeRevertir: false,
  },
  {
    ...base,
    id: 10,
    fecha: '2026-11-12',
    modo: 'SALIDA',
    cabezas: 3,
    tipo: { nombre: 'Muerte' },
    categoriaOrigen: 'Vacas',
    categoriaDestino: null,
    potreroOrigen: p(2, '2'),
    loteOrigen: lote(6, 'B'),
    potreroDestino: null,
    loteDestino: null,
    pesoPromedioKg: 450,
  },
];

describe('armarFilas', () => {
  it('un evento es una fila con sus pasos; lo suelto, una fila cada uno', () => {
    const filas = armarFilas(MOVIMIENTOS, EG.id);
    expect(filas.map((f) => [f.clave, f.tipo, f.cabezas])).toEqual([
      ['e8', 'Entre campos', 100],
      ['e7', 'Múltiple · 2 pasos', 130],
      ['m10', 'Muerte', 3],
    ]);
    const multiple = filas[1];
    expect(multiple.pasos.map((m) => m.id)).toEqual([20, 21]);
    expect(multiple.origen).toBe('10.3 · A, 2 · B');
    expect(multiple.nota).toBe('Liberar el 2');
    expect(filas[2]).toMatchObject({ signo: '−', origen: '2 · B', destino: '—', peso: 450 });
  });

  it('entre campos: "→ La Seda" en el origen y "← La Gateada" en el destino', () => {
    const [enOrigen] = armarFilas(MOVIMIENTOS, EG.id);
    expect(enOrigen.origen).toBe('10.3 · A');
    expect(enOrigen.destino).toBe('→ La Seda · Feedlot · A');
    const [enDestino] = armarFilas(MOVIMIENTOS, LS.id);
    expect(enDestino.origen).toBe('← La Gateada · 10.3 · A');
    expect(enDestino.destino).toBe('Feedlot · A');
  });

  it('con "Todas las estancias" (sin campoId), cada potrero con la sigla de su estancia', () => {
    const [entre, multiple, suelto] = armarFilas(MOVIMIENTOS, null);
    expect([entre.origen, entre.destino]).toEqual(['EG 10.3 · A', 'ELS Feedlot · A']);
    expect([multiple.origenCorto, multiple.destinoCorto]).toEqual(['EG 10.3, EG 2', 'EG 2, EG 3']);
    expect(suelto.origen).toBe('EG 2 · B');
  });

  it('para la segunda línea del celular, solo los potreros (sin repetir la categoría del lote)', () => {
    const [entre, multiple, suelto] = armarFilas(MOVIMIENTOS, EG.id);
    expect([multiple.origenCorto, multiple.destinoCorto]).toEqual(['10.3, 2', '2, 3']);
    expect([entre.origenCorto, entre.destinoCorto]).toEqual(['10.3', '→ La Seda · Feedlot']);
    expect([suelto.origenCorto, suelto.destinoCorto]).toEqual(['2', '—']);
  });
});

describe('un traslado entre campos por las dos Mangas (operaciones, fase 4)', () => {
  // 10.3 → Manga EG → Manga ELS → 4: tres pasos de una operación ENTRE_CAMPOS.
  const OP = { id: 50, tipo: 'ENTRE_CAMPOS', titulo: 'Entre campos · EG → ELS', estado: 'CERRADA', porManga: true };
  const ENTRE3 = { id: 50, tipo: 'ENTRE_CAMPOS', nota: null, pasos: 3, revertido: false, puedeRevertir: true };
  const manga = (id, campoId) => ({ ...p(id, 'Manga', campoId), tipo: 'MANGA' });
  const paso = (id, origen, destino, extra = {}) => ({
    ...base,
    id,
    fecha: '2026-11-20',
    modo: 'ENTERO',
    cabezas: 40,
    categoriaOrigen: 'Novillos',
    categoriaDestino: 'Novillos',
    potreroOrigen: origen,
    loteOrigen: lote(5, 'A'),
    potreroDestino: destino,
    loteDestino: lote(5, 'A'),
    evento: ENTRE3,
    operacion: OP,
    puedeRevertir: false,
    ...extra,
  });
  const MOVS = [
    paso(63, manga(98, 2), p(4, '4', 2)),
    paso(62, manga(99, 1), manga(98, 2), { tipo: { clave: 'ENTRE_CAMPOS', nombre: 'Movimiento entre campos' }, campoOtro: LS, guia: 'G-9' }),
    paso(61, p(1, '10.3'), manga(99, 1)),
  ];

  it('una sola fila: de donde salieron a donde llegaron, con las cabezas del viaje (no la suma)', () => {
    const [fila] = armarFilas(MOVS, null);
    expect(fila).toMatchObject({ clave: 'e50', tipo: 'Entre campos', cabezas: 40, guia: 'G-9' });
    expect([fila.origenCorto, fila.destinoCorto]).toEqual(['EG 10.3', 'ELS 4']);
    expect(fila.pasos.map((m) => m.id)).toEqual([61, 62, 63]);
  });

  it('el detalle dice de qué operación es (con el link)', () => {
    const [fila] = armarFilas(MOVS, null);
    expect(operacionDeFila(fila)).toEqual(OP);
    // Un movimiento derecho (operación SIMPLE) no lo dice.
    const [suelto] = armarFilas([{ ...MOVIMIENTOS[3], operacion: { id: 3, tipo: 'SIMPLE' } }], EG.id);
    expect(operacionDeFila(suelto)).toBeNull();
  });
});

describe('ordenarFilas', () => {
  const filas = armarFilas(MOVIMIENTOS, EG.id);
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
    api.getMovimientos.mockResolvedValue({ data: { movimientos: MOVIMIENTOS, resumen: { movimientos: 4, cabezas: 230, entradas: 0, salidas: 3 } } });
    api.getTiposMovimiento.mockResolvedValue({ data: [] });
    api.revertirEvento.mockResolvedValue({ data: {} });
    contenedor = document.createElement('div');
    document.body.appendChild(contenedor);
    root = createRoot(contenedor);
  });
  afterEach(() => {
    act(() => root.unmount());
    contenedor.remove();
  });

  async function montar({ todas = false, potreros = [] } = {}) {
    act(() =>
      root.render(
        <MemoryRouter>
          <ConPanel>
            <MovimientosLista campoId={todas ? null : EG.id} potreros={potreros} todas={todas} />
          </ConPanel>
        </MemoryRouter>,
      ),
    );
    await act(async () => {});
  }
  const filasDelCuerpo = () => [...contenedor.querySelectorAll('tbody tr')].map(textoCompu);
  const boton = (texto) => [...contenedor.querySelectorAll('button')].find((b) => b.textContent.includes(texto) || b.getAttribute('aria-label') === texto);

  it('una fila por movimiento, con los totales de lo filtrado abajo', async () => {
    await montar();
    expect(filasDelCuerpo()).toHaveLength(3);
    expect(contenedor.querySelector('[data-testid="total-historial"]').textContent).toMatch(/4 movimientos · 230 cabezas movidas · \+0 entraron · −3 salieron/);
    // Ya no están Mover / Entrada / Salida arriba: todo se registra desde el "+".
    expect(boton('Mover')).toBeUndefined();
  });

  it('con "Todas las estancias" pide los de todas y el filtro de potrero lleva la sigla', async () => {
    api.getMovimientosTodas.mockResolvedValue({ data: { movimientos: MOVIMIENTOS, resumen: { movimientos: 4, cabezas: 230, entradas: 0, salidas: 3 } } });
    const potreros = [
      { id: 1, nombre: '10.3', campo: { sigla: 'EG' } },
      { id: 9, nombre: 'Feedlot', campo: { sigla: 'ELS' } },
    ];
    await montar({ todas: true, potreros });
    expect(api.getMovimientosTodas).toHaveBeenCalled();
    expect(api.getMovimientos).not.toHaveBeenCalled();
    expect(filasDelCuerpo()[0]).toMatch(/EG 10\.3 · A.*ELS Feedlot · A/);
    const opciones = [...document.querySelectorAll('option')].map((o) => o.textContent);
    expect(opciones).toEqual(expect.arrayContaining(['EG 10.3', 'ELS Feedlot']));
  });

  it('tocar una fila abre el detalle: el múltiple, con sus pasos (25/11)', async () => {
    await montar();
    const detalle = () => document.querySelector('[data-testid="detalle-historial"]');
    expect(detalle()).toBeNull();
    act(() => contenedor.querySelectorAll('[data-testid="fila-historial"]')[1].click());
    expect(detalle().querySelector('h2').textContent).toBe('Múltiple · 2 pasos');
    const pasos = [...detalle().querySelectorAll('[data-testid="paso"]')].map((li) => li.textContent);
    expect(pasos[0]).toMatch(/Lote nuevo · Terneros.*10\.3 · A → 2 · Pesados50/);
    expect(pasos[1]).toMatch(/Lote entero · Vacas.*2 · B → 3 · B80/);
    expect(detalle().textContent).toMatch(/Nota.*Liberar el 2/);
    // Se cierra con la ✕.
    act(() => [...detalle().querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === 'Cerrar').click());
    expect(detalle()).toBeNull();
  });

  it('el detalle de un movimiento suelto: de dónde a dónde, peso, quién; la palabra Revertir solo ahí (25/11)', async () => {
    await montar();
    act(() => contenedor.querySelectorAll('[data-testid="fila-historial"]')[2].click());
    const detalle = document.querySelector('[data-testid="detalle-historial"]');
    expect(detalle.textContent).toMatch(/Muerte/);
    expect(detalle.textContent).toMatch(/−3/);
    expect(detalle.textContent).toMatch(/De2 · B/);
    expect(detalle.textContent).toMatch(/Peso450 kg promedio/);
    expect(detalle.textContent).toMatch(/Lo cargóEncargado/);
    expect([...detalle.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Revertir')).toBe(true);
    // En la tabla, solo el ícono (sin la palabra).
    expect([...contenedor.querySelectorAll('tbody button')].some((b) => b.textContent.trim() === 'Revertir')).toBe(false);
  });

  it('las columnas: en el celular Fecha, Movimiento (con la categoría debajo), Dónde y Cab. (25/11)', async () => {
    await montar();
    const enCelular = [...contenedor.querySelectorAll('thead th')].filter((th) => !/(^|\s)hidden(\s|$)/.test(th.className)).map((th) => th.textContent.replace(/[↕▲▼]/g, '').trim());
    expect(enCelular).toEqual(['Fecha', 'Movimiento', 'Dónde', 'Cab.', 'Revertir']);
    const muerte = contenedor.querySelectorAll('[data-testid="fila-historial"]')[2];
    expect(muerte.querySelector('td:nth-child(2)').textContent).toBe('MuerteVacas');
    expect(muerte.querySelector('td:nth-child(4)').textContent).toBe('2 →');
    expect(contenedor.querySelectorAll('[data-testid="fila-historial"]')[1].querySelector('td:nth-child(4)').textContent).toBe('10.3 → 2, 2 → 3');
  });

  it('mientras carga, la tabla vacía con sus columnas (esqueleto, 27/11); al llegar, la de verdad', async () => {
    let llegar;
    api.getMovimientos.mockReturnValue(new Promise((r) => (llegar = r)));
    await montar();
    const esqueleto = contenedor.querySelector('[data-testid="esqueleto-historial"]');
    expect(esqueleto.getAttribute('role')).toBe('status');
    expect(esqueleto.textContent).toBe('Cargando…');
    // Las mismas columnas que la tabla (con la de revertir), con su ancho y en dónde se ven.
    const ths = [...esqueleto.querySelectorAll('thead th')].map((th) => th.className);
    expect(ths).toHaveLength(10);
    expect(ths[0]).toMatch(/w-14 md:w-\[6\.5rem\]/);
    expect(ths[3]).toMatch(/md:hidden/);
    expect(esqueleto.querySelector('tbody tr').className).toMatch(/h-\[3\.25rem\] md:h-\[2\.375rem\]/);
    await act(async () => llegar({ data: { movimientos: MOVIMIENTOS, resumen: { movimientos: 4, cabezas: 230, entradas: 0, salidas: 3 } } }));
    expect(contenedor.querySelector('[data-testid="esqueleto-historial"]')).toBeNull();
    expect(filasDelCuerpo()).toHaveLength(3);
  });

  it('sin scroll de costado: ancho fijo, una fila del mismo alto y lo largo cortado con "…" (27/11)', async () => {
    const revertido = { ...MOVIMIENTOS[3], id: 31, revertido: true, puedeRevertir: false };
    api.getMovimientos.mockResolvedValue({ data: { movimientos: [revertido], resumen: { movimientos: 1, cabezas: 3, entradas: 0, salidas: 3 } } });
    await montar();
    const caja = contenedor.querySelector('[data-testid="tabla-movimientos"]');
    expect(caja.className).toMatch(/overflow-x-hidden/);
    const tabla = caja.querySelector('table');
    expect(tabla.className).toMatch(/table-fixed/);
    expect(tabla.className).not.toMatch(/min-w/);
    // Sin colSpan: el total va fuera de la tabla (si no, arma columnas vacías a la derecha).
    expect(tabla.querySelector('[colspan]')).toBeNull();
    expect(caja.querySelector('[data-testid="total-historial"]')).not.toBeNull();
    // El Usuario, solo en una pantalla muy ancha.
    const usuario = [...tabla.querySelectorAll('thead th')].find((th) => th.textContent.includes('Usuario'));
    expect(usuario.className).toMatch(/hidden 2xl:table-cell/);
    const fila = tabla.querySelector('[data-testid="fila-historial"]');
    expect(fila.className).toMatch(/h-\[3\.25rem\] md:h-\[2\.375rem\]/);
    // Revertido: en el celular, en la segunda línea; en la compu, la marca al lado.
    const tipo = fila.querySelector('td:nth-child(2)');
    expect(tipo.querySelector('.md\\:hidden').textContent).toBe('revertido · Vacas');
    expect(textoCompu(tipo)).toBe('Muerterevertido');
    expect(tipo.getAttribute('title')).toBe('Muerte · revertido');
  });

  it('ordena tocando el título de la columna', async () => {
    await montar();
    act(() => boton('Cab.').click());
    expect(filasDelCuerpo().map((t) => t.match(/^.\s?(\d\d\/\d\d\/\d{4})|^(\d\d\/\d\d\/\d{4})/)?.slice(1).find(Boolean))).toEqual(['14/11/2026', '15/11/2026', '12/11/2026']);
    act(() => boton('Cab.').click());
    expect(filasDelCuerpo()[0]).toMatch(/12\/11\/2026/);
  });

  it('el ícono de revertir en la fila del evento revierte el evento entero (sin abrir el detalle)', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    await montar();
    const [revertir] = [...contenedor.querySelectorAll('tbody button[aria-label="Revertir"]')];
    expect(revertir.textContent).toBe('');
    await act(async () => revertir.click());
    expect(document.querySelector('[data-testid="detalle-historial"]')).toBeNull();
    expect(api.revertirEvento).toHaveBeenCalledWith(8);
    expect(api.revertirMovimiento).not.toHaveBeenCalled();
    window.confirm.mockRestore();
  });

  it('con más de 50 filas aparece el paginador; la página 2 trae el resto', async () => {
    const muchos = Array.from({ length: 120 }, (_, i) => ({ ...MOVIMIENTOS[3], id: 1000 + i, cabezas: i + 1 }));
    api.getMovimientos.mockResolvedValue({ data: { movimientos: muchos, resumen: { movimientos: 120, cabezas: 0, entradas: 0, salidas: 0 } } });
    await montar();
    expect(filasDelCuerpo()).toHaveLength(50);
    const paginas = contenedor.querySelector('nav[aria-label="Páginas"]');
    expect(paginas.textContent).toContain('1–50 de 120');
    act(() => [...paginas.querySelectorAll('button')].find((b) => b.textContent === '3').click());
    expect(filasDelCuerpo()).toHaveLength(20);
    expect(paginas.textContent).toContain('101–120 de 120');
  });

  it('sin permiso de revertir no hay columna de acciones', async () => {
    estado.user = { esSuperadmin: false, permisos: ['pecuaria:VER'] };
    await montar();
    expect(contenedor.querySelector('button[aria-label="Revertir"]')).toBeNull();
    expect(contenedor.querySelector('thead').textContent).not.toMatch(/Revertir/);
  });
});

// Eventos (20/11): una vacuna a dos lotes (una carga) y una pesada suelta.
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

describe('eventos en la lista (20/11)', () => {
  it('una carga de eventos es una fila (que se despliega con sus lotes), ordenada con los movimientos por fecha', () => {
    const filas = armarFilas(MOVIMIENTOS, EG.id, EVENTOS);
    expect(filas.map((f) => [f.clave, f.tipo, f.cabezas, f.fecha])).toEqual([
      ['gg1', 'Vacuna aftosa · 2 lotes', 120, '2026-11-16'],
      ['e8', 'Entre campos', 100, '2026-11-15'],
      ['e7', 'Múltiple · 2 pasos', 130, '2026-11-14'],
      ['gg2', 'Pesada', 80, '2026-11-13'],
      ['m10', 'Muerte', 3, '2026-11-12'],
    ]);
    const vacuna = filas.find((f) => f.clave === 'gg1');
    expect(vacuna).toMatchObject({ origen: '10.3 · A, 2 · B', destino: '—', categoria: 'Terneros, Vacas', detalle: 'Producto: Bivalente', puedeRevertir: true });
    expect(filas.find((f) => f.clave === 'gg2')).toMatchObject({ peso: 262, detalle: '262 kg (antes 250)' });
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
        data: { movimientos: [], eventos: EVENTOS, resumen: { movimientos: 0, cabezas: 0, entradas: 0, salidas: 0, eventos: 3 } },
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
    const titulos = () => [...contenedor.querySelectorAll('thead th')].map((th) => th.textContent.replace(/[↕▲▼]/g, '').trim()).filter(Boolean);

    it('cada pestaña pide lo suyo y tiene sus columnas (Eventos: sin Peso ni Destino; Origen es "Dónde")', async () => {
      await montar('/pecuaria/historial', 'movimientos');
      expect(api.getMovimientos).toHaveBeenLastCalledWith(EG.id, expect.objectContaining({ ver: 'movimientos' }));
      expect(titulos()).toEqual(['Fecha', 'Movimiento', 'Categoría', 'Dónde', 'Origen', 'Destino', 'Cab.', 'Peso', 'Usuario', 'Revertir']);
      act(() => root.unmount());
      root = createRoot(contenedor);
      await montar();
      expect(api.getMovimientos).toHaveBeenLastCalledWith(EG.id, expect.objectContaining({ ver: 'eventos' }));
      expect(titulos()).toEqual(['Fecha', 'Evento', 'Categoría', 'Dónde', 'Cab.', 'Usuario', 'Anular']);
      // Cada fila tiene tantas celdas como títulos (con la de Anular).
      expect(contenedor.querySelector('tbody tr').children).toHaveLength(7);
    });

    it('en Movimientos, un recuento con diferencia va con la marca "evento" y se cuenta en el total', async () => {
      const recuento = ev(50, {
        grupoId: 'g5',
        tipo: { id: 20, clave: 'RECUENTO', nombre: 'Recuento' },
        datos: { anteriores: 100, contadas: 96 },
        texto: 'había 100, se contaron 96 (abigeato)',
        cambiaStock: true,
        cambiaCabezas: true,
      });
      api.getMovimientos.mockResolvedValue({ data: { movimientos: [], eventos: [recuento], resumen: { movimientos: 0, cabezas: 0, entradas: 0, salidas: 0, eventos: 1 } } });
      await montar('/pecuaria/historial', 'movimientos');
      expect(textoCompu(contenedor.querySelector('tbody tr'))).toMatch(/evento.*Recuento.*había 100, se contaron 96/);
      expect(contenedor.querySelector('[data-testid="total-historial"]').textContent).toMatch(/0 movimientos.*1 recuento con diferencia/);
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
      const opciones = [...contenedor.querySelectorAll('select')].at(-1).querySelectorAll('option');
      expect([...opciones].map((o) => o.textContent)).toEqual(['Todos', 'Pesada', 'Recuento']);
    });

    it('con ?ver=eventos: las cargas como filas (el dato debajo del nombre), el total, y el detalle con sus lotes', async () => {
      await montar();
      const filas = [...contenedor.querySelectorAll('tbody tr')].map(textoCompu);
      expect(filas).toHaveLength(2);
      expect(filas[0]).toMatch(/Vacuna aftosa · 2 lotes.*Producto: Bivalente/);
      // En la pestaña Eventos todas lo son: sin la marca "evento" (27/11).
      expect(filas[0]).not.toMatch(/evento/i);
      expect(contenedor.querySelector('[data-testid="total-historial"]').textContent).toMatch(/3 eventos \(uno por lote\)/);
      expect(contenedor.querySelector('[data-testid="total-historial"]').textContent).not.toMatch(/movimientos/);
      act(() => contenedor.querySelector('[data-testid="fila-historial"]').click());
      const lotes = [...document.querySelectorAll('[data-testid="lote-evento"]')].map((li) => li.textContent);
      expect(lotes).toHaveLength(2);
      expect(lotes[0]).toMatch(/10\.3 · A.*Terneros · Producto: Bivalente80/);
    });

    it('el ícono de la fila anula la carga entera; en el detalle, un lote solo', async () => {
      vi.spyOn(window, 'confirm').mockReturnValue(true);
      await montar();
      await act(async () => contenedor.querySelector('tbody button[aria-label="Anular"]').click());
      expect(api.anularGrupoEventos).toHaveBeenCalledWith('g1');
      act(() => contenedor.querySelector('[data-testid="fila-historial"]').click());
      await act(async () => document.querySelector('button[aria-label="Anular solo A"]').click());
      expect(api.anularEventoRegistro).toHaveBeenCalledWith(41);
      // Anulado, el detalle se cierra.
      expect(document.querySelector('[data-testid="detalle-historial"]')).toBeNull();
    });
  });
});
