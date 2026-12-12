import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  anularEventoRegistro,
  anularGrupoEventos,
  corregirPesoMovimiento,
  corregirRegistro,
  getHistorialCarga,
  getHistorialOperacion,
  revertirEvento,
} from '../../api/pecuaria';
import { getErrorMessages } from '../../api/axios';
import { useEstancia } from '../../context/EstanciaContext';
import usePuede from '../../hooks/usePuede';
import { ErrorList, Notice } from '../../components/ui';
import { EsqueletoFicha } from '../../components/Esqueleto';
import Icono from '../../components/Icono';
import ConfirmarConMotivo from '../../components/ConfirmarConMotivo';
import { Recorrido } from '../../components/MovimientosLista';
import { formatFecha, formatNumero, textoVenta } from '../../components/pecuaria';
import { nombreOperacion } from '../../components/manga';
import { armarFilas, conSiglas, corregibleEvento, corregibleMovimiento, lugarDe, operacionDeFila, queSeDeshace } from '../../components/historial';

const fechaHora = (iso) => (iso ? new Date(iso).toLocaleString('es-UY', { dateStyle: 'short', timeStyle: 'short' }) : '');

function Dato({ titulo, children }) {
  if (children == null || children === '' || children === '—') return null;
  return (
    <div className="flex gap-3 py-2">
      <dt className="w-28 shrink-0 text-suelo-500">{titulo}</dt>
      <dd className="min-w-0 flex-1 text-suelo-900">{children}</dd>
    </div>
  );
}

// Un lugar con su lote como link: "P 9 · 26-14".
function LugarYLote({ lugar, lote, campoId }) {
  if (!lugar) return '—';
  const [parte] = conSiglas([{ tipo: 'lugar', lugar }], campoId);
  return (
    <>
      {parte.sigla && <span className="mr-1 text-suelo-500">{parte.sigla}</span>}
      <span className={lugar.manga ? 'font-semibold text-trigo-600' : 'font-semibold'}>{lugar.manga ? 'Manga' : lugar.nombre}</span>
      {lote && (
        <>
          {' · '}
          <Link to={`/pecuaria/lotes/${lote.id}`} className="text-campo-700 hover:underline">
            {lote.nombre}
          </Link>
        </>
      )}
    </>
  );
}

// Quién, cuándo y por qué (una reversión, una anulación, una corrección).
function QuienYPorQue({ usuario, cuando, motivo }) {
  return (
    <span className="block text-xs text-suelo-600">
      {[usuario, fechaHora(cuando)].filter(Boolean).join(' · ')}
      {motivo && (
        <>
          {' · '}
          <span className="italic">“{motivo}”</span>
        </>
      )}
    </span>
  );
}

// Los pasos de una operación, del primero al último, con lo revertido tachado.
function Pasos({ pasos, campoId }) {
  return (
    <ol className="mt-1 divide-y divide-suelo-200 rounded-lg border border-suelo-200">
      {pasos.map((p, n) => (
        <li key={`${p.clase}${p.id}`} className={`flex items-start gap-2 px-3 py-2 ${p.revertido ? 'text-suelo-400' : ''}`} data-testid="paso">
          <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-campo-100 text-xs font-bold text-campo-800">{n + 1}</span>
          <span className="min-w-0 flex-1">
            <span className={`block font-medium ${p.revertido ? 'line-through' : ''}`}>
              {p.nombre}
              {p.categoria ? ` · ${p.categoria}` : ''}
            </span>
            <span className="block text-xs text-suelo-600">
              {p.revertido && <span className="mr-1 text-red-700">{p.clase === 'evento' ? 'anulado ·' : 'revertido ·'}</span>}
              {p.clase === 'evento' ? (
                <>
                  en <LugarYLote lugar={p.desde} lote={p.lote} campoId={campoId} />
                </>
              ) : (
                <>
                  <LugarYLote lugar={p.desde} lote={p.desde ? p.lote : null} campoId={campoId} /> → <LugarYLote lugar={p.hasta} lote={p.desde ? null : p.lote} campoId={campoId} />
                </>
              )}
            </span>
          </span>
          <span className="shrink-0 font-semibold tabular-nums">{formatNumero(p.cabezas)}</span>
        </li>
      ))}
    </ol>
  );
}

