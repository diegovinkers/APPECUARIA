import { Link } from 'react-router-dom';
import { BotonOjo, ConPlata, MarcaPlata, Plata, usePlata } from './Plata';
import { formatNumero, formatUsd, formatUsdCorto } from './pecuaria';
import { ESTILO_TONO, GENERAL, TODAS_DE_RAZA, estiloRaza, filtrosRaza, hayDeRaza, nombreFiltro, tonoDeRaza } from './razas';
import Icono from './Icono';
import { BotonInfo, TextoInfo, useInfo } from './Info';

export const NOMBRE_GRUPO = { CN: 'CN', VERDEO: 'Verdeos', CORRAL: 'Corral', OTRO: 'Otro', MANGA: 'Manga' };
// La tinta de cada grupo en los gráficos (index.css, --color-grupo-*).
export const COLOR_GRUPO = { CN: 'bg-grupo-cn', VERDEO: 'bg-grupo-verdeo', CORRAL: 'bg-grupo-corral', OTRO: 'bg-grupo-otro', MANGA: 'bg-grupo-manga' };

// Las columnas de la tabla las manda el servidor (resumen.columnas): en una
// estancia, CN / Verdeos / Corral / Otro; en un feedlot, las etapas del
// encierre. Cada una: { clave, nombre, corto?, detalle?, grupo? (sus números
// llevan a Potreros con ese grupo), soloSiHay?, compu? (solo en la compu),
// celular? (solo en el celular), suma? (las columnas que junta) }.
// Si no vienen (un servidor viejo), las de la estancia.
export const COLUMNAS_ESTANCIA = [
  { clave: 'CN', nombre: 'CN', detalle: 'campo natural', grupo: true },
  { clave: 'VERDEO', nombre: 'Verdeos', detalle: 'pasturas sembradas (raigrás, avena, sorgo…)', grupo: true },
  { clave: 'CORRAL', nombre: 'Corral', soloSiHay: true, grupo: true },
  { clave: 'OTRO', nombre: 'Otro', soloSiHay: true, grupo: true },
];

// Las columnas que se muestran: Corral y Otro (en la estancia), solo si tienen animales.
export const columnasDe = (resumen) => (resumen.columnas ?? COLUMNAS_ESTANCIA).filter((c) => !c.soloSiHay || resumen.totales[c.clave] > 0);

// El número de una fila (o de los totales) en una columna: si junta otras, la suma.
export const valorColumna = (fila, c) => (c.suma ? c.suma.reduce((s, k) => s + (fila[k] ?? 0), 0) : (fila[c.clave] ?? 0));

// En el celular (375 px) no entran todas: las "solo en la compu" se esconden
// y las "solo en el celular" (Adaptación + Engorde juntas) aparecen.
const claseColumna = (c) => (c.compu ? 'hidden md:table-cell' : c.celular ? 'md:hidden' : '');

// Tocar una categoría, un número o un grupo lleva a Potreros con ese filtro
// (la raza no va en la dirección: es el filtro de toda la app, 04/12).
export const aPotreros = ({ categoriaId, grupo, animales, orden } = {}) => {
  const q = new URLSearchParams();
  if (categoriaId) q.set('categoria', String(categoriaId));
  if (grupo) q.set('grupo', grupo);
  if (animales) q.set('animales', animales);
  if (orden) q.set('orden', orden);
  return `/pecuaria/potreros${q.size ? `?${q}` : ''}`;
};
const linkCelda = 'block rounded px-1 -mx-1 hover:bg-campo-50 hover:text-campo-700 hover:underline';

// --- El Resumen ordenado en zonas (26/11, pedido de Diego) ---
// Arriba, la cabecera (cabezas, potreros y hectáreas, y el valor del ganado
// con el ojito); después, una sección por cosa (por estancia, por categoría,
// carga por grupo), cada una con su título chico y su ayuda abajo.

