import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useEstancia } from '../context/EstanciaContext';
import usePotreros from '../hooks/usePotreros';
import { getManga, getMangas, getTiposMovimiento } from '../api/pecuaria';
import { getErrorMessages } from '../api/axios';
import { rutaEvento, rutaLluvia, rutaNuevoProceso, rutaPasto } from '../navegacion/menu';
import { ErrorList } from './ui';
import { formatNumero, queHayYUso } from './pecuaria';
import { ListaEventos } from './HojaEventos';
import Icono from './Icono';
import { filtrarBusqueda, textosPotrero } from './busqueda';
import { EsqueletoLista } from './Esqueleto';
import { cerrarTecladoConEnter } from '../hooks/useTeclado';
import {
  esManga,
  guardarPorManga,
  leerPorManga,
  llevaManga,
  operacionesAbiertas,
  rutaAManga,
  rutaEntradaManga,
  textoDesde,
  textoEnLaManga,
} from './manga';

const hoy = () => new Date().toLocaleDateString('sv-SE');

// El "+" en secciones, como en el boceto de los eventos (20/11): MOVER arriba
// (el primero, grande), ENTRA y SALE en dos columnas, y lo demás abajo, chico.
function Acciones({ acciones, onElegir }) {
  const de = (seccion) => acciones.filter((a) => (a.seccion ?? 'mover') === seccion);
  const [entra, sale, otro] = [de('entra'), de('sale'), de('otro')];
  const chico = (a) => (
    <li key={a.clave}>
      <button type="button" onClick={() => onElegir(a)} className="flex min-h-11 w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm hover:bg-suelo-100">
        <span className={TONO[a.tono] ?? 'text-campo-600'}>
          <Icono nombre={a.icono} className="h-5 w-5" />
        </span>
        <span className="font-medium">{a.texto}</span>
      </button>
    </li>
  );
  return (
    <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1">
      <p className="px-1 text-xs font-semibold uppercase tracking-wide text-suelo-500">Mover</p>
      <ul className="mt-1 space-y-1">
        {de('mover').map((a) => (
          <li key={a.clave}>
            <button
              type="button"
              onClick={() => onElegir(a)}
              className={`flex w-full items-center gap-3 rounded-lg px-3 text-left ${a.grande ? 'min-h-14 border border-campo-200 bg-campo-50 py-3 hover:bg-campo-100' : 'min-h-11 py-2 hover:bg-suelo-100'}`}
            >
              <span className={TONO[a.tono] ?? 'text-campo-600'}>
                <Icono nombre={a.icono} className={a.grande ? 'h-7 w-7' : 'h-6 w-6'} />
              </span>
              <span>
                <span className={`block font-medium ${a.grande ? 'text-base' : ''}`}>{a.texto}</span>
                {a.detalle && <span className="block text-xs text-suelo-500">{a.detalle}</span>}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {(entra.length > 0 || sale.length > 0) && (
        <div className="mt-3 grid grid-cols-2 gap-2 border-t border-suelo-200 pt-3">
          <div>
            <p className="px-1 text-xs font-semibold uppercase tracking-wide text-emerald-800">Entra</p>
            <ul className="mt-1">{entra.map(chico)}</ul>
          </div>
          <div>
            <p className="px-1 text-xs font-semibold uppercase tracking-wide text-red-700">Sale</p>
            <ul className="mt-1">{sale.map(chico)}</ul>
          </div>
        </div>
      )}
      {otro.length > 0 && <ul className="mt-2 border-t border-suelo-200 pt-2">{otro.map(chico)}</ul>}
    </div>
  );
}

const TONO = {
  salida: 'text-red-700',
  correccion: 'text-tierra-600',
};

// Los eventos del "+" (24/11): los tipos del catálogo se piden la primera vez
// que se abre la pestaña Eventos. Arriba, fijo, "Pasto de los potreros" (26/11):
// no es un tipo del catálogo (no se le hace nada a los animales).
function EventosDelMas({ contexto, onElegir }) {
  const [tipos, setTipos] = useState(null);
  const [errors, setErrors] = useState([]);
  useEffect(() => {
    getTiposMovimiento()
      .then(({ data }) => setTipos(data))
      .catch((error) => setErrors(getErrorMessages(error, 'No se pudieron cargar los eventos')));
  }, []);
  return (
    <>
      <button
        type="button"
        onClick={() => onElegir(rutaPasto(contexto))}
        className="mb-3 flex min-h-12 w-full shrink-0 items-center gap-3 rounded-lg border border-suelo-300 px-3 py-2 text-left hover:border-campo-500 hover:bg-campo-50"
      >
        <span className="text-campo-600">
          <Icono nombre="pasto" className="h-6 w-6" />
        </span>
        <span>
          <span className="block font-medium">Pasto de los potreros</span>
          <span className="block text-xs text-suelo-500">Bajo, medio o alto, sin mover ganado</span>
        </span>
      </button>
      {/* Lluvia (30/11): un número para toda la estancia, corrigiendo los potreros que se quiera. */}
      <button
        type="button"
        onClick={() => onElegir(rutaLluvia(contexto))}
        className="mb-3 flex min-h-12 w-full shrink-0 items-center gap-3 rounded-lg border border-suelo-300 px-3 py-2 text-left hover:border-campo-500 hover:bg-campo-50"
      >
        <span className="text-campo-600">
          <Icono nombre="lluvia" className="h-6 w-6" />
        </span>
        <span>
          <span className="block font-medium">Lluvia</span>
          <span className="block text-xs text-suelo-500">Cuánto llovió, para toda la estancia</span>
        </span>
      </button>
      <ErrorList errors={errors} />
      {!tipos && !errors.length && <EsqueletoLista testId="esqueleto-eventos" />}
      {tipos && <ListaEventos tipos={tipos} onElegir={(t) => onElegir(rutaEvento(t.id, contexto))} />}
    </>
  );
}

// La pestaña Procesos (operaciones, fase 3): empezar uno de los tres, con la
// modalidad ya elegida en Nuevo proceso.
function ProcesosDelMas({ procesos, onElegir }) {
  return (
    <ul className="-mx-1 min-h-0 flex-1 space-y-2 overflow-y-auto px-1">
      {procesos.map((p) => (
        <li key={p.clave}>
          <button
            type="button"
            onClick={() => onElegir(rutaNuevoProceso(p.modalidad))}
            className="flex min-h-14 w-full items-center gap-3 rounded-lg border border-campo-200 bg-campo-50 px-3 py-3 text-left hover:bg-campo-100"
          >
            <span className="text-campo-600">
              <Icono nombre={p.icono} className="h-7 w-7" />
            </span>
            <span>
              <span className="block text-base font-medium">{p.texto}</span>
              <span className="block text-xs text-suelo-500">{p.detalle}</span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

// Las operaciones con animales en la Manga, arriba de las opciones: tocarla
// abre su ficha, para seguir con ella (diseño 2026-11-30-operaciones §7.1).
function OperacionesAbiertas({ lista, conEstancia, onIr }) {
  if (!lista.length) return null;
  return (
    <ul className="mb-3 max-h-48 shrink-0 space-y-2 overflow-y-auto" aria-label="Operaciones abiertas">
      {lista.map((o) => (
        <li key={o.id}>
          <button
            type="button"
            onClick={() => onIr(`/pecuaria/operaciones/${o.id}`)}
            className="w-full rounded-lg border border-trigo-400 bg-trigo-100 px-3 py-2 text-left hover:border-trigo-500"
          >
            <span className="block text-xs font-semibold uppercase tracking-wide text-trigo-600">Operación abierta</span>
            <span className="block font-medium">
              #{o.id} {o.titulo}
              <span className="font-normal text-suelo-600">
                {conEstancia && o.campo?.sigla ? ` · ${o.campo.sigla}` : ''} · en la Manga {textoDesde(o.desde, hoy())}
              </span>
            </span>
            <span className="block text-sm text-suelo-700">{o.texto}</span>
            <span className="mt-1 block text-sm font-semibold text-campo-700">Seguir con esta operación →</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

// "¿Por la Manga o derecho?" (diseño 2026-11-30-operaciones §7.1). Arranca
// marcada la última respuesta de este celular. Si la estancia tiene
// operaciones abiertas, "Por la Manga" puede sumar a una de ellas.
function PreguntaManga({ que, abiertas, onDerecho, onManga }) {
  const [preferida] = useState(() => leerPorManga() ?? 'derecho');
  const opcion = (marcada) =>
    `flex min-h-12 w-full items-center gap-3 rounded-lg border px-3 py-2.5 text-left ${marcada ? 'border-campo-500 bg-campo-50 ring-1 ring-campo-500' : 'border-suelo-300 hover:border-campo-500 hover:bg-campo-50'}`;
  return (
    <div className="-mx-1 min-h-0 flex-1 space-y-2 overflow-y-auto px-1" data-testid="pregunta-manga">
      {que && <p className="px-1 pb-1 text-sm text-suelo-600">{que}</p>}
      <button type="button" onClick={onDerecho} aria-pressed={preferida === 'derecho'} className={opcion(preferida === 'derecho')}>
        <span className="text-campo-600">
          <Icono nombre="movimientos" className="h-6 w-6" />
        </span>
        <span>
          <span className="block font-medium">Derecho</span>
          <span className="block text-xs text-suelo-500">Como siempre, en un solo paso</span>
        </span>
      </button>
      <button type="button" onClick={() => onManga(null)} aria-pressed={preferida === 'manga'} className={opcion(preferida === 'manga')}>
        <span className="text-campo-600">
          <Icono nombre="multiple" className="h-6 w-6" />
        </span>
        <span>
          <span className="block font-medium">Por la Manga{abiertas.length ? ': operación nueva' : ''}</span>
          <span className="block text-xs text-suelo-500">Primero van a la Manga; ahí seguís con lo demás</span>
        </span>
      </button>
      {abiertas.map((o) => (
        <button key={o.id} type="button" onClick={() => onManga(o.id)} className={opcion(false)}>
          <span className="text-trigo-600">
            <Icono nombre="mas" className="h-6 w-6" />
          </span>
          <span>
            <span className="block font-medium">
              Por la Manga: sumar a la #{o.id} · {o.titulo}
            </span>
            <span className="block text-xs text-suelo-500">En la Manga: {o.texto}</span>
          </span>
        </button>
      ))}
    </div>
  );
}

// "120 Terneros · en la Manga (Op. #45)".
function textoManga(p) {
  const lotes = p.stock?.lotes ?? [];
  const ops = [...new Set(lotes.map((l) => l.operacionId).filter(Boolean))];
  return `${textoEnLaManga(lotes)} · en la Manga${ops.length ? ` (${ops.map((id) => `Op. #${id}`).join(', ')})` : ''}`;
}

const VISTAS = [
  { clave: 'mover', texto: 'Movimientos', ayuda: 'Cambian de lugar, entran o salen.' },
  { clave: 'eventos', texto: 'Eventos', ayuda: 'Les hiciste algo y siguen donde estaban.' },
  { clave: 'procesos', texto: 'Procesos', ayuda: 'Empezar una inseminación, un entore o una transferencia.' },
];

// La hoja del botón "+": todo lo que se registra, en un solo lugar (24/11).
// Arriba, Movimientos / Eventos / Procesos. Movimientos: qué → en qué potrero
// → (si hace falta) qué lote → (si pasa por la Manga) "¿Por la Manga o
// derecho?", y lleva a la pantalla que ya existe para eso. Eventos: el tipo, y
// el camino de 4 pasos (arranca con el potrero o el lote de la ficha donde
// estabas: `contexto`). Procesos: los tres que se pueden empezar.
// `inicial`: con qué pestaña abre.
// En el celular sube desde abajo; en la compu es una ventana al medio.
export default function HojaRegistrar({ acciones, onCerrar, eventos = false, procesos = [], contexto = {}, inicial = 'mover' }) {
  const navigate = useNavigate();
  const vistas = VISTAS.filter((v) => v.clave === 'mover' || (v.clave === 'eventos' && eventos) || (v.clave === 'procesos' && procesos.length > 0));
  const [vista, setVista] = useState(vistas.some((v) => v.clave === inicial) ? inicial : 'mover');
  const estancia = useEstancia();
  // Con "Todas las estancias" o "Todos los feedlots" elegido, primero se pide
  // cuál (de ese grupo).
  const [elegida, setElegida] = useState(null);
  const campoId = estancia.todas ? elegida?.id : estancia.campoId;
  const campo = estancia.todas ? elegida : estancia.campo;
  const [accion, setAccion] = useState(null);
  const [potrero, setPotrero] = useState(null);
  const [busqueda, setBusqueda] = useState('');
  // La Manga (operaciones, fase 3). `pregunta`: el lote elegido, esperando
  // "¿Por la Manga o derecho?"; `via`: en una entrada, 'derecho' ya contestado.
  const [pregunta, setPregunta] = useState(null);
  const [via, setVia] = useState(null);
  const conManga = llevaManga(campo);
  const { potreros, errors } = usePotreros(accion ? campoId : null, false, 'estancias', { conManga: accion?.manga === 'lote' && conManga });

  // Las operaciones abiertas (con animales en la Manga) de la estancia, o de todas.
  const [mangas, setMangas] = useState(null);
  const campoArriba = estancia.campo;
  useEffect(() => {
    if (estancia.esFeedlot) return undefined;
    let pedido = null;
    if (estancia.todas) pedido = getMangas('estancias');
    else if (estancia.campoId && llevaManga(campoArriba)) pedido = getManga(estancia.campoId);
    if (!pedido) return undefined;
    let vigente = true;
    pedido.then(({ data }) => vigente && setMangas(data)).catch(() => vigente && setMangas(null));
    return () => {
      vigente = false;
    };
  }, [estancia.todas, estancia.campoId, estancia.esFeedlot, campoArriba]);
  const abiertas = useMemo(() => operacionesAbiertas(mangas), [mangas]);
  const abiertasDelCampo = abiertas.filter((o) => o.campo?.id === campoId);

  useEffect(() => {
    const tecla = (e) => e.key === 'Escape' && onCerrar();
    document.addEventListener('keydown', tecla);
    return () => document.removeEventListener('keydown', tecla);
  }, [onCerrar]);

  const lista = useMemo(() => {
    if (!potreros) return [];
    const sirven = potreros.filter((p) => accion?.pide !== 'lote' || (p.stock?.lotes ?? []).length >= (accion.minLotes ?? 1));
    return filtrarBusqueda(sirven, busqueda, textosPotrero);
  }, [potreros, busqueda, accion]);

  // Con el lote elegido: si va la pregunta, se pregunta; si no, derecho.
  // Un lote que ya está en la Manga sigue en su operación (no pregunta).
  function irALote(p, loteId) {
    if (accion.manga === 'lote' && conManga && !esManga(p)) return setPregunta({ potrero: p, loteId });
    navigate(accion.destino(p.id, loteId));
  }

  function elegirPotrero(p) {
    const lotes = p.stock?.lotes ?? [];
    if (accion.pide === 'potrero') return navigate(accion.destino(p.id));
    if (lotes.length === 1 && !accion.minLotes) return irALote(p, lotes[0].loteId);
    setPotrero(p);
  }

  function derecho() {
    guardarPorManga('derecho');
    if (accion.manga === 'entrada') setVia('derecho');
    else navigate(accion.destino(pregunta.potrero.id, pregunta.loteId));
  }

  function porManga(operacionId) {
    guardarPorManga('manga');
    if (accion.manga === 'entrada') navigate(rutaEntradaManga({ campoId, tipo: accion.tipo, operacionId }));
    else navigate(rutaAManga({ potreroId: pregunta.potrero.id, loteId: pregunta.loteId, sigue: accion.sigue, operacionId }));
  }

  function volver() {
    if (pregunta) setPregunta(null);
    else if (potrero) setPotrero(null);
    else if (via) setVia(null);
    else if (estancia.todas && elegida) {
      setElegida(null);
      setBusqueda('');
    } else {
      setAccion(null);
      setBusqueda('');
    }
  }

  const pideEstancia = accion && estancia.todas && !elegida;
  // Una entrada pregunta antes del potrero (por la Manga no lo pide).
  const preguntaEntrada = Boolean(accion && !pideEstancia && accion.manga === 'entrada' && conManga && via !== 'derecho');
  const preguntando = Boolean(pregunta) || preguntaEntrada;
  let titulo = 'Registrar';
  if (pideEstancia) titulo = estancia.esFeedlot ? '¿En qué feedlot?' : '¿En qué estancia?';
  else if (accion && !potrero) titulo = accion.pregunta;
  if (potrero) titulo = accion.pideLote ?? `¿Qué lote de ${potrero.nombre}?`;
  if (preguntando) titulo = '¿Por la Manga o derecho?';
  const loteDePregunta = pregunta && (pregunta.potrero.stock?.lotes ?? []).find((l) => l.loteId === pregunta.loteId);
  let que = null;
  if (pregunta) {
    const delLote = loteDePregunta ? `${loteDePregunta.lote} (${formatNumero(loteDePregunta.cabezas)} ${loteDePregunta.categoria})` : 'el lote';
    que = `${accion.texto}: ${delLote}, de ${pregunta.potrero.nombre}`;
  } else if (preguntaEntrada) que = `${accion.texto}${campo ? ` en ${campo.nombre}` : ''}`;

  return (
    // sigue-teclado: con el teclado abierto (buscar potrero), la hoja queda arriba de él.
    <div className="sigue-teclado fixed inset-0 z-50 flex items-end justify-center lg:items-center">
      <button type="button" aria-label="Cerrar" onClick={onCerrar} className="absolute inset-0 bg-black/40" />
      <div
        role="dialog"
        aria-label={titulo}
        className="relative flex max-h-[85%] w-full flex-col rounded-t-2xl bg-superficie px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3 teclado:max-h-full teclado:pb-3 lg:max-w-md lg:rounded-2xl lg:pb-5"
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-suelo-300 lg:hidden" aria-hidden="true" />
        <div className="mb-2 flex items-center gap-2">
          {accion && (
            <button type="button" onClick={volver} aria-label="Volver" className="-ml-1 rounded-md p-1 text-campo-600 hover:bg-campo-50">
              <Icono nombre="atras" />
            </button>
          )}
          <h2 className="flex-1 text-base font-semibold">{titulo}</h2>
          <button type="button" onClick={onCerrar} aria-label="Cerrar" className="rounded-md p-1 text-suelo-500 hover:bg-suelo-200/70">
            <Icono nombre="cerrar" />
          </button>
        </div>

        {!accion && vistas.length > 1 && (
          <>
            <nav aria-label="Qué registrar" className="flex gap-1 rounded-lg bg-suelo-200/70 p-1">
              {vistas.map((v) => (
                <button
                  key={v.clave}
                  type="button"
                  onClick={() => setVista(v.clave)}
                  aria-pressed={vista === v.clave}
                  className={`flex-1 rounded-md px-2 py-1.5 text-sm font-semibold ${vista === v.clave ? 'bg-boton text-white shadow-sm' : 'text-suelo-700 hover:bg-suelo-300/60'}`}
                >
                  {v.texto}
                </button>
              ))}
            </nav>
            <p className="mb-2 mt-1.5 px-1 text-xs text-suelo-500">{vistas.find((v) => v.clave === vista).ayuda}</p>
          </>
        )}

        {!accion && vista !== 'procesos' && <OperacionesAbiertas lista={abiertas} conEstancia={estancia.todas} onIr={(ruta) => navigate(ruta)} />}
        {!accion && vista === 'mover' && <Acciones acciones={acciones} onElegir={(a) => (a.pide ? setAccion(a) : navigate(a.destino()))} />}
        {!accion && vista === 'eventos' && <EventosDelMas contexto={contexto} onElegir={(ruta) => navigate(ruta)} />}
        {!accion && vista === 'procesos' && <ProcesosDelMas procesos={procesos} onElegir={(ruta) => navigate(ruta)} />}

        {pideEstancia && (
          <ul className="-mx-1 divide-y divide-suelo-200">
            {(estancia.camposDelGrupo ?? estancia.campos ?? []).map((c) => (
              <li key={c.id}>
                <button type="button" onClick={() => setElegida(c)} className="w-full px-2 py-3 text-left font-medium hover:bg-suelo-100">
                  {c.nombre}
                </button>
              </li>
            ))}
          </ul>
        )}

        {preguntando && <PreguntaManga que={que} abiertas={abiertasDelCampo} onDerecho={derecho} onManga={porManga} />}

        {accion && !pideEstancia && !potrero && !preguntando && (
          <>
            <ErrorList errors={errors} />
            {!campoId && <p className="py-4 text-sm text-suelo-600">Todavía no hay estancias cargadas.</p>}
            {campoId && (
              <>
                <label className="mb-2 flex items-center gap-2 rounded-md border border-suelo-300 bg-superficie px-3 py-2">
                  <Icono nombre="buscar" className="h-4 w-4 text-suelo-500" />
                  <input
                    value={busqueda}
                    onChange={(e) => setBusqueda(e.target.value)}
                    enterKeyHint="search"
                    onKeyDown={cerrarTecladoConEnter}
                    placeholder={`Buscar potrero en ${campo?.nombre ?? 'la estancia'}`}
                    aria-label="Buscar potrero"
                    className="w-full bg-transparent text-sm outline-none placeholder:text-suelo-400"
                  />
                </label>
                {!potreros && !errors.length && <EsqueletoLista testId="esqueleto-potreros-hoja" />}
                {potreros && lista.length === 0 && (
                  <p className="py-4 text-sm text-suelo-600">
                    {busqueda ? 'Ningún potrero coincide.' : 'No hay potreros con animales.'}
                  </p>
                )}
                <ul className="-mx-1 min-h-0 flex-1 divide-y divide-suelo-200 overflow-y-auto">
                  {lista.map((p) => (
                    <li key={p.id}>
                      <button
                        type="button"
                        onClick={() => elegirPotrero(p)}
                        className={`flex w-full items-baseline justify-between gap-3 px-2 py-2.5 text-left hover:bg-suelo-100 ${esManga(p) ? 'bg-trigo-100/50' : ''}`}
                      >
                        <span className="min-w-0">
                          <span className="block font-medium">{p.nombre}</span>
                          {/* Cabezas de qué (por categoría) y el uso del potrero; en la Manga, de qué operación. */}
                          <span className="block text-xs text-suelo-500">{esManga(p) ? textoManga(p) : queHayYUso(p)}</span>
                        </span>
                        <span className="shrink-0 text-sm text-suelo-500">{formatNumero(p.stock?.cabezas ?? 0)} cab</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </>
        )}

        {potrero && !preguntando && (
          <ul className="-mx-1 min-h-0 flex-1 divide-y divide-suelo-200 overflow-y-auto">
            {potrero.stock.lotes.map((l) => (
              <li key={l.loteId}>
                <button
                  type="button"
                  onClick={() => irALote(potrero, l.loteId)}
                  className="flex w-full items-center justify-between gap-3 px-2 py-2.5 text-left hover:bg-suelo-100"
                >
                  <span>
                    <span className="block font-medium">{l.lote}</span>
                    <span className="block text-xs text-suelo-500">
                      {l.categoria}
                      {l.partidasTexto ? ` · ${l.partidasTexto}` : ''}
                      {l.operacionId ? ` · Operación #${l.operacionId}` : ''}
                    </span>
                  </span>
                  <span className="text-sm text-suelo-500">{formatNumero(l.cabezas)} cab</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
