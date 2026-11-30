// @vitest-environment jsdom
// Leer en voz alta (30/11): Azure si está, si no (o si falla) la voz del celular.
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ vozDeAzure: vi.fn() }));
vi.mock('../api/asistente', () => api);

const { default: useVoz } = await import('./useVoz.js');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// Un <audio> de mentira: play() suena y termina cuando el test dice.
class AudioFalso {
  static ultimo = null;
  constructor() {
    this.oyentes = {};
    this.src = '';
    this.paused = true;
    AudioFalso.ultimo = this;
  }
  addEventListener(tipo, cb) {
    (this.oyentes[tipo] ??= []).push(cb);
  }
  removeEventListener(tipo, cb) {
    this.oyentes[tipo] = (this.oyentes[tipo] ?? []).filter((x) => x !== cb);
  }
  emitir(tipo) {
    for (const cb of [...(this.oyentes[tipo] ?? [])]) cb();
  }
  play() {
    this.paused = false;
    return Promise.resolve();
  }
  pause() {
    this.paused = true;
    this.emitir('pause');
  }
}

let dichos;
beforeEach(() => {
  dichos = [];
  api.vozDeAzure.mockReset();
  globalThis.Audio = AudioFalso;
  globalThis.URL.createObjectURL = vi.fn(() => 'blob:x');
  globalThis.URL.revokeObjectURL = vi.fn();
  globalThis.SpeechSynthesisUtterance = function Utterance(texto) {
    this.text = texto;
  };
  window.speechSynthesis = {
    getVoices: () => [{ lang: 'es-ES', name: 'España' }, { lang: 'es-AR', name: 'Argentina' }],
    speak: vi.fn((u) => {
      dichos.push(u);
      queueMicrotask(() => u.onend?.());
    }),
    cancel: vi.fn(),
  };
});

let contenedor;
let root;
let voz;
function Prueba({ modo }) {
  voz = useVoz(modo);
  return <span data-testid="hablando">{String(voz.hablando)}</span>;
}
const montar = (modo) => {
  contenedor = document.createElement('div');
  document.body.appendChild(contenedor);
  root = createRoot(contenedor);
  act(() => root.render(<Prueba modo={modo} />));
};
afterEach(() => {
  act(() => root.unmount());
  contenedor.remove();
});

describe('useVoz', () => {
  it('con Azure: reproduce el audio que trae la API y termina cuando termina de sonar', async () => {
    api.vozDeAzure.mockResolvedValue(new Blob(['mp3']));
    montar('azure');
    let terminado = false;
    let promesa;
    await act(async () => {
      promesa = voz.leer('Hay 100 terneros.').then(() => (terminado = true));
    });
    expect(api.vozDeAzure).toHaveBeenCalledWith('Hay 100 terneros.');
    expect(AudioFalso.ultimo.src).toBe('blob:x');
    expect(contenedor.textContent).toBe('true');
    expect(terminado).toBe(false);
    await act(async () => {
      AudioFalso.ultimo.emitir('ended');
      await promesa;
    });
    expect(terminado).toBe(true);
    expect(contenedor.textContent).toBe('false');
    expect(window.speechSynthesis.speak).not.toHaveBeenCalled();
  });

  it('si Azure falla, usa la voz del celular (la más cercana a Uruguay)', async () => {
    api.vozDeAzure.mockRejectedValue(new Error('503'));
    montar('azure');
    await act(async () => voz.leer('Hola'));
    expect(dichos).toHaveLength(1);
    expect(dichos[0].text).toBe('Hola');
    expect(dichos[0].voice.lang).toBe('es-AR');
  });

  it('sin Azure, directo la voz del celular', async () => {
    montar('celular');
    await act(async () => voz.leer('Hola'));
    expect(api.vozDeAzure).not.toHaveBeenCalled();
    expect(dichos.map((u) => u.text)).toEqual(['Hola']);
  });

  it('callar para el audio y la voz del celular, y la lectura termina', async () => {
    api.vozDeAzure.mockResolvedValue(new Blob(['mp3']));
    montar('azure');
    let promesa;
    await act(async () => {
      promesa = voz.leer('Largo');
    });
    await act(async () => {
      voz.callar();
      await promesa;
    });
    expect(AudioFalso.ultimo.paused).toBe(true);
    expect(window.speechSynthesis.cancel).toHaveBeenCalled();
    expect(contenedor.textContent).toBe('false');
    expect(window.speechSynthesis.speak).not.toHaveBeenCalled();
  });

  it('sin texto no lee nada', async () => {
    montar('celular');
    await act(async () => voz.leer('  '));
    expect(dichos).toHaveLength(0);
  });
});
