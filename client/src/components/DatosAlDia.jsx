import { useEffect, useState } from 'react';
import { getDatosAlDia } from '../api/pecuaria';
import { getErrorMessages } from '../api/axios';
import { useEstancia } from '../context/EstanciaContext';
import { EsqueletoLista } from './Esqueleto';
import { ErrorList } from './ui';
import { celdasDeEstancia, textoSemana } from './alDia';

// Datos al día (bloque 8 de la noche del 12/12): una planilla con una fila por
// estancia. Pasto (potreros con pasto esta semana, y en el mes), lluvia (hace
// cuánto se anotó la última) y recuento (lotes contados este mes). Con una
// estancia elegida arriba, solo esa; si no, todas.
function Celda({ celda, titulo }) {
  return (
    <td
      className={`border-b border-l border-suelo-200 px-2 py-2 text-center align-top ${celda.atrasado ? 'bg-suelo-100 text-suelo-600' : 'text-suelo-900'}`}
      data-atrasado={celda.atrasado ? 'si' : undefined}
      title={titulo}
    >
      <span className="block text-sm font-semibold tabular-nums">{celda.principal}</span>
      {celda.debajo && <span className="block text-xs text-suelo-600">{celda.debajo}</span>}
    </td>
  );
}

export default function DatosAlDia() {
  const { campoId, todas, esFeedlot } = useEstancia();
  const una = !todas && !esFeedlot && campoId ? campoId : null;
  const [datos, setDatos] = useState(null);
  const [errors, setErrors] = useState([]);

  useEffect(() => {
    let vigente = true;
    setDatos(null);
    setErrors([]);
    getDatosAlDia(una)
      .then(({ data }) => vigente && setDatos(data))
      .catch((e) => vigente && setErrors(getErrorMessages(e, 'No se pudieron cargar los datos')));
    return () => {
      vigente = false;
    };
  }, [una]);

  return (
    <section aria-labelledby="titulo-datos" data-testid="datos-al-dia">
      <h1 id="titulo-datos" className="sr-only">
        Datos al día
      </h1>
      <ErrorList errors={errors} />
      {!datos && !errors.length && <EsqueletoLista filas={3} testId="esqueleto-datos" />}
      {datos && datos.estancias.length === 0 && (
        <p className="rounded-lg border border-dashed border-suelo-300 bg-superficie p-6 text-center text-sm text-suelo-600">No hay estancias para mostrar.</p>
      )}
      {datos && datos.estancias.length > 0 && (
        <>
          <p className="mb-2 text-sm text-suelo-600">{textoSemana(datos.semana)} · en gris, sin anotar hace 3 semanas o más</p>
          <div className="overflow-hidden rounded-lg border border-suelo-300 bg-superficie">
            <table className="w-full table-fixed border-separate border-spacing-0 text-sm">
              <thead className="bg-suelo-100 text-xs text-suelo-700">
                <tr>
                  <th scope="col" className="w-[22%] border-b border-suelo-200 px-2 py-2 text-left font-medium">
                    Estancia
                  </th>
                  <th scope="col" className="border-b border-l border-suelo-200 px-2 py-2 font-medium">
                    Pasto <span className="font-normal">· semana</span>
                  </th>
                  <th scope="col" className="border-b border-l border-suelo-200 px-2 py-2 font-medium">
                    Lluvia
                  </th>
                  <th scope="col" className="border-b border-l border-suelo-200 px-2 py-2 font-medium">
                    Recuento <span className="font-normal">· mes</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {datos.estancias.map((e) => {
                  const c = celdasDeEstancia(e);
                  return (
                    <tr key={e.campo.id} data-testid="fila-datos">
                      <th scope="row" className="border-b border-suelo-200 px-2 py-2 text-left align-top font-semibold text-suelo-900" title={e.campo.nombre}>
                        {e.campo.sigla}
                      </th>
                      <Celda celda={c.pasto} titulo="Potreros con pasto anotado esta semana" />
                      <Celda celda={c.lluvia} titulo="La última lluvia anotada" />
                      <Celda celda={c.recuento} titulo="Lotes con animales que se contaron este mes" />
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
