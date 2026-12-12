import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { getEvolucion, getEvolucionTodas, getFeedlot, getFeedlots, getResumen, getResumenTodas } from '../../api/pecuaria';
import { getErrorMessages } from '../../api/axios';
import { useEstancia } from '../../context/EstanciaContext';
import { useRaza } from '../../context/RazaContext';
import { ErrorList, Notice } from '../../components/ui';
import { formatFecha, formatNumero, formatUsdCorto } from '../../components/pecuaria';
import { AYUDA_CARGA, Cabecera, CargaPorGrupo, DivisionRaza, Seccion, SoloRaza, TablaResumen, aPotreros, ayudaTabla } from '../../components/ResumenCampo';
import {
  CategoriasGrafico,
  ElegirVista,
  Evolucion,
  GanadoPorGrupo,
  Indicadores,
  ValorPorCategoria,
  useVistaCategorias,
} from '../../components/ResumenGraficos';
import { hayDeRaza, nombreFiltro } from '../../components/razas';
import FeedlotAnalisis from '../../components/FeedlotAnalisis';
import { BotonOjo, ConPlata, PlataProvider } from '../../components/Plata';
import { Encabezado, SinEstancia } from './comun';
import { EsqueletoBloques } from '../../components/Esqueleto';
import { useVeValor } from '../../hooks/usePuede';
import { evolucionSinValor, feedlotSinValor, resumenSinValor } from '../../components/valor';

// Lo primero que se ve al entrar. Ordenado en zonas (26/11, pedido de Diego):
// - la cabecera: cabezas, potreros y hectáreas, y el valor del ganado;
// - con "Todas las estancias", una fila por estancia (tocarla la elige);
// - la tabla por categoría (CN / Verdeos / Corral / Otro);
// - la carga por grupo.
// La plata arranca tapada: se ve al tocar el ojito (PlataProvider).
//
// Para el dueño (05/12, fase 2 del pedido de Diego): debajo de la cabecera,
// kilos y carga (peso promedio, kilos, kg PV/ha, UG/ha), dónde está el
// ganado (CN contra Verdeos y la carga de todos los grupos, con un Total que
// cierra con el de arriba), por categoría (gráfico o tabla), el valor por
// categoría y la evolución en el tiempo. Con la plata tapada, una sola marca
// por bloque (al lado del título). Todo número lleva a su detalle. Respeta la
// estancia y la raza de la barra de arriba.
// Con un feedlot o "Todos los feedlots", la vista del feedlot: una tabla por
// corral (FeedlotAnalisis) y, abajo, las categorías por etapa del encierre
// (TablaResumen con las columnas que manda el servidor). No se mezcla con las
// estancias.
//
// Raza (04/12, pedido del jefe): la cabecera se parte en General | Raza y
// tocar una mitad cambia el filtro de raza de toda la app (el mismo del botón
// T / G / R de la barra de arriba; se recuerda, como la estancia). Con un
// filtro puesto, arriba sale "Solo Raza · Ver todo".
// arriba: lo que va antes de todo (en el Inicio, la Manga abierta y las pestañas).
export default function ResumenPage({ arriba = null }) {
  const location = useLocation();
  const { campoId, todas, esFeedlot } = useEstancia();
  const { raza, setRaza } = useRaza();
  const deRaza = { raza, onRaza: setRaza };

  let contenido;
  if (esFeedlot && (todas || campoId)) contenido = <ResumenFeedlot campoId={campoId} todas={todas} {...deRaza} />;
  else if (todas) contenido = <ResumenTodas {...deRaza} />;
  else if (campoId) contenido = <ResumenUna campoId={campoId} {...deRaza} />;

  return (
    <PlataProvider>
      {/* Abajo, lugar para el botón redondo del asistente (05/12: que no tape
          lo último de la página en el celular). */}
      <main className="w-full px-4 pb-4 pt-5 sm:pt-8 lg:px-6 lg:pb-10">
        {arriba}
        <Notice tone="ok">{location.state?.aviso}</Notice>
        {contenido ?? (
          <>
            <Encabezado titulo="Resumen" />
            <SinEstancia />
          </>
        )}
      </main>
    </PlataProvider>
  );
}

