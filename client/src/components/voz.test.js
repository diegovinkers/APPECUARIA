// La voz del asistente (30/11): qué se lee y con qué voz del celular.
import { describe, expect, it } from 'vitest';
import { elegirVoz, hayReconocimiento, textoParaLeer } from './voz.js';

describe('textoParaLeer', () => {
  it('los enlaces quedan como texto; sin negritas, títulos ni viñetas', () => {
    expect(textoParaLeer('Mirá [EG 8.1](/pecuaria/potreros/8): hay **100 terneros**.')).toBe('Mirá EG 8.1: hay 100 terneros.');
    expect(textoParaLeer('## Resumen\n- 8.1: 100\n* 12: vacío\n1. Primero')).toBe('Resumen\n8.1: 100\n12: vacío\n1. Primero');
    expect(textoParaLeer('Usá `ficha` y __esto__')).toBe('Usá ficha y esto');
  });

  it('las tablas no se leen: avisa una vez que quedaron en la pantalla', () => {
    const texto = 'Así está:\n| Estancia | Cabezas |\n|---|---|\n| EG | 6.255 |\n| ES | 1.144 |\nListo.';
    expect(textoParaLeer(texto)).toBe('Así está:\nTe dejé una tabla en la pantalla.\nListo.');
  });

  it('suma el título de cada propuesta', () => {
    expect(textoParaLeer('Te la dejo.', [{ tarjeta: { titulo: 'Mover 30 Terneros de 8.1 a 12' } }])).toBe(
      'Te la dejo.\nPropuesta: Mover 30 Terneros de 8.1 a 12. Para registrarla, tocá Confirmar.',
    );
    expect(textoParaLeer('', [])).toBe('');
    expect(textoParaLeer(null)).toBe('');
  });
});

describe('elegirVoz', () => {
  const v = (lang, name = lang) => ({ lang, name });
  it('prefiere Uruguay, después Argentina, después Latinoamérica, después cualquier español', () => {
    expect(elegirVoz([v('en-US'), v('es-ES'), v('es-AR'), v('es_UY')]).lang).toBe('es_UY');
    expect(elegirVoz([v('es-ES'), v('es-MX'), v('es-AR')]).lang).toBe('es-AR');
    expect(elegirVoz([v('es-ES'), v('es-US')]).lang).toBe('es-US');
    expect(elegirVoz([v('en-US'), v('es-ES')]).lang).toBe('es-ES');
    expect(elegirVoz([v('en-US')])).toBeNull();
    expect(elegirVoz([])).toBeNull();
  });
});

describe('hayReconocimiento', () => {
  it('mira si el navegador puede escuchar', () => {
    expect(hayReconocimiento({})).toBe(false);
    expect(hayReconocimiento({ webkitSpeechRecognition: function SR() {} })).toBe(true);
    expect(hayReconocimiento({ SpeechRecognition: function SR() {} })).toBe(true);
  });
});
