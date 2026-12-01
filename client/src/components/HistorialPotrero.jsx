// La tabla de la ficha del potrero (pedido del jefe, 24/11; una sola tabla,
// 01/12): una fila por cambio del stock y una por evento (vacuna, tratamiento…,
// también los hechos en la Manga), la más nueva arriba. Las de stock llevan
// los números del potrero (cabezas, peso, kg/ha, cab/ha) después del cambio
// y, chico debajo, cuánto cambió; las de un evento, las cabezas tocadas entre
// paréntesis y "—". Filtros Todo / Movimientos / Eventos (en la URL, ?h=),
// "Descargar Excel" y, al desplegar una fila, "Ver en Historial".
import { Fragment, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { aprox, formatDiaMes, formatFecha, formatNumero } from './pecuaria';
import { celda } from './tabla';
import { altura } from './pasto';
import Icono from './Icono';
import { ICONO_EVENTO } from '../navegacion/eventos';

export const FILAS_INICIALES = 15;
const SOLO_COMPU = 'hidden md:table-cell';
const titulo = 'sticky top-0 z-10 border-b border-r border-suelo-300 bg-suelo-100 px-1.5 py-1.5 font-medium last:border-r-0 md:px-2';
const FILTROS = [
  ['', 'Todo'],
  ['movimientos', 'Movimientos'],
  ['eventos', 'Eventos'],
];

// "+5", "−100", "+0,06". Sin cambio (o sin dato), null: no se muestra nada.
export function textoCambio(n, decimales = 0) {
  if (n == null) return null;
  const redondeado = Number(n.toFixed(decimales));
  if (redondeado === 0) return null;
  return `${redondeado > 0 ? '+' : '−'}${formatNumero(Math.abs(redondeado), decimales)}`;
}

// El título ("Entraron 5", "Salieron 5") lleva el mismo color que el cambio de
// cabezas: verde si entraron, tierra si salieron. Sin cambio de cabezas (una
// pesada, un cambio de categoría, la planilla), sin color.
export function colorTitulo(v) {
  const n = v.cambio?.cabezas;
  if (!n) return '';
  return n > 0 ? 'text-campo-700' : 'text-tierra-600';
}

// Las columnas de números: [clave, título, título corto, decimales]. kg/ha,
// solo en la compu (en el celular no entra sin cortarse).
export const COLUMNAS = [
  ['cabezas', 'Cabezas', 'Cab.', 0],
  ['pesoPromedio', 'Peso prom.', 'Peso', 0],
  ['kgPvHa', 'kg/ha', 'kg/ha', 0],
  ['cabHa', 'cab/ha', 'cab/ha', 2],
];
const soloCompu = (clave) => (clave === 'kgPvHa' ? SOLO_COMPU : '');
const ancho = (clave) => (clave === 'cabezas' ? 'w-14' : clave === 'cabHa' ? 'w-[3.25rem]' : 'w-11');

const esEvento = (f) => f.clase === 'EVENTO';
// El ícono del tipo: los de la hoja de eventos y, si no, vacuna o el genérico.
const iconoDe = (clave) => ICONO_EVENTO[clave] ?? (clave?.startsWith('VACUNA') ? 'vacuna' : 'eventos');
// La consulta "md" de la app (index.css): 768 px de ancho y más de 500 de alto.
const COMPU = '(min-width: 768px) and (min-height: 501px)';
// La fila desplegada ocupa justo las columnas que se ven: con table-fixed, un
// colSpan de más arma columnas fantasma en el celular (trampa del Historial).
const columnasVisibles = () => (typeof window !== 'undefined' && window.matchMedia?.(COMPU).matches ? 6 : 4);
const claveDe = (f) => `${f.clase}-${f.id}`;

// Al Historial general, ese día. Un evento (o la versión que dejó una pesada o
// un recuento) va a la pestaña Eventos; un evento de la Manga, filtrado por la
// Manga. La planilla o una corrección no tienen nada que ver ahí: null.
export function rutaVerEnHistorial(potreroId, f) {
  const deEvento = esEvento(f) || Boolean(f.evento);
  if (!esEvento(f) && !f.movimiento && !f.evento) return null;
  const potrero = esEvento(f) ? (f.potrero?.id ?? potreroId) : potreroId;
  return `/pecuaria/historial?mpotrero=${potrero}&periodo=rango&desde=${f.fecha}&hasta=${f.fecha}${deEvento ? '&ver=eventos' : ''}`;
}

export default function HistorialPotrero({ filas, potreroId, hoy = new Date().toLocaleDateString('sv-SE') }) {
  const [params, setParams] = useSearchParams();
  const [abierta, setAbierta] = useState(null);
  const [cuantas, setCuantas] = useState(FILAS_INICIALES);
  const filtro = params.get('h') === 'movimientos' || params.get('h') === 'eventos' ? params.get('h') : '';
  const elegir = (h) =>
    setParams(
      (actual) => {
        const nuevo = new URLSearchParams(actual);
        if (h) nuevo.set('h', h);
        else nuevo.delete('h');
        return nuevo;
      },
      { replace: true },
    );
  const lista = filas.filter((f) => (filtro === 'eventos' ? esEvento(f) : filtro === 'movimientos' ? !esEvento(f) : true));
  const visibles = lista.slice(0, cuantas);

  return (
    <>
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1" role="group" aria-label="Qué mostrar">
          {FILTROS.map(([valor, texto]) => (
            <button
              key={texto}
              type="button"
              aria-pressed={filtro === valor}
              onClick={() => elegir(valor)}
              className={`rounded-full px-3 py-1 text-sm ${filtro === valor ? 'bg-boton text-white' : 'bg-suelo-200/70 text-suelo-700 hover:bg-suelo-300/60'}`}
            >
              {texto}
            </button>
          ))}
        </div>
        <a
          href={`/api/pecuaria/potreros/${potreroId}/historial.xlsx?ver=${filtro || 'todo'}`}
          download
          data-testid="descargar-excel"
          className="rounded-md border border-suelo-300 px-3 py-1 text-sm font-medium text-campo-700 hover:bg-campo-50"
        >
          ⬇ Excel
        </a>
      </div>
      {!lista.length ? (
        <p className="rounded-lg border border-dashed border-suelo-300 p-4 text-center text-sm text-suelo-600">
          {filas.length ? 'No hay filas con este filtro.' : 'Todavía no hay movimientos ni eventos.'}
        </p>
      ) : (
        // En el celular, lugar a la derecha para la pestañita IA (no tapa cab/ha).
        <div className="mr-7 overflow-hidden rounded-lg border border-suelo-300 bg-superficie md:mr-0" data-testid="tabla-historial">
          <table className="w-full table-fixed border-separate border-spacing-0 text-left text-[15px] md:table-auto">
            <thead className="text-xs text-suelo-600">
              <tr>
                <th scope="col" className={titulo}>
                  Qué pasó
                </th>
                <th scope="col" className={`${titulo} ${SOLO_COMPU}`}>
                  Quién
                </th>
                {COLUMNAS.map(([clave, largo, corto]) => (
                  <th key={clave} scope="col" className={`${titulo} ${soloCompu(clave)} text-right ${ancho(clave)} md:w-auto`}>
                    <span className="hidden md:inline">{largo}</span>
                    <span className="md:hidden">{corto}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visibles.map((f, i) => {
                const clave = claveDe(f);
                const tocar = () => setAbierta(abierta === clave ? null : clave);
                return (
                  <Fragment key={clave}>
                    {esEvento(f) ? (
                      <FilaEvento e={f} par={i % 2 === 1} hoy={hoy} abierta={abierta === clave} onTocar={tocar} />
                    ) : (
                      <Fila v={f} par={i % 2 === 1} hoy={hoy} abierta={abierta === clave} onTocar={tocar} />
                    )}
                    {abierta === clave && (esEvento(f) ? <DetalleEvento e={f} potreroId={potreroId} /> : <Detalle v={f} potreroId={potreroId} />)}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {lista.length > cuantas && (
        <button type="button" onClick={() => setCuantas((n) => n + FILAS_INICIALES)} className="mt-2 w-full rounded-md py-2 text-sm text-campo-700 hover:bg-suelo-100">
          Ver más ({formatNumero(lista.length - cuantas)} más)
        </button>
      )}
    </>
  );
}

function Fecha({ fecha, hoy }) {
  return (
    <span className="shrink-0 text-xs tabular-nums text-suelo-500">
      <span className="md:hidden">{formatDiaMes(fecha, hoy)}</span>
      <span className="hidden md:inline">{formatFecha(fecha)}</span>
    </span>
  );
}

function Fila({ v, par, hoy, abierta, onTocar }) {
  const fondo = abierta ? 'bg-campo-50' : par ? 'bg-suelo-50' : 'bg-superficie';
  const c = v.carga ?? {};
  return (
    <tr onClick={onTocar} aria-expanded={abierta} className="cursor-pointer hover:[&>td]:bg-campo-50" data-testid="fila-historial">
      <td className={`${celda} ${fondo} align-middle`}>
        <div className="flex min-w-0 items-baseline gap-1.5">
          <Fecha fecha={v.fecha} hoy={hoy} />
          <span className={`truncate font-semibold ${colorTitulo(v)}`} data-testid="titulo-historial">
            {v.titulo}
          </span>
        </div>
        {v.detalle && (
          <p className="truncate text-xs text-suelo-600 md:whitespace-normal" title={v.detalle}>
            {v.detalle}
          </p>
        )}
      </td>
      <td className={`${celda} ${fondo} ${SOLO_COMPU} align-middle text-xs text-suelo-600`}>{v.usuario ?? '—'}</td>
      {COLUMNAS.map(([clave, , , dec]) => {
        const valor = c[clave];
        const vacio = valor == null || (clave !== 'cabezas' && clave !== 'cabHa' && !c.cabezas);
        const cambio = textoCambio(v.cambio?.[clave], dec);
        const estimado = c.kilosEstimados && (clave === 'pesoPromedio' || clave === 'kgPvHa');
        return (
          <td key={clave} className={`${celda} ${fondo} ${soloCompu(clave)} align-middle whitespace-nowrap text-right tabular-nums ${clave === 'cabezas' ? 'font-semibold' : ''}`}>
            <span className="block">{vacio ? '—' : aprox(estimado, formatNumero(valor, dec))}</span>
            {cambio && (
              <span className={`block text-xs font-normal ${cambio.startsWith('+') ? 'text-campo-700' : 'text-tierra-600'}`} data-testid={`cambio-${clave}`}>
                {cambio}
              </span>
            )}
          </td>
        );
      })}
    </tr>
  );
}

// Un evento: no cambia los números del potrero ("—"); las cabezas que tocó,
// entre paréntesis. Anulado: tachado.
function FilaEvento({ e, par, hoy, abierta, onTocar }) {
  const fondo = abierta ? 'bg-campo-50' : par ? 'bg-suelo-50' : 'bg-superficie';
  const detalle = [e.categoria, e.lote?.nombre && `lote ${e.lote.nombre}`, e.texto].filter(Boolean).join(' · ');
  return (
    <tr onClick={onTocar} aria-expanded={abierta} className={`cursor-pointer hover:[&>td]:bg-campo-50 ${e.anulado ? 'opacity-60' : ''}`} data-testid="fila-historial">
      <td className={`${celda} ${fondo} align-middle`}>
        <div className="flex min-w-0 flex-wrap items-center gap-x-1.5">
          <Fecha fecha={e.fecha} hoy={hoy} />
          <Icono nombre={iconoDe(e.tipo?.clave)} className="h-4 w-4 shrink-0 text-sky-700" />
          <span className={`break-words font-semibold text-sky-800 ${e.anulado ? 'line-through' : ''}`} data-testid="titulo-historial">
            {e.tipo?.nombre ?? 'Evento'}
          </span>
          {e.anulado && <span className="shrink-0 rounded bg-red-500/15 px-1.5 text-xs text-red-700">anulado</span>}
        </div>
        {(detalle || e.enLaManga) && (
          <p className="truncate text-xs text-suelo-600 md:whitespace-normal" title={detalle}>
            {e.enLaManga && (
              <span className="mr-1 rounded bg-trigo-100 px-1 font-medium text-trigo-600" data-testid="evento-en-la-manga">
                en la Manga{e.operacionId ? ` · Operación #${e.operacionId}` : ''}
              </span>
            )}
            {detalle}
          </p>
        )}
      </td>
      <td className={`${celda} ${fondo} ${SOLO_COMPU} align-middle text-xs text-suelo-600`}>{e.usuario ?? '—'}</td>
      <td className={`${celda} ${fondo} align-middle whitespace-nowrap text-right tabular-nums text-suelo-500`}>({formatNumero(e.cabezas)})</td>
      {COLUMNAS.slice(1).map(([clave]) => (
        <td key={clave} className={`${celda} ${fondo} ${soloCompu(clave)} align-middle text-right text-suelo-400`}>
          —
        </td>
      ))}
    </tr>
  );
}

function VerEnHistorial({ potreroId, fila }) {
  const ruta = rutaVerEnHistorial(potreroId, fila);
  if (!ruta) return null;
  return (
    <p className="mt-2">
      <Link to={ruta} className="text-sm font-medium text-campo-700 hover:underline">
        Ver en Historial
      </Link>
    </p>
  );
}

// La fila desplegada: el texto completo, los lotes de ese momento, la nota y quién.
function Detalle({ v, potreroId }) {
  return (
    <tr data-testid="detalle-historial">
      <td colSpan={columnasVisibles()} className="border-b border-suelo-200 bg-campo-50 px-3 py-2 text-sm">
        {(v.movimiento || v.evento) && <p className="text-suelo-800">{v.movimiento ?? v.evento}</p>}
        {v.enLaManga?.length > 0 && (
          // Lo que se les hizo en la Manga al ir o al volver (Diego, 01/12).
          <p className="mt-1 text-suelo-800" data-testid="en-la-manga-historial">
            <span className="font-medium">En la Manga:</span> {v.enLaManga.join(', ')}
          </p>
        )}
        {v.importacion && (
          <p className="text-suelo-700">
            Planilla {v.importacion.archivo} ({v.importacion.hoja})
          </p>
        )}
        <p className="mt-1 text-suelo-700">
          {v.lineas.length ? v.lineas.map((l) => `${l.lote}: ${formatNumero(l.cabezas)} ${l.categoria}`).join(' · ') : 'Quedó vacío'}
        </p>
        {v.pasto && (
          // El pasto anotado con el movimiento (26/11).
          <p className="mt-1 text-suelo-700" data-testid="pasto-historial">
            Pasto{' '}
            {[v.pasto.salida && `al salir: ${altura(v.pasto.salida)?.nombre}`, v.pasto.entrada && `al entrar: ${altura(v.pasto.entrada)?.nombre}`].filter(Boolean).join(' · ')}
          </p>
        )}
        {v.nota && <p className="mt-1 text-suelo-600">Nota: {v.nota}</p>}
        <p className="mt-1 text-xs text-suelo-500">
          {formatFecha(v.fecha)}
          {v.usuario ? ` · ${v.usuario}` : ''}
        </p>
        <VerEnHistorial potreroId={potreroId} fila={v} />
      </td>
    </tr>
  );
}

// Un evento desplegado: qué se hizo, a quién, la nota, quién y, si es de la Manga, su operación.
function DetalleEvento({ e, potreroId }) {
  return (
    <tr data-testid="detalle-historial">
      <td colSpan={columnasVisibles()} className="border-b border-suelo-200 bg-campo-50 px-3 py-2 text-sm">
        <p className="text-suelo-800">
          {e.tipo?.nombre ?? 'Evento'}: {formatNumero(e.cabezas)} {e.categoria ?? 'cab'}
          {e.lote && (
            <>
              {' · lote '}
              <Link to={`/pecuaria/lotes/${e.lote.id}`} className="text-campo-700 hover:underline">
                {e.lote.nombre}
              </Link>
            </>
          )}
          {e.texto ? ` · ${e.texto}` : ''}
        </p>
        {e.enLaManga && e.operacionId && (
          <p className="mt-1">
            En la Manga ·{' '}
            <Link to={`/pecuaria/operaciones/${e.operacionId}`} className="text-campo-700 hover:underline">
              Operación #{e.operacionId}
            </Link>
          </p>
        )}
        {e.anulado && <p className="mt-1 text-red-700">Anulado{e.anuladoPor ? ` por ${e.anuladoPor}` : ''}</p>}
        {e.nota && <p className="mt-1 text-suelo-600">Nota: {e.nota}</p>}
        <p className="mt-1 text-xs text-suelo-500">
          {formatFecha(e.fecha)}
          {e.usuario ? ` · ${e.usuario}` : ''}
        </p>
        <VerEnHistorial potreroId={potreroId} fila={e} />
      </td>
    </tr>
  );
}
