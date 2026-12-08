// La tabla de la ficha del potrero (pedido del jefe, 24/11; una sola tabla,
// 01/12; con la lluvia, el pasto y los usos de suelo, 08/12): una fila por
// cambio del stock, por evento (vacuna, tratamiento…, también los hechos en la
// Manga), por lluvia, por recorrida de pasto y por uso de suelo, la más nueva
// arriba. Las de stock llevan los números del potrero (cabezas, peso, kg/ha,
// cab/ha) después del cambio y, chico debajo, cuánto cambió; un evento, las
// cabezas tocadas entre paréntesis; lo demás, las celdas vacías. Filtros
// Todo / Movimientos / Eventos / Lluvia y pasto (en la URL, ?h=), "Excel" y,
// al tocar una fila, el detalle (con "Ver en Historial" o "Anular").
import { Fragment, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { UsoBadge, aprox, formatDiaMes, formatFecha, formatNumero } from './pecuaria';
import { celda } from './tabla';
import { altura, textoMomento } from './pasto';
import { textoMm } from './lluvia';
import { PastoMarca } from './PastoSelector';
import Icono from './Icono';
import { iconoEvento } from '../navegacion/eventos';
import { FILTROS, claveDe, filtrarFilas, filtroValido } from './filasPotrero';

export const FILAS_INICIALES = 15;
const SOLO_COMPU = 'hidden md:table-cell';
const titulo = 'sticky top-0 z-10 border-b border-r border-suelo-300 bg-suelo-100 px-1.5 py-1.5 font-medium last:border-r-0 md:px-2';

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
// La consulta "md" de la app (index.css): 768 px de ancho y más de 500 de alto.
const COMPU = '(min-width: 768px) and (min-height: 501px)';
// La fila desplegada ocupa justo las columnas que se ven: con table-fixed, un
// colSpan de más arma columnas fantasma en el celular (trampa del Historial).
const columnasVisibles = () => (typeof window !== 'undefined' && window.matchMedia?.(COMPU).matches ? 6 : 4);

// Al Historial general, ese día. Un evento (o la versión que dejó una pesada o
// un recuento) va a la pestaña Eventos; un evento de la Manga, filtrado por la
// Manga. La planilla, una corrección, la lluvia, el pasto o un uso no tienen
// nada que ver ahí: null.
export function rutaVerEnHistorial(potreroId, f) {
  if (f.clase && f.clase !== 'VERSION' && f.clase !== 'EVENTO') return null;
  const deEvento = esEvento(f) || Boolean(f.evento);
  if (!esEvento(f) && !f.movimiento && !f.evento) return null;
  const potrero = esEvento(f) ? (f.potrero?.id ?? potreroId) : potreroId;
  return `/pecuaria/historial?mpotrero=${potrero}&periodo=rango&desde=${f.fecha}&hasta=${f.fecha}${deEvento ? '&ver=eventos' : ''}`;
}

// filas: las de filasDelPotrero (filasPotrero.js). acciones: { puedeAnular,
// anularPasto, anularLluvia, anularCargaLluvia } (cada una recibe la lectura).
export default function HistorialPotrero({ filas, potreroId, hoy = new Date().toLocaleDateString('sv-SE'), acciones = {} }) {
  const [params, setParams] = useSearchParams();
  const [abierta, setAbierta] = useState(null);
  const [cuantas, setCuantas] = useState(FILAS_INICIALES);
  const filtro = filtroValido(params.get('h'));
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
  const lista = filtrarFilas(filas, filtro);
  const visibles = lista.slice(0, cuantas);

  return (
    <section className="mt-5" data-testid="historial-potrero">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-suelo-800">Historial</h2>
        <a
          href={`/api/pecuaria/potreros/${potreroId}/historial.xlsx?ver=${filtro || 'todo'}`}
          download
          data-testid="descargar-excel"
          className="inline-flex items-center gap-1 rounded-md border border-suelo-300 px-2.5 py-1 text-sm font-medium text-campo-700 hover:bg-campo-50"
        >
          <span aria-hidden="true">⬇</span> Excel
        </a>
      </div>
      {/* Qué mostrar: un control de 4 partes que ocupa el ancho. */}
      <div className="mb-2 grid grid-cols-4 overflow-hidden rounded-lg border border-suelo-300 text-sm" role="group" aria-label="Qué mostrar">
        {FILTROS.map(([valor, largo, corto]) => (
          <button
            key={largo}
            type="button"
            aria-pressed={filtro === valor}
            aria-label={largo}
            onClick={() => elegir(valor)}
            className={`border-r border-suelo-300 px-1 py-1.5 last:border-r-0 ${filtro === valor ? 'bg-boton font-semibold text-white' : 'bg-superficie text-suelo-700 hover:bg-suelo-100'}`}
          >
            <span className="md:hidden">{corto}</span>
            <span className="hidden md:inline">{largo}</span>
          </button>
        ))}
      </div>
      {!lista.length ? (
        <p className="rounded-lg border border-dashed border-suelo-300 p-4 text-center text-sm text-suelo-600">
          {filas.length ? 'No hay filas con este filtro.' : 'Todavía no hay movimientos ni eventos.'}
        </p>
      ) : (
        <div className="overflow-hidden rounded-lg border border-suelo-300 bg-superficie" data-testid="tabla-historial">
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
                const props = { par: i % 2 === 1, hoy, abierta: abierta === clave, onTocar: () => setAbierta(abierta === clave ? null : clave) };
                return (
                  <Fragment key={clave}>
                    <FilaDe f={f} {...props} />
                    {abierta === clave && <DetalleDe f={f} potreroId={potreroId} acciones={acciones} />}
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
    </section>
  );
}

function FilaDe({ f, ...props }) {
  if (f.clase === 'EVENTO') return <FilaEvento e={f} {...props} />;
  if (f.clase === 'LLUVIA') return <FilaLluvia l={f} {...props} />;
  if (f.clase === 'PASTO') return <FilaPasto l={f} {...props} />;
  if (f.clase === 'USO') return <FilaUso u={f} {...props} />;
  return <Fila v={f} {...props} />;
}

function DetalleDe({ f, potreroId, acciones }) {
  if (f.clase === 'EVENTO') return <DetalleEvento e={f} potreroId={potreroId} />;
  if (f.clase === 'LLUVIA') return <DetalleLluvia l={f} acciones={acciones} />;
  if (f.clase === 'PASTO') return <DetallePasto l={f} acciones={acciones} />;
  if (f.clase === 'USO') return <DetalleUso u={f} />;
  return <Detalle v={f} potreroId={potreroId} />;
}

function Fecha({ fecha, hoy }) {
  return (
    <span className="shrink-0 text-xs tabular-nums text-suelo-500">
      <span className="md:hidden">{formatDiaMes(fecha, hoy)}</span>
      <span className="hidden md:inline">{formatFecha(fecha)}</span>
    </span>
  );
}

const fondoDe = (abierta, par) => (abierta ? 'bg-campo-50' : par ? 'bg-suelo-50' : 'bg-superficie');

// La fila que se toca para desplegarla. Lo común a todas las clases.
function FilaTocable({ abierta, onTocar, apagada = false, children }) {
  return (
    <tr onClick={onTocar} aria-expanded={abierta} className={`cursor-pointer hover:[&>td]:bg-campo-50 ${apagada ? 'opacity-60' : ''}`} data-testid="fila-historial">
      {children}
    </tr>
  );
}

function Fila({ v, par, hoy, abierta, onTocar }) {
  const fondo = fondoDe(abierta, par);
  const c = v.carga ?? {};
  return (
    <FilaTocable abierta={abierta} onTocar={onTocar}>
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
            <span className={`block ${vacio ? 'text-suelo-400' : ''}`}>{vacio ? '—' : aprox(estimado, formatNumero(valor, dec))}</span>
            {cambio && (
              <span className={`block text-xs font-normal ${cambio.startsWith('+') ? 'text-campo-700' : 'text-tierra-600'}`} data-testid={`cambio-${clave}`}>
                {cambio}
              </span>
            )}
          </td>
        );
      })}
    </FilaTocable>
  );
}

