// @vitest-environment jsdom
// La lista de conversaciones del asistente (30/11): como Claude, cada persona
// ve las suyas, empieza una nueva, renombra y borra.
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ListaConversaciones, { agruparPorDia } from './ListaConversaciones.jsx';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const AHORA = new Date('2026-11-30T15:00:00Z');
const CONVERSACIONES = [
  { id: 'a', titulo: 'Cabezas por estancia', actualizadaEn: '2026-11-30T13:00:00Z', preguntas: 2 },
  { id: 'b', titulo: 'Potreros vacíos', actualizadaEn: '2026-11-30T11:00:00Z', preguntas: 1 },
  { id: 'c', titulo: 'Ventas de la semana', actualizadaEn: '2026-11-29T20:00:00Z', preguntas: 4 },
  { id: 'd', titulo: 'Terneros', actualizadaEn: '2026-11-20T12:00:00Z', preguntas: 1 },
];

describe('agruparPorDia', () => {
  it('agrupa por Hoy, Ayer y la fecha, en el orden en que vienen', () => {
    expect(agruparPorDia(CONVERSACIONES, AHORA).map((g) => [g.dia, g.items.map((c) => c.id)])).toEqual([
      ['Hoy', ['a', 'b']],
      ['Ayer', ['c']],
      ['20/11/2026', ['d']],
    ]);
    expect(agruparPorDia([], AHORA)).toEqual([]);
  });
});

describe('la lista', () => {
  let contenedor;
  let root;
  const props = { onElegir: vi.fn(), onNueva: vi.fn(), onRenombrar: vi.fn(), onBorrar: vi.fn() };
  beforeEach(() => {
    contenedor = document.createElement('div');
    document.body.appendChild(contenedor);
    root = createRoot(contenedor);
    Object.values(props).forEach((f) => f.mockReset());
    props.onRenombrar.mockResolvedValue();
    props.onBorrar.mockResolvedValue();
  });
  afterEach(() => {
    act(() => root.unmount());
    contenedor.remove();
  });

  const montar = (extra = {}) => act(() => root.render(<ListaConversaciones conversaciones={CONVERSACIONES} actualId="b" {...props} {...extra} />));
  const boton = (t) => [...contenedor.querySelectorAll('button')].find((b) => b.textContent.trim() === t || b.getAttribute('aria-label') === t);
  const fila = (id) => contenedor.querySelector(`[data-testid="conversacion-${id}"]`);

  it('sin cargar, el esqueleto; sin conversaciones, lo dice', () => {
    montar({ conversaciones: null });
    expect(contenedor.querySelector('[role="status"]')).not.toBeNull();
    montar({ conversaciones: [] });
    expect(contenedor.textContent).toContain('Todavía no tenés conversaciones');
  });

  it('"+ Nueva conversación", los días, la abierta marcada y tocar una la elige', () => {
    montar();
    act(() => boton('Nueva conversación').click());
    expect(props.onNueva).toHaveBeenCalled();
    expect(contenedor.textContent).toContain('Cabezas por estancia');
    expect(fila('b').getAttribute('aria-current')).toBe('true');
    expect(fila('a').getAttribute('aria-current')).toBeNull();
    act(() => fila('c').querySelector('button').click());
    expect(props.onElegir).toHaveBeenCalledWith('c');
  });

  it('renombrar ahí mismo: Enter guarda, Escape cancela', async () => {
    montar();
    act(() => fila('a').querySelector('button[aria-label="Renombrar"]').click());
    const input = fila('a').querySelector('input');
    expect(input.value).toBe('Cabezas por estancia');
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    act(() => {
      setter.call(input, 'Stock');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
    expect(props.onRenombrar).toHaveBeenCalledWith('a', 'Stock');
    expect(fila('a').querySelector('input')).toBeNull();

    act(() => fila('c').querySelector('button[aria-label="Renombrar"]').click());
    act(() => fila('c').querySelector('input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    expect(fila('c').querySelector('input')).toBeNull();
    expect(props.onRenombrar).toHaveBeenCalledTimes(1);
  });

  it('borrar pregunta en la fila: No no borra, Sí borra', async () => {
    montar();
    act(() => fila('d').querySelector('button[aria-label="Borrar"]').click());
    expect(fila('d').textContent).toContain('¿Borrarla?');
    act(() => boton('No').click());
    expect(props.onBorrar).not.toHaveBeenCalled();
    expect(fila('d').textContent).not.toContain('¿Borrarla?');
    act(() => fila('d').querySelector('button[aria-label="Borrar"]').click());
    await act(async () => boton('Sí').click());
    expect(props.onBorrar).toHaveBeenCalledWith('d');
  });
});