// Una sección del Resumen: título chico arriba, el contenido y la ayuda abajo.
// plata: el bloque tiene valores en dinero; su marca (puntitos y ojo) va una
// sola vez, al lado del título (05/12). accion: algo más a la derecha del
// título (por ejemplo, Gráfico | Tabla).
export function Seccion({ titulo, ayuda, children, testid, plata = false, accion = null }) {
  // La explicación, en el ⓘ al lado del título (12/12): no en pantalla.
  const info = useInfo();
  return (
    <section className="mt-8" data-testid={testid}>
      <div className="mb-2.5 flex min-h-7 items-center justify-between gap-2">
        <h2 className="flex items-center text-xs font-semibold uppercase tracking-wider text-suelo-600">
          {titulo}
          {ayuda && <BotonInfo abierto={info.abierto} onClick={info.alternar} controla={info.id} etiqueta={`Cómo se lee: ${titulo}`} />}
        </h2>
        {(plata || accion) && (
          <span className="flex items-center gap-2">
            {accion}
            {plata && <MarcaPlata />}
          </span>
        )}
      </div>
      {ayuda && info.abierto && (
        <div className="mb-2.5">
          <TextoInfo id={info.id}>{ayuda}</TextoInfo>
        </div>
      )}
      {children}
    </section>
  );
}

// La cabecera: el número grande de cabezas, lo de debajo (potreros, ha) y,
// pegado abajo, el valor del ganado con el ojito.
// children: lo que va entre el número y el valor (la tarjeta Wagyu | General).
// aCabezas: a dónde lleva tocar el número (05/12: todo número lleva al detalle).
export function Cabecera({ cabezas, detalle, valor, children, aCabezas = null }) {
  const numero = (
    <>
      <span className="text-4xl font-bold leading-none tabular-nums">{cabezas}</span>
      <span className="text-base text-suelo-600">cabezas</span>
    </>
  );
  return (
    <div className="overflow-hidden rounded-xl border border-suelo-200 bg-superficie" data-testid="cabecera-resumen">
      <div className="px-4 py-4 sm:px-5">
        {aCabezas ? (
          <Link to={aCabezas} className="flex w-fit items-baseline gap-2 rounded hover:text-campo-700" data-testid="cabezas-resumen">
            {numero}
          </Link>
        ) : (
          <p className="flex items-baseline gap-2">{numero}</p>
        )}
        {detalle && <p className="mt-2 text-sm text-suelo-600">{detalle}</p>}
      </div>
      {children}
      {valor && <ValorGanado valor={valor} />}
    </div>
  );
}

// La tarjeta partida por raza (04/12, pedido del jefe): General a la
// izquierda y Raza a la derecha (cambio de Diego), con sus cabezas y su valor,
// siempre a la vista. Tocar una mitad cambia el filtro de raza de toda la app
// (el mismo del botón T / G / R de arriba); tocarla de nuevo vuelve a todo.
// La elegida queda marcada y la otra, apagada. Sin animales de raza (solo
// General), no se parte, salvo que haya una raza elegida (para poder volver).
//   razas: [{ raza, nombre, cabezas, valorUsd, valorCompleto }] (del servidor)
//   raza: la elegida o null; onElegir(raza | null)
export function DivisionRaza({ razas, raza, onElegir }) {
  if (!hayDeRaza(razas) && !raza) return null;
  // Dos mitades (05/12): General a la izquierda y Raza (todas las que no son
  // General juntas) a la derecha, con los colores del botón de arriba.
  const lista = razas ?? [];
  const suma = (rs) => ({
    cabezas: rs.reduce((s, r) => s + (r.cabezas ?? 0), 0),
    valorUsd: rs.reduce((s, r) => s + (r.valorUsd ?? 0), 0),
  });
  const valorRaza = filtrosRaza().find((f) => f.tono === 'raza' && !f.sub)?.valor ?? TODAS_DE_RAZA;
  const mitades = [
    { clave: GENERAL, valor: GENERAL, tono: 'general', texto: 'General', ...suma(lista.filter((r) => r.raza === GENERAL)), elegida: raza === GENERAL },
    { clave: 'RAZA', valor: valorRaza, tono: 'raza', texto: 'Raza', ...suma(lista.filter((r) => r.raza !== GENERAL)), elegida: Boolean(raza) && raza !== GENERAL },
  ];
  return (
    <div className="grid grid-cols-2 border-t border-suelo-200" role="group" aria-label="Por raza" data-testid="division-raza">
      {mitades.map((m, i) => {
        const apagada = raza && !m.elegida;
        return (
          <button
            key={m.clave}
            type="button"
            onClick={() => onElegir(m.elegida ? null : m.valor)}
            aria-pressed={m.elegida}
            data-tono={m.tono}
            title={m.elegida ? 'Ver todos' : `Ver solo ${m.texto}`}
            className={`min-w-0 px-4 py-3 text-left transition-colors sm:px-5 ${i > 0 ? 'border-l border-suelo-200' : ''} ${
              m.elegida ? `${ESTILO_TONO[m.tono]} border-y-0 border-r-0` : apagada ? 'opacity-50 hover:opacity-80' : 'hover:bg-suelo-200/40'
            }`}
          >
            <span className={`inline-block rounded border px-1.5 text-[11px] font-semibold uppercase leading-5 tracking-wider ${ESTILO_TONO[m.tono]}`}>{m.texto}</span>
            <span className="mt-0.5 block text-2xl font-bold leading-tight tabular-nums">{formatNumero(m.cabezas)}</span>
            <span className={`block text-xs ${m.elegida ? 'opacity-85' : 'text-suelo-600'}`}>
              cabezas
              {/* Tapado, no se muestra: la marca va una vez, en "Valor del ganado". */}
              <ConPlata>
                {m.valorUsd > 0 && (
                  <>
                    {' · '}
                    <span className="whitespace-nowrap">USD {formatUsdCorto(m.valorUsd)}</span>
                  </>
                )}
              </ConPlata>
            </span>
          </button>
        );
      })}
    </div>
  );
}

