import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { getMovimientos, getMovimientosTodas, getTiposMovimiento } from '../api/pecuaria';
import { useRaza } from '../context/RazaContext';
import { nombreFiltro } from './razas';
import { getErrorMessages } from '../api/axios';
import { ErrorList } from './ui';
import { formatNumero, nombreConSigla } from './pecuaria';
import { armarFilas, fechaHistorial, operacionDeFila, opcionesTipo, rutaDetalle, soloDeEventos } from './historial';
import { Paginador, TituloOrdenable, celda, paginar } from './tabla';
import PanelFiltros from './PanelFiltros';
import { EsqueletoTabla } from './Esqueleto';

export { armarFilas, operacionDeFila };

const ordenNatural = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });
const iso = (d) => d.toLocaleDateString('sv-SE');
const hace = (dias) => {
  const d = new Date();
  d.setDate(d.getDate() - dias);
  return iso(d);
};
const inicioDeMes = () => {
  const d = new Date();
  return iso(new Date(d.getFullYear(), d.getMonth(), 1));
};

const PERIODOS = [
  ['', 'Todo'],
  ['hoy', 'Hoy'],
  ['7', 'Últimos 7 días'],
  ['mes', 'Este mes'],
  ['rango', 'Entre fechas'],
];

// Las columnas (fase 3 del diseño, 02/12; lista aprobada por Diego): las
// mismas en el celular y en la compu, que suma columnas al costado.
//   Fecha | Movimiento (debajo, la categoría; en un proceso, el proceso) |
//   Dónde (el recorrido, hasta dos renglones, sin cortar) | Cab. |
//   Peso (desde la tablet) | Estancia (solo con "Todas") | Lotes | Quién.
// Cuando falta lugar se sacan, en orden: Quién, Lotes, Estancia y Peso. Se
// mide la caja de la tabla (con los filtros abiertos, la tabla es más angosta).
const COLUMNAS = [
  ['fecha', 'Fecha', 'ambos'],
  ['tipo', 'Movimiento', 'ambos'],
  ['donde', 'Dónde', 'ambos'],
  ['cabezas', 'Cab.', 'ambos'],
  ['peso', 'Peso', 'tablet'],
  ['estancia', 'Estancia', 'estancia'],
  ['lotes', 'Lotes', 'lotes'],
  ['usuario', 'Quién', 'quien'],
];
const VISTA = {
  ambos: '',
  tablet: 'hidden md:table-cell',
  estancia: 'hidden @min-[56rem]:table-cell',
  lotes: 'hidden @min-[62rem]:table-cell',
  quien: 'hidden @min-[70rem]:table-cell',
};
// Con la columna Estancia a la vista, la sigla sale de Dónde.
const SIGLA_EN_DONDE = '@min-[56rem]:hidden';
// Ancho fijo para las columnas cortas; Movimiento y Dónde se reparten el resto
// (en el celular, Movimiento un poco menos: su nombre puede bajar de renglón).
const ANCHO = {
  fecha: 'w-[3.75rem] md:w-20',
  tipo: 'w-[36%] md:w-auto',
  cabezas: 'w-[3.25rem] md:w-[4.5rem]',
  peso: 'md:w-20',
  estancia: '@min-[56rem]:w-24',
  lotes: '@min-[62rem]:w-36',
  usuario: '@min-[70rem]:w-36',
};
// Todas las filas del mismo alto. En la compu, dos renglones (el nombre y,
// debajo, la categoría o el proceso; Dónde puede ocupar los dos). En el
// celular, tres: el nombre puede ocupar dos (nunca "Cambio de p…").
const ALTO_FILA = 'h-[4.25rem] md:h-[3.25rem]';
const celdaFila = `${celda.replace('align-top', 'align-middle')} overflow-hidden`;
// La columna Estancia, solo con "Todas las estancias".
const columnasDe = (todas, deEventos) =>
  COLUMNAS.filter(([c]) => c !== 'estancia' || todas).map(([c, t, v]) => [c, c === 'tipo' && deEventos ? 'Evento' : t, v]);

