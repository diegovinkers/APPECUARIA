import { useState } from 'react';
import { anotarAparte, anularAparte, completarPartida } from '../api/pecuaria';
import { getErrorMessages } from '../api/axios';
import { ErrorList, inputClass } from './ui';
import ConfirmarConMotivo from './ConfirmarConMotivo';
import { formatFecha, formatNumero } from './pecuaria';

// Partidas, fase 2 (plan 2026-12-02-partidas-fase2): en la ficha del lote,
// de dónde son sus animales (pasos 1 y 2) y el aparte (paso 5).

const hoy = () => new Date().toLocaleDateString('sv-SE');
export const TAMANOS = [
  ['PUNTA', 'Punta'],
  ['MEDIO', 'Medio'],
  ['COLA', 'Cola'],
];
const NOMBRE_FALTA = { origen: 'el origen', zafra: 'la zafra', nacimiento: 'el nacimiento', compra: 'la fecha de compra' };

// "Falta el origen, la zafra y el nacimiento."
export function textoFalta(falta = []) {
  const n = falta.map((k) => NOMBRE_FALTA[k] ?? k);
  if (!n.length) return '';
  return `Falta ${n.length > 1 ? `${n.slice(0, -1).join(', ')} y ${n.at(-1)}` : n[0]}.`;
}
const botonChico = 'rounded-md bg-boton px-3 py-1.5 text-sm font-medium text-white hover:bg-boton-hover disabled:opacity-50';

// Lo que se manda al completar: solo lo escrito; el motivo si se corrige.
export function cuerpoCompletar(f) {
  const c = {};
  if (f.origen) c.origen = f.origen;
  if (f.zafra) c.zafra = f.zafra;
  if (f.nacimientoDesde) {
    c.nacimientoDesde = f.nacimientoDesde;
    c.nacimientoHasta = f.nacimientoHasta || f.nacimientoDesde;
  }
  if (f.fechaCompra) c.fechaCompra = f.fechaCompra;
  if (f.motivo?.trim()) c.motivo = f.motivo.trim();
  return c;
}

