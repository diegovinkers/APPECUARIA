// Campos y potreros. Las hectáreas se guardan como decimal y salen como número.
import { prisma } from '../db.js';
import { Prisma } from '../generated/prisma/client.ts';
import { badRequest, conflict, parseId } from '../errors.js';
import { calcularPotrero, problemaArea } from './calculos.js';
import { cuentasPorRaza } from './razas.js';
import { parametrosCarga } from './stock.service.js';
import { pastoYDescanso } from './pasto.service.js';
import { llevaPasto } from './pasto.js';
import { cabezasEnLaManga, crearManga, esManga, llevaManga } from './manga.js';
import { COMPOSICION_SELECT, conAparte, partidasDeLinea } from './partidas.vista.js';
import { apartesVigentes } from './apartes.js';
import { controlarEstanciaDelFeedlot } from './feedlot.pareja.js';

const isPrismaError = (error, code) => error instanceof Prisma.PrismaClientKnownRequestError && error.code === code;

// --- Campos ---

const campoSelect = {
  id: true,
  sigla: true,
  nombre: true,
  tipo: true,
  // Un feedlot: la estancia de la que es (diseño 2026-12-07-feedlot-y-campo).
  estanciaId: true,
  idFazendaCigam: true,
  activo: true,
  orden: true,
};

async function guardarCampo(operacion, sigla) {
  try {
    return await operacion();
  } catch (error) {
    if (isPrismaError(error, 'P2002')) {
      throw conflict(sigla ? `Ya existe un campo con la sigla ${sigla}` : 'Ya existe un campo con esa clave de CIGAM');
    }
    throw error;
  }
}

export async function findCampo(id) {
  const campoId = parseId(id);
  if (!campoId) return null;
  return prisma.campo.findUnique({ where: { id: campoId }, select: campoSelect });
}

// where: el filtro de alcance (alcance.js: filtroCampos). Sin filtro, todas.
export function listCampos(where) {
  return prisma.campo.findMany({ where, select: campoSelect, orderBy: [{ orden: 'asc' }, { sigla: 'asc' }] });
}

export async function createCampo(data) {
  if (await prisma.campo.findUnique({ where: { sigla: data.sigla }, select: { id: true } })) {
    throw conflict(`Ya existe un campo con la sigla ${data.sigla}`);
  }
  data = { ...data, ...(await controlarEstanciaDelFeedlot(prisma, data)) };
  // La estancia nace con su Manga (diseño 2026-11-30-operaciones §5.1).
  return guardarCampo(
    () =>
      prisma.$transaction(async (tx) => {
        const campo = await tx.campo.create({ data, select: campoSelect });
        await crearManga(tx, campo);
        return campo;
      }),
    data.sigla,
  );
}

// Devuelve { antes, despues }, o null si no existe.
export async function updateCampo(id, data) {
  const antes = await findCampo(id);
  if (!antes) return null;
  if (data.sigla && data.sigla !== antes.sigla && (await prisma.campo.findUnique({ where: { sigla: data.sigla } }))) {
    throw conflict(`Ya existe un campo con la sigla ${data.sigla}`);
  }
  // Un campo que pasa a feedlot no puede dejar animales escondidos en su Manga.
  if (data.tipo === 'CONFINAMIENTO' && antes.tipo !== 'CONFINAMIENTO') {
    const cabezas = await cabezasEnLaManga(prisma, antes.id);
    if (cabezas > 0) throw badRequest(`La Manga de ${antes.sigla} tiene ${cabezas} cabezas: sacalas antes de pasarlo a feedlot`);
  }
  data = { ...data, ...(await controlarEstanciaDelFeedlot(prisma, data, antes)) };
  // Una estancia que pasa a feedlot no puede tener feedlots propios.
  if (data.tipo === 'CONFINAMIENTO' && antes.tipo !== 'CONFINAMIENTO' && (await prisma.campo.count({ where: { estanciaId: antes.id } }))) {
    throw badRequest(`${antes.nombre} tiene feedlots propios: no puede pasar a feedlot`);
  }
  const despues = await guardarCampo(
    () =>
      prisma.$transaction(async (tx) => {
        const campo = await tx.campo.update({ where: { id: antes.id }, data, select: campoSelect });
        // Un feedlot que pasa a estancia (o granja) estrena su Manga.
        if (llevaManga(campo) && !llevaManga(antes)) await crearManga(tx, campo);
        return campo;
      }),
    data.sigla,
  );
  return { antes, despues };
}

// --- Potreros ---