// Las celdas de números de una fila que no es de stock: vacías (un evento pone
// las cabezas que tocó, entre paréntesis, en la primera).
function CeldasVacias({ fondo, cabezas = null }) {
  return COLUMNAS.map(([clave], i) => (
    <td key={clave} className={`${celda} ${fondo} ${soloCompu(clave)} align-middle whitespace-nowrap text-right tabular-nums text-suelo-500`}>
      {i === 0 && cabezas != null ? `(${formatNumero(cabezas)})` : ''}
    </td>
  ));
}

// Una fila que no es de stock: fecha, ícono, título (y lo que va al lado) y, debajo, el detalle.
function FilaSimple({ f, par, hoy, abierta, onTocar, icono, colorIcono, nombre, colorNombre = 'text-suelo-800', alLado = null, detalle, marca = null, cabezas = null, tachada = false }) {
  const fondo = fondoDe(abierta, par);
  return (
    <FilaTocable abierta={abierta} onTocar={onTocar} apagada={tachada}>
      <td className={`${celda} ${fondo} align-middle`}>
        <div className="flex min-w-0 flex-wrap items-center gap-x-1.5">
          <Fecha fecha={f.fecha} hoy={hoy} />
          <Icono nombre={icono} className={`h-4 w-4 shrink-0 ${colorIcono}`} />
          <span className={`break-words font-semibold ${colorNombre} ${tachada ? 'line-through' : ''}`} data-testid="titulo-historial">
            {nombre}
          </span>
          {alLado}
          {tachada && <span className="shrink-0 rounded bg-red-500/15 px-1.5 text-xs text-red-700">anulado</span>}
        </div>
        {(detalle || marca) && (
          <p className="truncate text-xs text-suelo-600 md:whitespace-normal" title={detalle || undefined}>
            {marca}
            {detalle}
          </p>
        )}
      </td>
      <td className={`${celda} ${fondo} ${SOLO_COMPU} align-middle text-xs text-suelo-600`}>{f.usuario ?? '—'}</td>
      <CeldasVacias fondo={fondo} cabezas={cabezas} />
    </FilaTocable>
  );
}

