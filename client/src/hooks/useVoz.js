import { useCallback, useEffect, useRef, useState } from 'react';
import { vozDeAzure } from '../api/asistente';
import { elegirVoz } from '../components/voz';

// Leer en voz alta (docs/superpowers/specs/2026-11-30-asistente-voz-design.md).
// modo 'azure': la voz uruguaya que trae la API; si falla (sin clave, límite
// del mes, sin internet), la del celular. modo 'celular': directo la del celular.
//   leer(texto)   → promesa que termina cuando termina de sonar (o se calla)
//   callar()      → para lo que esté sonando
//   desbloquear() → llamarla en un toque: el iPhone solo deja sonar audio que
//                   empezó con un toque, y el de Azure llega después de esperar.

// Un WAV de silencio cortito, para "desbloquear" el <audio> en el toque.
function silencioWav() {
  const muestras = 400;
  const b = new DataView(new ArrayBuffer(44 + muestras));
  const texto = (pos, t) => [...t].forEach((c, i) => b.setUint8(pos + i, c.charCodeAt(0)));
  texto(0, 'RIFF');
  b.setUint32(4, 36 + muestras, true);
  texto(8, 'WAVEfmt ');
  b.setUint32(16, 16, true);
  b.setUint16(20, 1, true);
  b.setUint16(22, 1, true);
  b.setUint32(24, 8000, true);
  b.setUint32(28, 8000, true);
  b.setUint16(32, 1, true);
  b.setUint16(34, 8, true);
  texto(36, 'data');
  b.setUint32(40, muestras, true);
  for (let i = 0; i < muestras; i++) b.setUint8(44 + i, 128);
  return new Blob([b.buffer], { type: 'audio/wav' });
}

export default function useVoz(modo) {
  const [hablando, setHablando] = useState(false);
  const audio = useRef(null);
  const turno = useRef(0); // cada lectura tiene el suyo: callar() lo cambia
  const cortar = useRef(null); // termina la lectura en curso
  const desbloqueado = useRef(false);

  const elAudio = () => {
    if (!audio.current && typeof Audio !== 'undefined') audio.current = new Audio();
    return audio.current;
  };

  const callar = useCallback(() => {
    turno.current += 1;
    const a = audio.current;
    if (a && !a.paused) a.pause();
    try {
      window.speechSynthesis?.cancel();
    } catch {
      // Sin voz del celular.
    }
    cortar.current?.();
    cortar.current = null;
    setHablando(false);
  }, []);

  const desbloquear = useCallback(() => {
    try {
      const a = elAudio();
      if (a && !desbloqueado.current) {
        desbloqueado.current = true;
        a.src = URL.createObjectURL(silencioWav());
        a.play()?.catch?.(() => {});
      }
    } catch {
      // Se intenta igual al leer.
    }
    try {
      if (window.speechSynthesis && typeof SpeechSynthesisUtterance !== 'undefined') window.speechSynthesis.speak(new SpeechSynthesisUtterance(''));
    } catch {
      // Sin voz del celular.
    }
  }, []);

  const leer = useCallback(
    async (texto) => {
      const limpio = String(texto ?? '').trim();
      if (!limpio) return;
      callar();
      const mio = turno.current;
      const sigue = () => mio === turno.current;
      setHablando(true);
      const cortado = new Promise((resolve) => {
        cortar.current = resolve;
      });

      const conCelular = () =>
        new Promise((resolve) => {
          const s = window.speechSynthesis;
          if (!s || typeof SpeechSynthesisUtterance === 'undefined' || !sigue()) return resolve();
          const u = new SpeechSynthesisUtterance(limpio);
          const voz = elegirVoz(s.getVoices?.() ?? []);
          u.lang = voz?.lang?.replace('_', '-') ?? 'es-UY';
          if (voz) u.voice = voz;
          u.onend = () => resolve();
          u.onerror = () => resolve();
          s.cancel();
          s.speak(u);
        });

      const conAzure = async () => {
        const blob = await vozDeAzure(limpio);
        if (!sigue()) return;
        const a = elAudio();
        const url = URL.createObjectURL(blob);
        try {
          await new Promise((resolve, reject) => {
            const limpiar = () => {
              a.removeEventListener('ended', fin);
              a.removeEventListener('pause', fin);
              a.removeEventListener('error', mal);
            };
            function fin() {
              limpiar();
              resolve();
            }
            function mal() {
              limpiar();
              reject(new Error('No sonó'));
            }
            a.addEventListener('ended', fin);
            a.addEventListener('pause', fin);
            a.addEventListener('error', mal);
            a.src = url;
            Promise.resolve(a.play()).catch(mal);
          });
        } finally {
          URL.revokeObjectURL(url);
        }
      };

      const lectura = (async () => {
        if (modo === 'azure') {
          try {
            await conAzure();
            return;
          } catch {
            // La voz del celular, abajo.
          }
        }
        await conCelular();
      })();

      await Promise.race([lectura, cortado]);
      if (sigue()) {
        cortar.current = null;
        setHablando(false);
      }
    },
    [modo, callar],
  );

  // Al irse, que no quede hablando.
  useEffect(() => () => callar(), [callar]);

  return { hablando, leer, callar, desbloquear };
}