// Sin el título "Resumen La Gateada" (12/12): la pestaña ya dice Resumen y
// la estancia está arriba. Queda la fecha del dato, a la derecha.
function TituloResumen({ children }) {
  return (
    <div className="mb-2 flex min-h-6 items-center justify-end">
      <h1 className="sr-only">Resumen</h1>
      {children}
    </div>
  );
}

// "al 13/11/2026", a la derecha del título.
function AlDia({ fecha }) {
  if (!fecha) return null;
  return <span className="text-sm text-suelo-500">al {formatFecha(fecha)}</span>;
}

// Mientras carga, bloques grises (27/11; también al tirar para actualizar).
const Cargando = () => <EsqueletoBloques testId="esqueleto-resumen" />;

const plural = (n, uno, varios) => `${formatNumero(n)} ${n === 1 ? uno : varios}`;

// Lo de debajo del número de cabezas (05/12): los potreros, los que tienen
// ganado (o la raza elegida) y las hectáreas. Cada número lleva a Potreros.
const enlace = 'rounded underline decoration-suelo-300 decoration-dotted underline-offset-2 hover:text-campo-700 hover:decoration-campo-600';
function DetalleLugares({ lugares, raza, estancias = null }) {
  if (!lugares) return null;
  return (
    <span data-testid="detalle-lugares">
      {estancias != null && `${plural(estancias, 'estancia', 'estancias')} · `}
      <Link to="/pecuaria/potreros" className={enlace}>
        {plural(lugares.potreros, 'potrero', 'potreros')}
      </Link>
      {' · '}
      <Link to={aPotreros({ animales: 'con' })} className={enlace}>
        {formatNumero(lugares.conGanado)} con {raza ? nombreFiltro(raza) : 'ganado'}
      </Link>
      {' · '}
      <Link to={aPotreros({ orden: 'hectareas' })} className={enlace}>
        {formatNumero(lugares.hectareas)} ha
      </Link>
      {lugares.aConfirmar > 0 && (
        <>
          {' ('}
          <Link to="/pecuaria/potreros?incompletos=1" className={enlace}>
            {lugares.aConfirmar} sin ha confirmadas
          </Link>
          {')'}
        </>
      )}
    </span>
  );
}

// Lo mismo para una estancia y para todas, debajo de la cabecera (y, con
// todas, de la lista por estancia): kilos y carga, dónde está el ganado, por
// categoría, el valor por categoría y la evolución.
function CuerpoEstancia({ resumen, evolucion }) {
  const [vista, setVista] = useVistaCategorias();
  const conValor = resumen.valor?.usd > 0;
  return (
    <>
      <Seccion titulo="Kilos y carga">
        <Indicadores ind={resumen.indicadores} />
      </Seccion>

      {resumen.totales.total > 0 && (
        <Seccion titulo="Dónde está el ganado" ayuda={AYUDA_CARGA} plata={conValor}>
          {/* En la compu, la barra y la lista lado a lado. */}
          <div className="lg:grid lg:grid-cols-2 lg:items-start lg:gap-3">
            <GanadoPorGrupo totales={resumen.totales} />
            <div className="mt-3 lg:mt-0">
              <CargaPorGrupo porGrupo={resumen.porGrupo} lugares={resumen.lugares} manga={resumen.totales.MANGA} total={resumen.totales.total} />
            </div>
          </div>
        </Seccion>
      )}

      {/* En la compu, por categoría y el valor lado a lado. */}
      <div className="lg:grid lg:grid-cols-2 lg:items-start lg:gap-6">
        <Seccion
          titulo="Por categoría"
          ayuda={resumen.filas.length ? ayudaTabla(resumen) : null}
          plata={conValor && vista === 'tabla'}
          accion={resumen.filas.length ? <ElegirVista vista={vista} onCambiar={setVista} /> : null}
        >
          {vista === 'tabla' ? <TablaResumen resumen={resumen} /> : <CategoriasGrafico resumen={resumen} />}
        </Seccion>

        {conValor && (
          <Seccion
            titulo="Valor por categoría"
            plata
              >
            <ValorPorCategoria resumen={resumen} />
          </Seccion>
        )}
      </div>

      <Seccion
        titulo="Evolución"
        plata={conValor}
        ayuda={evolucion?.suficiente ? 'Sale del historial: en cada fecha, la última foto del stock de cada potrero. El valor va a los precios de hoy.' : null}
      >
        <Evolucion datos={evolucion} />
      </Seccion>
    </>
  );
}