// Un evento: no cambia los números del potrero; las cabezas que tocó, entre
// paréntesis. Anulado: tachado.
function FilaEvento({ e, ...props }) {
  const detalle = [e.categoria, e.lote?.nombre && `lote ${e.lote.nombre}`, e.texto].filter(Boolean).join(' · ');
  const marca = e.enLaManga ? (
    <span className="mr-1 rounded bg-trigo-100 px-1 font-medium text-trigo-600" data-testid="evento-en-la-manga">
      en la Manga{e.operacionId ? ` · Operación #${e.operacionId}` : ''}
    </span>
  ) : null;
  return (
    <FilaSimple
      f={e}
      {...props}
      icono={iconoEvento(e.tipo?.clave)}
      colorIcono="text-sky-700"
      nombre={e.tipo?.nombre ?? 'Evento'}
      colorNombre="text-sky-800"
      detalle={detalle}
      marca={marca}
      cabezas={e.cabezas}
      tachada={e.anulado}
    />
  );
}

function FilaLluvia({ l, ...props }) {
  return (
    <FilaSimple
      f={l}
      {...props}
      icono="lluvia"
      colorIcono="text-sky-700"
      nombre="Lluvia"
      alLado={<span className="font-semibold tabular-nums text-sky-800" data-testid="mm-lluvia">{textoMm(l.mm)}</span>}
      detalle={l.nota || null}
      tachada={l.anulada}
    />
  );
}

function FilaPasto({ l, ...props }) {
  return (
    <FilaSimple
      f={l}
      {...props}
      icono="pasto"
      colorIcono="text-campo-600"
      nombre="Pasto"
      alLado={<PastoMarca valor={l.altura} />}
      detalle={l.nota || null}
      tachada={l.anulada}
    />
  );
}

function FilaUso({ u, ...props }) {
  return (
    <FilaSimple
      f={u}
      {...props}
      icono="parcelas"
      colorIcono="text-trigo-600"
      nombre="Uso de suelo"
      alLado={<UsoBadge uso={u.uso} chico />}
      detalle={u.hasta ? `hasta el ${formatFecha(u.hasta)}` : 'el de hoy'}
    />
  );
}

// El renglón desplegado, de todo el ancho que se ve.
function FilaDetalle({ children }) {
  return (
    <tr data-testid="detalle-historial">
      <td colSpan={columnasVisibles()} className="border-b border-suelo-200 bg-campo-50 px-3 py-2 text-sm">
        {children}
      </td>
    </tr>
  );
}

