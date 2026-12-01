import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  cambiarUso,
  editarPotrero,
  getCategorias,
  getHistorial,
  getPotrero,
  getUsosSuelo,
  guardarStock,
  anularPasto,
  anularLluvia,
  anularCargaLluvia,
  registrarMovimiento,
  renombrarLote,
} from '../api/pecuaria';
import { getErrorMessages } from '../api/axios';
import { ErrorList, Notice, buttonClass, inputClass } from '../components/ui';
import { EnProceso, Hectareas, UsoBadge, aprox, familiasJuntas, formatFecha, formatNumero, formatUsd } from '../components/pecuaria';
import usePuede from '../hooks/usePuede';
import HistorialPotrero from '../components/HistorialPotrero';
import { PastoMarca } from '../components/PastoSelector';
import { hace, textoDescanso, textoMomento } from '../components/pasto';
import { rutaLluvia, rutaPasto } from '../navegacion/menu';
import { mesesDeLluvia, textoComparacion, textoMm, textoSemanasSinDato } from '../components/lluvia';
import { EsqueletoFicha } from '../components/Esqueleto';

const hoy = () => new Date().toLocaleDateString('sv-SE');
// Acepta "250" o "250,5" (como se escribe acá).
const aNumero = (texto) => (String(texto).trim() === '' ? null : Number(String(texto).replace(',', '.')));
const botonSecundario =
  'rounded-md border border-suelo-300 px-3 py-2 text-sm font-medium text-suelo-800 hover:border-campo-500 hover:text-suelo-900';

