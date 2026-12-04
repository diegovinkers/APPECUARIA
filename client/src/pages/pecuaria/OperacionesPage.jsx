import { useEffect, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { getManga, getMangas, getOperaciones } from '../../api/pecuaria';
import { getErrorMessages } from '../../api/axios';
import { useEstancia } from '../../context/EstanciaContext';
import { ErrorList, Notice } from '../../components/ui';
import { formatFecha, formatNumero } from '../../components/pecuaria';
import { Paginador } from '../../components/tabla';
import { EsqueletoLista } from '../../components/Esqueleto';
import { llevaManga, textoDesde, textoEnLaManga } from '../../components/manga';
import ProcesosPage from './ProcesosPage';
import { BarraAbajo, PantallaTabla, SinEstancia } from './comun';
import { mangaDeRaza } from '../../components/razas';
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

// Abajo: Operaciones (por defecto) y Procesos (diseño 2026-11-30-operaciones §7.2).
function Pestanas({ pestana, onCambiar }) {
  const opcion = (activa) => `flex-1 rounded-md px-3 py-1.5 text-sm font-semibold ${activa ? 'bg-boton text-white shadow-sm' : 'text-suelo-700 hover:bg-suelo-300/60'}`;
  return (
    <nav aria-label="Operaciones o procesos" className="flex min-w-0 flex-1 gap-1 rounded-lg bg-suelo-200/70 p-1">
      <button type="button" onClick={() => onCambiar('operaciones')} aria-pressed={pestana === 'operaciones'} className={opcion(pestana === 'operaciones')}>
        Operaciones
      </button>
      <button type="button" onClick={() => onCambiar('procesos')} aria-pressed={pestana === 'procesos'} className={opcion(pestana === 'procesos')}>
        Procesos
      </button>
    </nav>
  );
}

// La página Operaciones (barra de abajo, en lugar de Procesos). ?pestana=procesos
// muestra los procesos de siempre (Tablero / Todos), sin "+ Nuevo" (se
// empiezan desde el "+").
export default function OperacionesPage() {
  const [params, setParams] = useSearchParams();
  const pestana = params.get('pestana') === 'procesos' ? 'procesos' : 'operaciones';
  const cambiar = (p) => setParams(p === 'procesos' ? { pestana: 'procesos' } : {}, { replace: true });
  const pie = <Pestanas pestana={pestana} onCambiar={cambiar} />;
  if (pestana === 'procesos') return <ProcesosPage pie={pie} />;
  return <ListaOperaciones pie={pie} />;
}

// Arriba de todo, lo que hay en la Manga (de la estancia, o de cada una).
export function MangaArriba({ mangas, todas, raza = null }) {
  // Con el filtro de raza, solo lo de esa raza (04/12).
  const lista = (Array.isArray(mangas) ? mangas : [mangas]).filter(Boolean).map((m) => mangaDeRaza(m, raza));
  const conAnimales = lista.filter((m) => m.cabezas > 0);
  if (!conAnimales.length) {
    return (
      <p className="mb-3 shrink-0 rounded-lg border border-dashed border-suelo-300 px-3 py-2 text-sm text-suelo-600" data-testid="manga-arriba">
        {todas ? 'Mangas vacías' : 'Manga vacía'}
      </p>
    );
  }
  return (
    <ul className="mb-3 max-h-40 shrink-0 space-y-1.5 overflow-y-auto" data-testid="manga-arriba" aria-label="En la Manga">
      {conAnimales.flatMap((m) =>
        m.operaciones.map((g) => {
          const texto = (
            <>
              <span className="font-semibold">Manga{todas && m.campo?.sigla ? ` ${m.campo.sigla}` : ''}:</span> {textoEnLaManga(g.lotes)}
              <span className="text-suelo-600">
                {g.operacion ? ` · Op. #${g.operacion.id}` : ' · sin operación'}
                {g.desde ? ` · ${textoDesde(g.desde, hoy())}` : ''}
              </span>
            </>
          );
          const clase = 'block rounded-lg border border-trigo-400 bg-trigo-100 px-3 py-2 text-sm';
          return (
            <li key={`${m.campo?.id}-${g.operacion?.id ?? 'sin'}`}>
              {g.operacion ? (
                <Link to={`/pecuaria/operaciones/${g.operacion.id}`} className={`${clase} hover:border-trigo-500`}>
                  {texto}
                </Link>
              ) : (
                <span className={clase}>{texto}</span>
              )}
            </li>
          );
        }),
      )}
    </ul>
  );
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

function ListaOperaciones({ pie }) {
  const location = useLocation();
  const { campoId, campo, todas, grupo, esFeedlot } = useEstancia();
  const { raza } = useRaza();
  const [params, setParams] = useSearchParams();
  const periodo = params.get('periodo') ?? '';
  const pagina = Number(params.get('pagina')) || 1;
  const hayEstancia = Boolean(campoId || todas);
  const [datos, setDatos] = useState(null);
  const [mangas, setMangas] = useState(null);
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

  // La Manga (los feedlots no tienen).
  useEffect(() => {
    setMangas(null);
    if (!hayEstancia || esFeedlot) return undefined;
    let vigente = true;
    const pedido = todas ? getMangas('estancias') : llevaManga(campo) ? getManga(campoId) : null;
    pedido?.then(({ data }) => vigente && setMangas(data)).catch(() => vigente && setMangas(null));
    return () => {
      vigente = false;
    };
  }, [hayEstancia, campoId, todas, esFeedlot, campo]);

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

  return (
    <PantallaTabla>
      <h1 className="sr-only">Operaciones</h1>
      <Notice tone="ok">{location.state?.aviso}</Notice>
      {!hayEstancia && <SinEstancia />}
      {hayEstancia && (
        <>
          {esFeedlot ? (
            <p className="mb-3 shrink-0 text-sm text-suelo-600">Los feedlots no tienen Manga.</p>
          ) : (
            mangas && <MangaArriba mangas={mangas} todas={todas} raza={raza} />
          )}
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
            <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1">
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
      )}
      <BarraAbajo>{pie}</BarraAbajo>
    </PantallaTabla>
  );
}
