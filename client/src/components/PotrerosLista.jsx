import { useMemo } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { UsoBadge, aprox, cabezasPorCategoria, formatDiaMes, lotesConCabezas, formatNumero } from './pecuaria';
import { PastoMarca } from './PastoSelector';
import { diasCortos, ordenDescanso, ordenPasto, textoDescanso } from './pasto';
import { porEstanciaYPlanilla } from '../hooks/usePotreros';
import { TituloOrdenable, celda } from './tabla';
import PanelFiltros, { DestinoBotonFiltros } from './PanelFiltros';
import Icono from './Icono';
import { filtrarBusqueda, textosPotrero } from './busqueda';
import { EsqueletoTabla } from './Esqueleto';
import { cerrarTecladoConEnter } from '../hooks/useTeclado';
import { RESERVA_FLOTANTES } from './flotantes';
import { ESTILO_TONO, conRaza, marcaRaza, nombreFiltro, potrerosConRaza, textoRaza } from './razas';
import { useRaza } from '../context/RazaContext';

const ordenNatural = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });

const GRUPOS = [
  ['', 'Todos'],
  ['CN', 'CN'],
  ['VERDEO', 'Verdeos'],
  ['CORRAL', 'Corral'],
  ['OTRO', 'Otros'],
];
const ANIMALES = [
  ['', 'Todos'],
  ['con', 'Con animales'],
  ['vacios', 'Vacíos'],
];
// El último pasto anotado (26/11).
const PASTOS = [
  ['', 'Todos'],
  ['BAJO', 'Bajo'],
  ['MEDIO', 'Medio'],
  ['ALTO', 'Alto'],
  ['sin', 'Sin dato'],
];
const hoyISO = () => new Date().toLocaleDateString('sv-SE');

// Columnas de la tabla: [clave, título, derecha, valor para ordenar, dónde se ve].
// Las de números se ordenan primero de mayor a menor. Ninguna tabla tiene
// scroll de costado (pedido de Diego, 02/12; lista aprobada en
// docs/superpowers/specs/2026-12-02-mejoras-diseno-propuesta.md §1):
//   'ambos'  siempre;
//   'tablet' de la tablet para arriba (en el celular su dato va debajo del nombre);
//   'ancha'  solo si la tabla tiene lugar (la compu con los filtros cerrados):
//            se mide la caja de la tabla, no la pantalla (consulta de contenedor).
// Cuando falta lugar se sacan, en orden: Categorías (pasa debajo del nombre),
// Uso (debajo del nombre) y Pasto (la letra, al lado del uso; el descanso va
// en Cab. de un potrero vacío).
const COLUMNAS = [
  ['potrero', 'Potrero', false, null, 'ambos'],
  ['uso', 'Uso', false, (p) => p.usoActual?.nombre ?? null, 'tablet'],
  // Raza (04/12): solo si algún potrero tiene Wagyu (en el celular, la marca
  // [W] al lado del uso). "Wagyu", "General" o "Mixto · 40 Wagyu".
  ['raza', 'Raza', false, (p) => textoRaza(p.stock?.lotes) || null, 'tablet'],
  ['hectareas', 'ha', true, (p) => (p.hectareasAConfirmar ? null : p.hectareas), 'ambos'],
  ['cabezas', 'Cabezas', true, (p) => p.stock?.cabezas ?? 0, 'ambos'],
  ['categorias', 'Categorías', false, (p) => (p.stock?.cabezas ? cabezasPorCategoria(p.stock.lotes) : null), 'ancha'],
  // Pasto (26/11) y descanso en una sola columna compacta (fase 2 del diseño,
  // 02/12): "M 12 d" (descansa) o "M en uso 4 d". Ordena por la altura y, a
  // igual altura, primero el que descansa hace más.
  ['pasto', 'Pasto', false, (p) => ordenPastoYDescanso(p), 'tablet'],
  ['peso', 'Peso prom.', true, (p) => pesoPromedio(p), 'ambos'],
  ['kgHa', 'kg/ha', true, (p) => (p.stock?.kilosCompletos && p.stock?.cabezas ? (p.stock.kgPvHa ?? null) : null), 'ambos'],
  // cab/ha va al final, con la barra de carga (reemplazó a UG/ha: pedido de Diego, 24/11).
  ['cabHa', 'cab/ha', true, (p) => (p.stock?.cabezas ? (p.stock.cabHa ?? null) : null), 'ambos'],
];
// Títulos cortos donde el lugar es poco (celular y tablet).
const TITULO_CORTO = { cabezas: 'Cab.', peso: 'Peso' };
// La caja de la tabla es un contenedor (@container): "ancha" = 62rem o más.
const VISTA = { ambos: '', tablet: 'hidden md:table-cell', ancha: 'hidden @min-[62rem]:table-cell' };
const SOLO_COMPU = VISTA.tablet;
const SOLO_ANCHA = VISTA.ancha;
// Lo que va debajo del nombre cuando su columna no está.
const SIN_ANCHA = '@min-[62rem]:hidden';
// Las filas, todas del mismo alto y con todo centrado (pedido de Diego, 19/11):
// en el celular tres líneas (nombre, uso y qué hay; lo que no entra se corta
// con "…"), en la tablet dos (nombre y qué hay) y con la tabla ancha una.
const celdaFila = celda.replace('align-top', 'align-middle');
const ALTO_FILA = 'h-[4.5rem] md:h-12 @min-[62rem]:h-10';
// La tabla tiene ancho fijo en todos los tamaños (table-fixed): las columnas
// de números con su ancho, y Potrero (y Categorías, si está) lo que queda; lo
// que no entra se corta con "…" adentro de la celda, nunca con scroll.
const ANCHO = {
  potrero: '@min-[62rem]:w-40',
  uso: 'md:w-28 @min-[62rem]:w-32',
  raza: 'md:w-24 @min-[62rem]:w-36',
  hectareas: 'w-11 md:w-16 @min-[62rem]:w-20',
  cabezas: 'w-[3.25rem] md:w-16 @min-[62rem]:w-20',
  pasto: 'md:w-24 @min-[62rem]:w-36',
  peso: 'w-11 md:w-14 @min-[62rem]:w-20',
  kgHa: 'w-12 md:w-14 @min-[62rem]:w-20',
  cabHa: 'w-[3.25rem] md:w-24 @min-[62rem]:w-28',
};
// Ordenan de mayor a menor la primera vez (descanso: las direcciones viejas ?orden=descanso).
const NUMERICAS = new Set(['hectareas', 'cabezas', 'peso', 'kgHa', 'cabHa', 'descanso']);

