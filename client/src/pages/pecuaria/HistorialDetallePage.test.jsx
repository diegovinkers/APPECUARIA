// @vitest-environment jsdom
// El detalle de una fila de Historial (fase 4 de las mejoras de diseño,
// 02/12/2026): una página, con revertir, anular y corregir pidiendo el motivo.
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const permisos = vi.hoisted(() => ({ lista: ['pecuaria:VER', 'pecuaria:ANULAR', 'pecuaria-procesos:VER'] }));
vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ user: { esSuperadmin: false, permisos: permisos.lista } }) }));
vi.mock('../../context/EstanciaContext', () => ({ useEstancia: () => ({ campoId: 1, todas: false }) }));
const api = vi.hoisted(() => ({
  getHistorialOperacion: vi.fn(),
  getHistorialCarga: vi.fn(),
  revertirEvento: vi.fn(),
  anularGrupoEventos: vi.fn(),
  anularEventoRegistro: vi.fn(),
  corregirRegistro: vi.fn(),
  corregirPesoMovimiento: vi.fn(),
}));
vi.mock('../../api/pecuaria', () => api);

const { default: HistorialDetallePage } = await import('./HistorialDetallePage.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const EJ = { id: 1, sigla: 'EJ', nombre: 'Estancia Ejemplo' };
const pot = (id, nombre, tipo = 'COMUN') => ({ id, nombre, campoId: 1, tipo, campo: EJ });
const L = (id, nombre, extra = {}) => ({ id, nombre, campoId: 1, sigla: 'EJ', estancia: EJ.nombre, manga: false, ...extra });
const MANGA = L(90, 'Manga', { manga: true });
const lote = (id, nombre) => ({ id, nombre });

// Un movimiento suelto (es una operación SIMPLE): 120 Terneros de 8.1 a 12.
const MOV = {
  id: 10,
  fecha: '2026-11-20',
  creadoEn: '2026-11-20T10:00:00Z',
  modo: 'ENTERO',
  cabezas: 120,
  categoriaOrigen: 'Terneros',
  categoriaDestino: 'Terneros',
  potreroOrigen: pot(81, '8.1'),
  loteOrigen: lote(5, '26-05'),
  potreroDestino: pot(12, '12'),
  loteDestino: lote(5, '26-05'),
  pesoPromedioKg: 200,
  causa: null,
  guia: null,
  nota: null,
  campo: EJ,
  campoOtro: null,
  usuario: 'Encargado',
  revertido: false,
  puedeRevertir: true,
  tipo: { clave: 'LOTE_ENTERO', nombre: 'Lote entero' },
  operacion: { id: 3, tipo: 'SIMPLE' },
};
const DETALLE_MOV = { operacionId: 3, tipoOperacion: 'SIMPLE', movimientos: [MOV], eventos: [], operaciones: {}, reversion: null, correcciones: {} };

// Una operación por la Manga: a la Manga, vacuna, vuelta.
const OP = { id: 45, tipo: 'MANGA', titulo: 'Vacunación', estado: 'CERRADA', porManga: true };
const paso = (clase, id, n, nombre, desde, hasta) => ({ clase, id, paso: n, nombre, desde, hasta, cabezas: 120, categoria: 'Terneros', lote: lote(5, '26-05'), revertido: false });
const DETALLE_OP = {
  operacionId: 45,
  tipoOperacion: 'MANGA',
  movimientos: [{ ...MOV, id: 20, operacion: OP }],
  eventos: [],
  operaciones: {
    45: {
      ...OP,
      proceso: null,
      etapa: null,
      eventos: ['Vacuna aftosa'],
      movimientos: [],
      cantidadLotes: 1,
      recorrido: { origenes: [L(81, '8.1')], manga: MANGA, destinos: [L(81, '8.1')] },
      estancias: ['EJ'],
      lotes: ['26-05'],
      categorias: ['Terneros'],
      cabezas: 120,
      revertida: false,
      puedeRevertir: true,
      pasos: [paso('movimiento', 20, 1, 'A la Manga', L(81, '8.1'), MANGA), paso('evento', 30, 2, 'Vacuna aftosa', MANGA, null), paso('movimiento', 21, 3, 'Vuelta', MANGA, L(81, '8.1'))],
    },
  },
  reversion: null,
  correcciones: {},
};

// Una carga de eventos: una vacuna a dos lotes.
const ev = (id, extra = {}) => ({
  id,
  grupoId: 'g1',
  fecha: '2026-11-16',
  creadoEn: '2026-11-16T10:00:00Z',
  tipo: { id: 24, clave: 'VACUNA_AFTOSA', nombre: 'Vacuna aftosa' },
  nivel: 'LOTE',
  cabezas: 80,
  datos: {},
  texto: 'Producto: Bivalente',
  nota: null,
  campo: EJ,
  potrero: pot(81, '8.1'),
  lote: lote(5, '26-05'),
  categoria: 'Terneros',
  usuario: 'Capataz',
  cambiaStock: false,
  anulado: false,
  puedeAnular: true,
  operacion: { id: 60, tipo: 'SIMPLE' },
  ...extra,
});
const DETALLE_CARGA = { operacionId: 60, tipoOperacion: 'SIMPLE', movimientos: [], eventos: [ev(41), ev(42, { potrero: pot(12, '12'), lote: lote(6, '26-06'), cabezas: 40 })], operaciones: {}, reversion: null, correcciones: {} };
const PESADA = ev(43, { grupoId: 'g2', tipo: { id: 15, clave: 'PESADA', nombre: 'Pesada' }, datos: { pesoPromedioKg: 250 }, texto: '250 kg (antes 180)', cambiaStock: true, operacion: { id: 61, tipo: 'SIMPLE' } });

let contenedor;
let root;
function Donde() {
  const { pathname } = useLocation();
  return <p data-testid="donde">{pathname}</p>;
}
// Una página de antes, para ver que "Volver" vuelve atrás.
function Antes() {
  const navigate = useNavigate();
  return (
    <button type="button" onClick={() => navigate('/pecuaria/historial/operacion/45', { state: { desdeHistorial: true } })}>
      Abrir
    </button>
  );
}
async function montar(ruta = '/pecuaria/historial/operacion/45') {
  act(() =>
    root.render(
      <MemoryRouter initialEntries={[ruta]}>
        <Routes>
          <Route path="/pecuaria/historial/operacion/:id" element={<HistorialDetallePage />} />
          <Route path="/pecuaria/historial/carga/:grupoId" element={<HistorialDetallePage />} />
          <Route path="/antes" element={<Antes />} />
          <Route path="*" element={<Donde />} />
        </Routes>
      </MemoryRouter>,
    ),
  );
  await act(async () => {});
  await act(async () => {});
}
const boton = (t) => [...contenedor.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(t) || b.getAttribute('aria-label') === t);
const click = (el) => act(async () => el.click());
const ventana = () => contenedor.querySelector('[data-testid="confirmar-con-motivo"]');
const enVentana = (t) => [...ventana().querySelectorAll('button')].find((b) => b.textContent === t);
const escribir = (el, valor) =>
  act(async () => {
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, valor);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
const motivo = (t) => escribir(ventana().querySelector('textarea'), t);

beforeEach(() => {
  permisos.lista = ['pecuaria:VER', 'pecuaria:ANULAR', 'pecuaria-procesos:VER'];
  for (const f of Object.values(api)) f.mockReset();
  api.getHistorialOperacion.mockResolvedValue({ data: DETALLE_OP });
  for (const f of ['revertirEvento', 'anularGrupoEventos', 'anularEventoRegistro', 'corregirRegistro', 'corregirPesoMovimiento']) api[f].mockResolvedValue({ data: {} });
  contenedor = document.createElement('div');
  document.body.appendChild(contenedor);
  root = createRoot(contenedor);
});
afterEach(() => {
  act(() => root.unmount());
  contenedor.remove();
  vi.restoreAllMocks();
});

describe('la página de detalle', () => {
  it('una operación: el nombre, las cabezas, los pasos y el enlace a la operación', async () => {
    await montar();
    expect(api.getHistorialOperacion).toHaveBeenCalledWith('45');
    const detalle = contenedor.querySelector('[data-testid="detalle-historial"]');
    expect(detalle.querySelector('h1').textContent).toBe('Vacuna aftosa');
    expect(detalle.textContent).toContain('120');
    const pasos = [...contenedor.querySelectorAll('[data-testid="paso"]')].map((li) => li.textContent);
    expect(pasos).toHaveLength(3);
    expect(pasos[0]).toMatch(/A la Manga · Terneros.*8\.1 · 26-05 → Manga/);
    expect(contenedor.querySelector('[data-testid="link-operacion"]').getAttribute('href')).toBe('/pecuaria/operaciones/45');
  });

  it('regla a: se revierte la operación entera; la ventana dice qué se deshace y pide el motivo (no el cartel del navegador)', async () => {
    const confirmar = vi.spyOn(window, 'confirm');
    await montar();
    await click(boton('Revertir toda la operación'));
    expect(ventana().getAttribute('aria-label')).toBe('¿Revertir toda la operación?');
    const lineas = [...ventana().querySelectorAll('[data-testid="que-se-hace"] li')].map((li) => li.textContent.replace('•', ''));
    expect(lineas).toEqual(['Vuelven de 8.1 a la Manga: 120 Terneros', 'Se anula Vacuna aftosa del lote 26-05', 'Vuelven de la Manga a 8.1: 120 Terneros']);
    expect(enVentana('Revertir').disabled).toBe(true);
    await motivo('ab');
    expect(enVentana('Revertir').disabled).toBe(true);
    await motivo('  Se cargó en el potrero equivocado  ');
    await click(enVentana('Revertir'));
    expect(api.revertirEvento).toHaveBeenCalledWith(45, 'Se cargó en el potrero equivocado');
    expect(ventana()).toBeNull();
    expect(contenedor.textContent).toContain('Revertido.');
    expect(api.getHistorialOperacion).toHaveBeenCalledTimes(2);
    expect(confirmar).not.toHaveBeenCalled();
  });

  it('regla b: si hubo otra después, la ventana dice cuál va primero y lleva a ella', async () => {
    api.revertirEvento.mockRejectedValue({
      response: { data: { errors: ['Primero hay que revertir la operación #50 del 29/11/2026 (Pesada), que cambió estos animales después.'], code: 'HAY_UNA_POSTERIOR', primero: { id: 50, tipo: 'MANGA', titulo: 'Pesada', fecha: '2026-11-29' } } },
    });
    await montar();
    await click(boton('Revertir toda la operación'));
    await motivo('Prueba');
    await click(enVentana('Revertir'));
    expect(ventana().textContent).toContain('Primero hay que revertir la operación #50');
    expect(ventana().querySelector('[data-testid="va-primero"] a').getAttribute('href')).toBe('/pecuaria/historial/operacion/50');
    // La ventana sigue abierta (no se revirtió nada).
    expect(contenedor.textContent).not.toContain('Revertido.');
  });

  it('regla c: lo revertido queda tachado, con quién, cuándo y por qué; ya no se ofrece revertir', async () => {
    api.getHistorialOperacion.mockResolvedValue({
      data: {
        ...DETALLE_MOV,
        movimientos: [{ ...MOV, revertido: true, puedeRevertir: false }],
        reversion: { fecha: '2026-11-21', creadoEn: '2026-11-21T09:30:00Z', motivo: 'Era otro lote', usuario: 'Jefe' },
      },
    });
    await montar('/pecuaria/historial/operacion/3');
    expect(contenedor.querySelector('h1').className).toMatch(/line-through/);
    const caja = contenedor.querySelector('[data-testid="revertida"]');
    expect(caja.textContent).toMatch(/Revertida/);
    expect(caja.textContent).toMatch(/Jefe/);
    expect(caja.textContent).toMatch(/“Era otro lote”/);
    expect(boton('Revertir')).toBeUndefined();
  });

  it('una carga de eventos: se anula entera (por su grupo) o un lote solo, siempre con el motivo', async () => {
    api.getHistorialOperacion.mockResolvedValue({ data: DETALLE_CARGA });
    await montar('/pecuaria/historial/operacion/60');
    expect(contenedor.querySelectorAll('[data-testid="lote-evento"]')).toHaveLength(2);
    await click(boton('Anular solo 26-05'));
    expect(ventana().textContent).toContain('Se anula Vacuna aftosa del lote 26-05 en 8.1');
    await motivo('No se vacunó ese');
    await click(enVentana('Anular'));
    expect(api.anularEventoRegistro).toHaveBeenCalledWith(41, 'No se vacunó ese');

    await click(boton('Anular (los 2 lotes)'));
    await motivo('Se cargó dos veces');
    await click(enVentana('Anular'));
    expect(api.anularGrupoEventos).toHaveBeenCalledWith('g1', 'Se cargó dos veces');
    expect(api.revertirEvento).not.toHaveBeenCalled();
  });

  it('una carga anulada dice quién, cuándo y por qué', async () => {
    const anulado = { anulado: true, puedeAnular: false, anuladoPor: 'Jefe', anuladoEn: '2026-11-17T08:00:00Z', motivoAnulacion: 'Se cargó dos veces' };
    api.getHistorialCarga.mockResolvedValue({ data: { ...DETALLE_CARGA, operacionId: null, eventos: [ev(41, anulado), ev(42, anulado)] } });
    await montar('/pecuaria/historial/carga/g1');
    expect(api.getHistorialCarga).toHaveBeenCalledWith('g1');
    const caja = contenedor.querySelector('[data-testid="revertida"]');
    expect(caja.textContent).toMatch(/Anulado/);
    expect(caja.textContent).toMatch(/Jefe.*“Se cargó dos veces”/);
    expect(boton('Anular')).toBeUndefined();
  });
});

describe('regla d: corregir sin revertir', () => {
  it('el peso de una pesada: pide el peso correcto y el motivo', async () => {
    api.getHistorialOperacion.mockResolvedValue({ data: { ...DETALLE_CARGA, operacionId: 61, eventos: [PESADA] } });
    await montar('/pecuaria/historial/operacion/61');
    await click(boton('Corregir'));
    expect(ventana().getAttribute('aria-label')).toBe('Corregir el peso');
    expect(ventana().textContent).toContain('Ahora: 250 kg (antes 180) (lote 26-05)');
    await motivo('La balanza estaba mal');
    expect(enVentana('Corregir').disabled).toBe(true);
    await escribir(ventana().querySelector('input'), '262');
    await click(enVentana('Corregir'));
    expect(api.corregirRegistro).toHaveBeenCalledWith(43, { motivo: 'La balanza estaba mal', pesoPromedioKg: 262 });
    expect(contenedor.textContent).toContain('Corregido.');
  });

  it('el conteo de un recuento', async () => {
    const recuento = ev(44, { tipo: { id: 20, clave: 'RECUENTO', nombre: 'Recuento' }, texto: 'había 120, se contaron 116', cambiaStock: true });
    api.getHistorialOperacion.mockResolvedValue({ data: { ...DETALLE_CARGA, eventos: [recuento] } });
    await montar('/pecuaria/historial/operacion/60');
    await click(boton('Corregir'));
    expect(ventana().getAttribute('aria-label')).toBe('Corregir el conteo');
    await escribir(ventana().querySelector('input'), '118');
    await motivo('Se contó mal');
    await click(enVentana('Corregir'));
    expect(api.corregirRegistro).toHaveBeenCalledWith(44, { motivo: 'Se contó mal', contadas: 118 });
  });

  it('lo corregido se sigue viendo, tachado, con la corrección, quién y por qué; no se corrige dos veces', async () => {
    const corregida = { ...PESADA, corregidoPor: { id: 70, fecha: '2026-11-18', texto: '262 kg (antes 250)', motivo: 'La balanza estaba mal', usuario: 'Jefe', creadoEn: '2026-11-18T10:00:00Z' } };
    api.getHistorialOperacion.mockResolvedValue({ data: { ...DETALLE_CARGA, eventos: [corregida] } });
    await montar('/pecuaria/historial/operacion/61');
    const lote = contenedor.querySelector('[data-testid="lote-evento"]');
    expect(lote.querySelector('.line-through').textContent).toBe('250 kg (antes 180)');
    const marca = lote.querySelector('[data-testid="corregido"]');
    expect(marca.textContent).toMatch(/Corregido: 262 kg \(antes 250\)/);
    expect(marca.textContent).toMatch(/Jefe.*“La balanza estaba mal”/);
    expect(boton('Corregir')).toBeUndefined();
  });

  it('el peso de un movimiento: "Corregir el peso"; ya corregido, el peso viejo tachado y el nuevo', async () => {
    api.getHistorialOperacion.mockResolvedValue({ data: DETALLE_MOV });
    await montar('/pecuaria/historial/operacion/3');
    await click(boton('Corregir el peso'));
    expect(ventana().textContent).toContain('Ahora: 200 kg (lote 26-05)');
    await escribir(ventana().querySelector('input'), '210');
    await motivo('Era el peso de otro lote');
    await click(enVentana('Corregir'));
    expect(api.corregirPesoMovimiento).toHaveBeenCalledWith(10, { motivo: 'Era el peso de otro lote', pesoPromedioKg: 210 });

    act(() => root.unmount());
    root = createRoot(contenedor);
    api.getHistorialOperacion.mockResolvedValue({
      data: { ...DETALLE_MOV, correcciones: { 10: { id: 71, fecha: '2026-11-22', pesoPromedioKg: 210, motivo: 'Era el peso de otro lote', usuario: 'Jefe', creadoEn: '2026-11-22T10:00:00Z' } } },
    });
    await montar('/pecuaria/historial/operacion/3');
    const peso = contenedor.querySelector('[data-testid="peso-corregido"]');
    expect(peso.querySelector('.line-through').textContent).toBe('200 kg');
    expect(peso.textContent).toMatch(/210 kg corregido/);
    expect(boton('Corregir el peso')).toBeUndefined();
  });
});

describe('quién puede y adónde vuelve', () => {
  it('sin el permiso de anular: se ve todo, sin revertir ni corregir', async () => {
    permisos.lista = ['pecuaria:VER'];
    api.getHistorialOperacion.mockResolvedValue({ data: DETALLE_MOV });
    await montar('/pecuaria/historial/operacion/3');
    expect(contenedor.querySelector('h1').textContent).toBe('Cambio de potrero');
    expect(boton('Revertir')).toBeUndefined();
    expect(boton('Corregir el peso')).toBeUndefined();
  });

  it('lo de un proceso: sin revertir acá, con el enlace al proceso', async () => {
    api.getHistorialOperacion.mockResolvedValue({
      data: { ...DETALLE_OP, operaciones: { 45: { ...DETALLE_OP.operaciones[45], tipo: 'PROCESO', proceso: { id: 9, nombre: 'IATF EJ' }, etapa: 'DIAGNOSTICO' } } },
    });
    await montar();
    expect(boton('Revertir')).toBeUndefined();
    expect(contenedor.querySelector('[data-testid="desde-el-proceso"] a').getAttribute('href')).toBe('/pecuaria/procesos/9');
  });

  it('lo de un proceso, para quien no ve Procesos: sin enlace, lo corrige el jefe pecuario (noche del 12/12)', async () => {
    permisos.lista = ['pecuaria:VER', 'pecuaria:CREAR'];
    api.getHistorialOperacion.mockResolvedValue({
      data: { ...DETALLE_OP, operaciones: { 45: { ...DETALLE_OP.operaciones[45], tipo: 'PROCESO', proceso: { id: 9, nombre: 'IATF EJ' }, etapa: 'DIAGNOSTICO' } } },
    });
    await montar();
    const aviso = contenedor.querySelector('[data-testid="desde-el-proceso"]');
    expect(aviso.querySelector('a')).toBeNull();
    expect(aviso.textContent).toBe('Es parte del proceso IATF EJ. Lo corrige el jefe pecuario.');
  });

  it('"← Historial": si se vino desde la lista, vuelve atrás (la lista queda como estaba); si se entró directo, a Historial', async () => {
    await montar('/antes');
    await click(boton('Abrir'));
    expect(contenedor.querySelector('[data-testid="detalle-historial"]')).not.toBeNull();
    await click(contenedor.querySelector('[data-testid="volver"]'));
    expect(boton('Abrir')).toBeDefined();

    act(() => root.unmount());
    root = createRoot(contenedor);
    await montar();
    await click(contenedor.querySelector('[data-testid="volver"]'));
    expect(contenedor.querySelector('[data-testid="donde"]').textContent).toBe('/pecuaria/historial');
  });
});
