// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ completarPartida: vi.fn(), anotarAparte: vi.fn(), anularAparte: vi.fn() }));
vi.mock('../api/pecuaria', () => api);

const { AparteLote, DeDondeSon, cuerpoCompletar } = await import('./PartidasLote.jsx');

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


const partidas = [
  { id: 1, origen: 'EXISTENCIA_INICIAL', yaEstaban: true, zafra: null, cabezas: 30, estimado: true, texto: 'Ya estaban · sin dato', falta: ['origen', 'zafra', 'nacimiento'] },
  { id: 2, origen: 'NACIDO', yaEstaban: false, zafra: '26', nacimientoDesde: '2026-09-15', nacimientoHasta: '2026-09-15', cabezas: 10, estimado: false, texto: 'Nacidos acá el 15/09/2026 · zafra 26', falta: [] },
];

describe('cuerpoCompletar', () => {
  it('manda solo lo escrito; el hasta, si falta, es el desde', () => {
    expect(cuerpoCompletar({ origen: 'NACIDO', zafra: '', nacimientoDesde: '2026-09-01', nacimientoHasta: '', fechaCompra: '', motivo: ' ' })).toEqual({
      origen: 'NACIDO',
      nacimientoDesde: '2026-09-01',
      nacimientoHasta: '2026-09-01',
    });
  });
});

describe('las partidas y el aparte en la ficha del lote', () => {
  let contenedor;
  let root;
  beforeEach(() => {
    contenedor = document.createElement('div');
    document.body.appendChild(contenedor);
    root = createRoot(contenedor);
    vi.clearAllMocks();
  });
  afterEach(() => {
    act(() => root.unmount());
    contenedor.remove();
  });
  const cambiar = (el, valor) => {
    const set = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set;
    set.call(el, valor);
    el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
  };
  const boton = (texto) => [...contenedor.querySelectorAll('button')].find((b) => b.textContent.trim() === texto);

  it('De dónde son: cada partida con ≈, lo que falta y Completar (solo lo que falta)', async () => {
    api.completarPartida.mockResolvedValue({ data: {} });
    const onListo = vi.fn();
    act(() => root.render(<DeDondeSon loteId={5} partidas={partidas} puedeEditar esSuperadmin={false} onListo={onListo} />));
    const filas = contenedor.querySelectorAll('[data-testid="partida"]');
    expect(filas).toHaveLength(2);
    expect(filas[0].textContent).toContain('≈30 cab');
    expect(filas[0].textContent).toContain('Falta el origen, la zafra y el nacimiento.');
    expect(filas[1].textContent).not.toContain('Completar');
    act(() => boton('Completar').click());
    act(() => cambiar(contenedor.querySelector('[aria-label="Origen"]'), 'NACIDO'));
    act(() => cambiar(contenedor.querySelector('[aria-label="Nacieron desde"]'), '2025-10-01'));
    await act(async () => contenedor.querySelector('form').requestSubmit());
    expect(api.completarPartida).toHaveBeenCalledWith(5, 1, { origen: 'NACIDO', nacimientoDesde: '2025-10-01', nacimientoHasta: '2025-10-01' });
    expect(onListo).toHaveBeenCalledWith('Partida completada.');
  });

  it('sin EDITAR no hay Completar', () => {
    act(() => root.render(<DeDondeSon loteId={5} partidas={partidas} puedeEditar={false} onListo={() => {}} />));
    expect(boton('Completar')).toBeUndefined();
  });

  it('Aparte: el vigente, anotar uno y anular solo los sueltos', async () => {
    api.anotarAparte.mockResolvedValue({ data: {} });
    api.anularAparte.mockResolvedValue({ data: {} });
    const onListo = vi.fn();
    const apartes = [
      { id: 7, tamano: 'PUNTA', fecha: '2026-11-30', heredado: false, movimientoId: null, anulado: false },
      { id: 6, tamano: 'COLA', fecha: '2026-11-20', heredado: false, movimientoId: 40, anulado: false },
    ];
    act(() => root.render(<AparteLote loteId={5} aparteTexto="punta del 26" apartes={apartes} activo puedeAnotar puedeAnular onListo={onListo} />));
    expect(contenedor.querySelector('[data-testid="aparte-vigente"]').textContent).toBe('punta del 26');
    expect([...contenedor.querySelectorAll('button')].filter((b) => b.textContent === 'Anular')).toHaveLength(1);
    act(() => boton('Anotar aparte').click());
    act(() => boton('Cola').click());
    await act(async () => boton('Guardar').click());
    expect(api.anotarAparte).toHaveBeenCalledWith(5, expect.objectContaining({ tamano: 'COLA' }));
    await act(async () => boton('Anular').click());
    await conMotivo(contenedor, 'No era punta');
    expect(api.anularAparte).toHaveBeenCalledWith(7, 'No era punta');
  });
});
