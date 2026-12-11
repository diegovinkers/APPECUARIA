import { useEffect, useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { getOperaciones } from '../../api/pecuaria';
import { getErrorMessages } from '../../api/axios';
import { useEstancia } from '../../context/EstanciaContext';
import { ErrorList } from '../../components/ui';
import { formatFecha, formatNumero } from '../../components/pecuaria';
import { Paginador } from '../../components/tabla';
import { EsqueletoLista } from '../../components/Esqueleto';
import { textoDesde } from '../../components/manga';
import { SinEstancia } from './comun';
import { useRaza } from '../../context/RazaContext';

const hoy = () => new Date().toLocaleDateString('sv-SE');

// El período de la lista: Todo, los últimos 7 días o este mes.
export const PERIODOS = [
  { clave: '', texto: 'Todo' },
  { clave: '7', texto: '7 días' },
  { clave: 'mes', texto: 'Este mes' },
];
export function rangoPeriodo(clave, hoyISO) {
  if (clave === '7') {
    const d = new Date(`${hoyISO}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - 6);
    return { desde: d.toISOString().slice(0, 10), hasta: hoyISO };
  }
  if (clave === 'mes') return { desde: `${hoyISO.slice(0, 7)}-01`, hasta: hoyISO };
  return {};
}

// "EG", "EG → ER" (un entre campos).
const estancias = (op) => [op.campo?.sigla, op.campoDestino?.sigla].filter(Boolean).join(' → ');
const pasos = (n) => `${n} ${n === 1 ? 'paso' : 'pasos'}`;

// Desde el 11/12 (cambios del sábado §3) Operaciones no está en la barra de
// abajo: la lista es la pestaña Operaciones de Historial (ListaOperaciones) y
// las abiertas van arriba del Inicio (components/MangaAbierta.jsx). Las viejas
// direcciones redirigen: /pecuaria/operaciones → Historial, y ?pestana=procesos
// → /pecuaria/procesos.
export function RedirigirOperaciones() {
  const [params] = useSearchParams();
  if (params.get('pestana') === 'procesos') return <Navigate to="/pecuaria/procesos" replace />;
  const resto = new URLSearchParams(params);
  resto.set('ver', 'operaciones');
  return <Navigate to={`/pecuaria/historial?${resto}`} replace />;
}

// Una operación de la lista.
export function FilaOperacion({ op, todas }) {
  const abierta = op.estado === 'ABIERTA';
  return (
    <li>
      <Link to={`/pecuaria/operaciones/${op.id}`} className="flex items-start justify-between gap-3 px-2 py-2.5 hover:bg-suelo-100" data-testid="fila-operacion">
        <span className="min-w-0">
          <span className="block truncate font-medium">
            #{op.id} {op.titulo ?? 'Operación'}
          </span>
          <span className="block text-xs text-suelo-500">
            {formatFecha(op.fecha)}
            {todas || op.campoDestino ? ` · ${estancias(op)}` : ''} · {pasos(op.pasos)}
          </span>
        </span>
        {abierta ? (
          <span className="shrink-0 text-right text-sm">
            <span className="block font-semibold text-trigo-600">{formatNumero(op.cabezasEnManga)} en la Manga</span>
            {op.desde && <span className="block text-xs text-suelo-500">{textoDesde(op.desde, hoy())}</span>}
          </span>
        ) : (
          <span className="shrink-0 text-xs text-suelo-500">cerrada</span>
        )}
      </Link>
    </li>
  );
}

// La lista de operaciones (pestaña Operaciones de Historial): el período,
// las abiertas arriba y las cerradas de varios pasos abajo, de a 50.
export function ListaOperaciones() {
  const { campoId, todas, grupo } = useEstancia();
  const { raza } = useRaza();
  const [params, setParams] = useSearchParams();
  const periodo = params.get('periodo') ?? '';
  const pagina = Number(params.get('pagina')) || 1;
  const hayEstancia = Boolean(campoId || todas);
  const [datos, setDatos] = useState(null);
  const [errors, setErrors] = useState([]);

  useEffect(() => {
    if (!hayEstancia) return undefined;
    let vigente = true;
    setDatos(null);
    setErrors([]);
    getOperaciones({ ...(!todas && { campoId }), ...rangoPeriodo(periodo, hoy()), pagina, ...(raza && { raza }) }, grupo)
      .then(({ data }) => vigente && setDatos(data))
      .catch((error) => vigente && setErrors(getErrorMessages(error, 'No se pudieron cargar las operaciones')));
    return () => {
      vigente = false;
    };
  }, [hayEstancia, campoId, todas, grupo, periodo, pagina, raza]);

  const poner = (cambios) =>
    setParams(
      (actual) => {
        const nuevo = new URLSearchParams(actual);
        for (const [k, v] of Object.entries(cambios)) v ? nuevo.set(k, String(v)) : nuevo.delete(k);
        return nuevo;
      },
      { replace: true },
    );
  const chip = (activo) => `rounded-full px-3 py-1 text-sm ${activo ? 'bg-boton text-white' : 'bg-suelo-200/70 text-suelo-700 hover:bg-suelo-300/60'}`;

  if (!hayEstancia) return <SinEstancia />;
  return (
    <>
      <div className="mb-2 flex shrink-0 flex-wrap gap-1.5" role="group" aria-label="Período">
        {PERIODOS.map((p) => (
          <button key={p.clave} type="button" aria-pressed={periodo === p.clave} onClick={() => poner({ periodo: p.clave, pagina: '' })} className={chip(periodo === p.clave)}>
            {p.texto}
          </button>
        ))}
      </div>
      <ErrorList errors={errors} />
      {!datos && !errors.length && <EsqueletoLista filas={5} testId="esqueleto-operaciones" />}
      {datos && (
        <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1" data-testid="lista-operaciones">
          {datos.abiertas.length > 0 && (
            <section aria-label="Abiertas">
              <h2 className="px-1 text-xs font-semibold uppercase tracking-wide text-trigo-600">Abiertas</h2>
              <ul className="divide-y divide-suelo-200">
                {datos.abiertas.map((op) => (
                  <FilaOperacion key={op.id} op={op} todas={todas} />
                ))}
              </ul>
            </section>
          )}
          <section aria-label="Cerradas" className={datos.abiertas.length ? 'mt-3' : ''}>
            <h2 className="px-1 text-xs font-semibold uppercase tracking-wide text-suelo-500">Cerradas</h2>
            {datos.cerradas.length === 0 ? (
              <p className="px-1 py-3 text-sm text-suelo-600">
                {datos.abiertas.length ? 'Ninguna en este período.' : 'Todavía no hay operaciones de varios pasos: lo que pasa por la Manga, los traslados entre campos y los movimientos múltiples.'}
              </p>
            ) : (
              <ul className="divide-y divide-suelo-200">
                {datos.cerradas.map((op) => (
                  <FilaOperacion key={op.id} op={op} todas={todas} />
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
      {datos && <Paginador pagina={datos.pagina} total={datos.paginas} onCambiar={(n) => poner({ pagina: n > 1 ? n : '' })} />}
    </>
  );
}
