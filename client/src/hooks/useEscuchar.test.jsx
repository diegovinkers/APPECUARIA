// @vitest-environment jsdom
// Escuchar lo que dice la persona (30/11): el texto va a la caja.
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import useEscuchar from './useEscuchar.js';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// Un SpeechRecognition de mentira.
class ReconocimientoFalso {
  static instancias = [];
  constructor() {
    this.iniciado = 0;
    ReconocimientoFalso.instancias.push(this);
  }
  start() {
    this.iniciado += 1;
  }
  stop() {
    this.onend?.();
  }
  abort() {
    this.onend?.();
  }
  // resultados: [[texto, final]]
  decir(resultados) {
    const results = resultados.map(([t, final]) => Object.assign([{ transcript: t }], { isFinal: final }));
    this.onresult?.({ results });
  }
}

let contenedor;
let root;
let oido;
const onTexto = vi.fn();
function Prueba() {
  oido = useEscuchar({ onTexto });
  return <span>{String(oido.escuchando)}</span>;
}

beforeEach(() => {
  ReconocimientoFalso.instancias = [];
  window.webkitSpeechRecognition = ReconocimientoFalso;
  onTexto.mockReset();
  contenedor = document.createElement('div');
  document.body.appendChild(contenedor);
  root = createRoot(contenedor);
  act(() => root.render(<Prueba />));
});
afterEach(() => {
  act(() => root.unmount());
  contenedor.remove();
  delete window.webkitSpeechRecognition;
});

const rec = () => ReconocimientoFalso.instancias.at(-1);

describe('useEscuchar', () => {
  it('escucha en español de Uruguay y arma el texto con lo dicho (lo final y lo que está diciendo)', () => {
    expect(oido.disponible).toBe(true);
    act(() => oido.empezar());
    expect(contenedor.textContent).toBe('true');
    expect(rec().lang).toBe('es-UY');
    expect(rec().interimResults).toBe(true);
    act(() => rec().decir([['cuántos terneros', true], [' hay en el', false]]));
    expect(onTexto).toHaveBeenLastCalledWith('cuántos terneros hay en el');
  });

  it('arranca después de lo que ya estaba escrito', () => {
    act(() => oido.empezar('En EG'));
    act(() => rec().decir([['cuántas vacas', false]]));
    expect(onTexto).toHaveBeenLastCalledWith('En EG cuántas vacas');
  });

  it('si se corta por silencio estando prendido, vuelve a escuchar sin perder lo dicho', () => {
    act(() => oido.empezar());
    act(() => rec().decir([['hola', true]]));
    const primero = rec();
    act(() => primero.onend());
    expect(primero.iniciado + (rec() === primero ? 0 : rec().iniciado)).toBe(2);
    act(() => rec().decir([['qué tal', true]]));
    expect(onTexto).toHaveBeenLastCalledWith('hola qué tal');
    expect(contenedor.textContent).toBe('true');
  });

  it('parar no vuelve a empezar', () => {
    act(() => oido.empezar());
    const r = rec();
    act(() => oido.parar());
    expect(r.iniciado).toBe(1);
    expect(contenedor.textContent).toBe('false');
  });

  it('con el micrófono bloqueado, para y lo dice', () => {
    act(() => oido.empezar());
    act(() => {
      rec().onerror?.({ error: 'not-allowed' });
      rec().onend?.();
    });
    expect(contenedor.textContent).toBe('false');
    expect(oido.error).toMatch(/micrófono/);
  });
});