// Con una raza elegida, el cartel de arriba de todo: que nadie se olvide de
// que está viendo una parte. "✕ Ver todos" vuelve a todo. Con el color del
// filtro (ocre General, azul Raza).
export function SoloRaza({ raza, onVerTodo }) {
  if (!raza) return null;
  return (
    <div className={`mb-3 flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm ${estiloRaza(raza)}`} role="status" data-testid="solo-raza" data-tono={tonoDeRaza(raza)}>
      <span className="font-semibold">Solo {nombreFiltro(raza)}</span>
      <button type="button" onClick={onVerTodo} className="inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium hover:bg-white/10">
        <Icono nombre="cerrar" className="h-3.5 w-3.5" />
        Ver todos
      </button>
    </div>
  );
}

// El valor del ganado (con los precios de cada categoría, en Configuración),
// tapado hasta tocar el ojito.
export function ValorGanado({ valor }) {
  if (!valor) return null;
  return (
    <div className="flex items-center gap-3 border-t border-trigo-300 bg-trigo-100 px-4 py-3 sm:px-5" data-testid="valor-ganado">
      <div className="min-w-0 flex-1">
        <p className="text-xs font-medium text-suelo-600">Valor del ganado</p>
        {valor.usd > 0 ? (
          <>
            <p className="text-2xl font-bold tabular-nums">
              <Plata>{formatUsd(valor.usd)}</Plata>
            </p>
            {!valor.completo && <p className="text-xs text-amber-800">Incompleto: hay categorías sin precio o sin peso.</p>}
          </>
        ) : (
          <p className="text-sm text-suelo-600">
            Cargá el precio de cada categoría en{' '}
            <Link to="/pecuaria/configuracion" className="text-campo-700 hover:underline">
              Configuración
            </Link>{' '}
            para verlo.
          </p>
        )}
      </div>
      {valor.usd > 0 && <BotonOjo className="shrink-0" />}
    </div>
  );
}

// Una celda de la columna Valor: arriba lo que vale la categoría entera y,
// abajo en chico, lo que vale cada cabeza (pedido de Diego, 19/11).
function Valor({ usd, cabezas, completo }) {
  if (!(usd > 0)) return <span className="text-suelo-400" title="Sin precio en Configuración">—</span>;
  return (
    <span className="whitespace-nowrap" data-testid="valor-categoria">
      <Plata>
        {formatUsdCorto(usd)}
        {!completo && <span className="text-amber-800" title="Hay lotes sin precio o sin peso">*</span>}
        {cabezas > 0 && <span className="block text-xs font-normal leading-4 text-suelo-500">{formatNumero(usd / cabezas)}/cab</span>}
      </Plata>
    </span>
  );
}