const potreroSelect = {
  id: true,
  campoId: true,
  nombre: true,
  tipo: true,
  hectareas: true,
  hectareasAConfirmar: true,
  areaUtilizable: true,
  metrosComedero: true,
  idAreaManejoCigam: true,
  activo: true,
  orden: true,
  subdivisiones: { select: { id: true, codigo: true, idTalhaoCigam: true }, orderBy: { id: 'asc' } },
};

const toPotrero = (row) =>
  row && {
    ...row,
    hectareas: row.hectareas == null ? null : Number(row.hectareas),
    areaUtilizable: row.areaUtilizable == null ? null : Number(row.areaUtilizable),
    metrosComedero: row.metrosComedero == null ? null : Number(row.metrosComedero),
  };

async function guardarPotrero(operacion, nombre) {
  try {
    return toPotrero(await operacion());
  } catch (error) {
    if (isPrismaError(error, 'P2002')) throw conflict(`Ya existe el potrero "${nombre}" en este campo`);
    throw error;
  }
}

export async function findPotrero(id) {
  const potreroId = parseId(id);
  if (!potreroId) return null;
  return toPotrero(await prisma.potrero.findUnique({ where: { id: potreroId }, select: potreroSelect }));
}

// null si el campo no existe. Cada potrero trae su estancia (con la sigla),
// su uso de suelo vigente y los cálculos de su última versión de stock (null
// si nunca tuvo).
// conManga (operaciones, fase 3): la Manga va primera de su estancia, solo si
// tiene animales (el "+" y Anotar evento la ofrecen como origen).
export async function listPotreros(campoId, { conManga = false } = {}) {
  const campo = await findCampo(campoId);
  if (!campo) return null;
  return listarPotreros({ campoId: campo.id }, { conManga });
}

// Los de todas las estancias del usuario ("Todas las estancias" arriba).
// filtro: lo de alcance.js (filtroCampos); undefined = todas. En el orden de
// las estancias y, dentro de cada una, el de la planilla.
export function listPotrerosTodas(filtro, { conManga = false } = {}) {
  return listarPotreros(filtro ? { campo: filtro } : {}, { conManga });
}

async function listarPotreros(where, { conManga = false } = {}) {
  // Los dados de baja (activo: false: un potrero que ya no se usa) no se
  // listan; su historial queda y se pueden reactivar por la API.
  const rows = await prisma.potrero.findMany({
    // La Manga (tipo MANGA) no se lista, salvo con conManga: tiene su propio
    // lugar en las pantallas (diseño 2026-11-30-operaciones §7.3).
    where: { ...where, activo: true, ...(!conManga && { tipo: { not: 'MANGA' } }) },
    select: {
      ...potreroSelect,
      campo: { select: { id: true, sigla: true, nombre: true, orden: true, tipo: true } },
      usos: {
        where: { hasta: null },
        orderBy: { desde: 'desc' },
        take: 1,
        select: { desde: true, usoSuelo: { select: { id: true, nombre: true, grupo: true } } },
      },
      versionesStock: {
        orderBy: [{ fecha: 'desc' }, { id: 'desc' }],
        take: 1,
        select: {
          fecha: true,
          lineas: {
            select: {
              loteId: true,
              cabezas: true,
              pesoPromedioKg: true,
              lote: { select: { nombre: true, operacionId: true } },
              categoria: { select: { id: true, nombre: true, orden: true, sexo: true, raza: true, grupoManejo: true } },
              // De qué partidas son (fase 2).
              ...COMPOSICION_SELECT,
            },
          },
        },
      },
    },
    orderBy: [{ campo: { orden: 'asc' } }, { campo: { sigla: 'asc' } }, { orden: 'asc' }, { nombre: 'asc' }],
  });
  const kgPorUg = await parametrosCarga();
  // El último pasto y los días con ganado o de descanso (pasto.service.js).
  const pastos = await pastoYDescanso(rows.map((r) => r.id));
  // El aparte vigente de cada lote (punta / medio / cola, fase 2).
  const apartes = await apartesVigentes(prisma, rows.flatMap((r) => r.versionesStock[0]?.lineas.map((l) => l.loteId) ?? []));
  const lista = rows.map(({ usos, versionesStock, ...row }) => {
    const [uso] = usos;
    const [version] = versionesStock;
    const potrero = toPotrero(row);
    const lotes = (version?.lineas ?? [])
      .map((l) => ({
        loteId: l.loteId,
        lote: l.lote.nombre,
        categoriaId: l.categoria.id,
        categoria: l.categoria.nombre,
        // Para los eventos solo de hembras o de machos (ecografía, castración).
        sexo: l.categoria.sexo,
        // WAGYU o GENERAL (04/12): la marca [W] y el filtro Raza de Potreros.
        raza: l.categoria.raza,
        // El grupo de manejo (12/12): Nuevo proceso ofrece solo vientres.
        grupoManejo: l.categoria.grupoManejo ?? null,
        cabezas: l.cabezas,
        pesoPromedioKg: l.pesoPromedioKg == null ? null : Number(l.pesoPromedioKg),
        // En la Manga, la operación del lote (null en los potreros comunes).
        operacionId: l.lote.operacionId,
        ...conAparte(partidasDeLinea(l), apartes.get(l.loteId)),
        orden: l.categoria.orden,
      }))
      .sort((a, b) => a.orden - b.orden || a.lote.localeCompare(b.lote))
      .map(({ orden, ...l }) => l);
    const lineas = lotes;
    return {
      ...potrero,
      usoActual: uso ? { ...uso.usoSuelo, desde: uso.desde.toISOString().slice(0, 10) } : null,
      stock: version
        ? {
            fecha: version.fecha.toISOString().slice(0, 10),
            ...calcularPotrero({ ...potrero, lineas }, kgPorUg),
            lotes,
            // Lo mismo, de cada raza que hay (04/12): con el filtro Raza de
            // Potreros, la fila cuenta solo esa raza (cabezas, peso y carga).
            porRaza: cuentasPorRaza(potrero, lineas, kgPorUg),
            // De qué partidas son los animales del potrero, todos los lotes juntos (fase 2).
            partidasTexto: partidasDeLinea({ composicion: version.lineas.flatMap((l) => l.composicion ?? []) }).partidasTexto,
          }
        : null,
      llevaPasto: llevaPasto(row),
      // La Manga no lleva pasto ni cuenta descanso.
      ...(esManga(row) ? { pasto: null, descanso: null } : pastos.get(row.id)),
    };
  });
  // La Manga, solo con animales.
  return lista.filter((p) => !esManga(p) || (p.stock?.lotes ?? []).some((l) => l.cabezas > 0));
}

