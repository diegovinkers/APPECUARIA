import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { anularUltimoPaso, getOperacion, revertirOperacion, salidaRapida } from '../../api/pecuaria';
import { getErrorMessages } from '../../api/axios';
import usePuede from '../../hooks/usePuede';
import { useAuth } from '../../context/AuthContext';
import { veTodas } from '../../navegacion/menu';
import { ErrorList, Notice, inputClass } from '../../components/ui';
import { formatFecha, formatNumero } from '../../components/pecuaria';
import { EsqueletoFicha } from '../../components/Esqueleto';
import { nombreOperacion } from '../../components/manga';
import { useEstancia } from '../../context/EstanciaContext';
import { esFamiliaVisible, rutaAlFeedlot, tienePareja } from '../../components/feedlotCampo';
import ConfirmarConMotivo from '../../components/ConfirmarConMotivo';
import { nombreLote } from '../../components/lotes';

const etiqueta = 'block text-sm text-suelo-600';

// Un renglón de un paso: "En la Manga: 10 Vacas · 26-25", "Manga → 10.3: 10 Vacas · 26-25"
// (sin "Manga → —", revisión del 11/12).
const lugar = (nombre) => (nombre === 'Manga' ? 'la Manga' : nombre);
export function textoRenglon(r) {
  const tramo = r.desde && r.hasta ? `${r.desde} → ${r.hasta}` : r.desde ? `En ${lugar(r.desde)}` : r.hasta ? `A ${lugar(r.hasta)}` : '';
  const que = [`${formatNumero(r.cabezas)}${r.categoria ? ` ${r.categoria}` : ''}`, r.lote].filter(Boolean).join(' · ');
  return tramo ? `${tramo}: ${que}` : que;
}

// Las acciones de un lote que está en la Manga: cada una lleva a la pantalla
// de siempre, con el lote ya elegido (el paso va solo a esta operación, por
// el lote). Diseño 2026-11-30-operaciones §7.2.
//   viaje: el viaje a otra estancia, solo para quien ve todas (Diego, 01/12).
//   feedlot: la estancia tiene feedlot (07/12): "Al feedlot", a un corral.
export function accionesDelLote({ mangaId, campoId, loteId, viaje = true, feedlot = false }) {
  const acciones = [
    { clave: 'sacar', texto: 'Sacar a un potrero', ruta: `/pecuaria/mover?potrero=${mangaId}&lote=${loteId}` },
    ...(feedlot ? [{ clave: 'feedlot', texto: 'Al feedlot', ruta: rutaAlFeedlot(loteId) }] : []),
    { clave: 'evento', texto: 'Anotar evento', ruta: `/pecuaria/eventos/nuevo?potrero=${mangaId}&lote=${loteId}` },
    { clave: 'categoria', texto: 'Cambiar categoría', ruta: `/pecuaria/mover?potrero=${mangaId}&lote=${loteId}&cambio=categoria` },
    { clave: 'salida', texto: 'Venta o muerte', ruta: `/pecuaria/registrar?efecto=SALE&potrero=${mangaId}&lote=${loteId}` },
    { clave: 'viaje', texto: 'Viaje a otra estancia', ruta: `/pecuaria/mover-entre-campos?campo=${campoId}&potrero=${mangaId}&lote=${loteId}` },
  ];
  return viaje ? acciones : acciones.filter((a) => a.clave !== 'viaje');
}