// La evolución se pide aparte: si falla, el resto del Resumen se ve igual.
function useEvolucion(pedir, deps, veo = true) {
  const [evolucion, setEvolucion] = useState(null);
  useEffect(() => {
    setEvolucion(null);
    let vigente = true;
    pedir()
      .then(({ data }) => vigente && setEvolucion(veo ? data : evolucionSinValor(data)))
      .catch(() => vigente && setEvolucion({ suficiente: false, desde: null, puntos: [] }));
    return () => {
      vigente = false;
    };
  }, [...deps, veo]);
  return evolucion;
}

function ResumenUna({ campoId, raza, onRaza }) {
  const veo = useVeValor();
  const [resumen, setResumen] = useState(null);
  const [errors, setErrors] = useState([]);
  const evolucion = useEvolucion(() => getEvolucion(campoId, { raza }), [campoId, raza], veo);

  useEffect(() => {
    setResumen(null);
    setErrors([]);
    let vigente = true;
    getResumen(campoId, { raza })
      .then(({ data }) => vigente && setResumen(veo ? data : resumenSinValor(data)))
      .catch((error) => vigente && setErrors(getErrorMessages(error, 'No se pudo cargar el resumen')));
    return () => {
      vigente = false;
    };
  }, [campoId, raza, veo]);

  return (
    <>
      <TituloResumen>
        <AlDia fecha={resumen?.fecha} />
      </TituloResumen>
      <ErrorList errors={errors} />
      <SoloRaza raza={raza} onVerTodo={() => onRaza(null)} />
      {!resumen && !errors.length && <Cargando />}
      {resumen && (
        <>
          <Cabecera
            cabezas={formatNumero(resumen.totales.total)}
            aCabezas={aPotreros({ animales: 'con' })}
            detalle={<DetalleLugares lugares={resumen.lugares} raza={raza} />}
            valor={resumen.valor}
          >
            <DivisionRaza razas={resumen.razas} raza={raza} onElegir={onRaza} />
          </Cabecera>
          <CuerpoEstancia resumen={resumen} evolucion={evolucion} />
        </>
      )}
    </>
  );
}

// La vista del feedlot: de uno, o de todos los del usuario.
export function ResumenFeedlot({ campoId, todas, raza = null, onRaza = () => {} }) {
  const { setCampoId } = useEstancia();
  const veo = useVeValor();
  const [analisis, setAnalisis] = useState(null);
  const [resumen, setResumen] = useState(null);
  const [errors, setErrors] = useState([]);

  useEffect(() => {
    setAnalisis(null);
    setResumen(null);
    setErrors([]);
    let vigente = true;
    Promise.all([todas ? getFeedlots({ raza }) : getFeedlot(campoId, { raza }), todas ? getResumenTodas('feedlots', { raza }) : getResumen(campoId, { raza })])
      .then(([a, r]) => {
        if (!vigente) return;
        setAnalisis(veo ? a.data : feedlotSinValor(a.data));
        setResumen(veo ? r.data : resumenSinValor(r.data));
      })
      .catch((error) => vigente && setErrors(getErrorMessages(error, 'No se pudo cargar el feedlot')));
    return () => {
      vigente = false;
    };
  }, [campoId, todas, raza, veo]);

  // Con Wagyu en el feedlot (o una raza elegida), la tarjeta partida arriba.
  const conDivision = resumen && (hayDeRaza(resumen.razas) || raza);

  return (
    <>
      <TituloResumen>
        <span className="flex items-center gap-1">
          <AlDia fecha={analisis?.fecha} />
          {analisis?.totales.valorUsd > 0 && <BotonOjo />}
        </span>
      </TituloResumen>
      <ErrorList errors={errors} />
      <SoloRaza raza={raza} onVerTodo={() => onRaza(null)} />
      {conDivision && (
        <div className="mb-4 overflow-hidden rounded-xl border border-suelo-200 bg-superficie">
          <DivisionRaza razas={resumen.razas} raza={raza} onElegir={onRaza} />
        </div>
      )}
      {!analisis && !errors.length && <Cargando />}
      {analisis && <FeedlotAnalisis analisis={analisis} todas={todas} onElegir={setCampoId} />}
      {resumen && resumen.filas.length > 0 && (
        <Seccion titulo="Por categoría y etapa" ayuda={ayudaTabla(resumen)} plata={resumen.valor?.usd > 0}>
          <TablaResumen resumen={resumen} />
        </Seccion>
      )}
    </>
  );
}