// Mientras carga: la misma tabla (columnas, anchos y alto de fila), vacía.
export function EsqueletoHistorial({ todas = false }) {
  const columnas = columnasDe(todas, false).map(([clave, , vista]) => ({
    clave,
    clase: `${VISTA[vista]} ${ANCHO[clave] ?? ''}`,
    derecha: clave === 'cabezas' || clave === 'peso',
    dosLineas: clave === 'tipo' || clave === 'donde',
  }));
  return (
    <div className="@container">
      <EsqueletoTabla columnas={columnas} claseFila={ALTO_FILA} testId="esqueleto-historial" />
    </div>
  );
}
// Los tipos del filtro de cada pestaña: en Movimientos, los que mueven, entran
// o salen, más el recuento (que puede cambiar las cabezas); en Eventos, los
// que se anotan.
export const tiposDe = (tipos, ver) =>
  tipos.filter((t) => (ver === 'eventos' ? t.efecto === 'REGISTRO' : t.efecto !== 'REGISTRO' || t.clave === 'RECUENTO'));

// El recorrido dibujado: el potrero en negrita, la flecha en gris, la Manga en
// su color. Nunca se corta con "…": baja de renglón (hasta dos; en el
// celular, donde la fila tiene tres renglones, hasta tres).
//   siglaColumna: está la columna Estancia (con "Todas"): con la tabla ancha
//   la sigla no se repite acá.
export function Recorrido({ partes, siglaColumna = false }) {
  if (!partes?.length) return <span className="text-suelo-400">—</span>;
  return (
    <span className="line-clamp-3 break-words text-[13px] leading-[1.125rem] md:line-clamp-2 md:text-sm md:leading-5" data-testid="recorrido">
      {partes.map((p, i) =>
        p.tipo === 'flecha' ? (
          <span key={i} className="text-suelo-500">
            {p.antes ? '→ ' : p.despues ? ' →' : ' → '}
          </span>
        ) : p.tipo === 'coma' ? (
          <span key={i} className="text-suelo-400">
            {', '}
          </span>
        ) : (
          <span key={i} className="whitespace-nowrap">
            {p.sigla && <span className={`mr-1 text-xs font-normal text-suelo-500 ${siglaColumna ? SIGLA_EN_DONDE : ''}`}>{p.sigla}</span>}
            <span className={p.lugar.manga ? 'font-semibold text-trigo-600' : p.lugar.varios ? 'font-medium' : 'font-semibold'}>
              {p.lugar.manga ? 'Manga' : p.lugar.nombre}
            </span>
          </span>
        ),
      )}
    </span>
  );
}

// Ordena por una columna; a igualdad, como vinieron (del más nuevo al más viejo).
export function ordenarFilas(filas, { col, dir }) {
  const signo = dir === 'asc' ? 1 : -1;
  return [...filas].sort((a, b) => {
    const x = a[col];
    const y = b[col];
    let c;
    if (x == null && y == null) c = 0;
    else if (x == null) c = 1;
    else if (y == null) c = -1;
    else if (typeof x === 'number' && typeof y === 'number') c = (x - y) * signo;
    else c = ordenNatural.compare(String(x), String(y)) * signo;
    return c || a.i - b.i;
  });
}

function Selector({ etiqueta, valor, onChange, children }) {
  return (
    <label className="block min-w-0 text-xs text-suelo-500">
      {etiqueta}
      <select
        value={valor}
        onChange={(e) => onChange(e.target.value)}
        className="mt-1 block w-full min-w-0 rounded-md border border-suelo-300 bg-superficie px-2 py-2 text-sm text-suelo-800"
      >
        {children}
      </select>
    </label>
  );
}