// La ficha de una operación (/pecuaria/operaciones/:id): sus pasos, lo que
// tiene en la Manga y qué se puede hacer. Lo que queda en la Manga tiene tres
// salidas rápidas (volver a su potrero, no está, murió). Abajo, anular el
// último paso o revertir toda la operación.
export default function OperacionPage() {
  const { id } = useParams();
  const location = useLocation();
  const puedo = usePuede();
  const { user } = useAuth();
  const todas = veTodas(user);
  const { campos } = useEstancia();
  // Cada uno actúa en su estancia (Diego, 01/12); quien ve todas, en todas.
  const actuaEn = (campoId) => todas || (user?.campoIds ?? []).includes(campoId);
  const [op, setOp] = useState(null);
  const [errors, setErrors] = useState([]);
  const [aviso, setAviso] = useState(location.state?.aviso ?? null);
  const [ocupado, setOcupado] = useState(false);
  // La ventana de deshacer abierta: 'ultimo' (el último paso) o 'todo'.
  const [deshacer, setDeshacer] = useState(null);

  const cargar = useCallback(
    () =>
      getOperacion(id)
        .then(({ data }) => setOp(data))
        .catch((error) => setErrors(getErrorMessages(error, 'No se pudo cargar'))),
    [id],
  );
  useEffect(() => {
    setOp(null);
    cargar();
  }, [cargar]);

  async function hacer(accion, texto) {
    setErrors([]);
    setOcupado(true);
    try {
      await accion();
      setAviso(texto);
      await cargar();
    } catch (error) {
      setErrors(getErrorMessages(error, 'No se pudo hacer'));
    } finally {
      setOcupado(false);
    }
  }

  if (!op) {
    return (
      <main className="w-full px-4 lg:px-6 py-6">
        <ErrorList errors={errors} />
        {!errors.length && <EsqueletoFicha testId="esqueleto-operacion" />}
      </main>
    );
  }

  const abierta = op.estado === 'ABIERTA';
  const registra = puedo('pecuaria:CREAR') && !op.revertida;
  // Deshacer una operación que tocó más de una estancia: solo quien ve todas,
  // o quien tiene una estancia y su feedlot (Al feedlot, Sacar a campo).
  const idsOp = [op.campo?.id, op.campoDestino?.id, ...(op.camposDestino ?? []).map((c) => c.id)];
  const variasEstancias = new Set(idsOp.filter((id) => id != null)).size > 1;
  const anula = puedo('pecuaria:ANULAR') && (todas || !variasEstancias || esFamiliaVisible(campos, idsOp));
  const volverA = new Map((op.acciones?.salidas ?? []).map((s) => [s.loteId, s.volverA]));
  // Cerrada no lleva marca (el título ya lo dice todo); en curso o revertida, sí.
  const estado = op.revertida ? 'revertida' : abierta ? 'en curso' : null;
  const colorEstado = op.revertida ? 'bg-red-500/15 text-red-800' : 'bg-trigo-100 text-trigo-600';
  const estancias = [op.campo?.nombre, op.camposDestino?.length ? op.camposDestino.map((c) => c.nombre).join(', ') : op.campoDestino?.nombre].filter(Boolean);

  return (
    <main className="w-full px-4 lg:px-6 py-5 sm:py-8">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold leading-tight sm:text-3xl">{nombreOperacion(op)}</h1>
          {estancias.length > 0 && <p className="text-sm text-suelo-600">{estancias.join(' → ')}</p>}
        </div>
        {estado && (
          <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${colorEstado}`} data-testid="estado-operacion">
            {estado}
          </span>
        )}
      </div>
      <div className="mt-3">
        <Notice tone="ok">{aviso}</Notice>
        <ErrorList errors={errors} />
      </div>
      {op.procesoId && (
        <p className="mb-3 text-sm">
          <Link to={`/pecuaria/procesos/${op.procesoId}`} className="text-campo-700 hover:underline">
            Ver el proceso →
          </Link>
        </p>
      )}

      {op.enManga.length > 0 && (
        <section aria-label="En la Manga" className="mb-4 space-y-3">
          {op.enManga.map((g) => (
            <div key={g.mangaId} className="rounded-lg border border-trigo-400 bg-trigo-100 p-3">
              <h2 className="font-semibold">
                En la Manga{op.campoDestino ? ` de ${g.campo?.nombre}` : ''}: {formatNumero(g.cabezas)} cab
              </h2>
              <ul className="mt-2 space-y-2">
                {g.lotes.map((l) => (
                  <LoteEnManga
                    key={l.loteId}
                    lote={l}
                    manga={g}
                    volverA={volverA.get(l.loteId) ?? null}
                    registra={registra && actuaEn(g.campo?.id)}
                    viaje={todas}
                    feedlot={tienePareja(campos, (campos ?? []).find((c) => c.id === g.campo?.id))}
                    ocupado={ocupado}
                    onSalida={(datos, texto) => hacer(() => salidaRapida(op.id, { loteId: l.loteId, ...datos }), texto)}
                  />
                ))}
              </ul>
            </div>
          ))}
        </section>
      )}
      {abierta && op.enManga.length === 0 && <p className="mb-4 text-sm text-suelo-600">No queda nada en la Manga.</p>}

      <section aria-label="Lo que se hizo">
        <h2 className="text-sm font-semibold text-suelo-700">Lo que se hizo</h2>
        <ol className="mt-1 divide-y divide-suelo-200 rounded-lg border border-suelo-200 bg-superficie">
          {op.pasos.map((p) => (
            <li key={p.clave ?? p.paso} className={`flex items-start gap-2 px-3 py-2 text-sm ${p.anulado ? 'text-suelo-400' : ''}`} data-testid="paso-operacion">
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-campo-100 text-xs font-bold text-campo-800">{p.paso}</span>
              <span className="min-w-0 flex-1">
                <span className={`block font-medium ${p.anulado ? 'line-through' : ''}`}>
                  {p.texto}
                  <span className="font-normal text-suelo-500"> · {formatFecha(p.fecha)}</span>
                </span>
                {p.anulado && <span className="block text-xs text-suelo-500">Anulado</span>}
                {p.renglones.map((r, i) => (
                  <span key={i} className={`block text-xs ${r.anulado ? 'line-through' : 'text-suelo-600'}`}>
                    {textoRenglon(r)}
                  </span>
                ))}
              </span>
              <span className="shrink-0 font-semibold tabular-nums">{formatNumero(p.cabezas)}</span>
            </li>
          ))}
        </ol>
      </section>

      {/* Deshacer (jefe): botones de 44 px, separados; revertir todo, dentro de "Más opciones" (12/12). */}
      {anula && (op.acciones?.puedeAnularUltimo || op.acciones?.puedeRevertir) && (
        <section aria-label="Deshacer" className="mt-6 space-y-4 border-t border-suelo-200 pt-4 text-sm">
          {op.acciones.puedeAnularUltimo && (
            <button
              type="button"
              disabled={ocupado}
              onClick={() => setDeshacer('ultimo')}
              className="min-h-11 rounded-md border border-tierra-500 px-4 font-medium text-tierra-600 hover:bg-tierra-50 disabled:opacity-50"
            >
              Anular el último paso
            </button>
          )}
          {op.acciones.puedeRevertir && (
            <details className="group">
              <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1 font-medium text-suelo-700">
                <span className="transition-transform group-open:rotate-90">›</span> Más opciones
              </summary>
              <button
                type="button"
                disabled={ocupado}
                onClick={() => setDeshacer('todo')}
                className="mt-2 min-h-11 rounded-md border border-red-400 px-4 font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
              >
                Revertir todo
              </button>
            </details>
          )}
        </section>
      )}
      {/* Deshacer pide el motivo (fase 4 del diseño, 02/12): queda guardado. */}
      {deshacer && (
        <ConfirmarConMotivo
          titulo={deshacer === 'todo' ? '¿Revertir todo lo que se hizo?' : '¿Anular el último paso?'}
          lineas={
            deshacer === 'todo'
              ? ['Todos sus pasos vuelven a como estaban.']
              : [`Se deshace el paso ${ultimoPaso(op)?.paso}: ${ultimoPaso(op)?.texto ?? ''}`, 'Lo que hizo vuelve a como estaba.']
          }
          aviso={deshacer === 'todo' ? 'Nada se borra: queda lo que se hizo y la reversión, con quién, cuándo y por qué.' : 'Nada se borra: queda tachado, con quién, cuándo y por qué.'}
          boton={deshacer === 'todo' ? 'Revertir' : 'Anular el paso'}
          onCerrar={() => setDeshacer(null)}
          onConfirmar={async (motivo) => {
            if (deshacer === 'todo') await revertirOperacion(op.id, motivo);
            else await anularUltimoPaso(op.id, ultimoPaso(op)?.paso, motivo);
            setDeshacer(null);
            setErrors([]);
            setAviso(deshacer === 'todo' ? 'Se revirtió todo.' : 'Se anuló el último paso.');
            await cargar();
          }}
        />
      )}
      {anula && op.procesoId && op.pasos.some((p) => p.clase === 'PROCESO' && !p.anulado) && (
        <p className="mt-4 text-xs text-suelo-600" data-testid="carga-del-proceso">
          {op.pasos.find((p) => p.clase === 'PROCESO' && !p.anulado).texto} es una carga del proceso: se anula desde{' '}
          <Link to={`/pecuaria/procesos/${op.procesoId}`} className="text-campo-700 hover:underline">
            el proceso
          </Link>{' '}
          (antes, anulá acá los pasos de después).
        </p>
      )}
    </main>
  );
}

// Un lote en la Manga: sus acciones y las tres salidas rápidas.
function LoteEnManga({ lote: l, manga, volverA, registra, viaje, feedlot, ocupado, onSalida }) {
  // "Venta o muerte" es un solo botón (12/12): la muerte, con su causa, se anota
  // en la pantalla de la salida. Acá queda "No está".
  const [abierto, setAbierto] = useState(null); // null | 'NO_ESTA'
  const [cabezas, setCabezas] = useState('');
  const [motivo, setMotivo] = useState('');
  const n = Number.parseInt(cabezas, 10) || 0;

  const abrir = (como) => {
    setAbierto(abierto === como ? null : como);
    setCabezas('');
  };
  const chico = 'inline-flex min-h-11 items-center rounded-md border border-suelo-300 bg-superficie px-3 text-sm hover:border-campo-500 hover:bg-campo-50';

  return (
    <li className="rounded-md bg-superficie p-2.5" data-testid="lote-manga">
      <div className="flex items-baseline justify-between gap-2">
        <span className="min-w-0">
          <Link to={`/pecuaria/lotes/${l.loteId}`} className="font-medium hover:underline">
            {nombreLote({ codigo: l.lote, categoria: l.categoria })}
          </Link>
          {l.pesoPromedioKg ? <span className="block text-xs text-suelo-600">{formatNumero(l.pesoPromedioKg)} kg prom.</span> : null}
        </span>
        <span className="shrink-0 font-semibold tabular-nums">{formatNumero(l.cabezas)}</span>
      </div>
      {registra && (
        <>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {accionesDelLote({ mangaId: manga.mangaId, campoId: manga.campo?.id, loteId: l.loteId, viaje, feedlot }).map((a) => (
              <Link key={a.clave} to={a.ruta} className={chico}>
                {a.texto}
              </Link>
            ))}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-sm">
            <span className="text-xs text-suelo-500">Lo que queda:</span>
            {volverA && (
              <button
                type="button"
                disabled={ocupado}
                onClick={() =>
                  window.confirm(`¿Vuelven las ${formatNumero(l.cabezas)} cabezas a ${volverA.nombre}?`) &&
                  onSalida({ como: 'VOLVER', cabezas: l.cabezas }, `Volvieron ${formatNumero(l.cabezas)} a ${volverA.nombre}.`)
                }
                className={chico}
              >
                Volver a {volverA.nombre}
              </button>
            )}
            <button type="button" aria-pressed={abierto === 'NO_ESTA'} onClick={() => abrir('NO_ESTA')} className={chico}>
              No está
            </button>
          </div>
          {abierto && (
            <div className="mt-2 grid gap-2 sm:grid-cols-[8rem_1fr_auto] sm:items-end" data-testid={`salida-${abierto}`}>
              <label className={etiqueta}>
                Cabezas
                <input
                  inputMode="numeric"
                  value={cabezas}
                  onChange={(e) => setCabezas(e.target.value.replace(/\D/g, ''))}
                  className={`${inputClass} mt-1`}
                  aria-label="Cabezas que no están"
                />
              </label>
              <label className={etiqueta}>
                Por qué no están
                <input value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={120} className={`${inputClass} mt-1`} aria-label="Motivo" />
              </label>
              <button
                type="button"
                disabled={ocupado || n < 1 || n > l.cabezas || !motivo.trim()}
                onClick={() => {
                  onSalida({ como: 'NO_ESTA', cabezas: n, motivo: motivo.trim() }, `Anotado: ${formatNumero(n)} no están.`);
                  setAbierto(null);
                }}
                className="min-h-10 rounded-md bg-boton px-3 py-2 text-sm font-semibold text-white hover:bg-boton-hover disabled:opacity-50"
              >
                Anotar
              </button>
              {n > l.cabezas && <p className="text-sm text-red-700 sm:col-span-3">En la Manga hay {formatNumero(l.cabezas)}.</p>}
            </div>
          )}
        </>
      )}
    </li>
  );
}

// El último paso que sigue en pie (el que "Anular el último paso" deshace).
const ultimoPaso = (op) => op.pasos.filter((p) => !p.anulado).at(-1) ?? null;