// null si el campo no existe.
export async function createPotrero(campoId, { subdivisiones = [], ...data }) {
  const campo = await findCampo(campoId);
  if (!campo) return null;
  const problema = problemaArea(data);
  if (problema) throw badRequest(problema);
  // Un potrero creado en la app va al final de su estancia (el orden de la
  // lista es el de la planilla; 27/11).
  const { _max } = await prisma.potrero.aggregate({ where: { campoId: campo.id }, _max: { orden: true } });
  const orden = data.orden ?? (_max.orden ?? 0) + 1;
  return guardarPotrero(
    () =>
      prisma.potrero.create({
        data: { ...data, orden, campoId: campo.id, subdivisiones: { create: subdivisiones.map((codigo) => ({ codigo })) } },
        select: potreroSelect,
      }),
    data.nombre,
  );
}

// Si vienen subdivisiones, reemplazan a las anteriores. Devuelve
// { antes, despues }, o null si no existe.
export async function updatePotrero(id, { subdivisiones, ...data }) {
  const antes = await findPotrero(id);
  if (!antes) return null;
  // La Manga no se renombra, no se da de baja y no tiene hectáreas ni comedero.
  if (esManga(antes)) throw badRequest('La Manga no se edita');
  // Un potrero con animales no se da de baja: primero hay que sacarlos.
  if (data.activo === false && antes.activo) {
    const ultima = await prisma.versionStock.findFirst({
      where: { potreroId: antes.id },
      orderBy: [{ fecha: 'desc' }, { id: 'desc' }],
      select: { lineas: { select: { cabezas: true } } },
    });
    const cabezas = (ultima?.lineas ?? []).reduce((s, l) => s + l.cabezas, 0);
    if (cabezas > 0) throw badRequest(`${antes.nombre} tiene ${cabezas} cabezas: movelas antes de darlo de baja`);
  }
  // El área utilizable, contra las hectáreas como quedan después del cambio.
  const problema = problemaArea({
    hectareas: 'hectareas' in data ? data.hectareas : antes.hectareas,
    hectareasAConfirmar: data.hectareasAConfirmar ?? antes.hectareasAConfirmar,
    areaUtilizable: 'areaUtilizable' in data ? data.areaUtilizable : antes.areaUtilizable,
  });
  if (problema) throw badRequest(problema);
  const despues = await guardarPotrero(
    () =>
      prisma.potrero.update({
        where: { id: antes.id },
        data: {
          ...data,
          ...(subdivisiones && {
            subdivisiones: { deleteMany: {}, create: subdivisiones.map((codigo) => ({ codigo })) },
          }),
        },
        select: potreroSelect,
      }),
    data.nombre ?? antes.nombre,
  );
  return { antes, despues };
}
