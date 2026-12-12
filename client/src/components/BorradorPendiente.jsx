import { useEffect, useState } from 'react';
import { EVENTO_BORRADOR, borrarBorrador, hace, hayQuePreguntar, leerBorrador } from '../borrador';

// "Tenés una carga sin terminar, ¿seguís?" (11/12, borrador.js): flota arriba,
// debajo de la barra de arriba (así no tapa el botón de guardar de la pantalla,
// revisión del 11/12), cuando hay un borrador y la
// pantalla que lo llenaba no está abierta (se cerró la app o se salió de la
// pantalla). Seguir vuelve a esa pantalla con lo cargado; Descartar lo borra.
// dejada: se acaba de ir de la carga tocando otra sección (noche del 12/12):
// el cartel lo dice ("La carga queda guardada para seguirla después").
export default function BorradorPendiente({ usuarioId, onSeguir, dejada = false }) {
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
      className="fixed inset-x-3 top-[calc(4rem+env(safe-area-inset-top))] z-30 rounded-xl border border-trigo-400 bg-superficie p-3 shadow-xl lg:left-auto lg:right-6 lg:top-20 lg:w-96 teclado:hidden"
      data-testid="borrador-pendiente"
    >
      <p className="font-semibold text-suelo-900">{dejada ? 'La carga queda guardada para seguirla después' : 'Tenés una carga sin terminar, ¿seguís?'}</p>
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