// La ficha de un potrero (rehecha el 24/11, pedido del jefe): arriba lo
// mínimo (nombre, uso, hectáreas y los lotes de hoy) y, como centro, la tabla
// de movimientos con cómo cambiaron las cabezas, el peso y la carga en cada
// uno. Las correcciones (stock, uso, hectáreas) van en el menú "⋯".
export default function PotreroPage() {
  const puedo = usePuede();
  const { id } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const [potrero, setPotrero] = useState(null);
  const [historial, setHistorial] = useState(null);
  const [modo, setModo] = useState(null); // 'stock' | 'uso' | 'hectareas'
  const [errors, setErrors] = useState([]);
  const [aviso, setAviso] = useState(location.state?.aviso ? { texto: location.state.aviso, tono: 'ok' } : null);

  const cargar = useCallback(async () => {
    const [p, h] = await Promise.all([getPotrero(id), getHistorial(id)]);
    setPotrero(p.data);
    setHistorial(h.data);
  }, [id]);

  useEffect(() => {
    cargar().catch((error) => setErrors(getErrorMessages(error, 'No se pudo cargar el potrero')));
  }, [cargar]);

  // Guarda, recarga y muestra el aviso. Devuelve true si salió bien.
  async function guardar(accion, okMensaje) {
    try {
      const mensaje = await accion();
      setErrors([]);
      setAviso({ texto: mensaje || okMensaje, tono: mensaje ? 'info' : 'ok' });
      setModo(null);
      await cargar();
    } catch (error) {
      setErrors(getErrorMessages(error, 'No se pudo guardar'));
    }
  }

  // Unir las partes de un mismo lote que quedaron juntas: cada una se suma a
  // la que se queda (un "sumar a otro lote" en el mismo potrero).
  async function unir({ queda, suman }) {
    const nombres = suman.map((l) => l.lote).join(', ');
    if (!window.confirm(`¿Unir ${nombres} en ${queda.lote}? Queda registrado como movimiento.`)) return;
    await guardar(async () => {
      for (const l of suman) {
        await registrarMovimiento({ loteOrigenId: l.loteId, cabezas: l.cabezas, destinoPotreroId: potrero.id, modo: 'SUMAR', loteDestinoId: queda.loteId, fecha: hoy() });
      }
      return null;
    }, `Unidas: ${nombres} ahora es parte de ${queda.lote}.`);
  }

  if (!potrero) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-6">
        <ErrorList errors={errors} />
        {!errors.length && <EsqueletoFicha testId="esqueleto-ficha" />}
      </main>
    );
  }

  const { stock } = potrero;
  // Un corral (feedlot) no se mide por hectárea: tiene metros de comedero.
  const esCorral = potrero.tipo === 'CORRAL';
  // La Manga (operaciones, fase 4): sin uso, hectáreas, pasto ni lluvia, y su
  // stock no se corrige a mano (para eso, las salidas rápidas de la operación).
  const esLaManga = potrero.tipo === 'MANGA';
  // Las acciones que se usan poco van en el menú "⋯" (24/11).
  const acciones = esLaManga
    ? []
    : [
        // Pasto (26/11): la recorrida, con este potrero primero.
        puedo('pecuaria:CREAR') && potrero.llevaPasto && ['pasto', 'Anotar pasto'],
        // Lluvia (30/11): para toda la estancia, con este potrero primero.
        puedo('pecuaria:CREAR') && potrero.lluvia && ['lluvia', 'Anotar lluvia'],
        puedo('pecuaria:CREAR') && ['stock', 'Editar stock'],
        puedo('pecuaria:CREAR') && !esCorral && ['uso', 'Cambiar uso de suelo'],
        puedo('pecuaria:EDITAR') && esCorral && ['comedero', potrero.metrosComedero == null ? 'Cargar metros de comedero' : 'Corregir metros de comedero'],
        puedo('pecuaria:EDITAR') && !esCorral && ['hectareas', potrero.hectareasAConfirmar ? 'Cargar hectáreas' : 'Corregir hectáreas'],
      ].filter(Boolean);
  // Lo que ya está en la fila de la tabla de Potreros (cabezas, cab/ha,
  // kg/ha) no se repite arriba: lo dice la primera fila de "Movimientos"
  // (pedido del jefe, 24/11: la ficha muestra cómo fue cambiando el potrero).
  return (
    <main className="mx-auto max-w-3xl px-4 py-4 sm:py-8">
      <div className="flex items-center justify-between gap-2">
        <Link to="/pecuaria/potreros" className="text-sm text-campo-600 hover:underline">
          ← Potreros
        </Link>
        <MenuAcciones acciones={acciones} onElegir={(m) => (m === 'pasto' ? navigate(rutaPasto({ potrero: potrero.id })) : m === 'lluvia' ? navigate(rutaLluvia({ potrero: potrero.id })) : setModo(m))} />
      </div>
      <h1 className="mt-1 flex flex-wrap items-baseline gap-x-2 text-2xl font-bold">
        {potrero.nombre}
        {esCorral && <span className="text-sm font-medium text-amber-800">corral</span>}
        <span className="text-sm font-normal text-suelo-500">{potrero.campo.nombre}</span>
      </h1>
      {esLaManga && (
        <p className="mt-1 text-sm text-suelo-600" data-testid="ficha-manga">
          Por donde pasan los animales. Cada lote es de una operación: se sacan desde{' '}
          <Link to="/pecuaria/operaciones" className="text-campo-600 hover:underline">
            Operaciones
          </Link>
          .
        </p>
      )}
      <div className={`mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-suelo-600 ${esLaManga ? 'hidden' : ''}`}>
        {!esCorral && <UsoBadge uso={potrero.usoActual} />}
        {!esCorral && potrero.usoActual && <span className="text-xs text-suelo-500">desde {formatFecha(potrero.usoActual.desde)}</span>}
        {esCorral ? (
          <span data-testid="metros-comedero">
            {potrero.metrosComedero == null ? 'Sin metros de comedero' : `${formatNumero(potrero.metrosComedero, 2)} m de comedero`}
            {potrero.metrosComedero != null && stock?.cabezas > 0 && ` · ${formatNumero(potrero.metrosComedero / stock.cabezas, 2)} m por cabeza`}
          </span>
        ) : (
          <Hectareas hectareas={potrero.hectareas} aConfirmar={potrero.hectareasAConfirmar} />
        )}
        {potrero.areaUtilizable != null && <span data-testid="area-utilizable">· {formatNumero(potrero.areaUtilizable, 2)} utilizables</span>}
        {potrero.subdivisiones.length > 0 && (
          <span className="text-xs text-suelo-500">{potrero.subdivisiones.map((s) => s.codigo).join(' · ')}</span>
        )}
      </div>
      {stock && <NumerosHoy stock={stock} />}
      {potrero.llevaPasto && (potrero.pasto || potrero.descanso?.conGanado === false) && (
        // El último pasto anotado y, si está vacío, cuánto hace que descansa. "Con
        // ganado hace N días" ya no va: lo dicen los Días de los lotes (01/12).
        <p className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm text-suelo-600" data-testid="pasto-potrero">
          {potrero.pasto && (
            <>
              <span>Pasto</span>
              <PastoMarca valor={potrero.pasto.altura} />
              <span className="text-xs text-suelo-500">
                {hace(potrero.pasto.fecha, hoy())} ({textoMomento(potrero.pasto.momento)})
              </span>
            </>
          )}
          {potrero.pasto && potrero.descanso?.conGanado === false && <span aria-hidden="true">·</span>}
          {potrero.descanso?.conGanado === false && <span className="font-medium text-campo-700">{textoDescanso(potrero.descanso)}</span>}
        </p>
      )}
      {potrero.lluvia && <CuadroLluvia lluvia={potrero.lluvia} estancia={potrero.campo.nombre} potreroId={potrero.id} puedeAnotar={puedo('pecuaria:CREAR')} />}
      <EnProceso procesos={potrero.procesos} />

      <div className="mt-3">
        <ErrorList errors={errors} />
        <Notice tone={aviso?.tono}>{aviso?.texto}</Notice>
      </div>

      {modo === 'stock' && (
        <EditarStock
          potrero={potrero}
          onCancelar={() => setModo(null)}
          onGuardar={(datos) =>
            guardar(async () => (await guardarStock(potrero.id, datos)).data.aviso, 'Stock guardado. La versión anterior queda en el historial.')
          }
        />
      )}
      {modo === 'uso' && (
        <CambiarUso
          potrero={potrero}
          onCancelar={() => setModo(null)}
          onGuardar={(datos) => guardar(() => cambiarUso(potrero.id, datos).then(() => null), 'Uso de suelo cambiado.')}
        />
      )}
      {modo === 'hectareas' && (
        <CorregirHectareas
          potrero={potrero}
          onCancelar={() => setModo(null)}
          onGuardar={({ hectareas, areaUtilizable }) =>
            guardar(
              () => editarPotrero(potrero.id, { hectareas, hectareasAConfirmar: false, areaUtilizable }).then(() => null),
              'Hectáreas guardadas.',
            )
          }
        />
      )}

      {modo === 'comedero' && (
        <CorregirComedero
          potrero={potrero}
          onCancelar={() => setModo(null)}
          onGuardar={(metrosComedero) =>
            guardar(() => editarPotrero(potrero.id, { metrosComedero }).then(() => null), 'Metros de comedero guardados.')
          }
        />
      )}

      {/* Qué hay hoy: los lotes en tabla, con sus días en el potrero (el nombre lleva a su historial). */}
      <section className="mt-3" data-testid="lotes-hoy">
        <h2 className="mb-1.5 text-sm font-semibold text-suelo-700">Lotes hoy</h2>
        {stock?.lineas.length > 0 ? (
          <div className="mr-7 overflow-hidden rounded-lg border border-suelo-200 bg-superficie md:mr-0">
            <table className="w-full text-sm">
              <thead className="bg-suelo-100 text-xs text-suelo-600">
                <tr>
                  <th scope="col" className="px-3 py-1.5 text-left font-medium">Lote</th>
                  <th scope="col" className="hidden px-2 py-1.5 text-left font-medium md:table-cell">Categoría</th>
                  <th scope="col" className="px-2 py-1.5 text-right font-medium">Cab.</th>
                  <th scope="col" className="px-2 py-1.5 text-right font-medium">Peso</th>
                  <th scope="col" className="px-3 py-1.5 text-right font-medium">Días</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-suelo-200">
                {stock.lineas.map((l) => (
                  <LoteFila
                    key={l.loteId}
                    linea={l}
                    esCorral={esCorral}
                    puedeRegistrar={puedo('pecuaria:CREAR')}
                    onRenombrar={(nombre) => guardar(() => renombrarLote(l.loteId, nombre).then(() => null), 'Lote renombrado.')}
                  />
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-suelo-500">Vacío.</p>
        )}
        {potrero.hectareasAConfirmar && !esCorral && (
          <p className="mt-2 text-xs text-amber-800">Sin hectáreas confirmadas: no se calculan los valores por hectárea.</p>
        )}
        {stock && !stock.kilosCompletos && <p className="mt-2 text-xs text-amber-800">Hay categorías sin peso promedio: los kilos están incompletos.</p>}
        {puedo('pecuaria:CREAR') &&
          familiasJuntas(stock?.lineas).map((g) => (
            <div key={g.queda.loteId} className="mt-2 rounded-md border border-campo-300 bg-campo-50 p-3 text-sm">
              <p>
                <strong>{[g.queda, ...g.suman].map((l) => l.lote).join(' y ')}</strong> son del mismo lote y están juntas acá.
              </p>
              <button type="button" onClick={() => unir(g)} className="mt-2 rounded-md bg-boton px-3 py-1.5 font-medium text-white hover:bg-boton-hover">
                Unirlas en {g.queda.lote}
              </button>
            </div>
          ))}
      </section>

      {historial && (
        <Historial
          potreroId={potrero.id}
          historial={historial}
          kilosEstimados={stock?.kilosEstimados}
          puedeAnular={puedo('pecuaria:ANULAR')}
          onAnularPasto={(l) => {
            if (!window.confirm(`¿Anular el pasto ${l.altura.toLowerCase()} del ${formatFecha(l.fecha)}?`)) return;
            guardar(() => anularPasto(l.id).then(() => null), 'Lectura de pasto anulada.');
          }}
          onAnularLluvia={(l) => {
            if (!window.confirm(`¿Anular la lluvia de ${textoMm(l.mm)} del ${formatFecha(l.fecha)} en este potrero?`)) return;
            guardar(() => anularLluvia(l.id).then(() => null), 'Lluvia anulada.');
          }}
          onAnularCargaLluvia={(l) => {
            if (!window.confirm(`¿Anular la lluvia del ${formatFecha(l.fecha)} en todos los potreros donde se anotó junto con esta?`)) return;
            guardar(() => anularCargaLluvia(l.grupoId).then(() => null), 'Lluvia anulada en toda la estancia.');
          }}
        />
      )}
    </main>
  );
}

// El "⋯" de arriba: las correcciones (editar stock, uso, hectáreas o comedero).
function MenuAcciones({ acciones, onElegir }) {
  const [abierto, setAbierto] = useState(false);
  if (!acciones.length) return null;
  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setAbierto((a) => !a)}
        aria-label="Más opciones"
        aria-expanded={abierto}
        className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border border-suelo-300 text-lg font-bold text-suelo-700 hover:border-campo-500"
      >
        ⋯
      </button>
      {abierto && (
        <ul className="absolute right-0 z-30 mt-1 w-56 overflow-hidden rounded-lg border border-suelo-300 bg-superficie py-1 text-sm shadow-lg" role="menu">
          {acciones.map(([modo, texto]) => (
            <li key={modo}>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setAbierto(false);
                  onElegir(modo);
                }}
                className="block w-full px-4 py-2.5 text-left text-suelo-800 hover:bg-suelo-100"
              >
                {texto}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Formulario({ titulo, children, onCancelar, onEnviar, ocupado, puedeGuardar = true }) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onEnviar();
      }}
      className="mt-4 space-y-4 rounded-lg border border-campo-200 bg-suelo-50 p-4"
    >
      <h2 className="text-lg font-semibold">{titulo}</h2>
      {children}
      <div className="grid grid-cols-2 gap-3">
        <button type="button" onClick={onCancelar} className={botonSecundario}>
          Cancelar
        </button>
        <button type="submit" disabled={ocupado || !puedeGuardar} className={buttonClass}>
          {ocupado ? 'Guardando…' : 'Guardar'}
        </button>
      </div>
    </form>
  );
}

function useEnvio(onGuardar) {
  const [ocupado, setOcupado] = useState(false);
  return [
    ocupado,
    async (datos) => {
      setOcupado(true);
      try {
        await onGuardar(datos);
      } finally {
        setOcupado(false);
      }
    },
  ];
}

function EditarStock({ potrero, onGuardar, onCancelar }) {
  const [categorias, setCategorias] = useState([]);
  const [filas, setFilas] = useState(() =>
    (potrero.stock?.lineas ?? []).map((l) => ({
      loteId: l.loteId,
      lote: l.lote,
      categoriaId: String(l.categoriaId),
      cabezas: String(l.cabezas),
      peso: l.pesoPromedioKg == null ? '' : String(l.pesoPromedioKg),
    })),
  );
  const [fecha, setFecha] = useState(hoy());
  const [nota, setNota] = useState('');
  const [ocupado, enviar] = useEnvio(onGuardar);

  useEffect(() => {
    getCategorias().then(({ data }) => setCategorias(data.filter((c) => c.activo)));
  }, []);

  const cambiar = (i, campo, valor) => setFilas((fs) => fs.map((f, j) => (j === i ? { ...f, [campo]: valor } : f)));
  const total = filas.reduce((s, f) => s + (Number.parseInt(f.cabezas, 10) || 0), 0);
  const completas = filas.every((f) => f.categoriaId && f.cabezas !== '');

  return (
    <Formulario
      titulo="Editar stock"
      onCancelar={onCancelar}
      ocupado={ocupado}
      puedeGuardar={completas && fecha}
      onEnviar={() =>
        enviar({
          fecha,
          nota,
          lineas: filas.map((f) => ({
            ...(f.loteId ? { loteId: f.loteId } : { nombreLote: f.lote }),
            categoriaId: Number(f.categoriaId),
            cabezas: Number.parseInt(f.cabezas, 10),
            pesoPromedioKg: aNumero(f.peso),
          })),
        })
      }
    >
      <p className="text-sm text-suelo-600">
        Se guarda como una versión nueva; la anterior queda en el historial. Para pasar animales a otro lote o a otro
        potrero, usá el botón + → Mover entre potreros.
      </p>
      <div className="space-y-3">
        {filas.map((f, i) => (
          <div key={f.loteId ?? `nuevo-${i}`} className="space-y-2 rounded-md bg-superficie p-3">
            {f.loteId ? (
              <p className="text-sm font-semibold">{f.lote}</p>
            ) : (
              <input
                value={f.lote}
                onChange={(e) => cambiar(i, 'lote', e.target.value)}
                placeholder="Nombre del lote nuevo (opcional)"
                aria-label="Nombre del lote nuevo"
                className={inputClass}
              />
            )}
            <select
              value={f.categoriaId}
              onChange={(e) => cambiar(i, 'categoriaId', e.target.value)}
              className={inputClass}
              aria-label="Categoría"
            >
              <option value="">Elegí la categoría…</option>
              {categorias.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre}
                </option>
              ))}
            </select>
            <div className="grid grid-cols-[1fr_1fr_auto] items-end gap-2">
              <label className="text-xs text-suelo-600">
                Cabezas
                <input
                  inputMode="numeric"
                  value={f.cabezas}
                  onChange={(e) => cambiar(i, 'cabezas', e.target.value.replace(/\D/g, ''))}
                  className={`${inputClass} mt-1`}
                />
              </label>
              <label className="text-xs text-suelo-600">
                Peso prom. (kg)
                <input inputMode="decimal" value={f.peso} onChange={(e) => cambiar(i, 'peso', e.target.value)} className={`${inputClass} mt-1`} />
              </label>
              <button
                type="button"
                onClick={() => setFilas((fs) => fs.filter((_, j) => j !== i))}
                className="rounded-md px-3 py-2 text-suelo-600 hover:text-red-700"
                aria-label="Quitar lote"
              >
                ✕
              </button>
            </div>
          </div>
        ))}
      </div>
      <button
        type="button"
        onClick={() => setFilas((fs) => [...fs, { loteId: null, lote: '', categoriaId: '', cabezas: '', peso: '' }])}
        className="text-sm text-campo-600 hover:underline"
      >
        + Agregar lote
      </button>
      <p className="text-sm">
        Total: <strong>{formatNumero(total)}</strong> cabezas
        {potrero.stock && total !== potrero.stock.cabezas && (
          <span className="text-suelo-600"> (antes {formatNumero(potrero.stock.cabezas)})</span>
        )}
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm text-suelo-600">
          Fecha del dato
          <input type="date" value={fecha} max={hoy()} onChange={(e) => setFecha(e.target.value)} className={`${inputClass} mt-1`} />
        </label>
        <label className="text-sm text-suelo-600">
          Nota (opcional)
          <input value={nota} onChange={(e) => setNota(e.target.value)} maxLength={255} className={`${inputClass} mt-1`} />
        </label>
      </div>
    </Formulario>
  );
}