function Pie({ fecha, usuario }) {
  return (
    <p className="mt-1 text-xs text-suelo-500">
      {formatFecha(fecha)}
      {usuario ? ` · ${usuario}` : ''}
    </p>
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

const botonAnular = 'rounded-md border border-suelo-300 px-2.5 py-1 text-sm text-suelo-700 hover:border-red-400 hover:text-red-700';

// La fila desplegada: el texto completo, los lotes de ese momento (con enlace
// a su ficha), la nota y quién.
function Detalle({ v, potreroId }) {
  return (
    <FilaDetalle>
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
      <p className="mt-1 text-suelo-700" data-testid="lotes-de-la-fila">
        {v.lineas?.length
          ? v.lineas.map((l, i) => (
              <Fragment key={`${l.loteId ?? l.lote}-${i}`}>
                {i > 0 && ' · '}
                {l.loteId ? (
                  <Link to={`/pecuaria/lotes/${l.loteId}`} className="font-medium text-campo-700 hover:underline" onClick={(e) => e.stopPropagation()}>
                    {l.lote}
                  </Link>
                ) : (
                  l.lote
                )}
                : {formatNumero(l.cabezas)} {l.categoria}
              </Fragment>
            ))
          : 'Quedó vacío'}
      </p>
      {v.pasto && (
        // El pasto anotado con el movimiento (26/11).
        <p className="mt-1 text-suelo-700" data-testid="pasto-historial">
          Pasto{' '}
          {[v.pasto.salida && `al salir: ${altura(v.pasto.salida)?.nombre}`, v.pasto.entrada && `al entrar: ${altura(v.pasto.entrada)?.nombre}`].filter(Boolean).join(' · ')}
        </p>
      )}
      {v.nota && <p className="mt-1 text-suelo-600">Nota: {v.nota}</p>}
      <Pie fecha={v.fecha} usuario={v.usuario} />
      <VerEnHistorial potreroId={potreroId} fila={v} />
    </FilaDetalle>
  );
}

// Un evento desplegado: qué se hizo, a quién, la nota, quién y, si es de la Manga, su operación.
function DetalleEvento({ e, potreroId }) {
  return (
    <FilaDetalle>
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
      <Pie fecha={e.fecha} usuario={e.usuario} />
      <VerEnHistorial potreroId={potreroId} fila={e} />
    </FilaDetalle>
  );
}

// Una lluvia: anular solo esta lectura o la carga entera (toda la estancia).
function DetalleLluvia({ l, acciones }) {
  const puede = acciones.puedeAnular && !l.anulada;
  return (
    <FilaDetalle>
      <p className="text-suelo-800">
        Llovieron <strong>{textoMm(l.mm)}</strong> en este potrero.
      </p>
      {l.anulada && <p className="mt-1 text-red-700">Anulada</p>}
      {l.nota && <p className="mt-1 text-suelo-600">Nota: {l.nota}</p>}
      <Pie fecha={l.fecha} usuario={l.usuario} />
      {puede && (
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" onClick={() => acciones.anularLluvia?.(l)} className={botonAnular}>
            Anular
          </button>
          <button type="button" onClick={() => acciones.anularCargaLluvia?.(l)} className={botonAnular}>
            Anular en toda la estancia
          </button>
        </div>
      )}
    </FilaDetalle>
  );
}

// Una recorrida de pasto. Las de un movimiento no son fila: se anulan revirtiéndolo.
function DetallePasto({ l, acciones }) {
  const a = altura(l.altura);
  return (
    <FilaDetalle>
      <p className="text-suelo-800">
        Pasto {a?.nombre.toLowerCase()} ({a?.ayuda}), anotado {textoMomento(l.momento) || 'en una recorrida'}.
      </p>
      {l.anulada && <p className="mt-1 text-red-700">Anulada</p>}
      {l.nota && <p className="mt-1 text-suelo-600">Nota: {l.nota}</p>}
      <Pie fecha={l.fecha} usuario={l.usuario} />
      {acciones.puedeAnular && !l.anulada && (
        <div className="mt-2">
          <button type="button" onClick={() => acciones.anularPasto?.(l)} className={botonAnular}>
            Anular
          </button>
        </div>
      )}
    </FilaDetalle>
  );
}

function DetalleUso({ u }) {
  return (
    <FilaDetalle>
      <p className="text-suelo-800">
        {u.uso?.nombre ?? 'Sin uso'} desde el {formatFecha(u.desde)}
        {u.hasta ? ` hasta el ${formatFecha(u.hasta)}` : ' (es el de hoy)'}.
      </p>
      <p className="mt-1 text-xs text-suelo-500">Se cambia desde el menú ⋯ → Cambiar uso de suelo.</p>
      {u.usuario && <p className="mt-1 text-xs text-suelo-500">{u.usuario}</p>}
    </FilaDetalle>
  );
}