function ResumenTodas({ raza, onRaza }) {
  const { setCampoId } = useEstancia();
  const [resumen, setResumen] = useState(null);
  const [errors, setErrors] = useState([]);
  const veo = useVeValor();
  const evolucion = useEvolucion(() => getEvolucionTodas('estancias', { raza }), [raza], veo);

  useEffect(() => {
    setResumen(null);
    setErrors([]);
    let vigente = true;
    getResumenTodas('estancias', { raza })
      .then(({ data }) => vigente && setResumen(veo ? data : resumenSinValor(data)))
      .catch((error) => vigente && setErrors(getErrorMessages(error, 'No se pudo cargar el resumen')));
    return () => {
      vigente = false;
    };
  }, [raza, veo]);

  // Con una raza elegida, solo las estancias que la tienen.
  const estancias = useMemo(() => (resumen?.estancias ?? []).filter((e) => !raza || e.cabezas > 0), [resumen, raza]);
  const maxCabezas = Math.max(...estancias.map((e) => e.cabezas), 1);
  const conValor = resumen?.valor?.usd > 0;

  return (
    <>
      <TituloResumen>
        <AlDia fecha={resumen?.fecha} />
      </TituloResumen>
      <ErrorList errors={errors} />
      <SoloRaza raza={raza} onVerTodo={() => onRaza(null)} />
      {!resumen && !errors.length && <Cargando />}
      {resumen && (
        <>
          <Cabecera
            cabezas={formatNumero(resumen.totales.total)}
            aCabezas={aPotreros({ animales: 'con' })}
            detalle={<DetalleLugares lugares={resumen.lugares} raza={raza} estancias={estancias.length} />}
            valor={resumen.valor}
          >
            <DivisionRaza razas={resumen.razas} raza={raza} onElegir={onRaza} />
          </Cabecera>

          {/* Por estancia: la lista es también el gráfico (la barra de cada
              una, contra la más grande). Tocar una la elige. */}
          <Seccion titulo="Por estancia" ayuda="Tocá una estancia para ver solo la suya." plata={conValor}>
            <ul
              className="divide-y divide-suelo-200 overflow-hidden rounded-xl border border-suelo-200 bg-superficie lg:grid lg:grid-cols-2 lg:gap-px lg:divide-y-0 lg:bg-suelo-200 2xl:grid-cols-4 [&>li]:bg-superficie"
              data-testid="por-estancia"
            >
              {estancias.map((e) => (
                <li key={e.id}>
                  <button type="button" onClick={() => setCampoId(e.id)} className="block w-full px-4 py-3 text-left hover:bg-campo-50">
                    <span className="flex items-center justify-between gap-3">
                      <span className="min-w-0">
                        <span className="block font-semibold">{e.nombre}</span>
                        <span className="block text-sm text-suelo-600">
                          {plural(e.potreros, 'potrero', 'potreros')}
                          {e.conGanado != null && ` · ${formatNumero(e.conGanado)} con ganado`} · {formatNumero(e.hectareas)} ha
                          <ConPlata>{e.valorUsd > 0 && <span className="whitespace-nowrap"> · USD {formatUsdCorto(e.valorUsd)}</span>}</ConPlata>
                        </span>
                      </span>
                      <span className="shrink-0 text-right">
                        <span className="block text-lg font-bold tabular-nums">{formatNumero(e.cabezas)}</span>
                        <span className="block text-sm text-suelo-600">cabezas</span>
                      </span>
                    </span>
                    <span
                      className="mt-2 block h-1.5 rounded-r bg-campo-600"
                      style={{
                        width: `${Math.max((e.cabezas / maxCabezas) * 100, 1)}%`,
                      }}
                      aria-hidden="true"
                      data-testid="barra-estancia"
                    />
                  </button>
                </li>
              ))}
            </ul>
          </Seccion>

          <CuerpoEstancia resumen={resumen} evolucion={evolucion} />
        </>
      )}
    </>
  );
}
