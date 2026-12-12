import { useState } from 'react';
import { Link } from 'react-router-dom';
import { usePlata } from './Plata';
import { formatFecha, formatNumero, formatUsdCorto } from './pecuaria';
import { COLOR_GRUPO, NOMBRE_GRUPO, aPotreros } from './ResumenCampo';
import Info from './Info';

// Los gráficos del Resumen para el dueño (05/12): "tipo Power BI", pero
// hechos con barras y líneas simples (sin librerías), que se leen en el
// celular. Todo número o barra lleva a su detalle (Potreros filtrado).
// Colores: cada grupo de uso tiene su tinta (CN verde, Verdeos azul…, ver
// index.css); un gráfico de una sola serie usa el verde de la app (cabezas)
// o el trigo del "Valor del ganado" (plata). Los textos van en las tintas de
// texto, nunca en el color de la serie.

const GRUPOS = ['CN', 'VERDEO', 'CORRAL', 'OTRO', 'MANGA'];
const pct = (n, total) => (total ? Math.round((n / total) * 100) : 0);

// La leyenda de los grupos que aparecen: cuadradito + nombre.
export function LeyendaGrupos({ grupos }) {
  return (
    <ul className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-suelo-600" aria-label="Grupos">
      {grupos.map((g) => (
        <li key={g} className="flex items-center gap-1.5">
          <span className={`h-2.5 w-2.5 rounded-sm ${COLOR_GRUPO[g]}`} aria-hidden="true" />
          {NOMBRE_GRUPO[g]}
        </li>
      ))}
    </ul>
  );
}

// Una barra partida por grupo: cada pedazo con su tinta, 2 px de separación.
function BarraPartida({ partes, alto = 'h-3', etiqueta }) {
  const total = partes.reduce((s, p) => s + p.n, 0);
  return (
    <span className={`flex ${alto} w-full gap-[2px]`} role="img" aria-label={etiqueta}>
      {partes.map((p) => (
        <span
          key={p.grupo}
          className={`${COLOR_GRUPO[p.grupo]} min-w-[3px] first:rounded-l last:rounded-r`}
          style={{ flexGrow: p.n, flexBasis: 0 }}
          title={`${NOMBRE_GRUPO[p.grupo]}: ${formatNumero(p.n)} cabezas (${pct(p.n, total)} %)`}
        />
      ))}
    </span>
  );
}