// Mientras carga (27/11): la misma tabla, vacía, con barras grises (también
// al tirar para actualizar). Sirve también para Corrales (forma parecida).
export function EsqueletoPotreros() {
  const columnas = COLUMNAS.filter(([clave]) => clave !== 'raza').map(([clave, , derecha, , vista]) => ({
    clave,
    clase: `${VISTA[vista]} ${ANCHO[clave] ?? ''}`,
    derecha,
    dosLineas: clave === 'potrero',
  }));
  return <EsqueletoTabla columnas={columnas} filas={12} claseFila={ALTO_FILA} testId="esqueleto-potreros" />;
}
// Las direcciones viejas (?orden=carga, ?orden=ugHa) siguen andando.
const ALIAS_ORDEN = { nombre: 'potrero', carga: 'cabHa', ugHa: 'cabHa' };
// Órdenes que no tienen columna propia: los días de descanso (antes tenían su
// columna; ?orden=descanso sigue andando).
const ORDEN_EXTRA = { descanso: (p) => ordenDescanso(p.descanso) };

// La columna Pasto ordena por la altura (Bajo < Medio < Alto) y, a igual
// altura, primero el que descansa hace más. Sin pasto ni descanso, null.
export function ordenPastoYDescanso(p) {
  const altura = ordenPasto(p.pasto);
  const descanso = p.llevaPasto === false ? null : ordenDescanso(p.descanso);
  if (altura == null && descanso == null) return null;
  return (altura ?? 0) * 100_000 - Math.max(-99_999, Math.min(99_999, descanso ?? -99_999)) / 1_000_000;
}

// El texto de la columna Pasto al pasar el mouse: la altura con su fecha y el descanso.
function tituloPasto(p) {
  const partes = [];
  if (p.pasto) partes.push(`Pasto ${p.pasto.altura.toLowerCase()}, anotado el ${formatDiaMes(p.pasto.fecha, hoyISO())}`);
  if (p.llevaPasto !== false && p.descanso) partes.push(textoDescanso(p.descanso));
  return partes.join(' · ') || undefined;
}

// Lo que hay en el potrero, para la línea de abajo del celular: con una sola
// categoría, el nombre (el número ya está en Cabezas); con varias, cuántas de
// cada una.
export function categoriasCortas(lotes = []) {
  const categorias = new Set(lotes.filter((l) => l.cabezas > 0).map((l) => l.categoria));
  if (categorias.size === 0) return '';
  if (categorias.size === 1) return [...categorias][0];
  return cabezasPorCategoria(lotes);
}

// Peso promedio del potrero (kilos ÷ cabezas). Si a algún lote le falta el
// peso, no hay promedio.
export const pesoPromedio = (p) => (p.stock?.cabezas && p.stock.kilosCompletos && p.stock.kilos != null ? p.stock.kilos / p.stock.cabezas : null);

