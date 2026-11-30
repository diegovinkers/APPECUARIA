import { useCallback, useEffect, useRef, useState } from 'react';
import { hayReconocimiento } from '../components/voz';

// Escuchar lo que dice la persona (docs/superpowers/specs/2026-11-30-asistente-voz-design.md)
// con el reconocimiento del navegador (Chrome, Safari), en español de Uruguay.
// onTexto(texto) recibe todo lo dicho hasta ahora (más lo que ya estaba
// escrito al empezar). Escucha de a una frase: cuando el navegador corta (un
// silencio), vuelve a empezar sola mientras siga prendido, sin perder lo dicho.
// La pregunta no se manda sola: la manda la persona (Enter o ➤).
const ERRORES = {
  'not-allowed': 'El micrófono está bloqueado. Habilitalo para esta app en el navegador.',
  'service-not-allowed': 'El micrófono está bloqueado. Habilitalo para esta app en el navegador.',
  'audio-capture': 'No se encontró el micrófono.',
};

export default function useEscuchar({ onTexto }) {
  const [escuchando, setEscuchando] = useState(false);
  const [error, setError] = useState(null);
  const rec = useRef(null);
  const activo = useRef(false);
  const base = useRef(''); // lo que había antes de esta frase
  const ultimo = useRef(''); // todo lo dicho hasta ahora
  const alTexto = useRef(onTexto);
  useEffect(() => {
    alTexto.current = onTexto;
  }, [onTexto]);

  const parar = useCallback(() => {
    activo.current = false;
    const r = rec.current;
    rec.current = null;
    try {
      r?.abort?.();
    } catch {
      // Ya estaba parado.
    }
    setEscuchando(false);
  }, []);

  const empezar = useCallback(
    (textoInicial = '') => {
      if (!hayReconocimiento()) return;
      if (rec.current) parar();
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      const r = new SR();
      r.lang = 'es-UY';
      r.continuous = false;
      r.interimResults = true;
      r.onresult = (e) => {
        if (rec.current !== r) return;
        const dicho = [...e.results]
          .map((x) => x[0]?.transcript ?? '')
          .join('')
          .trim();
        ultimo.current = [base.current, dicho].filter(Boolean).join(' ');
        alTexto.current?.(ultimo.current);
      };
      r.onerror = (e) => {
        if (ERRORES[e.error]) {
          activo.current = false;
          setError(ERRORES[e.error]);
        }
        // 'no-speech', 'aborted', 'network': lo resuelve onend.
      };
      r.onend = () => {
        if (rec.current !== r) return;
        if (activo.current) {
          base.current = ultimo.current;
          try {
            r.start();
            return;
          } catch {
            activo.current = false;
          }
        }
        rec.current = null;
        setEscuchando(false);
      };
      base.current = String(textoInicial ?? '').trim();
      ultimo.current = base.current;
      activo.current = true;
      rec.current = r;
      setError(null);
      setEscuchando(true);
      try {
        r.start();
      } catch {
        activo.current = false;
        rec.current = null;
        setEscuchando(false);
      }
    },
    [parar],
  );

  useEffect(() => () => parar(), [parar]);

  return { disponible: hayReconocimiento(), escuchando, error, empezar, parar };
}
