// "¿Por la Manga o derecho?" en las pantallas (eventos, ecografía, Al
// feedlot). Arranca sin nada marcado y hay que contestarla (revisión del
// 11/12): valor null = sin contestar, false = derecho, true = por la Manga.
// Dos opciones cortas, sin texto que explique, de 44 px de alto.
export default function PreguntaVia({ valor, onCambiar, titulo = '¿Por la Manga o derecho?' }) {
  const boton = (activo) =>
    `min-h-11 flex-1 rounded-md px-3 py-2 text-sm font-semibold ${activo ? 'bg-boton text-white shadow-sm' : 'text-suelo-800 hover:bg-suelo-300/60'}`;
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">{titulo}</p>
      <div className="flex gap-1 rounded-lg bg-suelo-200/70 p-1" role="group" aria-label="Por la Manga o derecho">
        <button type="button" aria-pressed={valor === false} onClick={() => onCambiar(false)} className={boton(valor === false)}>
          Derecho
        </button>
        <button type="button" aria-pressed={valor === true} onClick={() => onCambiar(true)} className={boton(valor === true)}>
          Pasan por la Manga
        </button>
      </div>
    </div>
  );
}