// Un corral (feedlot) sin uso de suelo cargado se muestra como "Corral".
// La Manga (operaciones, fase 4) va primera de su estancia, sin uso ni hectáreas.
const esLaManga = (p) => p.tipo === 'MANGA';
const usoDe = (p) => p.usoActual ?? (p.tipo === 'CORRAL' ? { nombre: 'Corral', grupo: 'CORRAL' } : esLaManga(p) ? { nombre: 'Manga', grupo: 'MANGA' } : null);
const grupoDe = (p) => (p.tipo === 'CORRAL' ? 'CORRAL' : esLaManga(p) ? 'MANGA' : (p.usoActual?.grupo ?? 'OTRO'));
const incompleto = (p) => !esLaManga(p) && (p.hectareasAConfirmar || (p.stock && !p.stock.kilosCompletos));

// Ordena los potreros por una columna. "Potrero" sigue el orden de la planilla
// (con "Todas las estancias", primero por estancia); en las demás, a igualdad,
// por nombre. Los que no tienen el dato van siempre al final.
export function ordenarPotreros(lista, { col, dir }) {
  const porNombre = porEstanciaYPlanilla;
  const signo = dir === 'asc' ? 1 : -1;
  const valor = COLUMNAS.find(([c]) => c === col)?.[3] ?? ORDEN_EXTRA[col];
  if (!valor) return [...lista].sort((a, b) => porNombre(a, b) * signo);
  return [...lista].sort((a, b) => {
    const x = valor(a);
    const y = valor(b);
    if (x == null || y == null) return (x == null) - (y == null) || porNombre(a, b);
    const c = typeof x === 'number' ? x - y : ordenNatural.compare(x, y);
    return c * signo || porNombre(a, b);
  });
}

