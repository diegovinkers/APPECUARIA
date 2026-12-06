// Resumen de un campo, como la tabla que arma el encargado: cada categoría
// repartida en CN / Verdeos / Corral (y Otro, que solo suma al total), con el
// último dato de cada potrero. Más la carga de cada grupo.
// El grupo de un potrero sale de su uso de suelo vigente; un corral (tipo
// CORRAL) es siempre Corral. Nada se guarda calculado.
// Un feedlot (confinamiento) tiene otra tabla: las categorías por etapa del
// encierre (feedlot.service.js: resumenPorEtapas).
import { prisma } from '../db.js';
import { notFound } from '../errors.js';
import { calcularPotrero, hectareasDeCarga } from './calculos.js';
import { findCampo } from './lugares.repository.js';
import { parametrosCarga } from './stock.service.js';
import { fechaISO } from './importaciones.service.js';
import { resumenFeedlotCampo, resumenFeedlots } from './feedlot.service.js';
import { esManga } from './manga.js';
import { coincideRaza, listarRazas, porRaza } from './razas.js';

// MANGA: el área común de la estancia (diseño 2026-11-30-operaciones §5.1).
// Suma al Total y al valor; no a la carga por hectárea ni a los potreros.
export const GRUPOS = ['CN', 'VERDEO', 'CORRAL', 'OTRO', 'MANGA'];
const vacio = () => ({ CN: 0, VERDEO: 0, CORRAL: 0, OTRO: 0, MANGA: 0, total: 0 });
const r2 = (n) => Math.round(n * 100) / 100;

// Las columnas de la tabla, para el front (mismo formato que las del feedlot).
// Corral y Otro solo aparecen si tienen animales.
export const COLUMNAS_ESTANCIA = [
  { clave: 'CN', nombre: 'CN', detalle: 'campo natural', grupo: true },
  { clave: 'VERDEO', nombre: 'Verdeos', detalle: 'pasturas sembradas (raigrás, avena, sorgo…)', grupo: true },
  { clave: 'CORRAL', nombre: 'Corral', soloSiHay: true, grupo: true },
  { clave: 'OTRO', nombre: 'Otro', soloSiHay: true, grupo: true },
  { clave: 'MANGA', nombre: 'Manga', detalle: 'el área común, antes y después de cada tarea', soloSiHay: true, grupo: false },
];

// raza (04/12): 'WAGYU' o 'GENERAL' cuenta solo esa raza (la tabla, el valor,
// la carga y las estancias); sin raza, todo. `razas` trae siempre las dos,
// para la tarjeta "Wagyu | General".
export async function resumenCampo(campoId, { raza = null } = {}) {
  const campo = await findCampo(campoId);
  if (!campo) throw notFound('Campo no encontrado');
  if (campo.tipo === 'CONFINAMIENTO') return resumenFeedlotCampo(campo, { raza });
  const { porCampo, ...r } = await resumen({ campoId: campo.id, activo: true }, raza);
  return { campo: { id: campo.id, sigla: campo.sigla, nombre: campo.nombre }, ...r };
}

// "Todas las estancias" (paso 4 del rediseño): la misma tabla sumando las
// estancias que el usuario puede ver (filtroCampos: undefined = todas), más
// una fila por estancia con sus cabezas, potreros y hectáreas.
// Con grupo 'feedlots', la de todos los feedlots, por etapa del encierre.
export async function resumenTodas(filtroCampos, grupo = 'estancias', { raza = null } = {}) {
  if (grupo === 'feedlots') return resumenFeedlots(filtroCampos, { raza });
  const campos = await prisma.campo.findMany({
    where: { activo: true, ...filtroCampos },
    select: { id: true, sigla: true, nombre: true },
    orderBy: [{ orden: 'asc' }, { sigla: 'asc' }],
  });
  const { porCampo, ...r } = await resumen({ campoId: { in: campos.map((c) => c.id) }, activo: true }, raza);
  const estancias = campos.map((c) => ({ ...c, ...(porCampo.get(c.id) ?? { potreros: 0, conGanado: 0, cabezas: 0, hectareas: 0, valorUsd: 0, valorCompleto: true }) }));
  return { campo: null, estancias, ...r };
}