// Una pestaña de Historial como una tabla tipo Excel (pedido de Diego, 18/11).
// ver = 'movimientos': una fila por movimiento suelto o por operación (y los
// eventos que cambiaron las cabezas). ver = 'eventos': una fila por carga de
// eventos o por operación. Se ordena tocando el título de la columna; abajo,
// los totales de lo filtrado. Tocar una fila abre su página de detalle (fase 4
// del diseño, 02/12): ahí se revierte, se anula o se corrige. Al volver, la
// lista queda como estaba: mismos filtros (en la URL), mismo orden, misma
// página y mismo lugar del scroll (VISTA_GUARDADA, en sessionStorage).
export default function MovimientosLista({ campoId, potreros, todas = false, grupo = 'estancias', ver = 'movimientos' }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  // Lo que se guardó al abrir un detalle, si es de esta misma lista.
  const [guardada] = useState(() => leerVista(location.search, ver));
  // La raza es el filtro de toda la app (botón T / G / R de arriba, 04/12).
  const { raza } = useRaza();
  const f = {
    periodo: params.get('periodo') ?? '',
    desde: params.get('desde') ?? '',
    hasta: params.get('hasta') ?? '',
    potreroId: params.get('mpotrero') ?? '',
    categoriaId: params.get('mcategoria') ?? '',
    tipoId: params.get('mtipo') ?? '',
    // Raza (04/12): los movimientos y eventos de las categorías de esa raza.
    raza: raza ?? '',
    // "Lo mío" (11/12): lo que cargó el usuario (el selector está arriba, en Historial).
    mio: params.get('mio') === '1',
  };
  const deEventos = ver === 'eventos';
  const poner = (cambios) =>
    setParams(
      (actual) => {
        const nuevo = new URLSearchParams(actual);
        for (const [k, v] of Object.entries(cambios)) v ? nuevo.set(k, v) : nuevo.delete(k);
        return nuevo;
      },
      { replace: true },
    );

  const [datos, setDatos] = useState(null);
  const [tipos, setTipos] = useState([]);
  const [errors, setErrors] = useState([]);
  const [orden, setOrden] = useState(() => guardada?.orden ?? { col: 'fecha', dir: 'desc' });
  const [pagina, setPagina] = useState(() => guardada?.pagina ?? 1);
  const caja = useRef(null);
  const scrollPendiente = useRef(guardada?.scroll ?? null);

  const filtrosApi = useMemo(() => {
    const desde =
      f.periodo === 'rango' ? f.desde : f.periodo === 'hoy' ? iso(new Date()) : f.periodo === 'mes' ? inicioDeMes() : f.periodo ? hace(Number(f.periodo)) : '';
    const hasta = f.periodo === 'rango' ? f.hasta : '';
    return { desde, hasta, potreroId: f.potreroId, categoriaId: f.categoriaId, tipoId: f.tipoId, ...(f.raza && { raza: f.raza }), ...(f.mio && { mio: '1' }), ver };
  }, [f.periodo, f.desde, f.hasta, f.potreroId, f.categoriaId, f.tipoId, f.raza, f.mio, ver]);

  const cargar = useCallback(
    () =>
      (todas ? getMovimientosTodas(filtrosApi, grupo) : getMovimientos(campoId, filtrosApi))
        .then(({ data }) => setDatos(data))
        .catch((error) => setErrors(getErrorMessages(error, 'No se pudieron cargar los movimientos'))),
    [campoId, todas, grupo, filtrosApi],
  );
  useEffect(() => {
    cargar();
  }, [cargar]);
  useEffect(() => {
    getTiposMovimiento()
      .then(({ data }) => setTipos(data))
      .catch(() => setTipos([]));
  }, []);

  const ordenados = useMemo(
    () => [...potreros].sort((a, b) => ordenNatural.compare(nombreConSigla(a, todas), nombreConSigla(b, todas))),
    [potreros, todas],
  );
  const categorias = useMemo(() => {
    const m = new Map();
    for (const p of potreros) for (const l of p.stock?.lotes ?? []) m.set(String(l.categoriaId), l.categoria);
    return [...m].sort((a, b) => a[1].localeCompare(b[1]));
  }, [potreros]);

  const lugar = todas ? null : campoId;
  const filas = useMemo(
    () =>
      datos
        ? ordenarFilas(
            armarFilas(datos.movimientos, lugar, datos.eventos ?? [], datos.operaciones ?? {}).filter((fila) => ver === 'eventos' || !soloDeEventos(fila)),
            orden,
          )
        : [],
    [datos, lugar, orden, ver],
  );
  // Cambiar un filtro o el orden vuelve a la página 1 (no al volver de un
  // detalle: ahí se queda en la que estaba).
  const primeraVez = useRef(true);
  useEffect(() => {
    if (primeraVez.current) {
      primeraVez.current = false;
      return;
    }
    setPagina(1);
  }, [filtrosApi, orden]);
  // Al volver de un detalle, el scroll donde estaba (cuando ya están las filas).
  useLayoutEffect(() => {
    if (scrollPendiente.current == null || !datos || !caja.current) return;
    caja.current.scrollTop = scrollPendiente.current;
    scrollPendiente.current = null;
  }, [datos]);
  const pag = paginar(filas, pagina);

  const ordenarPor = (col) => setOrden((o) => ({ col, dir: o.col === col && o.dir === 'desc' ? 'asc' : 'desc' }));

  function abrir(fila) {
    const ruta = rutaDetalle(fila);
    if (!ruta) return;
    guardarVista({ search: location.search, ver, orden, pagina, scroll: caja.current?.scrollTop ?? 0 });
    navigate(ruta, { state: { desdeHistorial: true } });
  }

  // La raza no cuenta como filtro del panel (es el de toda la app), pero sí
  // para decir "filtrado" en el total.
  const activos = [f.periodo, f.potreroId, f.categoriaId, f.tipoId].filter(Boolean).length;
  const hayFiltros = activos > 0 || Boolean(f.raza);
  const limpiar = () => poner({ periodo: '', desde: '', hasta: '', mpotrero: '', mcategoria: '', mtipo: '' });
  const nombreLista = deEventos ? 'eventos' : 'movimientos';
  const titulos = columnasDe(todas, deEventos);
  const cuantosEventos = datos?.resumen.eventos ?? 0;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PanelFiltros activos={activos} onLimpiar={limpiar} compacto>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Período">
          {PERIODOS.map(([valor, texto]) => (
            <button
              key={texto}
              type="button"
              onClick={() => poner({ periodo: valor, ...(valor !== 'rango' && { desde: '', hasta: '' }) })}
              aria-pressed={f.periodo === valor}
              className={`rounded-full px-3 py-1 text-sm ${f.periodo === valor ? 'bg-boton text-white' : 'bg-suelo-200/70 text-suelo-700 hover:bg-suelo-300/60'}`}
            >
              {texto}
            </button>
          ))}
        </div>
        {f.periodo === 'rango' && (
          <div className="grid grid-cols-2 gap-2">
            <label className="block min-w-0 text-xs text-suelo-500">
              Desde
              <input type="date" value={f.desde} onChange={(e) => poner({ desde: e.target.value })} className="mt-1 block w-full min-w-0 rounded-md border border-suelo-300 bg-superficie px-2 py-2 text-sm" />
            </label>
            <label className="block min-w-0 text-xs text-suelo-500">
              Hasta
              <input type="date" value={f.hasta} onChange={(e) => poner({ hasta: e.target.value })} className="mt-1 block w-full min-w-0 rounded-md border border-suelo-300 bg-superficie px-2 py-2 text-sm" />
            </label>
          </div>
        )}
        <div className="grid grid-cols-1 gap-2">
          <Selector etiqueta="Potrero" valor={f.potreroId} onChange={(v) => poner({ mpotrero: v })}>
            <option value="">Todos</option>
            {ordenados.map((p) => (
              <option key={p.id} value={p.id}>
                {nombreConSigla(p, todas)}
              </option>
            ))}
          </Selector>
          <Selector etiqueta="Categoría" valor={f.categoriaId} onChange={(v) => poner({ mcategoria: v })}>
            <option value="">Todas</option>
            {categorias.map(([id, nombre]) => (
              <option key={id} value={id}>
                {nombre}
              </option>
            ))}
          </Selector>
          <Selector etiqueta="Tipo" valor={f.tipoId} onChange={(v) => poner({ mtipo: v })}>
            <option value="">Todos</option>
            {opcionesTipo(tiposDe(tipos, ver)).map((t) => (
              <option key={t.valor} value={t.valor}>
                {t.nombre}
              </option>
            ))}
          </Selector>
        </div>
      </PanelFiltros>

      <ErrorList errors={errors} />

      {!datos ? (
        errors.length ? null : <EsqueletoHistorial todas={todas} />
      ) : filas.length === 0 ? (
        <p className="rounded-lg border border-dashed border-suelo-300 p-6 text-center text-suelo-600">
          {hayFiltros
            ? `No hay ${nombreLista} con esos filtros${f.raza ? ` (mostrando: ${nombreFiltro(f.raza)})` : ''}.`
            : deEventos
              ? 'Todavía no hay eventos. Se anotan con el botón + (Eventos).'
              : 'Todavía no hay movimientos. Se registran con el botón +.'}
        </p>
      ) : (
        // Entra siempre a lo ancho (table-fixed); solo scrollea hacia abajo, con
        // los títulos y el total fijos. La caja es un contenedor: las columnas
        // del costado aparecen según el lugar que tiene la tabla.
        <div ref={caja} className="@container min-h-0 overflow-y-auto overflow-x-hidden rounded-lg border border-suelo-300 bg-superficie" data-testid="tabla-movimientos">
          <table className="w-full table-fixed border-separate border-spacing-0 text-left text-[15px]">
            <thead className="text-xs text-suelo-600">
              <tr>
                {titulos.map(([col, titulo, vista]) => (
                  <TituloOrdenable
                    key={col}
                    col={col}
                    titulo={titulo}
                    orden={orden}
                    onOrdenar={ordenarPor}
                    derecha={col === 'cabezas' || col === 'peso'}
                    className={`${VISTA[vista]} ${ANCHO[col] ?? ''} overflow-hidden`}
                  />
                ))}
              </tr>
            </thead>
            <tbody>
              {pag.filas.map((fila, n) => (
                <Fila key={fila.clave} fila={fila} titulos={titulos} par={n % 2 === 1} todas={todas} onAbrir={() => abrir(fila)} />
              ))}
            </tbody>
          </table>
          {/* El total va fuera de la tabla, fijo abajo de la caja: un colSpan
              de todas las columnas armaría las que en el celular no se ven
              (con table-fixed quedaban vacías a la derecha). */}
          <div className="sticky bottom-0 z-20 border-t-2 border-suelo-300 bg-suelo-50 px-2 py-2 text-sm md:px-3 acostado:hidden" data-testid="total-historial">
            <span>
              <strong>Total{hayFiltros ? ' filtrado' : ''}:</strong>{' '}
              {deEventos ? (
                <>
                  <strong>{formatNumero(cuantosEventos)}</strong> {cuantosEventos === 1 ? 'evento' : 'eventos'}
                </>
              ) : (
                <>
                  {filas.length} {filas.length === 1 ? 'movimiento' : 'movimientos'} · <strong>{formatNumero(datos.resumen.cabezas)}</strong> cabezas movidas ·{' '}
                  {/* Con 0, sin signo ni color (12/12). */}
                  <strong className={datos.resumen.entradas ? 'text-emerald-800' : ''}>
                    {datos.resumen.entradas ? '+' : ''}
                    {formatNumero(datos.resumen.entradas)}
                  </strong>{' '}
                  entraron ·{' '}
                  <strong className={datos.resumen.salidas ? 'text-red-700' : ''}>
                    {datos.resumen.salidas ? '−' : ''}
                    {formatNumero(datos.resumen.salidas)}
                  </strong>{' '}
                  salieron
                  {cuantosEventos > 0 && ` · ${cuantosEventos} ${cuantosEventos === 1 ? 'recuento' : 'recuentos'} con diferencia`}
                </>
              )}
            </span>
          </div>
        </div>
      )}
      {datos && <Paginador {...pag} onCambiar={setPagina} de={filas.length} />}
    </div>
  );
}

