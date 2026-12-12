// El camino de pasos (eventos, 20/11): evento → animales → datos → confirmar.
// Es genérico: arriba los pasos, en el medio el paso actual y abajo, fija, la
// barra con "Atrás" y el botón para seguir. Botones de 44 px como mínimo.
//   pasos: ['Evento', 'Animales', 'Datos', 'Confirmar'] · actual: índice (0, 1...)
//   visitado: hasta qué paso se puede ir tocando el círculo (12/12: cualquiera
//     que ya pasaste, para atrás o para adelante, sin perder lo cargado).
//     Sin él, solo los anteriores.
//   onIr(i): ir a ese paso · onSeguir: el botón principal
//   onCancelar: "Cancelar" arriba, al lado del título (borra el borrador, 11/12)
export const PASOS_EVENTO = ['Evento', 'Animales', 'Datos', 'Confirmar'];

// Los procesos (nuevo proceso, etapas) siguen usando sus nombres de adentro
// ('A quién', 'Revisar'...): en pantalla se ven como los de los eventos.
const NOMBRE_VISIBLE = { Qué: 'Tipo', 'A quién': 'Animales', Revisar: 'Confirmar' };
export const nombreDePaso = (p) => NOMBRE_VISIBLE[p] ?? p;

export default function Camino({
  titulo,
  pasos = PASOS_EVENTO,
  actual,
  visitado,
  onIr,
  onSeguir,
  onCancelar,
  textoSeguir = 'Seguir',
  puedeSeguir = true,
  ocupado = false,
  ayuda,
  children,
}) {
  const hasta = Math.max(visitado ?? actual, actual);
  return (
    <main className="mx-auto flex min-h-full max-w-3xl flex-col px-4 pt-3 sm:pt-6">
      {(titulo || onCancelar) && (
        <div className="flex items-start gap-3">
          {titulo && <h1 className="min-w-0 flex-1 text-xl font-bold leading-tight sm:text-2xl">{titulo}</h1>}
          {onCancelar && (
            <button
              type="button"
              onClick={onCancelar}
              disabled={ocupado}
              className="ml-auto min-h-11 shrink-0 rounded-md border border-suelo-300 px-4 text-sm font-medium text-suelo-800 disabled:opacity-50"
            >
              Cancelar
            </button>
          )}
        </div>
      )}
      <ol className="mt-2 flex items-start gap-1 text-xs" aria-label="Pasos">
        {pasos.map((p, i) => {
          const pasado = i < actual;
          const sePuede = onIr && i !== actual && i <= hasta && !ocupado;
          const contenido = (
            <>
              <span
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
                  i === actual
                    ? 'bg-boton text-white'
                    : i <= hasta
                      ? 'border border-campo-300 bg-campo-100 text-campo-800'
                      : 'bg-suelo-200 text-suelo-700'
                }`}
              >
                {i + 1}
              </span>
              <span className={`max-w-full truncate ${i === actual ? 'font-semibold text-suelo-900' : 'text-suelo-700'}`}>{nombreDePaso(p)}</span>
            </>
          );
          return (
            <li key={p} className="flex min-w-0 flex-1 justify-center" aria-current={i === actual ? 'step' : undefined}>
              {sePuede ? (
                <button
                  type="button"
                  onClick={() => onIr(i)}
                  aria-label={`${pasado ? 'Volver a' : 'Ir a'} ${nombreDePaso(p)}`}
                  className="flex min-w-0 flex-col items-center gap-0.5 hover:underline"
                >
                  {contenido}
                </button>
              ) : (
                <span className="flex min-w-0 flex-col items-center gap-0.5">{contenido}</span>
              )}
            </li>
          );
        })}
      </ol>

      <div className="flex-1 pb-4">{children}</div>

      {onSeguir && (
        <div className="sticky bottom-0 -mx-4 mt-auto flex items-center gap-3 border-t border-suelo-200 bg-superficie px-4 py-3">
          {actual > 0 && onIr && (
            <button type="button" onClick={() => onIr(actual - 1)} className="min-h-11 rounded-md border border-suelo-300 px-4 text-sm font-medium text-suelo-800">
              Atrás
            </button>
          )}
          <span className="min-w-0 flex-1 truncate text-xs text-suelo-600">{ayuda}</span>
          <button
            type="button"
            onClick={onSeguir}
            disabled={!puedeSeguir || ocupado}
            className="min-h-11 rounded-md bg-boton px-5 text-sm font-semibold text-white hover:bg-boton-hover disabled:opacity-50"
          >
            {textoSeguir}
          </button>
        </div>
      )}
    </main>
  );
}
