import { useEffect, useState } from 'react';
import { EVENTO_BORRADOR, borrarBorrador, hace, hayQuePreguntar, leerBorrador } from '../borrador';

// "Tenés una carga sin terminar, ¿seguís?" (11/12, borrador.js): flota arriba
// de la barra de abajo y del botón del asistente cuando hay un borrador y la
// pantalla que lo llenaba no está abierta (se cerró la app o se salió de la
// pantalla). Seguir vuelve a esa pantalla con lo cargado; Descartar lo borra.
export default function BorradorPendiente({ usuarioId, onSeguir }) {
  const [borrador, setBorrador] = useState(() => leerBorrador(usuarioId));
  const [, setVuelta] = useState(0);

  useEffect(() => {
    const leer = () => {
      setBorrador(leerBorrador(usuarioId));
      setVuelta((v) => v + 1);
    };
    leer();
    window.addEventListener(EVENTO_BORRADOR, leer);
    window.addEventListener('storage', leer);
    return () => {
      window.removeEventListener(EVENTO_BORRADOR, leer);
      window.removeEventListener('storage', leer);
    };
  }, [usuarioId]);

  if (!hayQuePreguntar(borrador)) return null;
  return (
    <section
      aria-label="Carga sin terminar"
      className="fixed inset-x-3 bottom-[calc(8.5rem+env(safe-area-inset-bottom))] z-30 rounded-xl border border-trigo-400 bg-superficie p-3 shadow-xl lg:bottom-24 lg:left-auto lg:right-6 lg:w-96 teclado:hidden"
      data-testid="borrador-pendiente"
    >
      <p className="font-semibold text-suelo-900">Tenés una carga sin terminar, ¿seguís?</p>
      <p className="mt-0.5 truncate text-sm text-suelo-600">
        {borrador.titulo || 'Una carga'} · {hace(borrador.guardado)}
      </p>
      <div className="mt-2 flex gap-2">
        <button
          type="button"
          onClick={() => onSeguir(borrador.ruta)}
          className="min-h-11 flex-1 rounded-md bg-boton px-4 text-sm font-semibold text-white hover:bg-boton-hover"
        >
          Seguir
        </button>
        <button
          type="button"
          onClick={() => borrarBorrador(usuarioId)}
          className="min-h-11 flex-1 rounded-md border border-suelo-300 px-4 text-sm font-medium text-suelo-800"
        >
          Descartar
        </button>
      </div>
    </section>
  );
}