// Área utilizable que se manda: vacía o igual a las hectáreas = todas (null).
const areaParaGuardar = (texto, hectareas) => {
  const area = aNumero(texto);
  return area == null || area === hectareas ? null : area;
};

function CambiarUso({ potrero, onGuardar, onCancelar }) {
  const [usos, setUsos] = useState([]);
  const [usoSueloId, setUsoSueloId] = useState('');
  const [desde, setDesde] = useState(hoy());
  // Un uso nuevo arranca con todas las hectáreas (se puede bajar).
  const [area, setArea] = useState(potrero.hectareasAConfirmar || potrero.hectareas == null ? '' : String(potrero.hectareas));
  const [ocupado, enviar] = useEnvio(onGuardar);
  const areaNum = aNumero(area);
  const areaMal = areaNum != null && (!(areaNum > 0) || (!potrero.hectareasAConfirmar && potrero.hectareas != null && areaNum > potrero.hectareas));

  useEffect(() => {
    getUsosSuelo().then(({ data }) => setUsos(data.filter((u) => u.activo && u.id !== potrero.usoActual?.id)));
  }, [potrero.usoActual?.id]);

  return (
    <Formulario
      titulo="Cambiar uso de suelo"
      onCancelar={onCancelar}
      ocupado={ocupado}
      puedeGuardar={usoSueloId && desde && !areaMal}
      onEnviar={() => enviar({ usoSueloId: Number(usoSueloId), desde, areaUtilizable: areaParaGuardar(area, potrero.hectareas) })}
    >
      <p className="text-sm text-suelo-600">
        El uso actual ({potrero.usoActual?.nombre ?? 'ninguno'}) se cierra en la fecha que elijas y queda en el historial.
      </p>
      <select value={usoSueloId} onChange={(e) => setUsoSueloId(e.target.value)} className={inputClass} aria-label="Uso de suelo">
        <option value="">Elegí el uso nuevo…</option>
        {usos.map((u) => (
          <option key={u.id} value={u.id}>
            {u.nombre}
          </option>
        ))}
      </select>
      <label className="block text-sm text-suelo-600">
        Desde
        <input
          type="date"
          value={desde}
          min={potrero.usoActual?.desde}
          max={hoy()}
          onChange={(e) => setDesde(e.target.value)}
          className={`${inputClass} mt-1`}
        />
      </label>
      <CampoArea valor={area} onChange={setArea} potrero={potrero} mal={areaMal} etiqueta="Área utilizable para este uso (ha)" />
    </Formulario>
  );
}