async function resumen(where, raza = null) {
  const kg = await parametrosCarga();

  const potreros = await prisma.potrero.findMany({
    where,
    select: {
      campoId: true,
      tipo: true,
      hectareas: true,
      hectareasAConfirmar: true,
      areaUtilizable: true,
      usos: { where: { hasta: null }, orderBy: { desde: 'desc' }, take: 1, select: { usoSuelo: { select: { grupo: true } } } },
      versionesStock: {
        orderBy: [{ fecha: 'desc' }, { id: 'desc' }],
        take: 1,
        select: {
          fecha: true,
          lineas: { select: { cabezas: true, pesoPromedioKg: true, categoria: { select: { id: true, nombre: true, orden: true, raza: true } } } },
        },
      },
    },
  });

  const filas = new Map();
  // Las líneas de cada categoría, para su valor (cabezas × precio o kilos × precio).
  const lineasPorCategoria = new Map();
  const totales = vacio();
  const porCampo = new Map();
  const grupos = Object.fromEntries(GRUPOS.map((g) => [g, { potreros: 0, hectareas: 0, todas: [], conHa: [], total: 0, conGanado: 0, hectareasTotales: 0 }]));
  // Los potreros de la estancia (sin la Manga), con ganado o no (05/12, para
  // el dueño): así los totales de "Carga por grupo" cierran con los de arriba.
  const lugares = { potreros: 0, conGanado: 0, hectareas: 0, aConfirmar: 0 };
  let fecha = null;
  // Cada línea con su raza y su valor, de todas las razas (para `razas`).
  const deTodasLasRazas = [];

  for (const p of potreros) {
    const manga = esManga(p);
    const grupo = manga ? 'MANGA' : p.tipo === 'CORRAL' ? 'CORRAL' : (p.usos[0]?.usoSuelo.grupo ?? 'OTRO');
    // La estancia suma sus hectáreas; la carga por grupo, el área utilizable.
    const ha = !p.hectareasAConfirmar && p.hectareas != null ? Number(p.hectareas) : null;
    const haCarga = hectareasDeCarga(p);
    const [version] = p.versionesStock;
    const todas = (version?.lineas ?? []).map((l) => ({
      ...l,
      categoriaId: l.categoria.id,
      raza: l.categoria.raza,
      pesoPromedioKg: l.pesoPromedioKg == null ? null : Number(l.pesoPromedioKg),
    }));
    if (version && (!fecha || version.fecha > fecha)) fecha = version.fecha;
    if (!manga) {
      lugares.potreros++;
      lugares.hectareas += ha ?? 0;
      if (p.hectareasAConfirmar) lugares.aConfirmar++;
      grupos[grupo].total++;
      grupos[grupo].hectareasTotales += ha ?? 0;
    }
    for (const l of todas) {
      const v = calcularPotrero({ hectareas: null, hectareasAConfirmar: true, lineas: [l] }, kg);
      deTodasLasRazas.push({ raza: l.raza, cabezas: l.cabezas, valorUsd: v.valorUsd, valorCompleto: v.valorCompleto });
    }
    // Con una raza elegida, solo cuentan sus líneas, y un potrero sin
    // animales de esa raza no cuenta (ni sus hectáreas para la carga).
    const lineas = raza ? todas.filter((l) => coincideRaza(l.raza, raza)) : todas;
    const conGanado = lineas.some((l) => l.cabezas > 0);
    if (raza && !conGanado) continue;
    if (conGanado && !manga) {
      lugares.conGanado++;
      grupos[grupo].conGanado++;
    }

    const c = porCampo.get(p.campoId) ?? { potreros: 0, conGanado: 0, cabezas: 0, hectareas: 0, valorUsd: 0, valorCompleto: true };
    if (!manga) c.potreros++;
    if (!manga && conGanado) c.conGanado++;
    c.cabezas += lineas.reduce((n, l) => n + l.cabezas, 0);
    c.hectareas = r2(c.hectareas + (ha ?? 0));
    const valor = calcularPotrero({ hectareas: null, hectareasAConfirmar: true, lineas }, kg);
    c.valorUsd = r2(c.valorUsd + valor.valorUsd);
    c.valorCompleto &&= valor.valorCompleto;
    porCampo.set(p.campoId, c);

    const g = grupos[grupo];
    g.potreros++;
    g.todas.push(...lineas);
    if (haCarga) {
      g.hectareas += haCarga;
      g.conHa.push(...lineas);
    }

    for (const l of lineas) {
      if (!filas.has(l.categoria.id)) {
        filas.set(l.categoria.id, { orden: l.categoria.orden, categoriaId: l.categoria.id, categoria: l.categoria.nombre, ...vacio() });
      }
      const fila = filas.get(l.categoria.id);
      lineasPorCategoria.set(l.categoria.id, [...(lineasPorCategoria.get(l.categoria.id) ?? []), l]);
      fila[grupo] += l.cabezas;
      fila.total += l.cabezas;
      totales[grupo] += l.cabezas;
      totales.total += l.cabezas;
    }
  }

  // El valor del ganado: la suma de todos los potreros.
  const todasLasLineas = GRUPOS.flatMap((g) => grupos[g].todas);
  const todo = calcularPotrero({ hectareas: null, hectareasAConfirmar: true, lineas: todasLasLineas }, kg);
  return {
    porCampo,
    lugares: { ...lugares, hectareas: r2(lugares.hectareas) },
    indicadores: indicadores(todasLasLineas, grupos, kg),
    tipo: 'ESTANCIA',
    columnas: COLUMNAS_ESTANCIA,
    raza,
    razas: porRaza(deTodasLasRazas, await listarRazas()),
    fecha: fechaISO(fecha),
    valor: { usd: todo.valorUsd, completo: todo.valorCompleto },
    kgPorUg: kg.kgPorUg,
    filas: [...filas.values()]
      .sort((a, b) => a.orden - b.orden || a.categoria.localeCompare(b.categoria))
      .map(({ orden, ...fila }) => {
        const v = calcularPotrero({ hectareas: null, hectareasAConfirmar: true, lineas: lineasPorCategoria.get(fila.categoriaId) }, kg);
        return { ...fila, valorUsd: v.valorUsd, valorCompleto: v.valorCompleto, kilos: v.kilos, kilosCompletos: v.kilosCompletos, kilosEstimados: v.kilosEstimados };
      }),
    totales,
    // La carga (por hectárea) se calcula solo con los potreros que tienen
    // hectáreas conocidas; cabezas y kilos, con todos.
    porGrupo: GRUPOS.filter((g) => g !== 'MANGA').map((grupo) => {
      const g = grupos[grupo];
      const todo = calcularPotrero({ hectareas: null, hectareasAConfirmar: true, lineas: g.todas }, kg);
      const carga = calcularPotrero({ hectareas: g.hectareas, hectareasAConfirmar: false, lineas: g.conHa }, kg);
      return {
        grupo,
        // Todos los potreros del grupo (con ganado o no) y sus hectáreas, para
        // que la lista cierre con el total; `potreros` y `hectareas` siguen
        // siendo la base del cab/ha, como antes.
        total: g.total,
        conGanado: g.conGanado,
        hectareasTotales: r2(g.hectareasTotales),
        potreros: g.potreros,
        hectareas: r2(g.hectareas),
        cabezas: todo.cabezas,
        kilos: todo.kilos,
        kilosCompletos: todo.kilosCompletos,
        kilosEstimados: todo.kilosEstimados,
        valorUsd: todo.valorUsd,
        valorCompleto: todo.valorCompleto,
        cabHa: carga.cabHa,
        kgPvHa: carga.kgPvHa,
        ugHa: carga.ugHa,
      };
    }),
  };
}