// El número que se corrige (el peso o el conteo), dentro de la confirmación.
function CampoNumero({ etiqueta, valor, onChange, sufijo }) {
  return (
    <label className="block text-sm font-medium text-suelo-800">
      {etiqueta}
      <span className="mt-1 flex items-center gap-2">
        <input
          type="number"
          inputMode="decimal"
          min="0"
          step="any"
          value={valor}
          onChange={(e) => onChange(e.target.value)}
          className="block w-32 rounded-md border border-suelo-300 bg-superficie px-3 py-2 text-base"
          autoFocus
        />
        {sufijo && <span className="font-normal text-suelo-600">{sufijo}</span>}
      </span>
    </label>
  );
}

// El detalle de una fila de Historial (fase 4 de las mejoras de diseño,
// 02/12/2026): una página, no un cuadro. Todo lo de la fila grande y a la
// vista, los pasos de una operación, quién, cuándo y por qué se revirtió, y
// las correcciones (lo original tachado). Revertir, anular y corregir se hacen
// acá, con una ventana que pide el motivo. "Volver" deja Historial como estaba.
//   /pecuaria/historial/operacion/:id · /pecuaria/historial/carga/:grupoId
export default function HistorialDetallePage() {
  const { id, grupoId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { campoId, todas } = useEstancia();
  const puedo = usePuede();
  const conRevertir = puedo('pecuaria:ANULAR');
  const [datos, setDatos] = useState(null);
  const [errors, setErrors] = useState([]);
  const [aviso, setAviso] = useState(null);
  // La ventana abierta: { que: 'revertir' } | { que: 'anularLote', evento } |
  // { que: 'corregir', evento } | { que: 'corregirPeso', m }.
  const [accion, setAccion] = useState(null);
  const [numero, setNumero] = useState('');

  const cargar = useCallback(
    () =>
      (id ? getHistorialOperacion(id) : getHistorialCarga(grupoId))
        .then(({ data }) => setDatos(data))
        .catch((error) => setErrors(getErrorMessages(error, 'No se pudo cargar el detalle'))),
    [id, grupoId],
  );
  useEffect(() => {
    setDatos(null);
    setErrors([]);
    cargar();
  }, [cargar]);

  const lugar = todas ? null : campoId;
  const fila = useMemo(() => (datos ? (armarFilas(datos.movimientos, lugar, datos.eventos, datos.operaciones)[0] ?? null) : null), [datos, lugar]);

  // Volver: si se vino desde Historial, atrás (mismos filtros, misma página y
  // mismo lugar de la lista); si se entró directo, a Historial.
  const volver = () => (location.state?.desdeHistorial ? navigate(-1) : navigate('/pecuaria/historial'));

  async function hecho(texto) {
    setAccion(null);
    setNumero('');
    setAviso(texto);
    await cargar();
  }

  if (!datos || !fila) {
    return (
      <main className="mx-auto w-full max-w-3xl px-4 py-5 lg:px-6">
        <BotonVolver onClick={volver} />
        <ErrorList errors={errors} />
        {!errors.length && (datos ? <p className="text-suelo-600">No hay nada para mostrar.</p> : <EsqueletoFicha />)}
      </main>
    );
  }

  const { m } = fila;
  const operacion = operacionDeFila(fila);
  const resumen = datos.operacionId != null ? datos.operaciones?.[datos.operacionId] : null;
  const deProceso = Boolean(resumen?.proceso || fila.eventos?.some((e) => e.proceso));
  const proceso = resumen?.proceso ?? fila.eventos?.find((e) => e.proceso)?.proceso ?? null;
  const colorCabezas = fila.signo === '+' ? 'text-emerald-800' : fila.signo === '−' ? 'text-red-700' : '';
  const correccionPeso = m ? datos.correcciones?.[m.id] : null;
  const anulados = fila.eventos?.filter((e) => e.anulado) ?? [];
  // Revertir se ofrece aunque haya algo después: el servidor dice cuál va primero.
  const ofreceRevertir = conRevertir && !fila.revertido && !deProceso && (datos.operacionId != null || fila.eventos);
  const titulo = fila.eventos ? `¿Anular ${fila.tipo}?` : fila.op ? '¿Revertir todo lo que se hizo?' : '¿Revertir este movimiento?';

  return (
    <main className="mx-auto w-full max-w-3xl px-4 pb-8 pt-5 lg:px-6">
      <BotonVolver onClick={volver} />
      <ErrorList errors={errors} />
      <Notice tone="ok">{aviso}</Notice>

      <header className="flex items-start gap-3" data-testid="detalle-historial">
        <div className="min-w-0 flex-1">
          <p className="text-sm text-suelo-500">{formatFecha(fila.fecha)}</p>
          <h1 className={`text-xl font-bold leading-tight ${fila.revertido ? 'text-suelo-400 line-through' : ''}`}>{fila.tipo}</h1>
          {fila.proceso && <p className="text-sm text-suelo-600">{fila.proceso}</p>}
        </div>
        <p className={`shrink-0 text-right leading-tight ${colorCabezas}`}>
          <span className="block text-3xl font-bold tabular-nums">
            {fila.signo}
            {formatNumero(fila.cabezas)}
          </span>
          <span className="text-xs text-suelo-500">cabezas</span>
        </p>
      </header>

      {/* Regla c: lo revertido no se borra; dice quién, cuándo y por qué. */}
      {datos.reversion && (
        <div className="mt-3 rounded-lg border border-red-300 bg-red-500/5 px-3 py-2 text-sm" data-testid="revertida">
          <p className="font-semibold text-red-700">Revertida</p>
          <QuienYPorQue usuario={datos.reversion.usuario} cuando={datos.reversion.creadoEn} motivo={datos.reversion.motivo} />
        </div>
      )}
      {!datos.reversion && fila.eventos && anulados.length > 0 && anulados.length === fila.eventos.length && (
        <div className="mt-3 rounded-lg border border-red-300 bg-red-500/5 px-3 py-2 text-sm" data-testid="revertida">
          <p className="font-semibold text-red-700">Anulado</p>
          <QuienYPorQue usuario={anulados[0].anuladoPor} cuando={anulados[0].anuladoEn} motivo={anulados[0].motivoAnulacion} />
        </div>
      )}

      <dl className="mt-3 divide-y divide-suelo-200 border-y border-suelo-200 text-sm">
        <Dato titulo="Dónde">
          <Recorrido partes={fila.partes} />
        </Dato>
        <Dato titulo="Categoría">{m ? fila.sub : null}</Dato>
        {m && (
          <>
            <Dato titulo="De">{m.potreroOrigen ? <LugarYLote lugar={lugarDe(m.potreroOrigen)} lote={m.loteOrigen} campoId={lugar} /> : null}</Dato>
            <Dato titulo="A">{m.potreroDestino ? <LugarYLote lugar={lugarDe(m.potreroDestino)} lote={m.loteDestino} campoId={lugar} /> : null}</Dato>
            <Dato titulo="Peso">
              {correccionPeso ? (
                <span data-testid="peso-corregido">
                  <span className="text-suelo-400 line-through">{m.pesoPromedioKg ? `${formatNumero(m.pesoPromedioKg)} kg` : 'sin peso'}</span>{' '}
                  <strong>{formatNumero(correccionPeso.pesoPromedioKg)} kg</strong> <span className="text-xs text-campo-700">corregido</span>
                  <QuienYPorQue usuario={correccionPeso.usuario} cuando={correccionPeso.creadoEn} motivo={correccionPeso.motivo} />
                </span>
              ) : m.pesoPromedioKg ? (
                `${formatNumero(m.pesoPromedioKg)} kg promedio`
              ) : null}
            </Dato>
            <Dato titulo="Causa">{m.causa?.nombre}</Dato>
            <Dato titulo="Venta">{textoVenta(m)}</Dato>
          </>
        )}
        {fila.eventos && <Dato titulo="Dato">{fila.dato}</Dato>}
        <Dato titulo="Guía">{fila.guia}</Dato>
        <Dato titulo="Nota">{fila.nota}</Dato>
        <Dato titulo="Parte de">
          {operacion ? (
            <Link to={`/pecuaria/operaciones/${operacion.id}`} className="inline-flex min-h-11 items-center text-campo-700 hover:underline" data-testid="link-operacion">
              {nombreOperacion({ ...operacion, fecha: operacion.fecha ?? fila.fecha })}
            </Link>
          ) : null}
        </Dato>
        <Dato titulo="Lo cargó">{fila.usuario ? `${fila.usuario}${fila.creadoEn ? ` · ${fechaHora(fila.creadoEn)}` : ''}` : null}</Dato>
      </dl>

      {fila.pasos?.length > 0 && (
        <section className="mt-4 text-sm">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-suelo-500">{fila.pasos.length === 1 ? 'El paso' : `Los ${fila.pasos.length} pasos`}</h2>
          <Pasos pasos={fila.pasos} campoId={lugar} />
        </section>
      )}

      {fila.eventos && (
        <section className="mt-4 text-sm">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-suelo-500">{fila.eventos.length === 1 ? 'Dónde' : `En ${fila.eventos.length} lotes`}</h2>
          <ul className="mt-1 divide-y divide-suelo-200 rounded-lg border border-suelo-200">
            {fila.eventos.map((e) => {
              const corregir = conRevertir && corregibleEvento(e);
              return (
                <li key={e.id} className={`flex items-start gap-2 px-3 py-2 ${e.anulado ? 'text-suelo-400' : ''}`} data-testid="lote-evento">
                  <span className="min-w-0 flex-1">
                    <span className={`block font-medium ${e.anulado ? 'line-through' : ''}`}>
                      {e.potrero ? <LugarYLote lugar={lugarDe(e.potrero)} lote={e.lote} campoId={lugar} /> : (e.campo?.nombre ?? '—')}
                    </span>
                    <span className="block text-xs text-suelo-600">
                      {e.categoria}
                      {e.texto && (
                        <>
                          {' · '}
                          <span className={e.corregidoPor ? 'line-through' : ''}>{e.texto}</span>
                        </>
                      )}
                      {e.anulado ? ' · anulado' : ''}
                    </span>
                    {e.anulado && anulados.length < fila.eventos.length && <QuienYPorQue usuario={e.anuladoPor} cuando={e.anuladoEn} motivo={e.motivoAnulacion} />}
                    {e.corrigeA && <span className="block text-xs text-campo-700">Corrige: {e.corrigeA.texto} del {formatFecha(e.corrigeA.fecha)}</span>}
                    {e.corregidoPor && (
                      <span className="block text-xs" data-testid="corregido">
                        <span className="font-semibold text-campo-700">Corregido: {e.corregidoPor.texto}</span>
                        <QuienYPorQue usuario={e.corregidoPor.usuario} cuando={e.corregidoPor.creadoEn} motivo={e.corregidoPor.motivo} />
                      </span>
                    )}
                  </span>
                  <span className="shrink-0 font-semibold tabular-nums">{formatNumero(e.cabezas)}</span>
                  {corregir && (
                    <button type="button" onClick={() => setAccion({ que: 'corregir', evento: e })} className="shrink-0 text-xs font-semibold text-campo-700 hover:underline">
                      Corregir
                    </button>
                  )}
                  {conRevertir && !deProceso && fila.eventos.length > 1 && !e.anulado && (
                    <button
                      type="button"
                      onClick={() => setAccion({ que: 'anularLote', evento: e })}
                      aria-label={`Anular solo ${e.lote?.nombre ?? 'este lote'}`}
                      title="Anular solo este lote"
                      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-red-700 hover:bg-red-500/10"
                    >
                      <Icono nombre="anular" className="h-4 w-4" />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {deProceso && proceso &&
        (puedo('pecuaria-procesos:VER') ? (
          <p className="mt-4 text-sm text-suelo-600" data-testid="desde-el-proceso">
            Es parte del proceso{' '}
            <Link to={`/pecuaria/procesos/${proceso.id}`} className="font-semibold text-campo-700 hover:underline">
              {proceso.nombre}
            </Link>
            : se anula o se corrige desde el proceso.
          </p>
        ) : (
          // Quien no ve Procesos (el capataz): sin enlace (noche del 12/12).
          <p className="mt-4 text-sm text-suelo-600" data-testid="desde-el-proceso">
            Es parte del proceso {proceso.nombre}. Lo corrige el jefe pecuario.
          </p>
        ))}

      {(ofreceRevertir || (conRevertir && corregibleMovimiento(m, correccionPeso))) && (
        <div className="mt-6 flex flex-wrap gap-2 border-t border-suelo-200 pt-4">
          {conRevertir && corregibleMovimiento(m, correccionPeso) && (
            <button
              type="button"
              onClick={() => setAccion({ que: 'corregirPeso', m })}
              className="inline-flex min-h-11 items-center justify-center rounded-md border border-campo-600 px-4 py-2 text-sm font-semibold text-campo-700 hover:bg-campo-50"
            >
              Corregir el peso
            </button>
          )}
          {ofreceRevertir && (
            <button
              type="button"
              onClick={() => setAccion({ que: 'revertir' })}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-red-600 px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-500/10"
            >
              <Icono nombre={fila.eventos ? 'anular' : 'deshacer'} className="h-4 w-4" />
              {fila.eventos ? `Anular${fila.eventos.length > 1 ? ` (los ${fila.eventos.length} lotes)` : ''}` : fila.op ? 'Revertir todo' : 'Revertir'}
            </button>
          )}
        </div>
      )}

      {accion?.que === 'revertir' && (
        <ConfirmarConMotivo
          titulo={titulo}
          lineas={queSeDeshace(fila)}
          aviso="Nada se borra: queda tachado, con quién, cuándo y por qué."
          boton={fila.eventos ? 'Anular' : 'Revertir'}
          onCerrar={() => setAccion(null)}
          onConfirmar={async (motivo) => {
            // Una carga de eventos se anula por su grupo; lo demás (un movimiento,
            // una operación de varios pasos) se revierte entero.
            if (fila.eventos && !fila.op) await anularGrupoEventos(fila.eventos[0].grupoId, motivo);
            else await revertirEvento(datos.operacionId, motivo);
            await hecho(fila.eventos ? 'Anulado.' : 'Revertido.');
          }}
        />
      )}
      {accion?.que === 'anularLote' && (
        <ConfirmarConMotivo
          titulo={`¿Anular ${accion.evento.tipo.nombre} del lote ${accion.evento.lote?.nombre ?? ''}?`}
          lineas={queSeDeshace({ eventos: [accion.evento] })}
          boton="Anular"
          onCerrar={() => setAccion(null)}
          onConfirmar={async (motivo) => {
            await anularEventoRegistro(accion.evento.id, motivo);
            await hecho('Anulado.');
          }}
        />
      )}
      {accion?.que === 'corregir' && (
        <ConfirmarConMotivo
          titulo={corregibleEvento(accion.evento) === 'peso' ? 'Corregir el peso' : 'Corregir el conteo'}
          lineas={[`Ahora: ${accion.evento.texto}${accion.evento.lote ? ` (lote ${accion.evento.lote.nombre})` : ''}`]}
          aviso="Queda una corrección con la fecha de hoy. Lo anterior se sigue viendo, tachado."
          boton="Corregir"
          peligro={false}
          listo={() => numero !== '' && Number(numero) >= 0}
          onCerrar={() => setAccion(null)}
          onConfirmar={async (motivo) => {
            const valor = Number(numero);
            await corregirRegistro(accion.evento.id, corregibleEvento(accion.evento) === 'peso' ? { motivo, pesoPromedioKg: valor } : { motivo, contadas: valor });
            await hecho('Corregido.');
          }}
        >
          {corregibleEvento(accion.evento) === 'peso' ? (
            <CampoNumero etiqueta="Peso promedio correcto" valor={numero} onChange={setNumero} sufijo="kg" />
          ) : (
            <CampoNumero etiqueta="¿Cuántas se contaron de verdad?" valor={numero} onChange={setNumero} sufijo="cabezas" />
          )}
        </ConfirmarConMotivo>
      )}
      {accion?.que === 'corregirPeso' && (
        <ConfirmarConMotivo
          titulo="Corregir el peso"
          lineas={[`Ahora: ${accion.m.pesoPromedioKg ? `${formatNumero(accion.m.pesoPromedioKg)} kg` : 'sin peso'} (lote ${accion.m.loteDestino?.nombre ?? ''})`]}
          aviso="Queda una pesada con la fecha de hoy que dice qué corrige. El peso anterior se sigue viendo, tachado."
          boton="Corregir"
          peligro={false}
          listo={() => numero !== '' && Number(numero) > 0}
          onCerrar={() => setAccion(null)}
          onConfirmar={async (motivo) => {
            await corregirPesoMovimiento(accion.m.id, { motivo, pesoPromedioKg: Number(numero) });
            await hecho('Corregido.');
          }}
        >
          <CampoNumero etiqueta="Peso promedio correcto" valor={numero} onChange={setNumero} sufijo="kg" />
        </ConfirmarConMotivo>
      )}
    </main>
  );
}

function BotonVolver({ onClick }) {
  return (
    <button type="button" onClick={onClick} className="mb-3 inline-flex min-h-11 items-center gap-1 text-sm font-medium text-campo-700 hover:underline" data-testid="volver">
      ← Historial
    </button>
  );
}
