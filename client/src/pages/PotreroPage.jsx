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
} from '../api/pecuaria';
import { getErrorMessages } from '../api/axios';
import { ErrorList, Notice, buttonClass, inputClass } from '../components/ui';
import { EnProceso, Hectareas, UsoBadge, aprox, formatFecha, formatNumero } from '../components/pecuaria';
import usePuede, { useVeValor } from '../hooks/usePuede';
import HistorialPotrero from '../components/HistorialPotrero';
import ConfirmarConMotivo from '../components/ConfirmarConMotivo';
import { altura, diasCortos, hace } from '../components/pasto';
import { rutaLluvia, rutaPasto } from '../navegacion/menu';
import useFeedlotCampo from '../hooks/useFeedlotCampo';
import { NOMBRE as NOMBRE_FEEDLOT, rutaFeedlot } from '../components/feedlotCampo';
import { textoComparacion, textoMm, textoSemanasSinDato } from '../components/lluvia';
import { filasDelPotrero } from '../components/filasPotrero';
import { EsqueletoFicha } from '../components/Esqueleto';
import { ESTILO_TONO, nombreFiltro, nombreRaza, stockDeRaza } from '../components/razas';
import { useRaza } from '../context/RazaContext';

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
  const direccionFeedlot = useFeedlotCampo();
  const puedo = usePuede();
  const { id } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const [potrero, setPotrero] = useState(null);
  const [historial, setHistorial] = useState(null);
  const [modo, setModo] = useState(null); // 'stock' | 'uso' | 'hectareas'
  // Anular pasto o lluvia (11/12): con el motivo, en la ventana de la app.
  const [anulando, setAnulando] = useState(null); // { titulo, lineas, boton, ok, hacer(motivo) }
  const [errors, setErrors] = useState([]);
  const [aviso, setAviso] = useState(location.state?.aviso ? { texto: location.state.aviso, tono: 'ok' } : null);
  // El filtro de raza de toda la app (04/12): los lotes de hoy y los números
  // de arriba cuentan solo esa raza. El historial sigue entero.
  const { raza } = useRaza();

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

  if (!potrero) {
    return (
      <main className="w-full px-4 lg:px-6 py-6">
        <ErrorList errors={errors} />
        {!errors.length && <EsqueletoFicha testId="esqueleto-ficha" />}
      </main>
    );
  }

  const stock = stockDeRaza(potrero.stock, raza, 'lineas');
  // Un corral (feedlot) no se mide por hectárea: tiene metros de comedero.
  const esCorral = potrero.tipo === 'CORRAL';
  // La Manga (operaciones, fase 4): sin uso, hectáreas, pasto ni lluvia, y su
  // stock no se corrige a mano (para eso, las salidas rápidas de la operación).
  const esLaManga = potrero.tipo === 'MANGA';
  // Al feedlot / Sacar a campo (07/12): en cada lote, si el campo tiene pareja.
  const feedlot = direccionFeedlot(potrero.campo?.id);
  // Las acciones que se usan poco van en el menú "⋯" (24/11).
  const acciones = esLaManga
    ? []
    : [
        // Pasto (26/11): la recorrida, con este potrero primero.
        puedo('pecuaria:CREAR') && potrero.llevaPasto && ['pasto', 'Anotar pasto'],
        // Lluvia (30/11): para toda la estancia, con este potrero primero.
        puedo('pecuaria:CREAR') && potrero.lluvia && ['lluvia', 'Anotar lluvia'],
        // Corregir el stock a mano: solo el superadmin, con motivo (02/12).
        puedo('superadmin') && ['stock', 'Editar stock'],
        // Cambiar el uso es configurar el potrero (noche del 12/12): EDITAR.
        puedo('pecuaria:EDITAR') && !esCorral && ['uso', 'Cambiar uso de suelo'],
        puedo('pecuaria:EDITAR') && esCorral && ['comedero', potrero.metrosComedero == null ? 'Cargar metros de comedero' : 'Corregir metros de comedero'],
        puedo('pecuaria:EDITAR') && !esCorral && ['hectareas', potrero.hectareasAConfirmar ? 'Cargar hectáreas' : 'Corregir hectáreas'],
      ].filter(Boolean);
  // La ficha en una sola tabla (08/12, pedido de Diego): arriba una grilla
  // con lo de hoy (cabezas, peso, carga, valor, pasto, lluvia) y, debajo, el
  // historial con todo lo que pasó (movimientos, eventos, lluvia, pasto y usos
  // de suelo). "Lotes hoy" ya no va en un potrero: queda en corrales y en la
  // Manga, donde el lote es lo que importa (entrada al corral, operación).
  const conLotes = esCorral || esLaManga;
  return (
    <main className="w-full px-4 lg:px-6 py-4 sm:py-8">
      <div className="flex items-center justify-between gap-2">
        <Link to="/pecuaria/potreros" className="inline-flex min-h-11 items-center text-sm text-campo-600 hover:underline">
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
          Los lotes se sacan desde Inicio o desde{' '}
          <Link to="/pecuaria/historial?ver=operaciones" className="text-campo-600 hover:underline">
            Historial → Manga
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
            {potrero.metrosComedero != null && potrero.stock?.cabezas > 0 && ` · ${formatNumero(potrero.metrosComedero / potrero.stock.cabezas, 2)} m por cabeza`}
          </span>
        ) : (
          <Hectareas hectareas={potrero.hectareas} aConfirmar={potrero.hectareasAConfirmar} />
        )}
        {potrero.areaUtilizable != null && <span data-testid="area-utilizable">· {formatNumero(potrero.areaUtilizable, 2)} utilizables</span>}
        {potrero.subdivisiones.length > 0 && (
          <span className="text-xs text-suelo-500">{potrero.subdivisiones.map((s) => s.codigo).join(' · ')}</span>
        )}
      </div>

      <GrillaHoy potrero={potrero} stock={stock} esCorral={esCorral} esLaManga={esLaManga} puedeAnotar={puedo('pecuaria:CREAR')} />
      {stock?.ocultos > 0 && (
        // Con un filtro de raza puesto, que se sepa que hay más (04/12).
        <p className="mt-1.5 text-xs text-trigo-600" data-testid="lotes-ocultos">
          Mostrando solo {nombreFiltro(raza)}: {stock.ocultos === 1 ? 'hay 1 lote más que no se cuenta' : `hay ${stock.ocultos} lotes más que no se cuentan`} (se cambia con el botón de arriba).
        </p>
      )}
      {stock && !stock.kilosCompletos && <p className="mt-1.5 text-xs text-amber-800">Hay categorías sin peso promedio: los kilos están incompletos.</p>}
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

      {/* Corrales y la Manga: los lotes de hoy (el nombre lleva a su historial). */}
      {conLotes && (
        <section className="mt-3" data-testid="lotes-hoy">
          <h2 className="mb-1.5 text-sm font-semibold text-suelo-700">Lotes hoy</h2>
          {stock?.lineas.length > 0 ? (
            <div className="overflow-hidden rounded-lg border border-suelo-200 bg-superficie">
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
                    <LoteFila key={l.loteId} linea={l} esCorral={esCorral} feedlot={esLaManga ? null : feedlot} />
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-sm text-suelo-500">{stock?.ocultos ? `Sin animales de ${nombreFiltro(raza)}.` : 'Vacío.'}</p>
          )}
        </section>
      )}

      {historial && (
        <>
          <HistorialPotrero
            filas={filasDelPotrero(historial)}
            potreroId={potrero.id}
            acciones={{
              puedeAnular: puedo('pecuaria:ANULAR'),
              anularPasto: (l) =>
                setAnulando({
                  titulo: '¿Anular el pasto?',
                  lineas: [`Pasto ${l.altura.toLowerCase()} del ${formatFecha(l.fecha)} en ${potrero.nombre}`],
                  ok: 'Lectura de pasto anulada.',
                  hacer: (motivo) => anularPasto(l.id, motivo),
                }),
              anularLluvia: (l) =>
                setAnulando({
                  titulo: '¿Anular la lluvia?',
                  lineas: [`${textoMm(l.mm)} del ${formatFecha(l.fecha)} en ${potrero.nombre}`],
                  ok: 'Lluvia anulada.',
                  hacer: (motivo) => anularLluvia(l.id, motivo),
                }),
              anularCargaLluvia: (l) =>
                setAnulando({
                  titulo: '¿Anular la lluvia en toda la estancia?',
                  lineas: [`La lluvia del ${formatFecha(l.fecha)} en todos los potreros donde se anotó junto con esta`],
                  ok: 'Lluvia anulada en toda la estancia.',
                  hacer: (motivo) => anularCargaLluvia(l.grupoId, motivo),
                }),
            }}
          />
          {potrero.stock?.kilosEstimados && <p className="mt-1.5 text-xs text-suelo-500">≈ Lotes sin pesar: se usa el peso promedio de su categoría (Configuración).</p>}
        </>
      )}
      {anulando && (
        <ConfirmarConMotivo
          titulo={anulando.titulo}
          lineas={anulando.lineas}
          boton="Anular"
          onCerrar={() => setAnulando(null)}
          onConfirmar={async (motivo) => {
            await anulando.hacer(motivo);
            const ok = anulando.ok;
            setAnulando(null);
            await guardar(() => null, ok);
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
      puedeGuardar={completas && fecha && nota.trim()}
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
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md text-suelo-600 hover:text-red-700"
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
          Motivo de la corrección
          <input value={nota} onChange={(e) => setNota(e.target.value)} maxLength={255} required placeholder="Ej.: conteo en la manga" className={`${inputClass} mt-1`} />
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

// Lo de hoy, como una fila de planilla (08/12): una celda por número, con
// líneas entre celdas. Tres por renglón en el celular, todas en uno en la
// compu. Los que salen de pesos estimados llevan "≈". La lluvia se toca y
// despliega su detalle (semana, mes, ejercicio o año, comparación, agua).
function GrillaHoy({ potrero, stock: datos, esCorral, esLaManga, puedeAnotar }) {
  // Quien no ve el valor (el capataz, 06/12): sin la celda del valor.
  const veo = useVeValor();
  const [lluviaAbierta, setLluviaAbierta] = useState(false);
  const stock = datos ?? { cabezas: 0, kilosCompletos: true };
  const peso = stock.cabezas && stock.kilosCompletos && stock.kilos != null ? stock.kilos / stock.cabezas : null;
  const celdas = [
    { clave: 'cabezas', valor: formatNumero(stock.cabezas ?? 0), etiqueta: 'cabezas' },
    { clave: 'peso', valor: peso ? aprox(stock.kilosEstimados, formatNumero(peso)) : '—', etiqueta: 'kg promedio' },
  ];
  if (!esCorral && !esLaManga) {
    celdas.push({
      clave: 'cabHa',
      valor: stock.cabHa != null ? formatNumero(stock.cabHa, 2) : '—',
      etiqueta: potrero.hectareasAConfirmar ? 'cab/ha · faltan las ha' : 'cab/ha',
      aviso: potrero.hectareasAConfirmar,
    });
  }
  if (veo && stock.valorUsd > 0) {
    celdas.push({
      clave: 'valor',
      testId: 'valor-potrero',
      valor: (
        <>
          {aprox(stock.kilosEstimados, formatNumero(Math.round(stock.valorUsd)))}
          {!stock.valorCompleto && (
            <span className="text-amber-800" title="Hay categorías sin precio">
              *
            </span>
          )}
        </>
      ),
      etiqueta: 'USD de valor',
    });
  }
  if (potrero.llevaPasto) {
    const a = altura(potrero.pasto?.altura);
    celdas.push({
      clave: 'pasto',
      testId: 'pasto-potrero',
      valor: a ? (
        <span className="inline-flex items-center gap-1.5">
          <span className={`h-2.5 w-2.5 rounded-full ${a.punto}`} aria-hidden="true" />
          {a.nombre}
        </span>
      ) : (
        '—'
      ),
      etiqueta: a ? `pasto, ${hace(potrero.pasto.fecha, hoy())}` : 'pasto sin anotar',
    });
    if (potrero.descanso?.conGanado === false) {
      celdas.push({ clave: 'descanso', testId: 'descanso-potrero', valor: diasCortos(potrero.descanso), etiqueta: 'de descanso' });
    }
  }
  const lluvia = potrero.lluvia;
  if (lluvia) {
    const mes = lluvia.periodos.mes;
    celdas.push({
      clave: 'lluvia',
      testId: 'lluvia-mes',
      valor: mes.conDato ? textoMm(mes.mm) : '—',
      etiqueta: 'lluvia del mes',
      onTocar: () => setLluviaAbierta((a) => !a),
      abierta: lluviaAbierta,
    });
  }
  const enCelular = Math.min(3, celdas.length);
  const relleno = (enCelular - (celdas.length % enCelular)) % enCelular;
  return (
    <>
      <div
        className="mt-3 grid grid-cols-[repeat(var(--cel),minmax(0,1fr))] gap-px overflow-hidden rounded-lg border border-suelo-300 bg-suelo-300 md:grid-cols-[repeat(var(--compu),minmax(0,1fr))]"
        style={{ '--cel': enCelular, '--compu': celdas.length }}
        data-testid="numeros-hoy"
      >
        {celdas.map((c) => (
          <CeldaHoy key={c.clave} celda={c} />
        ))}
        {Array.from({ length: relleno }, (_, i) => (
          <div key={`relleno-${i}`} className="bg-superficie md:hidden" aria-hidden="true" />
        ))}
      </div>
      {lluvia && lluviaAbierta && <DetalleLluviaHoy lluvia={lluvia} estancia={potrero.campo.nombre} potreroId={potrero.id} puedeAnotar={puedeAnotar} />}
    </>
  );
}

function CeldaHoy({ celda: c }) {
  const contenido = (
    <>
      <span className="block truncate text-lg font-semibold leading-tight tabular-nums text-suelo-900">{c.valor}</span>
      <span className={`mt-0.5 flex items-center gap-1 text-xs leading-tight ${c.aviso ? 'text-amber-800' : 'text-suelo-500'}`}>
        {c.etiqueta}
        {c.onTocar && (
          <span aria-hidden="true" className={`text-[10px] transition-transform ${c.abierta ? 'rotate-180' : ''}`}>
            ▼
          </span>
        )}
      </span>
    </>
  );
  const clase = 'min-w-0 bg-superficie px-2.5 py-2 text-left';
  if (c.onTocar) {
    return (
      <button type="button" onClick={c.onTocar} aria-expanded={c.abierta} className={`${clase} hover:bg-campo-50 ${c.abierta ? 'bg-campo-50' : ''}`} data-testid={c.testId}>
        {contenido}
      </button>
    );
  }
  return (
    <div className={clase} data-testid={c.testId}>
      {contenido}
    </div>
  );
}

// Un lote de hoy (el nombre lleva a su ficha; el nombre se cambia allá, 01/12).
function LoteFila({ linea: l, esCorral, feedlot = null }) {
  return (
    <tr className="align-top">
      <td className="px-3 py-2">
        <Link to={`/pecuaria/lotes/${l.loteId}`} className="font-semibold text-campo-700 hover:underline" title="Ver el historial del lote">
          {l.lote}
        </Link>
        {/* La raza (04/12): solo se marca Wagyu, como la [W] de Potreros. */}
        {l.raza && l.raza !== 'GENERAL' && (
          <span className={`ml-1.5 rounded border px-1 text-[11px] font-semibold ${ESTILO_TONO.raza}`} data-testid="raza-lote">
            {nombreRaza(l.raza)}
          </span>
        )}
        {/* En el celular, la categoría va debajo (si el nombre no la dice ya). */}
        {!l.lote.includes(l.categoria) && <p className="text-xs text-suelo-600 md:hidden">{l.categoria}</p>}
        {/* Las etiquetas del grupo, al lado del número (lotes en grupos, 02/12):
            el estado en el proceso ("Preñada"), el aparte y de qué partidas son. */}
        {(l.estados?.length > 0 || l.partidasTexto || l.aparteTexto) && (
          <p className="text-xs text-suelo-600" data-testid="partidas-lote">
            {[...(l.estados ?? []).map((e) => e.nombre), l.aparteTexto, l.partidasTexto].filter(Boolean).join(' · ')}
          </p>
        )}
        {/* Al feedlot / Sacar a campo (07/12): con su motivo, a su pantalla. */}
        {feedlot && l.cabezas > 0 && (
          <Link
            to={rutaFeedlot(feedlot, l.loteId)}
            className="mt-1 inline-block rounded border border-campo-300 px-1.5 py-0.5 text-xs font-semibold text-campo-700 hover:bg-campo-50"
            data-testid="boton-feedlot"
          >
            {NOMBRE_FEEDLOT[feedlot]} →
          </Link>
        )}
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

// Lluvia (30/11; en tabla, 08/12): lo que llovió en el potrero (semana, mes,
// y ejercicio o año a elección), la comparación con la media de la estancia y
// el agua caída. Las cuentas vienen del servidor. El total anual se toca para
// cambiar entre ejercicio (julio a junio) y año; lo elegido queda en este
// teléfono. Cada lluvia anotada es una fila del historial.
const CLAVE_ANUAL = 'lluvia-anual';
const diaMes = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

function DetalleLluviaHoy({ lluvia, estancia, potreroId, puedeAnotar }) {
  const [anual, setAnual] = useState(() => (localStorage.getItem(CLAVE_ANUAL) === 'anio' ? 'anio' : 'ejercicio'));
  const { semana, mes, ejercicio, anio } = lluvia.periodos;
  const hayDato = lluvia.ultima || Object.values(lluvia.periodos).some((p) => p.conDato);
  const anotar = puedeAnotar && (
    <Link to={rutaLluvia({ potrero: potreroId })} className="text-sm font-medium text-campo-700 hover:underline">
      Anotar lluvia
    </Link>
  );
  if (!hayDato) {
    return (
      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-suelo-300 bg-superficie px-3 py-2 text-sm text-suelo-600" data-testid="lluvia-potrero">
        Todavía no se anotó lluvia en este potrero.
        {anotar}
      </div>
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
  const filas = [
    ['Esta semana', textoMm(semana.mm)],
    ['Este mes', `${textoMm(mes.mm)}${sinDatoMes ? ` ${sinDatoMes}` : ''}`],
    [
      <button key="anual" type="button" onClick={cambiar} className="inline-flex items-center gap-1 text-left text-campo-700 hover:underline" data-testid="lluvia-anual" title="Cambiar entre ejercicio (julio a junio) y año">
        {anual === 'anio' ? 'Año' : 'Ejercicio'} {periodoAnual.nombre} <span aria-hidden="true">⇄</span>
      </button>,
      textoMm(periodoAnual.mm),
    ],
    mes.conDato && ['Días con lluvia', String(mes.diasConLluvia)],
    comparacion && ['Contra la estancia', comparacion],
    mes.aguaM3 != null && ['Agua caída (mes)', `≈ ${formatNumero(mes.aguaM3)} m³`],
    lluvia.ultima && ['Última', `${hace(lluvia.ultima.fecha, hoy())} (${diaMes(lluvia.ultima.fecha)}), ${textoMm(lluvia.ultima.mm)}`],
  ].filter(Boolean);
  return (
    <div className="mt-1.5 overflow-hidden rounded-lg border border-suelo-300 bg-superficie" data-testid="lluvia-potrero">
      <table className="w-full text-sm">
        <tbody className="divide-y divide-suelo-200">
          {filas.map(([nombre, valor], i) => (
            <tr key={i}>
              <th scope="row" className="whitespace-nowrap px-3 py-1.5 text-left align-top font-normal text-suelo-600">
                {nombre}
              </th>
              <td className="px-3 py-1.5 text-right tabular-nums text-suelo-800">{valor}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {anotar && <div className="border-t border-suelo-200 px-3 py-1.5 text-right">{anotar}</div>}
    </div>
  );
}
