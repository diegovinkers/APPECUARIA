// La voz del asistente (docs/superpowers/specs/2026-11-30-asistente-voz-design.md):
// el texto de una respuesta pasa a audio con Microsoft Azure Speech (voz
// uruguaya, gratis hasta 500.000 letras por mes). La clave queda acá: el
// navegador nunca la ve. Sin clave, o si Azure falla, el celular usa su voz.
import { HttpError } from '../errors.js';

export const VOZ_POR_DEFECTO = 'es-UY-ValentinaNeural';
export const MAX_LETRAS = 3000;
const FORMATO = 'audio-24khz-48kbitrate-mono-mp3';

// Se reemplaza en los tests.
export const dependenciasVoz = { fetch: (...args) => globalThis.fetch(...args) };

export const vozConfigurada = (env = process.env) => Boolean(env.AZURE_SPEECH_KEY?.trim() && env.AZURE_SPEECH_REGION?.trim());

const escapar = (texto) =>
  texto.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]);

// "es-UY-ValentinaNeural" → "es-UY".
const idiomaDe = (voz) => voz.split('-').slice(0, 2).join('-');

export function armarSsml(texto, voz) {
  const idioma = idiomaDe(voz);
  return `<speak version='1.0' xml:lang='${idioma}'><voice name='${voz}'>${escapar(texto)}</voice></speak>`;
}

/** Devuelve el mp3. Lanza HttpError 503 SIN_VOZ o VOZ_NO_DISPONIBLE. */
export async function sintetizar(texto, { env = process.env } = {}) {
  if (!vozConfigurada(env)) throw new HttpError(503, 'La voz no está configurada.', 'SIN_VOZ');
  const voz = env.AZURE_VOZ?.trim() || VOZ_POR_DEFECTO;
  const region = env.AZURE_SPEECH_REGION.trim();
  let res;
  try {
    res = await dependenciasVoz.fetch(`https://${region}.tts.speech.microsoft.com/cognitiveservices/v1`, {
      method: 'POST',
      headers: {
        'Ocp-Apim-Subscription-Key': env.AZURE_SPEECH_KEY.trim(),
        'Content-Type': 'application/ssml+xml',
        'X-Microsoft-OutputFormat': FORMATO,
        'User-Agent': 'sapsa-app',
      },
      body: armarSsml(texto, voz),
      signal: AbortSignal.timeout(20_000),
    });
  } catch (error) {
    console.error('Voz: no se pudo llamar a Azure:', error.name);
    throw new HttpError(503, 'La voz no está disponible ahora.', 'VOZ_NO_DISPONIBLE');
  }
  if (!res.ok) {
    // 429: pasó el límite del mes (o muchas seguidas). Nunca se muestra la clave.
    console.error(`Voz: Azure contestó ${res.status}`);
    throw new HttpError(503, 'La voz no está disponible ahora.', 'VOZ_NO_DISPONIBLE');
  }
  return Buffer.from(await res.arrayBuffer());
}
