import { useEffect, useState } from 'react';
import { editarCampo, getCampos } from '../api/pecuaria';
import { getErrorMessages } from '../api/axios';
import { ErrorList, inputClass } from './ui';
import { esFeedlot } from './feedlotCampo';
import { useEstanciaOpcional } from '../context/EstanciaContext';

// De qué estancia es cada feedlot (07/12, diseño 2026-12-07-feedlot-y-campo):
// con eso, entre los dos se mueve con "Al feedlot" y "Sacar a campo". Se
// guarda al elegir.
export function FeedlotsDeEstancia() {
  const [campos, setCampos] = useState(null);
  const [errors, setErrors] = useState([]);
  const [aviso, setAviso] = useState(null);
  // La lista de estancias de toda la app (el "+", las fichas): que se entere.
  const recargarCampos = useEstanciaOpcional()?.recargarCampos;

  const cargar = () =>
    getCampos()
      .then(({ data }) => setCampos(data))
      .catch((error) => setErrors(getErrorMessages(error, 'No se pudieron cargar los campos')));
  useEffect(() => {
    cargar();
  }, []);

  if (!campos) return <ErrorList errors={errors} />;
  const feedlots = campos.filter((c) => esFeedlot(c) && c.activo !== false);
  const estancias = campos.filter((c) => !esFeedlot(c) && c.activo !== false);
  if (!feedlots.length) return null;

  async function elegir(feedlot, valor) {
    const estanciaId = valor ? Number(valor) : null;
    setErrors([]);
    try {
      await editarCampo(feedlot.id, { estanciaId });
      const estancia = estancias.find((e) => e.id === estanciaId);
      setAviso(estancia ? `Listo: ${feedlot.nombre} es de ${estancia.nombre}.` : `Listo: ${feedlot.nombre} quedó sin estancia.`);
      await cargar();
      recargarCampos?.();
    } catch (error) {
      setAviso(null);
      setErrors(getErrorMessages(error, 'No se pudo guardar'));
    }
  }

  return (
    <div className="mt-5 border-t border-suelo-200 pt-4" data-testid="feedlots-de-estancia">
      <h3 className="font-semibold">De qué estancia es cada feedlot</h3>
      <p className="mb-2 text-sm text-suelo-600">Entre una estancia y su feedlot se mueve con "Al feedlot" y "Sacar a campo", con su motivo. Al feedlot de otra estancia, con "Mover entre campos".</p>
      <ErrorList errors={errors} />
      {aviso && <p className="mb-2 text-sm text-emerald-800" role="status">{aviso}</p>}
      <ul className="space-y-2">
        {feedlots.map((f) => (
          <li key={f.id} className="flex flex-wrap items-center gap-2 text-sm">
            <span className="min-w-40 font-medium">{f.nombre}</span>
            <select value={f.estanciaId ?? ''} onChange={(e) => elegir(f, e.target.value)} aria-label={`Estancia de ${f.nombre}`} className={`${inputClass.replace('w-full', '')} w-56`}>
              <option value="">Sin estancia</option>
              {/* Es de una estancia que este usuario no ve: no mostrar "Sin estancia". */}
              {f.estanciaId != null && !estancias.some((e) => e.id === f.estanciaId) && <option value={f.estanciaId}>Una estancia que no tenés asignada</option>}
              {estancias.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.nombre}
                </option>
              ))}
            </select>
          </li>
        ))}
      </ul>
    </div>
  );
}