// Lista de potreros como una tabla tipo Excel (pedido de Diego, 19/11), con
// filtros, totales abajo y todos los potreros juntos (sin paginado: pedido de
// Diego, 24/11; se baja con el dedo). Los filtros y el orden viven en la
// dirección (?grupo=VERDEO&orden=cabezas): al volver de
// un potrero siguen puestos. todas: "Todas las estancias" elegido arriba (cada
// potrero con la sigla de su estancia).
// agregar: la ruta de "Agregar potrero" (el botón + de abajo), si puede.
export default function PotrerosLista({ potreros, todas = false, agregar = null }) {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  // La raza es el filtro de toda la app (botón T / G / R de arriba, 04/12).
  const { raza } = useRaza();
  const ordenUrl = params.get('orden') ?? 'potrero';
  const col = ALIAS_ORDEN[ordenUrl] ?? ordenUrl;
  const f = {
    q: params.get('q') ?? '',
    grupo: params.get('grupo') ?? '',
    uso: params.get('uso') ?? '',
    animales: params.get('animales') ?? '',
    categoria: params.get('categoria') ?? '',
    pasto: params.get('pasto') ?? '',
    raza: raza ?? '',
    incompletos: params.get('incompletos') === '1',
    orden: { col, dir: params.get('dir') ?? (NUMERICAS.has(col) ? 'desc' : 'asc') },
  };
  const poner = (cambios) =>
    setParams(
      (actual) => {
        const nuevo = new URLSearchParams(actual);
        // ?pagina= de cuando había paginado: ya no se usa.
        nuevo.delete('pagina');
        for (const [k, v] of Object.entries(cambios)) v ? nuevo.set(k, v) : nuevo.delete(k);
        return nuevo;
      },
      { replace: true },
    );
  const ordenarPor = (c) => {
    const porDefecto = NUMERICAS.has(c) ? 'desc' : 'asc';
    const dir = f.orden.col === c ? (f.orden.dir === 'asc' ? 'desc' : 'asc') : porDefecto;
    poner({ orden: c === 'potrero' ? '' : c, dir: dir === porDefecto ? '' : dir });
  };
  // Al cambiar de grupo, el uso elegido sigue solo si es de ese grupo.
  const usoDelGrupo = (grupo) =>
    f.uso && (!grupo || potreros.some((p) => p.usoActual?.nombre === f.uso && grupoDe(p) === grupo)) ? f.uso : '';
  const activos = [f.q, f.grupo, f.uso, f.animales, f.categoria, f.pasto, f.incompletos].filter(Boolean).length;
  // Raza (04/12): con Wagyu en la lista, la columna y la marca [W]. El filtro
  // no va en el panel: es el de toda la app y no cuenta como filtro de acá.
  const hayRaza = useMemo(() => potrerosConRaza(potreros), [potreros]);
  const columnas = hayRaza || f.raza ? COLUMNAS : COLUMNAS.filter(([c]) => c !== 'raza');
  // Con una raza elegida, cada potrero cuenta solo esa raza (sus lotes, sus
  // cabezas, su peso y su carga); el que no la tiene no aparece.
  const lista = useMemo(() => potreros.map((p) => conRaza(p, f.raza)), [potreros, f.raza]);
  const hayFiltros = activos > 0 || Boolean(f.raza);
  // El buscador está a la vista (arriba de la tabla): el número del botón
  // Filtros y "Limpiar filtros" son solo los del panel (la búsqueda queda).
  const activosPanel = activos - (f.q ? 1 : 0);
  const limpiar = () => setParams(f.q ? { q: f.q } : {}, { replace: true });

  // Las categorías que hay hoy en el campo, para el filtro.
  const categorias = useMemo(() => {
    const m = new Map();
    for (const p of potreros) for (const l of p.stock?.lotes ?? []) m.set(String(l.categoriaId), l.categoria);
    return [...m].sort((a, b) => a[1].localeCompare(b[1]));
  }, [potreros]);

  // Los usos de suelo que hay hoy (Sorgo, Raigrás, Avena…), para el filtro.
  // Con un grupo elegido, solo los de ese grupo.
  const usos = useMemo(() => {
    const nombres = new Set(potreros.filter((p) => p.usoActual?.nombre && (!f.grupo || grupoDe(p) === f.grupo)).map((p) => p.usoActual.nombre));
    return [...nombres].sort(ordenNatural.compare).map((n) => [n, n]);
  }, [potreros, f.grupo]);

  const visibles = useMemo(() => {
    const filtrados = lista.filter((p) => {
      const lotes = p.stock?.lotes ?? [];
      const cabezas = p.stock?.cabezas ?? 0;
      if (f.grupo && grupoDe(p) !== f.grupo) return false;
      if (f.uso && p.usoActual?.nombre !== f.uso) return false;
      if (f.animales === 'con' && cabezas === 0) return false;
      if (f.animales === 'vacios' && cabezas > 0) return false;
      if (f.categoria && !lotes.some((l) => String(l.categoriaId) === f.categoria)) return false;
      if (f.raza && !lotes.some((l) => l.cabezas > 0)) return false;
      if (f.pasto === 'sin' && p.pasto) return false;
      if (f.pasto && f.pasto !== 'sin' && p.pasto?.altura !== f.pasto) return false;
      if (f.incompletos && !incompleto(p)) return false;
      return true;
    });
    // La búsqueda va al final: busca en todo el potrero y, si no hay nada
    // preciso, muestra lo que se parece (busqueda.js).
    const encontrados = filtrarBusqueda(filtrados, f.q, textosPotrero);
    return ordenarPotreros(encontrados, f.orden);
  }, [lista, todas, f.q, f.grupo, f.uso, f.animales, f.categoria, f.pasto, f.raza, f.incompletos, f.orden.col, f.orden.dir]);

  // Lo que suma lo filtrado. Con una categoría elegida, cuenta solo esa.
  const resumen = useMemo(() => {
    const deCategoria = (p) =>
      (p.stock?.lotes ?? []).filter((l) => !f.categoria || String(l.categoriaId) === f.categoria).reduce((s, l) => s + l.cabezas, 0);
    const cabezas = visibles.reduce((s, p) => s + deCategoria(p), 0);
    // La Manga suma sus cabezas al Total, no a las hectáreas ni a la carga.
    const enPotreros = visibles.filter((p) => !esLaManga(p));
    const hectareas = enPotreros.reduce((s, p) => s + (p.hectareasAConfirmar ? 0 : (p.hectareas ?? 0)), 0);
    // La carga usa el área utilizable de cada potrero (si no tiene, sus hectáreas).
    const haCarga = enPotreros.reduce((s, p) => s + (p.areaUtilizable ?? (p.hectareasAConfirmar ? 0 : (p.hectareas ?? 0))), 0);
    const cabezasCarga = enPotreros.reduce((s, p) => s + deCategoria(p), 0);
    // Peso promedio de lo filtrado: solo los lotes que tienen peso.
    let conPeso = 0;
    let kilos = 0;
    for (const p of visibles)
      for (const l of p.stock?.lotes ?? [])
        if (l.pesoPromedioKg && (!f.categoria || String(l.categoriaId) === f.categoria)) {
          conPeso += l.cabezas;
          kilos += l.cabezas * l.pesoPromedioKg;
        }
    return { cabezas, hectareas, cabHa: haCarga > 0 ? cabezasCarga / haCarga : null, peso: conPeso ? kilos / conPeso : null };
  }, [visibles, f.categoria]);
  const nombreCategoria = [categorias.find(([id]) => id === f.categoria)?.[1], f.raza && nombreFiltro(f.raza)].filter(Boolean).join(' · ') || null;
  // La barra de carga (cab/ha) se llena según el potrero más cargado de la estancia.
  const cargaMaxima = useMemo(
    () => Math.max(0, ...lista.filter((p) => p.stock?.cabezas && p.stock?.cabHa != null).map((p) => p.stock.cabHa)),
    [lista],
  );
  const pie = `${celda} sticky bottom-0 border-t-2 border-t-suelo-300 bg-suelo-100`;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PanelFiltros activos={activosPanel} onLimpiar={limpiar} compacto>
        {/* Los grupos bajan de renglón si no entran (nada de scroll de costado). */}
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Grupo de uso de suelo">
          {GRUPOS.map(([valor, texto]) => (
            <Chip key={texto} activo={f.grupo === valor} onClick={() => poner({ grupo: valor, uso: usoDelGrupo(valor) })}>
              {texto}
            </Chip>
          ))}
        </div>
        <div className="grid grid-cols-1 gap-2">
          <Select etiqueta="Uso" valor={f.uso} onChange={(v) => poner({ uso: v })} opciones={[['', 'Todos'], ...usos]} />
          <Select etiqueta="Categoría" valor={f.categoria} onChange={(v) => poner({ categoria: v })} opciones={[['', 'Todas'], ...categorias]} />
          <Select etiqueta="Animales" valor={f.animales} onChange={(v) => poner({ animales: v })} opciones={ANIMALES} />
          <Select etiqueta="Pasto (el último anotado)" valor={f.pasto} onChange={(v) => poner({ pasto: v })} opciones={PASTOS} />
        </div>
        <label className="flex min-h-11 items-center gap-3 text-sm text-suelo-700">
          <input type="checkbox" className="h-5 w-5 shrink-0 accent-campo-600" checked={f.incompletos} onChange={(e) => poner({ incompletos: e.target.checked ? '1' : '' })} />
          Solo con datos incompletos (sin hectáreas o sin peso)
        </label>
      </PanelFiltros>

      {visibles.length === 0 ? (
        <p className="rounded-lg border border-dashed border-suelo-300 p-6 text-center text-suelo-600">Ningún potrero cumple esos filtros.</p>
      ) : (
        // La caja ocupa el alto libre; la tabla scrollea adentro (títulos y Total fijos).
        <div className="@container flex min-h-0 flex-1 flex-col" data-testid="caja-potreros">
          {/* Qué quieren decir las letras del pasto (12/12), si hay alguna. */}
          {visibles.some((p) => p.pasto) && (
            <p className="mb-1 shrink-0 text-xs text-suelo-600 acostado:hidden" data-testid="leyenda-pasto">
              Pasto: B = bajo · M = medio · A = alto
            </p>
          )}
          <div className="min-h-0 overflow-y-auto overflow-x-hidden rounded-lg border border-suelo-300 bg-superficie" data-testid="tabla-potreros">
            <table className="w-full table-fixed border-separate border-spacing-0 text-left text-[15px]">
              <thead className="text-xs text-suelo-600">
                <tr>
                  {columnas.map(([c, titulo, derecha, , vista], i) => (
                    <TituloOrdenable
                      key={c}
                      col={c}
                      titulo={
                        TITULO_CORTO[c] ? (
                          <>
                            <span className="hidden @min-[62rem]:inline">{titulo}</span>
                            <span className="@min-[62rem]:hidden">{TITULO_CORTO[c]}</span>
                          </>
                        ) : (
                          titulo
                        )
                      }
                      orden={f.orden}
                      onOrdenar={ordenarPor}
                      derecha={derecha}
                      fija={i === 0}
                      className={`${VISTA[vista]} ${ANCHO[c] ?? ''} overflow-hidden`}
                    />
                  ))}
                </tr>
              </thead>
              <tbody>
                {visibles.map((p, n) => (
                  <PotreroFila key={p.id} potrero={p} todas={todas} par={n % 2 === 1} cargaMaxima={cargaMaxima} conRaza={columnas.length === COLUMNAS.length} onAbrir={() => navigate(`/pecuaria/potreros/${p.id}`)} />
                ))}
              </tbody>
              {/* Acostado, sin el Total: más lugar para los potreros. */}
              <tfoot className="acostado:hidden">
                <tr className="font-semibold">
                  <td className={`${pie} left-0 z-20`}>
                    Total{hayFiltros ? ' filtrado' : ''}
                    <span className="text-xs font-normal text-suelo-600 md:hidden">
                      {' · '}
                      {hayFiltros ? `${visibles.length} de ${potreros.length} potreros` : `${visibles.length} potreros`}
                      {nombreCategoria && ` · ${nombreCategoria}`}
                    </span>
                  </td>
                  <td className={`${pie} ${SOLO_COMPU} z-10 truncate whitespace-nowrap font-normal text-suelo-600`} title={`${visibles.length} de ${potreros.length} potreros`}>
                    {hayFiltros ? `${visibles.length} de ${potreros.length}` : `${visibles.length} potreros`}
                  </td>
                  {columnas.length === COLUMNAS.length && <td className={`${pie} ${SOLO_COMPU} z-10 truncate font-normal text-suelo-600`}>{f.raza ? nombreFiltro(f.raza) : ''}</td>}
                  <td className={`${pie} z-10 text-right tabular-nums`}>{formatNumero(resumen.hectareas)}</td>
                  <td className={`${pie} z-10 text-right tabular-nums`}>{formatNumero(resumen.cabezas)}</td>
                  <td className={`${pie} ${SOLO_ANCHA} z-10 truncate font-normal text-suelo-600`}>{nombreCategoria ?? 'cabezas'}</td>
                  <td className={`${pie} ${SOLO_COMPU} z-10`} />
                  <td className={`${pie} z-10 text-right tabular-nums`}>{resumen.peso == null ? '—' : formatNumero(resumen.peso, 0)}</td>
                  <td className={`${pie} z-10`} />
                  <td className={`${pie} z-10 text-right tabular-nums`}>{resumen.cabHa == null ? '—' : formatNumero(resumen.cabHa, 2)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}
      <BarraBuscar valor={f.q} onCambiar={(q) => poner({ q })} placeholder="Buscar potrero o lote…" agregar={agregar} />
    </div>
  );
}

// Abajo de la tabla, cerca del pulgar (pedido de Diego, 24/11): el buscador
// ocupa el ancho y el botón Filtros va a la derecha. Con pocas filas (o
// ninguna) queda igual abajo de todo (mt-auto). También la usa la tabla de
// Corrales.
export function BarraBuscar({ valor, onCambiar, placeholder, agregar }) {
  return (
    <div className={`mt-auto flex shrink-0 items-center gap-2 pt-2 ${RESERVA_FLOTANTES} acostado:hidden`} data-testid="barra-potreros">
      <div className="relative min-w-0 flex-1">
        <Icono nombre="buscar" className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-suelo-400" />
        <input
          type="text"
          inputMode="search"
          enterKeyHint="search"
          value={valor}
          onChange={(e) => onCambiar(e.target.value)}
          onKeyDown={cerrarTecladoConEnter}
          // En la barra, solo "Buscar": el texto largo no entra a 360 px (bloque 9).
          placeholder="Buscar"
          aria-label={placeholder.replace('…', '')}
          className={`block h-11 w-full rounded-md border border-suelo-300 bg-superficie pl-8 text-sm ${valor ? 'pr-10' : 'pr-2'} text-suelo-900 placeholder-suelo-500 outline-none focus:border-campo-500 focus:ring-2 focus:ring-campo-500/40`}
        />
        {valor && (
          <button
            type="button"
            onClick={() => onCambiar('')}
            aria-label="Borrar la búsqueda"
            className="absolute right-0 top-1/2 flex h-11 w-10 -translate-y-1/2 items-center justify-center rounded text-suelo-500 hover:bg-suelo-100 hover:text-suelo-800"
          >
            <Icono nombre="cerrar" className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
      <DestinoBotonFiltros />
      {agregar && (
        <Link
          to={agregar}
          aria-label="Agregar potrero"
          title="Agregar potrero"
          data-testid="agregar-potrero"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md border border-suelo-300 bg-superficie text-xl leading-none text-campo-700 hover:border-campo-500"
        >
          +
        </Link>
      )}
    </div>
  );
}

export function Chip({ activo, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={activo}
      className={`shrink-0 rounded-full px-3 py-1 text-sm ${activo ? 'bg-boton text-white' : 'bg-suelo-200/70 text-suelo-700 hover:bg-suelo-300/60'}`}
    >
      {children}
    </button>
  );
}

export function Select({ etiqueta, valor, onChange, opciones }) {
  return (
    <label className="block min-w-0 text-xs text-suelo-500">
      {etiqueta}
      <select
        value={valor}
        onChange={(e) => onChange(e.target.value)}
        className="mt-0.5 block w-full min-w-0 rounded-md border border-suelo-300 bg-superficie px-2 py-2 text-sm text-suelo-800"
      >
        {opciones.map(([v, t]) => (
          <option key={v} value={v}>
            {t}
          </option>
        ))}
      </select>
    </label>
  );
}

// Una fila: tocarla abre la ficha del potrero.
function PotreroFila({ potrero: p, todas, par, cargaMaxima, conRaza: conColRaza = false, onAbrir }) {
  const cabezas = p.stock?.cabezas ?? 0;
  const vacio = cabezas === 0;
  const fondo = par ? 'bg-suelo-50' : 'bg-superficie';
  const sinPeso = p.stock && cabezas > 0 && !p.stock.kilosCompletos;
  const celda = celdaFila;
  return (
    <tr onClick={onAbrir} className={`${ALTO_FILA} cursor-pointer hover:[&>td]:bg-campo-50 ${vacio ? 'text-suelo-500' : ''}`}>
      <td className={`${celda} ${fondo} sticky left-0 z-[5] overflow-hidden font-semibold`}>
        {/* Arriba el nombre; abajo, el uso (en el celular) y qué hay (si no
            está la columna Categorías). Lo que no entra se corta con "…". */}
        <div className="flex min-w-0 items-center gap-1.5 whitespace-nowrap">
          <Link to={`/pecuaria/potreros/${p.id}`} onClick={(e) => e.stopPropagation()} className="shrink-0 text-campo-700 hover:underline">
            {todas && p.campo?.sigla && <span className="mr-1 font-normal text-suelo-500">{p.campo.sigla}</span>}
            {p.nombre}
          </Link>
          {p.tipo === 'CORRAL' && <span className="shrink-0 text-xs font-medium text-amber-800">corral</span>}
          {/* Raza (04/12): al lado del nombre, donde sobra lugar (pedido de Diego). */}
          <MarcaRaza lotes={p.stock?.lotes} />
        </div>
        {/* Debajo, en renglones propios: el uso y lo que hay (pedido de Diego, 19/11). */}
        <div className={`mt-0.5 text-xs font-normal leading-4 text-suelo-600 ${SIN_ANCHA}`} data-testid="linea-celular">
          <div className="flex min-w-0 items-center gap-1 md:hidden">
            <UsoBadge uso={usoDe(p)} chico />
            {p.pasto && <PastoMarca valor={p.pasto.altura} corta />}
          </div>
          <span className="mt-0.5 block break-words md:mt-0 md:truncate">{vacio ? (p.usoActual?.grupo === 'OTRO' ? '' : 'vacío') : categoriasCortas(p.stock.lotes)}</span>
        </div>
      </td>
      <td className={`${celda} ${fondo} ${SOLO_COMPU} overflow-hidden whitespace-nowrap`}>
        <UsoBadge uso={usoDe(p)} />
      </td>
      {conColRaza && (
        <td className={`${celda} ${fondo} ${SOLO_COMPU} overflow-hidden`} data-testid="celda-raza">
          <TextoRaza lotes={p.stock?.lotes} />
        </td>
      )}
      {/* Hectáreas, también en el celular (pedido de Diego, 24/11): ahí sin decimales. */}
      <td className={`${celda} ${fondo} whitespace-nowrap text-right tabular-nums`} data-testid="celda-ha">
        {esLaManga(p) ? (
          '—'
        ) : p.hectareasAConfirmar ? (
          <span className="text-xs text-amber-800">
            <span className="hidden @min-[62rem]:inline">a confirmar</span>
            <span className="@min-[62rem]:hidden">?</span>
          </span>
        ) : p.areaUtilizable != null ? (
          // Con área utilizable: "40 de 50" (la carga se calcula sobre 40). En el celular, "de 50" abajo.
          <span title="Área utilizable de las hectáreas del potrero">
            <Ha valor={p.areaUtilizable} />{' '}
            <span className="block text-xs text-suelo-500 @min-[62rem]:inline">
              de <Ha valor={p.hectareas} />
            </span>
          </span>
        ) : (
          <Ha valor={p.hectareas} />
        )}
      </td>
      <td className={`${celda} ${fondo} whitespace-nowrap text-right font-semibold tabular-nums`}>
        {!vacio ? (
          formatNumero(cabezas)
        ) : p.llevaPasto !== false && p.descanso && !p.descanso.conGanado ? (
          // Vacío: en el celular, cuánto hace que descansa (desde la tablet va en la columna Pasto).
          <>
            <span className="hidden md:inline">—</span>
            <span className="block text-xs font-normal leading-4 text-campo-700 md:hidden" title="Días de descanso" data-testid="descanso-celular">
              desc.
              <br />
              {diasCortos(p.descanso)}
            </span>
          </>
        ) : (
          '—'
        )}
      </td>
      <td className={`${celda} ${fondo} ${SOLO_ANCHA} overflow-hidden`}>
        <div className="truncate" title={vacio ? undefined : [cabezasPorCategoria(p.stock.lotes), lotesConCabezas(p.stock.lotes), p.stock.partidasTexto].filter(Boolean).join(' · ')}>
          {vacio ? <span className="text-suelo-500">vacío</span> : cabezasPorCategoria(p.stock.lotes)}
          {/* Los lotes que hay, con sus cabezas ("26-07 · 100 cab"). */}
          {!vacio && (
            <span className="text-xs text-suelo-500" data-testid="lotes-potrero">
              {' · '}
              {lotesConCabezas(p.stock.lotes)}
            </span>
          )}
          {/* De qué partidas son ("30 del 26 y 10 del 27"); nada si no se sabe. */}
          {!vacio && p.stock.partidasTexto && (
            <span className="text-xs text-suelo-500" data-testid="partidas-potrero">
              {' · '}
              {p.stock.partidasTexto}
            </span>
          )}
        </div>
      </td>
      {/* Pasto y descanso juntos, compactos (fase 2 del diseño, 02/12): la letra
          y los días (en verde si descansa; "en uso" si tiene ganado). La fecha
          del pasto, al pasar el mouse. Con la tabla angosta, los días debajo. */}
      <td className={`${celda} ${fondo} ${SOLO_COMPU} overflow-hidden whitespace-nowrap`} data-testid="celda-pasto" title={tituloPasto(p)}>
        <span className="flex flex-col items-start gap-0.5 @min-[62rem]:flex-row @min-[62rem]:items-center @min-[62rem]:gap-1.5">
          {p.pasto ? <PastoMarca valor={p.pasto.altura} corta title={tituloPasto(p)} /> : !p.descanso || p.llevaPasto === false ? <span className="text-suelo-400">—</span> : null}
          {p.llevaPasto !== false && p.descanso && (
            <span className={`text-xs leading-4 ${p.descanso.conGanado ? 'text-suelo-500' : 'font-medium text-campo-700'}`} data-testid="descanso">
              {p.descanso.conGanado ? `en uso ${diasCortos(p.descanso)}` : diasCortos(p.descanso)}
            </span>
          )}
        </span>
      </td>
      <td className={`${celda} ${fondo} whitespace-nowrap text-right tabular-nums`}>
        {pesoPromedio(p) == null ? '—' : aprox(p.stock.kilosEstimados, formatNumero(pesoPromedio(p), 0))}
      </td>
      <td className={`${celda} ${fondo} whitespace-nowrap text-right tabular-nums`}>
        {vacio || sinPeso || p.stock?.kgPvHa == null ? '—' : aprox(p.stock.kilosEstimados, formatNumero(p.stock.kgPvHa, 0))}
      </td>
      <td className={`${celda} ${fondo} text-right tabular-nums`}>
        {/* En el celular el número y debajo la barra de carga; en la compu, al lado. */}
        <span className="flex flex-col items-end gap-1.5 md:flex-row md:items-center md:justify-end">
          {vacio || p.stock?.cabHa == null ? '—' : formatNumero(p.stock.cabHa, 2)}
          {!vacio && p.stock?.cabHa != null && cargaMaxima > 0 && (
            <span className="block h-1.5 w-full max-w-12 overflow-hidden rounded-full bg-suelo-200/70 md:w-10" aria-hidden="true" data-testid="barra-carga">
              <span className="block h-full rounded-full bg-campo-500" style={{ width: `${Math.min(100, (p.stock.cabHa / cargaMaxima) * 100)}%` }} />
            </span>
          )}
        </span>
      </td>
    </tr>
  );
}

// La marca de raza (04/12), al lado del nombre: "W" si el potrero es todo
// Wagyu, "W 40" si está mezclado (las cabezas Wagyu); sin Wagyu, nada. Desde
// la tablet está la columna Raza: ahí no se repite.
export function MarcaRaza({ lotes }) {
  const marca = marcaRaza(lotes);
  if (!marca) return null;
  return (
    <span className={`shrink-0 rounded border px-1 text-[11px] font-semibold leading-4 md:hidden ${ESTILO_TONO.raza}`} title="De raza" data-testid="marca-raza">
      {marca}
    </span>
  );
}

// La columna Raza (compu): "Wagyu" en trigo, "General" gris, "Mixto · 40 Wagyu".
function TextoRaza({ lotes }) {
  const texto = textoRaza(lotes);
  if (!texto) return <span className="text-suelo-400">—</span>;
  return (
    <span className={`inline-block max-w-full truncate rounded border px-1.5 text-xs font-medium leading-5 ${ESTILO_TONO[texto === 'General' ? 'general' : 'raza']}`} title={texto}>
      {texto}
    </span>
  );
}

// Hectáreas: con dos decimales con la tabla ancha y sin decimales si no.
function Ha({ valor }) {
  return (
    <>
      <span className="hidden @min-[62rem]:inline">{formatNumero(valor, 2)}</span>
      <span className="@min-[62rem]:hidden">{formatNumero(valor, 0)}</span>
    </>
  );
}