// La ayuda de la tabla: qué es cada columna.
export function ayudaTabla(resumen) {
  if (resumen.tipo === 'FEEDLOT') {
    const etapas = columnasDe(resumen)
      .filter((c) => !c.celular)
      .map((c) => `${c.nombre}, ${c.detalle}`)
      .join(' · ');
    return `Por días de encierre: ${etapas}. El valor usa el peso estimado de hoy (≈), como la tabla por corral.`;
  }
  return 'CN: campo natural · Verdeos: pasturas sembradas (raigrás, avena, sorgo…). Tocá una categoría o un número para ver esos potreros.';
}

// La tabla del encargado: categorías × CN / Verdeos / Corral / Otro (o las
// etapas del feedlot), el valor y el total.
export function TablaResumen({ resumen }) {
  const { visible } = usePlata();
  if (!resumen.filas.length) return <p className="text-suelo-600">Todavía no hay animales cargados.</p>;

  // CN y Verdeos siempre; Corral y Otro, solo si tienen animales (en el celular
  // no sobra lugar). En un feedlot, las etapas del encierre.
  const columnas = columnasDe(resumen);
  // La columna Valor (entre los grupos y el Total), solo si hay precios
  // cargados y la plata está a la vista (tapada no se muestra: la marca va
  // una vez, en el título de la sección).
  const conValor = resumen.valor?.usd > 0 && visible;
  const celda = (n, filtro) =>
    n ? (
      <Link to={aPotreros(filtro)} className={linkCelda}>
        {formatNumero(n)}
      </Link>
    ) : (
      <span className="text-suelo-400">—</span>
    );
  // Las etapas del feedlot no son un filtro de Potreros: el número, sin link.
  const numero = (n) => (n ? formatNumero(n) : <span className="text-suelo-400">—</span>);
  const td = 'px-2 py-2.5 sm:px-3';

  return (
    <div className="overflow-x-auto rounded-xl border border-suelo-200 bg-superficie">
      <table className="w-full text-right text-sm tabular-nums">
        <thead className="border-b border-suelo-200 bg-suelo-100 text-xs font-semibold text-suelo-600">
          <tr>
            <th className={`${td} text-left`}>Categoría</th>
            {columnas.map((c) => (
              <th key={c.clave} className={`${td} ${claseColumna(c)}`} title={c.detalle}>
                {c.corto ? (
                  <>
                    <span className="md:hidden">{c.corto}</span>
                    <span className="hidden md:inline">{c.nombre}</span>
                  </>
                ) : (
                  c.nombre
                )}
              </th>
            ))}
            {conValor && <th className={td}>Valor USD</th>}
            <th className={`${td} text-suelo-900`}>Total</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-suelo-200">
          {resumen.filas.map((f) => (
            <tr key={f.categoriaId}>
              <td className={`${td} text-left font-medium`}>
                <Link to={aPotreros({ categoriaId: f.categoriaId })} className={`${linkCelda} text-campo-700`}>
                  {f.categoria}
                </Link>
              </td>
              {columnas.map((c) => (
                <td key={c.clave} className={`${td} ${claseColumna(c)}`}>
                  {c.grupo ? celda(valorColumna(f, c), { categoriaId: f.categoriaId, grupo: c.clave }) : numero(valorColumna(f, c))}
                </td>
              ))}
              {conValor && (
                <td className={td}>
                  <Valor usd={f.valorUsd} cabezas={f.total} completo={f.valorCompleto} />
                </td>
              )}
              <td className={`${td} font-semibold`}>{celda(f.total, { categoriaId: f.categoriaId })}</td>
            </tr>
          ))}
        </tbody>
        <tfoot className="border-t-2 border-suelo-300 bg-suelo-50 font-bold">
          <tr>
            <td className={`${td} text-left`}>Total</td>
            {columnas.map((c) => (
              <td key={c.clave} className={`${td} ${claseColumna(c)}`}>
                {c.grupo ? celda(valorColumna(resumen.totales, c), { grupo: c.clave }) : numero(valorColumna(resumen.totales, c))}
              </td>
            ))}
            {conValor && (
              <td className={td}>
                <Valor usd={resumen.valor.usd} cabezas={resumen.totales.total} completo={resumen.valor.completo} />
              </td>
            )}
            <td className={`${td} text-lg`}>{formatNumero(resumen.totales.total)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

// La carga de cada grupo de uso (CN, Verdeos, Corral, Otro): todos los
// grupos con potreros, tengan ganado o no (05/12: el arroz y los otros usos
// también, así la lista cierra con el total de arriba), y abajo el Total.
// Cada renglón lleva a Potreros con ese grupo. El cab/ha sigue igual que antes
// (las hectáreas de carga de los potreros con hectáreas conocidas).
//   lugares: los totales del servidor (potreros, con ganado, hectáreas)
//   manga: cabezas en la Manga (suman al total, no a los potreros)
export function CargaPorGrupo({ porGrupo, lugares = null, manga = 0, total = null }) {
  // Un servidor viejo no manda `total`: los grupos con animales, como antes.
  const conTotal = (porGrupo ?? []).some((g) => g.total != null);
  // Los grupos sin ganado no se muestran (12/12): no aportan nada.
  const grupos = (porGrupo ?? []).filter((g) => g.cabezas > 0 && (conTotal ? g.total > 0 : g.potreros > 0));
  if (!grupos.length) return null;
  const fila = 'flex items-center justify-between gap-3 px-4 py-3';
  return (
    <ul className="divide-y divide-suelo-200 overflow-hidden rounded-xl border border-suelo-200 bg-superficie" data-testid="carga-por-grupo">
      {grupos.map((g) => (
        <li key={g.grupo}>
          <Link to={aPotreros({ grupo: g.grupo })} className={`${fila} hover:bg-campo-50`}>
            <span className="min-w-0">
              <span className="flex items-center gap-2 font-semibold">
                <span className={`h-2.5 w-2.5 shrink-0 rounded-sm ${COLOR_GRUPO[g.grupo]}`} aria-hidden="true" />
                {NOMBRE_GRUPO[g.grupo]}
              </span>
              <span className="block text-sm text-suelo-600">
                {conTotal ? textoPotreros(g.total, g.conGanado) : `${g.potreros} ${g.potreros === 1 ? 'potrero' : 'potreros'}`} · {formatNumero(conTotal ? g.hectareasTotales : g.hectareas)} ha
                <ConPlata>
                  {g.valorUsd > 0 && <span className="whitespace-nowrap"> · USD {formatUsdCorto(g.valorUsd)}</span>}
                </ConPlata>
              </span>
            </span>
            <span className="shrink-0 text-right">
              <span className="block text-lg font-bold tabular-nums">{g.cabezas ? formatNumero(g.cabezas) : '—'}</span>
              <span className="block text-sm text-suelo-600">{!g.cabezas ? 'sin ganado' : g.cabHa == null ? 'sin ha' : `${formatNumero(g.cabHa, 2)} cab/ha`}</span>
            </span>
          </Link>
        </li>
      ))}
      {manga > 0 && (
        <li className={fila}>
          <span className="flex items-center gap-2 font-semibold">
            <span className={`h-2.5 w-2.5 shrink-0 rounded-sm ${COLOR_GRUPO.MANGA}`} aria-hidden="true" />
            Manga
          </span>
          <span className="text-lg font-bold tabular-nums">{formatNumero(manga)}</span>
        </li>
      )}
      {lugares && (
        <li className={`${fila} border-t-2 border-suelo-300 bg-suelo-50`} data-testid="carga-total">
          <span className="min-w-0">
            <span className="block font-bold">Total</span>
            <span className="block text-sm text-suelo-600">
              {textoPotreros(lugares.potreros, lugares.conGanado)} · {formatNumero(lugares.hectareas)} ha
              {lugares.aConfirmar > 0 && ` (${lugares.aConfirmar} sin ha confirmadas)`}
            </span>
          </span>
          {total != null && <span className="shrink-0 text-lg font-bold tabular-nums">{formatNumero(total)}</span>}
        </li>
      )}
    </ul>
  );
}

// "7 potreros · 5 con ganado"
export const textoPotreros = (total, conGanado) =>
  `${formatNumero(total)} ${total === 1 ? 'potrero' : 'potreros'}${conGanado != null ? ` · ${formatNumero(conGanado)} con ganado` : ''}`;

export const AYUDA_CARGA = 'Cabezas por hectárea de cada grupo. Se calcula solo con los potreros que tienen hectáreas confirmadas (con área utilizable, sobre esa área). Tocá un grupo para ver sus potreros.';
