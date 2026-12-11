import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getManga, getMangas } from '../api/pecuaria';
import { useEstancia } from '../context/EstanciaContext';
import { llevaManga, operacionesAbiertas, textoDesdeHora } from './manga';

const hoy = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Montevideo' });
const lotes = (n) => `${n} ${n === 1 ? 'lote' : 'lotes'}`;

// Arriba del Inicio (11/12, docs/superpowers/prompts/2026-12-11-cambios-sabado.md
// §2): las operaciones abiertas en la Manga de su estancia (o de cada una, con
// "Todas"), "Manga abierta: 3 lotes, desde las 09:40 · Seguir". Sin ninguna
// abierta, nada. Las operaciones las abre el "+" ("¿Por la Manga o derecho?").
export default function MangaAbierta() {
  const { campoId, campo, todas, esFeedlot } = useEstancia();
  const [abiertas, setAbiertas] = useState([]);

  // Depende de valores simples (no del objeto `campo`): si no, se pediría de nuevo en cada vuelta.
  const conManga = !esFeedlot && (todas || llevaManga(campo));
  useEffect(() => {
    if (!conManga || (!todas && !campoId)) return undefined;
    let vigente = true;
    const pedido = todas ? getMangas('estancias') : getManga(campoId);
    pedido.then(({ data }) => vigente && setAbiertas(operacionesAbiertas(data))).catch(() => {});
    return () => {
      vigente = false;
      setAbiertas([]);
    };
  }, [campoId, todas, conManga]);

  if (!abiertas.length) return null;
  return (
    <ul className="mb-3 space-y-1.5" aria-label="Manga abierta" data-testid="manga-abierta">
      {abiertas.map((op) => (
        <li key={op.id}>
          <Link
            to={`/pecuaria/operaciones/${op.id}`}
            className="flex items-center gap-2 rounded-lg border border-trigo-400 bg-trigo-100 px-3 py-2 text-sm hover:border-trigo-500"
          >
            <span className="min-w-0 flex-1">
              <span className="font-semibold">Manga abierta{todas && op.campo?.sigla ? ` ${op.campo.sigla}` : ''}:</span> {lotes(op.lotes)}
              {op.abierta ? `, ${textoDesdeHora(op.abierta, hoy())}` : ''}
              <span className="block truncate text-xs text-suelo-600">{op.texto}</span>
            </span>
            <span className="shrink-0 font-semibold text-campo-700">Seguir</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