// El área utilizable: lo que ocupa de verdad el uso de suelo. La carga por
// hectárea se calcula sobre ella; vacía = todas las hectáreas.
function CampoArea({ valor, onChange, potrero, mal, etiqueta = 'Área utilizable (ha)' }) {
  return (
    <label className="block text-sm text-suelo-600">
      {etiqueta}
      <input
        inputMode="decimal"
        value={valor}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Vacía = todas las hectáreas"
        aria-label="Área utilizable"
        className={`${inputClass} mt-1`}
      />
      <span className="mt-1 block text-xs text-suelo-500">
        {mal
          ? <span className="text-red-700">Tiene que ser mayor que cero y no más que las hectáreas ({formatNumero(potrero.hectareas, 2)}).</span>
          : 'La carga (cab/ha, kg/ha) se calcula sobre esta área.'}
      </span>
    </label>
  );
}

function CorregirHectareas({ potrero, onGuardar, onCancelar }) {
  const [valor, setValor] = useState(potrero.hectareasAConfirmar || potrero.hectareas == null ? '' : String(potrero.hectareas));
  const [area, setArea] = useState(potrero.areaUtilizable == null ? '' : String(potrero.areaUtilizable));
  const [ocupado, enviar] = useEnvio(onGuardar);
  const numero = aNumero(valor);
  const areaNum = aNumero(area);
  const areaMal = areaNum != null && (!(areaNum > 0) || (numero > 0 && areaNum > numero));
  return (
    <Formulario
      titulo={potrero.hectareasAConfirmar ? 'Cargar hectáreas' : 'Corregir hectáreas'}
      onCancelar={onCancelar}
      ocupado={ocupado}
      puedeGuardar={numero > 0 && !areaMal}
      onEnviar={() => enviar({ hectareas: numero, areaUtilizable: areaParaGuardar(area, numero) })}
    >
      <input
        inputMode="decimal"
        value={valor}
        onChange={(e) => setValor(e.target.value)}
        placeholder="Hectáreas (por ejemplo 85,5)"
        aria-label="Hectáreas"
        className={inputClass}
      />
      {potrero.hectareasAConfirmar && (
        <p className="text-sm text-suelo-600">Al guardar, el potrero deja de estar "a confirmar" y se calculan los valores por hectárea.</p>
      )}
      <CampoArea valor={area} onChange={setArea} potrero={{ ...potrero, hectareas: numero }} mal={areaMal} />
    </Formulario>
  );
}