// --- Dónde está el ganado: CN contra Verdeos (y Corral, Otro, Manga) ---
// Una barra con todas las cabezas, partida por grupo, y debajo cada grupo con
// su número y su porcentaje (tocarlo lleva a Potreros con ese grupo).
export function GanadoPorGrupo({ totales }) {
  const partes = GRUPOS.map((g) => ({ grupo: g, n: totales?.[g] ?? 0 })).filter((p) => p.n > 0);
  if (!partes.length) return null;
  const total = partes.reduce((s, p) => s + p.n, 0);
  return (
    <div className="rounded-xl border border-suelo-200 bg-superficie px-4 py-3" data-testid="ganado-por-grupo">
      <BarraPartida partes={partes} alto="h-4" etiqueta={partes.map((p) => `${NOMBRE_GRUPO[p.grupo]} ${pct(p.n, total)} %`).join(', ')} />
      <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3">
        {partes.map((p) => {
          const contenido = (
            <>
              <span className="flex items-center gap-1.5 text-xs text-suelo-600">
                <span className={`h-2.5 w-2.5 rounded-sm ${COLOR_GRUPO[p.grupo]}`} aria-hidden="true" />
                {NOMBRE_GRUPO[p.grupo]}
              </span>
              <span className="block text-lg font-bold leading-tight tabular-nums">{formatNumero(p.n)}</span>
              <span className="block text-xs text-suelo-500">{pct(p.n, total)} % del total</span>
            </>
          );
          return (
            <li key={p.grupo}>
              {p.grupo === 'MANGA' ? (
                <div className="px-1 py-0.5">{contenido}</div>
              ) : (
                <Link to={aPotreros({ grupo: p.grupo })} className="block rounded px-1 py-0.5 hover:bg-campo-50">
                  {contenido}
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// --- Cabezas por categoría ---
// En el celular la tabla de 5 columnas no entraba: una lista, una categoría
// por renglón (nombre y total), su barra partida por grupo (largo = cabezas,
// contra la categoría más grande) y debajo los números de cada grupo y el
// peso promedio. Tocar el renglón lleva a Potreros con esa categoría.
export function CategoriasGrafico({ resumen }) {
  const filas = resumen.filas ?? [];
  if (!filas.length) return <p className="text-suelo-600">Todavía no hay animales cargados.</p>;
  const max = Math.max(...filas.map((f) => f.total), 1);
  const presentes = GRUPOS.filter((g) => (resumen.totales?.[g] ?? 0) > 0);
  return (
    <div className="rounded-xl border border-suelo-200 bg-superficie" data-testid="categorias-grafico">
      <div className="border-b border-suelo-200 px-4 py-2">
        <LeyendaGrupos grupos={presentes} />
      </div>
      <ul className="divide-y divide-suelo-200">
        {filas.map((f) => {
          const partes = presentes.map((g) => ({ grupo: g, n: f[g] ?? 0 })).filter((p) => p.n > 0);
          const peso = f.kilos > 0 && f.kilosCompletos ? f.kilos / f.total : null;
          return (
            <li key={f.categoriaId}>
              <Link to={aPotreros({ categoriaId: f.categoriaId })} className="block px-4 py-2.5 hover:bg-campo-50" data-testid="categoria-barra">
                <span className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 truncate font-medium text-campo-700">{f.categoria}</span>
                  <span className="shrink-0 font-bold tabular-nums">{formatNumero(f.total)}</span>
                </span>
                <span className="mt-1 block" style={{ width: `${Math.max((f.total / max) * 100, 2)}%` }}>
                  <BarraPartida partes={partes} etiqueta={partes.map((p) => `${NOMBRE_GRUPO[p.grupo]} ${p.n}`).join(', ')} />
                </span>
                <span className="mt-1 block text-xs text-suelo-600">
                  {partes.map((p) => `${NOMBRE_GRUPO[p.grupo]} ${formatNumero(p.n)}`).join(' · ')}
                  {peso != null && ` · ${f.kilosEstimados ? '≈' : ''}${formatNumero(peso)} kg prom.`}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// Gráfico o tabla para "Por categoría" (se recuerda en este aparato).
const CLAVE_VISTA = 'resumen-categorias';
export function useVistaCategorias() {
  const [vista, setVista] = useState(() => {
    try {
      return localStorage.getItem(CLAVE_VISTA) === 'tabla' ? 'tabla' : 'grafico';
    } catch {
      return 'grafico';
    }
  });
  const cambiar = (v) => {
    setVista(v);
    try {
      localStorage.setItem(CLAVE_VISTA, v);
    } catch {
      // Sin almacenamiento: vale hasta salir.
    }
  };
  return [vista, cambiar];
}

export function ElegirVista({ vista, onCambiar }) {
  const boton = (v, texto) => (
    <button
      type="button"
      onClick={() => onCambiar(v)}
      aria-pressed={vista === v}
      className={`rounded-md px-2 py-0.5 text-xs font-medium ${vista === v ? 'bg-superficie text-suelo-900 shadow-sm' : 'text-suelo-600 hover:text-suelo-900'}`}
    >
      {texto}
    </button>
  );
  return (
    <span className="inline-flex rounded-lg bg-suelo-200/70 p-0.5" role="group" aria-label="Ver como">
      {boton('grafico', 'Gráfico')}
      {boton('tabla', 'Tabla')}
    </span>
  );
}

// --- Valor por categoría ---
// Barras de mayor a menor, con el valor y lo que vale cada cabeza. Con la
// plata tapada no se muestra nada (la marca va una vez, en el título).
export function ValorPorCategoria({ resumen }) {
  const { visible } = usePlata();
  const filas = (resumen.filas ?? []).filter((f) => f.valorUsd > 0).sort((a, b) => b.valorUsd - a.valorUsd);
  if (!filas.length) return null;
  if (!visible) {
    return (
      <p className="rounded-xl border border-dashed border-suelo-300 px-4 py-3 text-sm text-suelo-500" data-testid="valor-oculto">
        <span aria-label="Oculto">•••</span>
      </p>
    );
  }
  const max = filas[0].valorUsd;
  return (
    <ul className="divide-y divide-suelo-200 rounded-xl border border-suelo-200 bg-superficie" data-testid="valor-por-categoria">
      {filas.map((f) => (
        <li key={f.categoriaId}>
          <Link to={aPotreros({ categoriaId: f.categoriaId })} className="block px-4 py-2.5 hover:bg-campo-50">
            <span className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 truncate font-medium">{f.categoria}</span>
              <span className="shrink-0 font-bold tabular-nums">
                USD {formatUsdCorto(f.valorUsd)}
                {!f.valorCompleto && (
                  <span className="text-amber-800" title="Hay lotes sin precio o sin peso">
                    *
                  </span>
                )}
              </span>
            </span>
            <span className="mt-1 block h-3 rounded-r bg-trigo-500" style={{ width: `${Math.max((f.valorUsd / max) * 100, 2)}%` }} aria-hidden="true" />
            <span className="mt-1 block text-xs text-suelo-600">
              {formatNumero(f.total)} cab · USD {formatNumero(f.valorUsd / f.total)}/cab
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

// --- Kilos y carga (los números de la planilla de cargas) ---
// Peso promedio, kilos, kg PV/ha y UG/ha. Solo con pesos: el del lote (una
// pesada o la planilla) o, si no tiene, el promedio de su categoría
// (Configuración; va con ≈). Lo que no tiene ninguno de los dos, "sin dato",
// y se dice cuántas cabezas faltan.
export function Indicadores({ ind }) {
  if (!ind || !ind.cabezas) return null;
  const conPeso = ind.cabezasPesoLote + ind.cabezasPesoCategoria;
  const aprox = ind.cabezasPesoCategoria > 0 ? '≈' : '';
  const dato = (n, dec = 0, sufijo = '') => (n == null || !conPeso ? null : `${aprox}${formatNumero(n, dec)}${sufijo}`);
  return (
    <div data-testid="indicadores">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
        <Tile etiqueta="Peso promedio" valor={dato(ind.pesoPromedio, 0, ' kg')} to={aPotreros({ orden: 'peso' })} />
        <Tile etiqueta="Kilos en pie" valor={dato(ind.kilos, 0, ' kg')} to={aPotreros({ animales: 'con' })} />
        <Tile etiqueta="kg PV/ha" valor={dato(ind.kgPvHa)} to={aPotreros({ orden: 'kgHa' })} />
        <Tile etiqueta="UG/ha" valor={dato(ind.ugHa, 2)} to={aPotreros({ orden: 'kgHa' })} />
      </div>
      {/* Una línea; cómo se calcula, en el ⓘ (12/12). */}
      <p className="mt-2 text-xs leading-relaxed text-suelo-600" data-testid="origen-peso">
        {conPeso === 0 ? (
          <span className="text-amber-800">Sin peso: falta una pesada o el peso de cada categoría.</span>
        ) : (
          [aprox && '≈ = estimado', ind.cabezasSinPeso > 0 && `${formatNumero(ind.cabezasSinPeso)} cabezas sin peso`].filter(Boolean).join(' · ')
        )}
        <Info etiqueta="Cómo se calcula">
          {conPeso === 0 ? (
            <>
              Ningún lote tiene peso y las categorías no tienen peso promedio. Se carga con una pesada (en el +, Eventos → Pesada) o con el peso de cada categoría
              en{' '}
              <Link to="/pecuaria/configuracion" className="text-campo-700 hover:underline">
                Configuración
              </Link>
              .
            </>
          ) : (
            <>
              Con el peso del lote: {pct(ind.cabezasPesoLote, ind.cabezas)} % de las cabezas.
              {ind.cabezasPesoCategoria > 0 && ` Estimado con el peso de su categoría (≈): ${pct(ind.cabezasPesoCategoria, ind.cabezas)} %.`}
              {ind.cabezasSinPeso > 0 && ` ${formatNumero(ind.cabezasSinPeso)} cabezas sin ningún peso no cuentan en los kilos.`} Por hectárea, solo los
              potreros con hectáreas confirmadas ({formatNumero(ind.hectareasCarga)} ha). UG = {formatNumero(ind.kgPorUg)} kg.
            </>
          )}
        </Info>
      </p>
    </div>
  );
}

function Tile({ etiqueta, valor, to }) {
  const cuerpo = (
    <>
      <span className="block text-xs font-medium text-suelo-600">{etiqueta}</span>
      <span className={`mt-0.5 block font-bold tabular-nums ${valor ? 'text-xl' : 'text-base text-suelo-500'}`}>{valor ?? 'sin dato'}</span>
    </>
  );
  const clase = 'block rounded-xl border border-suelo-200 bg-superficie px-3 py-2.5';
  return valor ? (
    <Link to={to} className={`${clase} hover:border-campo-300 hover:bg-campo-50`}>
      {cuerpo}
    </Link>
  ) : (
    <div className={clase}>{cuerpo}</div>
  );
}

// --- Evolución en el tiempo ---
// Dos líneas aparte (nunca dos escalas en un gráfico): cabezas y valor (a los
// precios de hoy). Tocar o pasar el dedo por la línea muestra ese día arriba.
// Sin historial suficiente (solo la planilla), el cuadro vacío con un aviso.
export function Evolucion({ datos }) {
  const { visible } = usePlata();
  if (!datos) return <div className="h-40 animate-pulse rounded-xl bg-suelo-200/60 motion-reduce:animate-none" role="status" aria-label="Cargando" />;
  if (!datos.suficiente) {
    return (
      <div className="rounded-xl border border-dashed border-suelo-300 px-4 py-6 text-center text-sm text-suelo-600" data-testid="evolucion-vacia">
        <p className="font-medium text-suelo-700">Todavía no hay historial suficiente.</p>
        <p className="mt-1">
          {datos.desde ? `Todas las fotos del stock son del ${formatFecha(datos.desde)}.` : 'No hay fotos del stock.'} La línea se arma sola a medida que se
          registran movimientos y eventos.
        </p>
      </div>
    );
  }
  const hayValor = datos.puntos.some((p) => p.valorUsd > 0);
  return (
    <div className="grid gap-3 lg:grid-cols-2" data-testid="evolucion">
      <LineaTiempo puntos={datos.puntos} titulo="Cabezas" valor={(p) => p.cabezas} texto={(n) => `${formatNumero(n)} cab`} color="campo" />
      {hayValor &&
        (visible ? (
          <LineaTiempo
            puntos={datos.puntos}
            titulo="Valor (a precios de hoy)"
            valor={(p) => p.valorUsd}
            texto={(n) => `USD ${formatUsdCorto(n)}`}
            color="trigo"
          />
        ) : (
          <p className="rounded-xl border border-dashed border-suelo-300 px-4 py-3 text-sm text-suelo-600">
            <span aria-label="Oculto">•••</span>
          </p>
        ))}
    </div>
  );
}

const ANCHO = 300;
const ALTO = 100;
const TRAZO = { campo: 'stroke-campo-600', trigo: 'stroke-trigo-600' };
const RELLENO = { campo: 'fill-campo-600/10', trigo: 'fill-trigo-500/15' };
const PUNTO = { campo: 'bg-campo-600', trigo: 'bg-trigo-600' };

export function LineaTiempo({ puntos, titulo, valor, texto, color }) {
  const [elegido, setElegido] = useState(null);
  const n = puntos.length;
  const vals = puntos.map(valor);
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const rango = max - min || 1;
  // Un poco de aire arriba y abajo (10 %).
  const y = (v) => (max === min ? ALTO / 2 : ALTO - 8 - ((v - min) / rango) * (ALTO - 16));
  const x = (i) => (n === 1 ? ANCHO / 2 : (i / (n - 1)) * ANCHO);
  const linea = vals.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const area = `${linea} L${ANCHO},${ALTO} L0,${ALTO} Z`;
  const i = elegido ?? n - 1;

  // El punto más cercano al dedo (o al mouse).
  const mover = (e) => {
    const caja = e.currentTarget.getBoundingClientRect();
    const rel = Math.min(Math.max((e.clientX - caja.left) / caja.width, 0), 1);
    setElegido(Math.round(rel * (n - 1)));
  };

  return (
    <figure className="rounded-xl border border-suelo-200 bg-superficie px-4 py-3" data-testid={`linea-${color}`}>
      <figcaption className="flex items-baseline justify-between gap-2">
        <span className="text-xs font-medium text-suelo-600">{titulo}</span>
        <span className="text-right text-sm" aria-live="polite">
          <strong className="tabular-nums">{texto(vals[i])}</strong>
          <span className="ml-1.5 text-xs text-suelo-500">{formatFecha(puntos[i].fecha)}</span>
        </span>
      </figcaption>
      <div className="relative mt-2 h-28 touch-pan-y" onPointerMove={mover} onPointerDown={mover} onPointerLeave={() => setElegido(null)} data-sin-tirar>
        <svg viewBox={`0 0 ${ANCHO} ${ALTO}`} preserveAspectRatio="none" className="h-full w-full overflow-visible" aria-hidden="true">
          <line x1="0" x2={ANCHO} y1={ALTO} y2={ALTO} className="stroke-suelo-300" strokeWidth="1" vectorEffect="non-scaling-stroke" />
          <path d={area} className={RELLENO[color]} />
          <path d={linea} fill="none" className={TRAZO[color]} strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          <line x1={x(i)} x2={x(i)} y1="0" y2={ALTO} className="stroke-suelo-400" strokeWidth="1" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
        </svg>
        {/* El punto, en HTML (en el SVG estirado quedaría ovalado). */}
        <span
          className={`pointer-events-none absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-superficie ${PUNTO[color]}`}
          style={{
            left: `${(x(i) / ANCHO) * 100}%`,
            top: `${(y(vals[i]) / ALTO) * 100}%`,
          }}
        />
      </div>
      {/* Las fechas de punta y, al medio, entre qué números se mueve (fuera
          del dibujo, así no tapan la línea). */}
      <div className="mt-1 flex justify-between gap-2 text-[10px] tabular-nums text-suelo-500">
        <span>{formatFecha(puntos[0].fecha)}</span>
        <span className="text-center">{max === min ? `siempre ${texto(max)}` : `entre ${texto(min)} y ${texto(max)}`}</span>
        <span>{formatFecha(puntos[n - 1].fecha)}</span>
      </div>
      {/* Para los lectores de pantalla, la serie en una tabla. */}
      <table className="sr-only">
        <caption>{titulo}</caption>
        <tbody>
          {puntos.map((p, k) => (
            <tr key={p.fecha}>
              <td>{formatFecha(p.fecha)}</td>
              <td>{texto(vals[k])}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