function Completar({ loteId, partida, esSuperadmin, onListo, onCancelar }) {
  const [f, setF] = useState({ origen: '', zafra: partida.zafra ?? '', nacimientoDesde: partida.nacimientoDesde ?? '', nacimientoHasta: partida.nacimientoHasta ?? '', fechaCompra: partida.fechaCompra ?? '', motivo: '' });
  const [errors, setErrors] = useState([]);
  const [ocupado, setOcupado] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const puedeOrigen = partida.yaEstaban && partida.origen === 'EXISTENCIA_INICIAL';
  const comprado = partida.origen === 'COMPRADO' || f.origen === 'COMPRADO';

  async function guardar(e) {
    e.preventDefault();
    const cuerpo = cuerpoCompletar(f);
    // Lo que ya estaba cargado no se manda si no cambió.
    if (cuerpo.zafra === partida.zafra) delete cuerpo.zafra;
    if (cuerpo.nacimientoDesde === partida.nacimientoDesde && cuerpo.nacimientoHasta === partida.nacimientoHasta) {
      delete cuerpo.nacimientoDesde;
      delete cuerpo.nacimientoHasta;
    }
    if (cuerpo.fechaCompra === partida.fechaCompra) delete cuerpo.fechaCompra;
    setOcupado(true);
    try {
      await completarPartida(loteId, partida.id, cuerpo);
      onListo('Partida completada.');
    } catch (error) {
      setErrors(getErrorMessages(error, 'No se pudo guardar'));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <form onSubmit={guardar} className="mt-2 space-y-3 rounded-md border border-suelo-200 bg-superficie p-3" aria-label="Completar partida">
      {puedeOrigen && (
        <label className="block text-sm text-suelo-600">
          ¿De dónde son?
          <select value={f.origen} onChange={set('origen')} className={`${inputClass} mt-1`} aria-label="Origen">
            <option value="">No sé todavía</option>
            <option value="NACIDO">Nacidos acá</option>
            <option value="COMPRADO">Comprados</option>
          </select>
        </label>
      )}
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="text-sm text-suelo-600">
          Zafra (ej. 26)
          <input value={f.zafra} onChange={set('zafra')} inputMode="numeric" maxLength={2} aria-label="Zafra" className={`${inputClass} mt-1`} />
        </label>
        <label className="text-sm text-suelo-600">
          Nacieron desde
          <input type="date" value={f.nacimientoDesde} max={hoy()} onChange={set('nacimientoDesde')} aria-label="Nacieron desde" className={`${inputClass} mt-1`} />
        </label>
        <label className="text-sm text-suelo-600">
          hasta
          <input type="date" value={f.nacimientoHasta} max={hoy()} onChange={set('nacimientoHasta')} aria-label="Nacieron hasta" className={`${inputClass} mt-1`} />
        </label>
      </div>
      <p className="text-xs text-suelo-500">Si nacieron el mismo día, poné solo "desde". La zafra sale sola del nacimiento.</p>
      {comprado && (
        <label className="block text-sm text-suelo-600">
          Fecha de compra
          <input type="date" value={f.fechaCompra} max={hoy()} onChange={set('fechaCompra')} aria-label="Fecha de compra" className={`${inputClass} mt-1`} />
        </label>
      )}
      {esSuperadmin && (
        <label className="block text-sm text-suelo-600">
          Motivo (solo si corregís un dato ya cargado)
          <input value={f.motivo} onChange={set('motivo')} maxLength={300} aria-label="Motivo" className={`${inputClass} mt-1`} />
        </label>
      )}
      <ErrorList errors={errors} />
      <div className="flex gap-2">
        <button type="submit" disabled={ocupado} className={botonChico}>
          {ocupado ? 'Guardando…' : 'Guardar'}
        </button>
        <button type="button" onClick={onCancelar} className="rounded-md px-3 py-1.5 text-sm text-suelo-600 hover:bg-suelo-100">
          Cancelar
        </button>
      </div>
    </form>
  );
}

// "De dónde son": una fila por partida, con lo que falta y "Completar".
export function DeDondeSon({ loteId, partidas = [], puedeEditar, esSuperadmin, onListo }) {
  const [abierta, setAbierta] = useState(null);
  if (!partidas.length) return null;
  // Si a todas les falta lo mismo, se dice una sola vez, abajo (12/12).
  const faltas = [...new Set(partidas.filter((p) => p.falta?.length).map((p) => textoFalta(p.falta)))];
  const unaVez = faltas.length === 1 && partidas.filter((p) => p.falta?.length).length > 1 ? faltas[0] : null;
  return (
    <section className="mt-4 rounded-lg border border-suelo-200 bg-superficie px-4 py-3" aria-label="De dónde son">
      <p className="font-semibold">De dónde son</p>
      <ul className="mt-2 space-y-2 text-sm">
        {partidas.map((p) => (
          <li key={p.id} data-testid="partida">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <span>{p.texto}</span>
              <span className="text-suelo-600">
                {p.estimado ? '≈' : ''}
                {formatNumero(p.cabezas)} cab
              </span>
            </div>
            {p.falta?.length > 0 && !unaVez && <p className="text-xs text-amber-800">{textoFalta(p.falta)}</p>}
            {puedeEditar && abierta !== p.id && (p.falta?.length > 0 || esSuperadmin) && (
              <button type="button" onClick={() => setAbierta(p.id)} className="text-xs text-campo-600 hover:underline">
                {p.falta?.length > 0 ? 'Completar' : 'Corregir'}
              </button>
            )}
            {abierta === p.id && (
              <Completar
                loteId={loteId}
                partida={p}
                esSuperadmin={esSuperadmin}
                onCancelar={() => setAbierta(null)}
                onListo={(texto) => {
                  setAbierta(null);
                  onListo(texto);
                }}
              />
            )}
          </li>
        ))}
      </ul>
      {unaVez && (
        <p className="mt-2 text-xs text-amber-800" data-testid="falta-una-vez">
          {unaVez}
        </p>
      )}
      {partidas.some((p) => p.estimado) && <p className="mt-2 text-xs text-suelo-500">≈ = estimado: lo que ya estaba se repartió por proporción al mover.</p>}
    </section>
  );
}

// Elegir punta / medio / cola (o nada).
export function ElegirTamano({ valor, onCambiar, etiqueta }) {
  return (
    <div role="group" aria-label={etiqueta} className="flex flex-wrap gap-1.5">
      {[['', 'Nada'], ...TAMANOS].map(([clave, nombre]) => (
        <button
          key={clave || 'nada'}
          type="button"
          aria-pressed={valor === clave}
          onClick={() => onCambiar(clave)}
          className={`rounded-full border px-3 py-1 text-sm ${valor === clave ? 'border-campo-600 bg-campo-600 text-white' : 'border-suelo-300 text-suelo-700 hover:bg-suelo-100'}`}
        >
          {nombre}
        </button>
      ))}
    </div>
  );
}

// El aparte del lote: el vigente, anotar uno suelto y el historial.
export function AparteLote({ loteId, aparteTexto, apartes = [], puedeAnotar, puedeAnular, activo, onListo }) {
  const [anotando, setAnotando] = useState(false);
  const [tamano, setTamano] = useState('');
  const [fecha, setFecha] = useState(hoy());
  const [errors, setErrors] = useState([]);
  const [ocupado, setOcupado] = useState(false);
  // Anular un aparte (11/12): con el motivo, en la ventana de la app.
  const [anulando, setAnulando] = useState(null);
  if (!apartes.length && !(puedeAnotar && activo)) return null;

  async function hacer(fn, texto) {
    setOcupado(true);
    try {
      await fn();
      setErrors([]);
      setAnotando(false);
      setTamano('');
      onListo(texto);
    } catch (error) {
      setErrors(getErrorMessages(error, 'No se pudo guardar'));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <section className="mt-4 rounded-lg border border-suelo-200 bg-superficie px-4 py-3" aria-label="Aparte">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-semibold">
          Aparte: <span className="font-normal" data-testid="aparte-vigente">{aparteTexto ?? 'sin anotar'}</span>
        </p>
        {puedeAnotar && activo && !anotando && (
          <button type="button" onClick={() => setAnotando(true)} className="text-sm text-campo-600 hover:underline">
            Anotar aparte
          </button>
        )}
      </div>
      {anotando && (
        <div className="mt-2 space-y-2">
          <ElegirTamano valor={tamano} onCambiar={setTamano} etiqueta="Tamaño del aparte" />
          <label className="block text-sm text-suelo-600">
            Fecha
            <input type="date" value={fecha} max={hoy()} onChange={(e) => setFecha(e.target.value)} className={`${inputClass} mt-1`} />
          </label>
          <div className="flex gap-2">
            <button type="button" disabled={ocupado || !tamano} onClick={() => hacer(() => anotarAparte(loteId, { tamano, fecha }), 'Aparte anotado.')} className={botonChico}>
              Guardar
            </button>
            <button type="button" onClick={() => setAnotando(false)} className="rounded-md px-3 py-1.5 text-sm text-suelo-600 hover:bg-suelo-100">
              Cancelar
            </button>
          </div>
        </div>
      )}
      <ErrorList errors={errors} />
      {apartes.length > 0 && (
        <ul className="mt-2 space-y-1 text-sm text-suelo-600">
          {apartes.map((a) => (
            <li key={a.id} className={`flex flex-wrap items-baseline justify-between gap-x-3 ${a.anulado ? 'line-through opacity-60' : ''}`}>
              <span>
                {TAMANOS.find(([c]) => c === a.tamano)?.[1]} · {formatFecha(a.fecha)}
                {a.heredado ? ' · heredado del lote de origen' : a.movimientoId ? ' · al moverlo' : ''}
              </span>
              {puedeAnular && !a.anulado && !a.movimientoId && !a.heredado && (
                <button type="button" disabled={ocupado} onClick={() => setAnulando(a)} className="text-xs text-red-700 hover:underline">
                  Anular
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {anulando && (
        <ConfirmarConMotivo
          titulo="¿Anular el aparte?"
          lineas={[`${TAMANOS.find(([c]) => c === anulando.tamano)?.[1] ?? 'Aparte'} del ${formatFecha(anulando.fecha)}`]}
          boton="Anular"
          onCerrar={() => setAnulando(null)}
          onConfirmar={async (motivo) => {
            await anularAparte(anulando.id, motivo);
            setAnulando(null);
            onListo('Aparte anulado.');
          }}
        />
      )}
    </section>
  );
}