// Al abrir un detalle se guarda cómo estaba la lista, para dejarla igual al
// volver. Solo vale para la misma lista (mismos filtros y pestaña) y una vez.
export const VISTA_GUARDADA = 'historial-vista';
function guardarVista(v) {
  try {
    sessionStorage.setItem(VISTA_GUARDADA, JSON.stringify(v));
  } catch {
    // Sin sessionStorage (modo privado): vuelve arriba, nada más.
  }
}
function leerVista(search, ver) {
  try {
    const v = JSON.parse(sessionStorage.getItem(VISTA_GUARDADA) ?? 'null');
    sessionStorage.removeItem(VISTA_GUARDADA);
    return v && v.search === search && v.ver === ver ? v : null;
  } catch {
    return null;
  }
}

// Una fila (fase 3 del diseño, 02/12): tocarla abre su página de detalle.
function Fila({ fila, titulos, par, todas, onAbrir }) {
  const colorCabezas = fila.signo === '+' ? 'text-emerald-800' : fila.signo === '−' ? 'text-red-700' : '';
  // Filas alternadas, como en Excel.
  const fondo = par ? '[&>td]:bg-suelo-50' : '[&>td]:bg-superficie';
  const marca = fila.eventos ? 'anulado' : 'revertida';
  const textos = {
    tipo: [fila.tipo, fila.sub, fila.revertido ? marca : ''].filter(Boolean).join(' · '),
    donde: fila.donde,
    estancia: fila.estancia,
    lotes: fila.lotes,
    usuario: fila.usuario,
  };
  const celdas = {
    fecha: <span className="text-[13px] md:text-[15px]">{fechaHistorial(fila.fecha)}</span>,
    tipo: (
      <>
        <span className={`line-clamp-2 break-words font-medium leading-5 md:line-clamp-1 ${fila.revertido ? 'line-through' : ''}`}>{fila.tipo}</span>
        {/* Debajo: la categoría (una sola vez) o, en un proceso, el proceso. */}
        {(fila.sub || fila.revertido) && (
          <span className="block truncate text-xs text-suelo-600">
            {fila.revertido && <span className="text-red-700">{marca}</span>}
            {fila.revertido && fila.sub && ' · '}
            {fila.sub}
          </span>
        )}
      </>
    ),
    donde: <Recorrido partes={fila.partes} siglaColumna={todas} />,
    cabezas: (
      <span className={`font-semibold ${colorCabezas}`}>
        {fila.signo}
        {formatNumero(fila.cabezas)}
      </span>
    ),
    peso: fila.peso ? `${formatNumero(fila.peso)} kg` : '—',
    estancia: <span className="block truncate text-sm text-suelo-700">{fila.estancia || '—'}</span>,
    lotes: <span className="block truncate text-sm text-suelo-700">{fila.lotes || '—'}</span>,
    usuario: <span className="block truncate text-sm text-suelo-600">{fila.usuario}</span>,
  };
  return (
    <tr
      className={`${fondo} ${ALTO_FILA} cursor-pointer hover:[&>td]:bg-campo-50 ${fila.revertido ? 'text-suelo-400' : ''}`}
      onClick={onAbrir}
      data-testid="fila-historial"
    >
      {titulos.map(([col, , vista], i) => (
        <td
          key={col}
          title={textos[col] && textos[col] !== '—' ? textos[col] : undefined}
          className={`${celdaFila} ${VISTA[vista]} ${i === 0 ? 'whitespace-nowrap font-medium tabular-nums' : ''} ${col === 'cabezas' || col === 'peso' ? 'whitespace-nowrap text-right tabular-nums' : ''}`}
        >
          {col === 'tipo' ? (
            // El nombre es el botón (para el teclado y los lectores de pantalla).
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onAbrir();
              }}
              className="block w-full min-w-0 text-left"
              aria-label={`Ver el detalle: ${fila.tipo}`}
            >
              {celdas.tipo}
            </button>
          ) : (
            celdas[col]
          )}
        </td>
      ))}
    </tr>
  );
}

