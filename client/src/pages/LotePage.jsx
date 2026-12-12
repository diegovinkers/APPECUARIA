import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { editarLote, getLote } from '../api/pecuaria';
import { getErrorMessages } from '../api/axios';
import { ErrorList, Notice, inputClass } from '../components/ui';
import { formatFecha, formatNumero, EnProceso } from '../components/pecuaria';
import { EventoItem, MovimientoItem } from '../components/movimientos';
import usePuede from '../hooks/usePuede';
import { EsqueletoFicha } from '../components/Esqueleto';
import { AparteLote, DeDondeSon } from '../components/PartidasLote';
import { useAuth } from '../context/AuthContext';
import { AvisoOtraRaza } from '../components/AvisoRaza';
import useFeedlotCampo from '../hooks/useFeedlotCampo';
import { NOMBRE as NOMBRE_FEEDLOT, rutaFeedlot } from '../components/feedlotCampo';
import { nombreLote } from '../components/lotes';

const hoy = () => new Date().toLocaleDateString('sv-SE');
const aNumero = (texto) => (String(texto).trim() === '' ? null : Number(String(texto).replace(',', '.')));

// Feedlot: cuándo entró el lote al corral y con cuánto peso promedio. Con eso
// el Resumen del feedlot calcula los días de encierre, el peso de hoy y la
// salida probable. Se edita con el permiso de registrar (como el nombre).
export function EntradaCorral({ lote, puedeEditar, onGuardar }) {
  const [editando, setEditando] = useState(false);
  const [fecha, setFecha] = useState(lote.fechaEntrada ?? '');
  const [peso, setPeso] = useState(lote.pesoEntradaKg == null ? '' : String(lote.pesoEntradaKg));
  const [ocupado, setOcupado] = useState(false);
  const pesoNum = aNumero(peso);
  const pesoMal = pesoNum != null && !(pesoNum > 0);

  async function guardar(e) {
    e.preventDefault();
    setOcupado(true);
    try {
      if (await onGuardar({ fechaEntrada: fecha || null, pesoEntradaKg: pesoNum })) setEditando(false);
    } finally {
      setOcupado(false);
    }
  }

  return (
    <section className="mt-4 rounded-lg border border-amber-500/40 bg-amber-500/5 px-4 py-3" aria-label="Entrada al corral">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-semibold">Entrada al corral</p>
        {puedeEditar && !editando && (
          <button type="button" onClick={() => setEditando(true)} className="text-sm text-campo-600 hover:underline">
            Editar
          </button>
        )}
      </div>
      {!editando ? (
        <p className="mt-1 text-sm text-suelo-700">
          {lote.fechaEntrada ? `Entró el ${formatFecha(lote.fechaEntrada)}` : 'Sin fecha de entrada'}
          {' · '}
          {lote.pesoEntradaKg != null ? `${formatNumero(lote.pesoEntradaKg)} kg promedio` : 'sin peso de entrada'}
        </p>
      ) : (
        <form onSubmit={guardar} className="mt-2 space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm text-suelo-600">
              Fecha de entrada
              <input type="date" value={fecha} max={hoy()} onChange={(e) => setFecha(e.target.value)} className={`${inputClass} mt-1`} />
            </label>
            <label className="text-sm text-suelo-600">
              Peso de entrada (kg promedio)
              <input inputMode="decimal" value={peso} onChange={(e) => setPeso(e.target.value)} aria-label="Peso de entrada" className={`${inputClass} mt-1`} />
            </label>
          </div>
          {pesoMal && <p className="text-sm text-red-700">El peso tiene que ser mayor que cero.</p>}
          <div className="flex gap-3">
            <button type="button" onClick={() => setEditando(false)} className="rounded-md border border-suelo-300 px-3 py-2 text-sm">
              Cancelar
            </button>
            <button type="submit" disabled={ocupado || pesoMal} className="rounded-md bg-boton px-4 py-2 text-sm font-medium text-white disabled:opacity-50">
              {ocupado ? 'Guardando…' : 'Guardar'}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

// Dónde está el lote (lotes en grupos, 02/12): un renglón por grupo (lugar,
// categoría, estado en el proceso, cabezas, peso y días ahí) y el total. Cada
// grupo lleva el número del lote; tocarlo abre su ficha.
function Grupos({ familia, loteId }) {
  const grupos = familia.partes.length;
  return (
    <section className="mt-4 rounded-lg border border-campo-200 bg-campo-50/60 px-4 py-3" aria-label="Dónde está el lote">
      <p className="font-semibold">
        Repartido en {grupos} grupo{grupos === 1 ? '' : 's'} · {formatNumero(familia.cabezas)} cab en total
      </p>
      <table className="mt-2 w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-suelo-500">
            <th className="py-1 pr-2 font-normal">Dónde</th>
            <th className="py-1 pr-2 font-normal">Categoría</th>
            <th className="py-1 pr-2 text-right font-normal">Cab.</th>
            <th className="hidden py-1 pr-2 text-right font-normal md:table-cell">Peso</th>
            <th className="py-1 text-right font-normal">Días</th>
          </tr>
        </thead>
        <tbody>
          {familia.partes.map((p) => (
            <tr key={p.id} className="border-t border-campo-200/70 align-top" data-testid="grupo-lote">
              <td className="py-1.5 pr-2">
                {p.id === loteId ? (
                  <span className="font-medium">{p.potrero.nombre} (este)</span>
                ) : (
                  <Link to={`/pecuaria/lotes/${p.id}`} className="text-campo-700 hover:underline">
                    {p.potrero.nombre}
                  </Link>
                )}
                {p.estados?.length > 0 && <p className="text-xs text-suelo-600">{p.estados.map((e) => e.nombre).join(' · ')}</p>}
              </td>
              <td className="py-1.5 pr-2 text-suelo-700">{p.categoria}</td>
              <td className="py-1.5 pr-2 text-right font-semibold tabular-nums">{formatNumero(p.cabezas)}</td>
              <td className="hidden py-1.5 pr-2 text-right tabular-nums text-suelo-700 md:table-cell">{p.pesoPromedioKg ? formatNumero(p.pesoPromedioKg) : '—'}</td>
              <td className="py-1.5 text-right tabular-nums text-suelo-700">{p.dias ?? '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {familia.otrasEstancias > 0 && (
        <p className="mt-2 text-xs text-suelo-600">
          Y {familia.otrasEstancias} grupo{familia.otrasEstancias === 1 ? '' : 's'} en otra{familia.otrasEstancias === 1 ? '' : 's'} estancia
          {familia.otrasEstancias === 1 ? '' : 's'}.
        </p>
      )}
    </section>
  );
}

// Un lote de terneros: de qué lotes de madres viene. Uno = exacto; varios =
// "origen mixto" (no se sabe de cuál es cada ternero).
function Madres({ madres }) {
  return (
    <section className="mt-4 rounded-lg border border-suelo-200 px-4 py-3 text-sm" aria-label="Las madres" data-testid="madres-lote">
      <p className="font-semibold">De qué madres vienen</p>
      <p className="mt-1 text-suelo-700">
        {madres.mixto ? 'Origen mixto: nacieron donde estaban los lotes ' : 'Hijos del lote '}
        {madres.lotes.map((l, i) => (
          <span key={l.id}>
            {i > 0 && (i === madres.lotes.length - 1 ? ' y ' : ', ')}
            <Link to={`/pecuaria/lotes/${l.id}`} className="text-campo-700 hover:underline">
              {l.nombre}
            </Link>
          </span>
        ))}
      </p>
    </section>
  );
}

// Historial de un lote: dónde está, qué tiene y por dónde pasó.
// El nombre del lote: un apodo, o vacío para volver al automático.
function CambiarNombre({ nombre, automatico, onGuardar, onCancelar }) {
  const [valor, setValor] = useState(nombre);
  return (
    <form
      className="mt-3 space-y-2 rounded-lg border border-suelo-200 bg-superficie p-3"
      onSubmit={(e) => {
        e.preventDefault();
        onGuardar(valor);
      }}
    >
      <label className="block text-sm text-suelo-600">
        Nombre del lote
        <input value={valor} onChange={(e) => setValor(e.target.value)} maxLength={80} aria-label="Nombre del lote" className={`${inputClass} mt-1`} />
      </label>
      <p className="text-xs text-suelo-500">Vacío: vuelve al nombre automático{automatico ? ` (${automatico})` : ''}. No hace falta poner el potrero ni la categoría: se ven al lado.</p>
      <div className="flex gap-2">
        <button type="submit" className="rounded-md bg-boton px-3 py-1.5 text-sm font-medium text-white hover:bg-boton-hover">
          Guardar
        </button>
        <button type="button" onClick={onCancelar} className="rounded-md px-3 py-1.5 text-sm text-suelo-600 hover:bg-suelo-100">
          Cancelar
        </button>
      </div>
    </form>
  );
}

export default function LotePage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const puedo = usePuede();
  const { user } = useAuth();
  const location = useLocation();
  const direccionFeedlot = useFeedlotCampo();
  const [datos, setDatos] = useState(null);
  const [errors, setErrors] = useState([]);
  // Lo que se acaba de anotar (un evento abierto desde acá).
  const [aviso, setAviso] = useState(location.state?.aviso ?? null);
  // Menú ⋯ y el formulario del nombre (01/12: el nombre se cambia acá, no en la tabla del potrero).
  const [menu, setMenu] = useState(false);
  const [cambiandoNombre, setCambiandoNombre] = useState(false);

  const cargar = useCallback(
    () =>
      getLote(id)
        .then(({ data }) => setDatos(data))
        .catch((error) => setErrors(getErrorMessages(error, 'No se pudo cargar el lote'))),
    [id],
  );
  useEffect(() => {
    cargar();
  }, [cargar]);

  // Vacío: vuelve al nombre automático ("26-07").
  async function guardarNombre(nombre) {
    try {
      await editarLote(id, { nombre: nombre.trim() });
      setErrors([]);
      setAviso('Nombre guardado.');
      setCambiandoNombre(false);
      await cargar();
    } catch (error) {
      setAviso(null);
      setErrors(getErrorMessages(error, 'No se pudo guardar el nombre'));
    }
  }

  // Devuelve true si se guardó.
  async function guardarEntrada(cambio) {
    try {
      await editarLote(id, cambio);
      setErrors([]);
      setAviso('Entrada al corral guardada.');
      await cargar();
      return true;
    } catch (error) {
      setAviso(null);
      setErrors(getErrorMessages(error, 'No se pudo guardar'));
      return false;
    }
  }

  if (!datos) {
    return (
      <main className="w-full px-4 lg:px-6 py-6">
        <ErrorList errors={errors} />
        {!errors.length && <EsqueletoFicha testId="esqueleto-ficha" />}
      </main>
    );
  }
  const { lote, actual, familia, madres = null, movimientos, eventos = [], procesos = [], apartes = [] } = datos;
  const listo = async (texto) => {
    setErrors([]);
    setAviso(texto);
    await cargar();
  };
  // La entrada al corral se ve en un corral, o si ya tiene datos (un lote que salió del feedlot).
  const conEntrada = lote.potrero.tipo === 'CORRAL' || lote.fechaEntrada || lote.pesoEntradaKg != null;
  const feedlot = direccionFeedlot(lote.campoId);
  return (
    <main className="w-full px-4 lg:px-6 py-6 sm:py-10">
      <div className="flex items-center justify-between gap-2">
        {/* Vuelve a la pantalla de antes (12/12); si se entró directo, a Potreros. */}
        <button
          type="button"
          onClick={() => (window.history.state?.idx > 0 ? navigate(-1) : navigate('/pecuaria/potreros'))}
          className="inline-flex min-h-11 items-center text-sm text-campo-600 hover:underline"
        >
          ← Volver
        </button>
        {puedo('pecuaria:CREAR') && (
          <div className="relative">
            <button type="button" aria-label="Más opciones" aria-expanded={menu} onClick={() => setMenu(!menu)} className="rounded-md border border-suelo-300 px-3 py-1 text-lg leading-none text-suelo-700 hover:bg-suelo-100">
              ⋯
            </button>
            {menu && (
              <div className="absolute right-0 z-20 mt-1 w-48 rounded-md border border-suelo-200 bg-superficie py-1 shadow-lg">
                <button
                  type="button"
                  onClick={() => {
                    setMenu(false);
                    setCambiandoNombre(true);
                  }}
                  className="block w-full px-3 py-2 text-left text-sm hover:bg-suelo-100"
                >
                  Cambiar el nombre
                </button>
              </div>
            )}
          </div>
        )}
      </div>
      {/* El lote por lo que es y dónde está, con el código al final (12/12):
          "Terneros chicos de 8.1 · 26-02". Con apodo, el automático también. */}
      <h1 className="mt-2 text-2xl font-bold sm:text-3xl">
        {nombreLote({ categoria: lote.categoria, potrero: lote.potrero })}
        <span className="ml-2 align-middle text-base font-normal text-suelo-600">
          · {lote.nombre}
          {lote.automatico && ` · ${lote.automatico}`}
        </span>
        {!lote.activo && <span className="ml-2 align-middle text-sm font-medium text-suelo-600">cerrado</span>}
      </h1>
      <AvisoOtraRaza razaLote={lote.raza} />
      <p className="text-suelo-600">
        {lote.activo ? 'Está en' : 'Estuvo por última vez en'}{' '}
        <Link to={`/pecuaria/potreros/${lote.potrero.id}`} className="text-campo-700 hover:underline">
          {lote.potrero.tipo === 'MANGA' ? 'la Manga' : lote.potrero.nombre}
        </Link>
      </p>
      <EnProceso procesos={procesos} />
      {cambiandoNombre && <CambiarNombre nombre={lote.nombre} automatico={lote.automatico ?? (lote.zafra && lote.numero != null ? `${lote.zafra}-${String(lote.numero).padStart(2, '0')}` : null)} onGuardar={guardarNombre} onCancelar={() => setCambiandoNombre(false)} />}

      {actual ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-suelo-200 bg-superficie px-4 py-3">
          <p>
            <strong className="text-2xl">{formatNumero(actual.cabezas)}</strong> cab
            {actual.pesoPromedioKg ? ` · ${formatNumero(actual.pesoPromedioKg)} kg promedio` : ''}
            <span className="ml-2 text-xs text-suelo-500">al {formatFecha(actual.fecha)}</span>
          </p>
          {/* Al feedlot / Sacar a campo (07/12): si su campo tiene pareja. Desde la Manga, solo al feedlot. */}
          {lote.activo && feedlot && (feedlot === 'ENTRADA' || lote.potrero.tipo !== 'MANGA') && (
            <Link to={rutaFeedlot(feedlot, lote.id)} className="rounded-md border border-campo-300 px-3 py-2 text-sm font-semibold text-campo-700 hover:bg-campo-50" data-testid="boton-feedlot">
              {NOMBRE_FEEDLOT[feedlot]} →
            </Link>
          )}
          {(actual.partidasTexto || actual.aparteTexto) && (
            <p className="w-full text-sm text-suelo-600" data-testid="partidas-lote">
              {[actual.aparteTexto, actual.partidasTexto].filter(Boolean).join(' · ')}
            </p>
          )}
        </div>
      ) : (
        <p className="mt-4 text-suelo-600">Hoy no tiene animales.</p>
      )}

      <div className="mt-3">
        <ErrorList errors={errors} />
        <Notice tone="ok">{aviso}</Notice>
      </div>
      <DeDondeSon loteId={lote.id} partidas={actual?.partidas} puedeEditar={puedo('pecuaria:EDITAR')} esSuperadmin={Boolean(user?.esSuperadmin)} onListo={listo} />
      <AparteLote loteId={lote.id} aparteTexto={actual?.aparteTexto} apartes={apartes} activo={lote.activo} puedeAnotar={puedo('pecuaria:CREAR')} puedeAnular={puedo('pecuaria:ANULAR')} onListo={listo} />
      {conEntrada && <EntradaCorral key={`${lote.fechaEntrada}-${lote.pesoEntradaKg}`} lote={lote} puedeEditar={puedo('pecuaria:CREAR')} onGuardar={guardarEntrada} />}

      {familia && <Grupos familia={familia} loteId={lote.id} />}
      {madres?.lotes?.length > 0 && <Madres madres={madres} />}

      <h2 className="mb-2 mt-8 text-lg font-semibold">Movimientos</h2>
      {movimientos.length === 0 ? (
        <p className="text-suelo-600">Este lote todavía no tuvo movimientos.</p>
      ) : (
        <ul className="space-y-2">
          {movimientos.map((m) => (
            <MovimientoItem key={m.id} m={m} />
          ))}
        </ul>
      )}

      {/* Lo que se le hizo sin moverlo (pesadas, vacunas...): botón Eventos. */}
      <h2 className="mb-2 mt-8 text-lg font-semibold">Eventos</h2>
      {eventos.length === 0 ? (
        <p className="text-suelo-600">Todavía no tiene eventos. Se anotan con el +.</p>
      ) : (
        <ul className="space-y-2" data-testid="eventos-lote">
          {eventos.map((e) => (
            <EventoItem key={e.id} e={e} />
          ))}
        </ul>
      )}
    </main>
  );
}
