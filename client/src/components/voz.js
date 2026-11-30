// La voz del asistente (docs/superpowers/specs/2026-11-30-asistente-voz-design.md):
// lo puro. Qué se lee de una respuesta y qué voz del celular se usa cuando no
// hay la de Azure.

const esTabla = (l) => l.trim().startsWith('|');

// El texto de una respuesta (Markdown chico) como se dice en voz alta: los
// enlaces quedan como texto, sin marcas, y las tablas no se leen (se avisa una
// vez). Al final, el título de cada propuesta.
export function textoParaLeer(texto, propuestas = []) {
  const lineas = [];
  let huboTabla = false;
  for (const linea of String(texto ?? '').replace(/\r/g, '').split('\n')) {
    if (esTabla(linea)) {
      if (!huboTabla) lineas.push('Te dejé una tabla en la pantalla.');
      huboTabla = true;
      continue;
    }
    const limpia = linea
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/(\*\*|__|`)/g, '')
      .replace(/^\s*#+\s*/, '')
      .replace(/^\s*[-*•]\s+/, '')
      .trim();
    if (limpia && !/^-{3,}$/.test(limpia)) lineas.push(limpia);
  }
  for (const p of propuestas ?? []) {
    if (p?.tarjeta?.titulo) lineas.push(`Propuesta: ${p.tarjeta.titulo}. Para registrarla, tocá Confirmar.`);
  }
  return lineas.join('\n');
}

// Las voces del celular, de la que más se parece a la nuestra a la que menos.
const PREFERIDAS = [/^es[-_]UY/i, /^es[-_]AR/i, /^es[-_](419|US|MX)/i, /^es\b/i];

export function elegirVoz(voces = []) {
  for (const patron of PREFERIDAS) {
    const voz = voces.find((v) => patron.test(v.lang ?? ''));
    if (voz) return voz;
  }
  return null;
}

// ¿El navegador puede escuchar? (Chrome y Safari, con o sin prefijo).
export const hayReconocimiento = (w = typeof window === 'undefined' ? {} : window) => Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