// Los números de la planilla de cargas (05/12, Resumen del dueño): peso
// promedio, kilos, kg PV/ha y UG/ha, y de dónde sale el peso de cada cabeza
// (el del lote, el de su categoría o ninguno). No cambia ninguna cuenta: usa
// calcularPotrero, igual que la carga por grupo (por hectárea, solo con los
// potreros con hectáreas conocidas, sin la Manga).
function indicadores(lineas, grupos, kg) {
  let pesoLote = 0;
  let pesoCategoria = 0;
  let sinPeso = 0;
  for (const l of lineas) {
    if (!l.cabezas) continue;
    if (l.pesoPromedioKg) pesoLote += l.cabezas;
    else if (kg.categorias?.get(l.categoriaId)?.pesoPromedioKg) pesoCategoria += l.cabezas;
    else sinPeso += l.cabezas;
  }
  const todo = calcularPotrero({ hectareas: null, hectareasAConfirmar: true, lineas }, kg);
  const conCarga = GRUPOS.filter((g) => g !== 'MANGA');
  const hectareas = conCarga.reduce((s, g) => s + grupos[g].hectareas, 0);
  const carga = calcularPotrero({ hectareas, hectareasAConfirmar: false, lineas: conCarga.flatMap((g) => grupos[g].conHa) }, kg);
  const conPeso = pesoLote + pesoCategoria;
  return {
    cabezas: todo.cabezas,
    kilos: todo.kilos,
    pesoPromedio: conPeso ? Math.round((todo.kilos / conPeso) * 10) / 10 : null,
    cabezasPesoLote: pesoLote,
    cabezasPesoCategoria: pesoCategoria,
    cabezasSinPeso: sinPeso,
    hectareasCarga: r2(hectareas),
    cabHa: carga.cabHa,
    kgPvHa: conPeso ? carga.kgPvHa : null,
    ugHa: conPeso ? carga.ugHa : null,
    kgPorUg: kg.kgPorUg,
  };
}