// Los metros de comedero de un corral (feedlot). Vacío = sin dato.
function CorregirComedero({ potrero, onGuardar, onCancelar }) {
  const [valor, setValor] = useState(potrero.metrosComedero == null ? '' : String(potrero.metrosComedero));
  const [ocupado, enviar] = useEnvio(onGuardar);
  const numero = aNumero(valor);
  return (
    <Formulario
      titulo="Metros de comedero"
      onCancelar={onCancelar}
      ocupado={ocupado}
      puedeGuardar={numero == null || numero > 0}
      onEnviar={() => enviar(numero)}
    >
      <input
        inputMode="decimal"
        value={valor}
        onChange={(e) => setValor(e.target.value)}
        placeholder="Metros (por ejemplo 40)"
        aria-label="Metros de comedero"
        className={inputClass}
      />
      <p className="text-sm text-suelo-600">Con los metros se calcula cuánto comedero tiene cada cabeza (en el Resumen del feedlot).</p>
    </Formulario>
  );
}

// Lo que fue pasando: una sola tabla con movimientos y eventos (01/12) y,
// plegados, el pasto, la lluvia y los usos de suelo anteriores.
// Sin `filas` (una respuesta vieja), solo las versiones.
function Historial({ potreroId, historial, kilosEstimados, puedeAnular, onAnularPasto, onAnularLluvia, onAnularCargaLluvia }) {
  const filas = historial.filas ?? historial.versiones.map((v) => ({ clase: 'VERSION', ...v }));
  return (
    <section className="mt-5">
      <h2 className="mb-1.5 text-sm font-semibold text-suelo-700">Historial</h2>
      <HistorialPotrero filas={filas} potreroId={potreroId} />
      {kilosEstimados && <p className="mt-1.5 text-xs text-suelo-500">≈ Lotes sin pesar: se usa el peso promedio de su categoría (Configuración).</p>}
      {historial.pasto?.length > 0 && (
        <details className="mt-2 rounded-lg border border-suelo-200 px-3 py-2">
          <summary className="cursor-pointer text-sm font-semibold text-suelo-700">Pasto ({historial.pasto.filter((l) => !l.anulada).length})</summary>
          <ul className="mt-2 divide-y divide-suelo-200 text-sm" data-testid="pasto-lecturas">
            {historial.pasto.map((l) => (
              <li key={l.id} className={`flex flex-wrap items-center gap-x-2 gap-y-1 py-1.5 ${l.anulada ? 'opacity-50' : ''}`}>
                <span className="tabular-nums text-suelo-600">{formatFecha(l.fecha)}</span>
                <PastoMarca valor={l.altura} />
                <span className="text-xs text-suelo-500">
                  {textoMomento(l.momento)}
                  {l.usuario ? ` · ${l.usuario}` : ''}
                  {l.nota ? ` · ${l.nota}` : ''}
                </span>
                {l.anulada && <span className="text-xs">(anulada)</span>}
                {/* Las de un movimiento se anulan revirtiendo el movimiento. */}
                {puedeAnular && !l.anulada && l.momento === 'RECORRIDA' && (
                  <button type="button" onClick={() => onAnularPasto(l)} className="ml-auto text-xs text-suelo-500 hover:text-red-700">
                    Anular
                  </button>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
      {historial.lluvia?.length > 0 && (
        <details className="mt-2 rounded-lg border border-suelo-200 px-3 py-2">
          <summary className="cursor-pointer text-sm font-semibold text-suelo-700">Lluvia ({historial.lluvia.filter((l) => !l.anulada).length})</summary>
          <div className="mt-2 space-y-3 text-sm" data-testid="lluvia-lecturas">
            {mesesDeLluvia(historial.lluvia).map((m) => (
              <div key={m.clave}>
                <h3 className="text-xs font-semibold text-suelo-600">
                  {m.nombre} · {textoMm(m.mm)}
                </h3>
                <ul className="divide-y divide-suelo-200">
                  {m.lecturas.map((l) => (
                    <li key={l.id} className={`flex flex-wrap items-center gap-x-2 gap-y-1 py-1.5 ${l.anulada ? 'opacity-50' : ''}`}>
                      <span className="tabular-nums text-suelo-600">{formatFecha(l.fecha)}</span>
                      <span className={l.anulada ? 'line-through' : ''}>
                        <strong className="font-semibold text-suelo-800">{textoMm(l.mm)}</strong>
                        <span className="text-xs text-suelo-500">
                          {l.usuario ? ` · ${l.usuario}` : ''}
                          {l.nota ? ` · ${l.nota}` : ''}
                        </span>
                      </span>
                      {l.anulada && <span className="text-xs">(anulada)</span>}
                      {puedeAnular && !l.anulada && (
                        <span className="ml-auto flex gap-3">
                          <button type="button" onClick={() => onAnularLluvia(l)} className="text-xs text-suelo-500 hover:text-red-700">
                            Anular
                          </button>
                          <button type="button" onClick={() => onAnularCargaLluvia(l)} className="text-xs text-suelo-500 hover:text-red-700">
                            Anular en toda la estancia
                          </button>
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </details>
      )}
      {historial.usos.length > 0 && (
        <details className="mt-2 rounded-lg border border-suelo-200 px-3 py-2">
          <summary className="cursor-pointer text-sm font-semibold text-suelo-700">Usos de suelo ({historial.usos.length})</summary>
          <ul className="mt-2 space-y-1 text-sm">
            {historial.usos.map((u, i) => (
              <li key={i} className="flex flex-wrap items-center gap-2">
                <UsoBadge uso={u.uso} />
                <span className="text-suelo-600">
                  desde {formatFecha(u.desde)}
                  {u.hasta ? ` hasta ${formatFecha(u.hasta)}` : ' (vigente)'}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

// Un lote del potrero, en una línea: el nombre (lleva a su historial),
// categoría, cabezas y peso. El lápiz cambia el nombre.
// Lo de hoy en una fila (ficha con una sola tabla, 01/12): cabezas, peso
// promedio, cab/ha y valor. Los que salen de pesos estimados llevan "≈".
function NumerosHoy({ stock }) {
  const peso = stock.cabezas && stock.kilosCompletos && stock.kilos != null ? stock.kilos / stock.cabezas : null;
  const celda = 'flex min-w-0 flex-col items-center rounded-md bg-superficie px-1 py-1';
  return (
    <div className={`mr-7 mt-2 grid ${stock.valorUsd > 0 ? 'grid-cols-4' : 'grid-cols-3'} gap-1.5 text-center md:mr-0`} data-testid="numeros-hoy">
      <div className={celda}>
        <strong className="truncate text-base tabular-nums leading-tight">{formatNumero(stock.cabezas)}</strong>{' '}
        <span className="text-xs text-suelo-500">cab</span>
      </div>
      <div className={celda}>
        <strong className="truncate text-base tabular-nums leading-tight">{peso ? aprox(stock.kilosEstimados, formatNumero(peso)) : '—'}</strong>{' '}
        <span className="text-xs text-suelo-500">kg</span>
      </div>
      <div className={celda}>
        <strong className="truncate text-base tabular-nums leading-tight">{stock.cabHa != null ? formatNumero(stock.cabHa, 2) : '—'}</strong>{' '}
        <span className="text-xs text-suelo-500">cab/ha</span>
      </div>
      {stock.valorUsd > 0 && (
        <div className={celda} data-testid="valor-potrero">
          <strong className="truncate text-base tabular-nums leading-tight">
            {stock.valorUsd > 0 ? aprox(stock.kilosEstimados, formatUsd(stock.valorUsd)) : '—'}
            {stock.valorUsd > 0 && !stock.valorCompleto && (
              <span className="text-amber-800" title="Hay categorías sin precio">
                {' '}
                *
              </span>
            )}
          </strong>
          <span className="text-xs text-suelo-500">valor</span>
        </div>
      )}
    </div>
  );
}

function LoteFila({ linea: l, esCorral, puedeRegistrar, onRenombrar }) {
  const [editando, setEditando] = useState(false);
  const [nombre, setNombre] = useState(l.lote);
  if (editando) {
    return (
      <tr>
        <td colSpan={5} className="px-3 py-2">
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              onRenombrar(nombre.trim());
              setEditando(false);
            }}
          >
            <input value={nombre} onChange={(e) => setNombre(e.target.value)} aria-label="Nombre del lote" className={`${inputClass} py-1`} />
            <button type="submit" disabled={!nombre.trim()} className="text-sm text-campo-600">
              Guardar
            </button>
            <button type="button" onClick={() => setEditando(false)} className="text-sm text-suelo-600">
              Cancelar
            </button>
          </form>
        </td>
      </tr>
    );
  }
  return (
    <tr className="align-top">
      <td className="px-3 py-2">
        <div className="flex min-w-0 items-baseline gap-1">
          <Link to={`/pecuaria/lotes/${l.loteId}`} className="font-semibold text-campo-700 hover:underline" title="Ver el historial del lote">
            {l.lote}
          </Link>
          {puedeRegistrar && (
            <button type="button" onClick={() => setEditando(true)} aria-label={`Cambiar el nombre de ${l.lote}`} className="shrink-0 px-1 text-xs text-suelo-400 hover:text-suelo-700">
              ✎
            </button>
          )}
        </div>
        {/* En el celular, la categoría va debajo (si el nombre no la dice ya). */}
        {!l.lote.includes(l.categoria) && <p className="text-xs text-suelo-600 md:hidden">{l.categoria}</p>}
        {esCorral && (
          <p className="text-xs text-suelo-600" data-testid="entrada-corral">
            {l.fechaEntrada ? `Entró el ${formatFecha(l.fechaEntrada)}` : 'Sin fecha de entrada'}
            {l.pesoEntradaKg != null && ` con ${formatNumero(l.pesoEntradaKg)} kg`}
          </p>
        )}
      </td>
      <td className="hidden px-2 py-2 text-suelo-700 md:table-cell">{l.categoria}</td>
      <td className="px-2 py-2 text-right font-semibold tabular-nums">{formatNumero(l.cabezas)}</td>
      <td className="whitespace-nowrap px-2 py-2 text-right tabular-nums text-suelo-700">
        {l.pesoPromedioKg ? (
          formatNumero(l.pesoPromedioKg)
        ) : l.pesoEstimadoKg ? (
          <span title="Peso promedio de la categoría">≈{formatNumero(l.pesoEstimadoKg)}</span>
        ) : (
          <span className="text-amber-800">sin peso</span>
        )}
      </td>
      <td className="px-3 py-2 text-right tabular-nums text-suelo-700" data-testid="dias-lote">
        {l.dias ?? '—'}
      </td>
    </tr>
  );
}

// Lluvia (30/11): lo que llovió en el potrero (semana, mes, y ejercicio o año
// a elección), la comparación con la media de la estancia y el agua caída.
// Las cuentas vienen del servidor. El total anual se toca para cambiar entre
// ejercicio (julio a junio) y año; lo elegido queda en este teléfono.
const CLAVE_ANUAL = 'lluvia-anual';
const diaMes = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

function CuadroLluvia({ lluvia, estancia, potreroId, puedeAnotar }) {
  const [anual, setAnual] = useState(() => (localStorage.getItem(CLAVE_ANUAL) === 'anio' ? 'anio' : 'ejercicio'));
  const { semana, mes, ejercicio, anio } = lluvia.periodos;
  const hayDato = lluvia.ultima || Object.values(lluvia.periodos).some((p) => p.conDato);
  if (!hayDato) {
    return (
      <p className="mt-1 text-sm text-suelo-600" data-testid="lluvia-potrero">
        Lluvia: sin dato
        {puedeAnotar && (
          <>
            {' · '}
            <Link to={rutaLluvia({ potrero: potreroId })} className="text-campo-600 hover:underline">
              Anotar lluvia
            </Link>
          </>
        )}
      </p>
    );
  }
  const cambiar = () => {
    const nuevo = anual === 'anio' ? 'ejercicio' : 'anio';
    localStorage.setItem(CLAVE_ANUAL, nuevo);
    setAnual(nuevo);
  };
  const periodoAnual = anual === 'anio' ? anio : ejercicio;
  const comparacion = mes.conDato ? textoComparacion(mes.mm, mes.estancia.mm, estancia) : null;
  const sinDatoMes = mes.conDato ? textoSemanasSinDato(mes) : '';
  return (
    <div className="mt-2 rounded-lg border border-suelo-200 bg-superficie px-3 py-2 text-sm text-suelo-700" data-testid="lluvia-potrero">
      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
        <span className="font-semibold text-suelo-800">Lluvia</span>
        {lluvia.ultima && (
          <span className="text-xs text-suelo-500">
            última: {hace(lluvia.ultima.fecha, hoy())} ({diaMes(lluvia.ultima.fecha)}, {textoMm(lluvia.ultima.mm)})
          </span>
        )}
      </div>
      <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5">
        <span>Semana {textoMm(semana.mm)}</span>
        <span aria-hidden="true">·</span>
        <span>
          Mes {textoMm(mes.mm)}
          {sinDatoMes && ` ${sinDatoMes}`}
        </span>
        <span aria-hidden="true">·</span>
        <button type="button" onClick={cambiar} className="rounded border border-suelo-300 px-1.5 hover:border-campo-500" data-testid="lluvia-anual" title="Cambiar entre ejercicio (julio a junio) y año">
          {anual === 'anio' ? 'Año' : 'Ejercicio'} {periodoAnual.nombre}: {textoMm(periodoAnual.mm)} <span aria-hidden="true">⇄</span>
        </button>
      </p>
      {mes.conDato && (
        <p className="text-xs text-suelo-600">
          Mes: {mes.diasConLluvia} {mes.diasConLluvia === 1 ? 'día' : 'días'} con lluvia
          {comparacion && ` · ${comparacion}`}
        </p>
      )}
      {mes.aguaM3 != null && <p className="text-xs text-suelo-600">Agua caída en el mes ≈ {formatNumero(mes.aguaM3)} m³</p>}
    </div>
  );
}
