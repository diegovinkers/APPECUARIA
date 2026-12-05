import { useRaza } from '../context/RazaContext';
import { SoloRaza } from './ResumenCampo';
import { coincideRaza, estiloRaza, nombreFiltro, nombreRaza, tonoDeRaza } from './razas';

// En las pantallas de carga (el "+", Mover, Registrar, Anotar evento,
// Procesos): con el filtro de raza puesto, el cartel "Solo Raza · Ver todo",
// para que nadie cargue filtrado sin darse cuenta (04/12). Sin filtro, nada.
export default function AvisoRaza() {
  const { raza, setRaza } = useRaza();
  return <SoloRaza raza={raza} onVerTodo={() => setRaza(null)} />;
}

// La ficha de un lote de la otra raza (se llega por un enlace o el historial):
// "Este lote es Wagyu: con el filtro General no se ve en las listas · Ver todo".
export function AvisoOtraRaza({ razaLote }) {
  const { raza, setRaza } = useRaza();
  if (!raza || !razaLote || coincideRaza(razaLote, raza)) return null;
  return (
    <div className={`mt-2 flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm ${estiloRaza(razaLote)}`} role="status" data-testid="otra-raza" data-tono={tonoDeRaza(razaLote)}>
      <span>
        Este lote es <strong>{nombreRaza(razaLote)}</strong>: con el filtro {nombreFiltro(raza)} no se ve en las listas.
      </span>
      <button type="button" onClick={() => setRaza(null)} className="shrink-0 rounded-md px-2 py-1 font-medium underline hover:bg-white/10">
        Ver todos
      </button>
    </div>
  );
}
