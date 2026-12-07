// Alcance por estancia (paso 3 del rediseño, DECISIONES §11).
//
// El rol dice QUÉ puede hacer un usuario; esto dice DÓNDE: en las estancias
// que tiene asignadas, o en todas si tiene todasLasEstancias (el superadmin
// pasa siempre). Lo que está fuera de su alcance contesta 404, como si no
// existiera: así no se entera de qué hay en las otras estancias.
//
// Los middlewares averiguan la estancia de lo que llega (un campo, un potrero,
// un lote, un movimiento, una importación, o los ids del cuerpo) y la comparan.
import { prisma } from '../db.js';
import { forbidden, notFound, parseId } from '../errors.js';
import { estanciasDe } from './operaciones.js';
import { campoDeEvento } from './movimientos.service.js';
import { campoDeGrupo, campoDeRegistro } from './eventos.service.js';
import { campoDeProceso } from './procesos.service.js';
import { campoDeToro } from './toros.service.js';
import { campoDeLectura } from './pasto.service.js';
import { campoDeGrupoLluvia, campoDeLecturaLluvia } from './lluvia.service.js';
import { mismaFamiliaIds } from './feedlot.pareja.js';
import { estanciaDelLote } from './feedlot.movimientos.js';

const NO_ENCONTRADO = 'No encontrado';

export const veTodas = (user) => Boolean(user?.esSuperadmin || user?.todasLasEstancias);

export const puedeCampo = (user, campoId) => veTodas(user) || user.campoIds.includes(campoId);

// El filtro para listar campos: undefined (todas) o { id: { in: [...] } }.
export const filtroCampos = (user) => (veTodas(user) ? undefined : { id: { in: user.campoIds } });

// Los dos grupos del selector de arriba (feedlots, 19/11): "Todas las
// estancias" son las estancias y las granjas; "Todos los feedlots", los
// confinamientos. Su análisis es distinto: no se suman entre sí.
export const TIPOS_GRUPO = { estancias: ['ESTANCIA', 'GRANJA'], feedlots: ['CONFINAMIENTO'] };

// filtroCampos más el tipo de campo del grupo.
export const filtroGrupo = (user, grupo = 'estancias') => ({ ...filtroCampos(user), tipo: { in: TIPOS_GRUPO[grupo] } });

function exigir(user, campoId) {
  if (campoId == null || !puedeCampo(user, campoId)) throw notFound(NO_ENCONTRADO);
}

// Exige "todas las estancias": crear una estancia nueva (o importar una
// planilla de una estancia que todavía no existe) es de alcance general.
export function exigirTodas(user) {
  if (!veTodas(user)) throw notFound(NO_ENCONTRADO);
}

const campoDe = {
  campo: async (id) => (await prisma.campo.findUnique({ where: { id }, select: { id: true } }))?.id,
  potrero: async (id) => (await prisma.potrero.findUnique({ where: { id }, select: { campoId: true } }))?.campoId,
  lote: async (id) => (await prisma.lote.findUnique({ where: { id }, select: { campoId: true } }))?.campoId,
  movimiento: async (id) => (await prisma.movimiento.findUnique({ where: { id }, select: { campoId: true } }))?.campoId,
  aparte: async (id) => (await prisma.aparte.findUnique({ where: { id }, select: { lote: { select: { campoId: true } } } }))?.lote.campoId,
  proceso: (id) => campoDeProceso(id),
  toro: (id) => campoDeToro(id),
  lecturaPasto: async (id) => (await campoDeLectura(id)) ?? undefined,
  lecturaLluvia: async (id) => (await campoDeLecturaLluvia(id)) ?? undefined,
};

// Una id que no es un número o no existe sigue de largo: el controlador ya
// contesta con su propio 400 o 404 (los tests de antes lo esperan así).
// Si existe y es de otra estancia, 404.
async function controlar(user, tipo, valor) {
  const id = parseId(valor);
  if (!id) return;
  const campoId = await campoDe[tipo](id);
  if (campoId === undefined) return;
  exigir(user, campoId);
}

// Por un parámetro de la ruta: alcance('campo', 'campoId'), alcance('potrero', 'id')...
export function alcance(tipo, parametro = 'id') {
  return async (req, res, next) => {
    if (!veTodas(req.user)) await controlar(req.user, tipo, req.params[parametro]);
    next();
  };
}

// Lo mismo, por un parámetro de la consulta (?lote=).
export function alcanceConsulta(tipo, parametro) {
  return async (req, res, next) => {
    if (!veTodas(req.user)) await controlar(req.user, tipo, req.query[parametro]);
    next();
  };
}

// Mover: el lote de origen, el potrero de destino y el lote de destino.
export async function alcanceMovimiento(req, res, next) {
  if (!veTodas(req.user)) {
    const b = req.body;
    await controlar(req.user, 'lote', b.loteOrigenId);
    await controlar(req.user, 'potrero', b.destinoPotreroId);
    await controlar(req.user, 'lote', b.loteDestinoId);
    // Destete: el lote de las madres.
    await controlar(req.user, 'lote', b.loteMadresId);
  }
  next();
}

// Movimiento múltiple: todos los lotes y potreros de todos los pasos.
export async function alcanceMultiple(req, res, next) {
  if (!veTodas(req.user)) {
    for (const paso of req.body.pasos ?? []) {
      await controlar(req.user, 'lote', paso.loteOrigenId);
      await controlar(req.user, 'potrero', paso.destinoPotreroId);
      await controlar(req.user, 'lote', paso.loteDestinoId);
    }
  }
  next();
}

// Una operación (diseño 2026-11-30-operaciones §6.10): la ve quien ve su
// estancia o la de destino (entre campos). Si no existe, sigue de largo
// (el controlador contesta 404).
export async function alcanceOperacion(req, res, next) {
  const id = parseId(req.params.id);
  const op = id && (await prisma.eventoMovimiento.findUnique({ where: { id }, select: { campoId: true, campoDestinoId: true, camposDestino: true } }));
  if (op && !estanciasDe(op).some((c) => puedeCampo(req.user, c))) throw notFound(NO_ENCONTRADO);
  next();
}

// --- Entre estancias (Diego, 01/12) ---
// Los encargados de todas las estancias hacen todo. El capataz ve su estancia
// y actúa en ella (también en su Manga, con lo que le llega de otra), pero no
// manda animales a otra estancia ni deshace una operación entre estancias.

const SOLO_TODAS_VIAJE = 'Mover animales a otra estancia lo hace un encargado de todas las estancias';
const SOLO_TODAS_DESHACER = 'Deshacer una operación entre estancias lo hace un encargado de todas las estancias';

// Mover entre campos (destinos, vista previa y registrar): solo quien ve todas.
export function soloTodasEntreCampos(req, res, next) {
  if (!veTodas(req.user)) throw forbidden(SOLO_TODAS_VIAJE);
  next();
}

// Sacar de la Manga y las salidas rápidas: hay que ver la estancia donde están
// los animales (y la del potrero adonde van).
export async function alcanceEnLaManga(req, res, next) {
  if (!veTodas(req.user)) {
    const b = req.body;
    for (const parte of b.partes ?? []) {
      await controlar(req.user, 'lote', parte.loteId);
      await controlar(req.user, 'potrero', parte.destinoPotreroId);
      await controlar(req.user, 'lote', parte.loteDestinoId);
    }
    await controlar(req.user, 'lote', b.loteId);
  }
  next();
}

// Una operación que tocó más de una estancia la deshace solo quien ve todas;
// salvo que sean una estancia y su feedlot (Al feedlot, Sacar a campo) y el
// usuario tenga las dos (diseño 2026-12-07-feedlot-y-campo).
async function exigirDeshacer(user, op) {
  const estancias = estanciasDe(op);
  if (estancias.length < 2) return;
  if (estancias.every((c) => puedeCampo(user, c)) && (await mismaFamiliaIds(prisma, estancias))) return;
  throw forbidden(SOLO_TODAS_DESHACER);
}

// Revertir o anular un paso de una operación que tocó más de una estancia.
// Va después de alcanceOperacion (que ya controló que la ve).
export async function alcanceDeshacerOperacion(req, res, next) {
  if (!veTodas(req.user)) {
    const id = parseId(req.params.id);
    const op = id && (await prisma.eventoMovimiento.findUnique({ where: { id }, select: { campoId: true, campoDestinoId: true, camposDestino: true } }));
    if (op) await exigirDeshacer(req.user, op);
  }
  next();
}

// Revertir un evento: el de la estancia de origen.
export async function alcanceEvento(req, res, next) {
  if (!veTodas(req.user)) {
    const campoId = await campoDeEvento(req.params.id);
    if (campoId != null && !puedeCampo(req.user, campoId)) throw notFound(NO_ENCONTRADO);
    // Un viaje entre estancias se deshace solo con todas (Diego, 01/12).
    const id = parseId(req.params.id);
    const op = id && (await prisma.eventoMovimiento.findUnique({ where: { id }, select: { campoId: true, campoDestinoId: true, camposDestino: true } }));
    if (op) await exigirDeshacer(req.user, op);
  }
  next();
}

// Al feedlot y Sacar a campo: el lote de origen y el lugar de destino (hay que
// tener las dos, la estancia y su feedlot). Si quedan en la Manga, la estancia
// donde está la Manga. No pide "todas las estancias".
export async function alcanceFeedlot(req, res, next) {
  if (!veTodas(req.user)) {
    const b = req.body;
    await controlar(req.user, 'lote', b.loteOrigenId);
    await controlar(req.user, 'potrero', b.destinoPotreroId);
    if (!b.destinoPotreroId) {
      const loteId = parseId(b.loteOrigenId);
      const estancia = loteId ? await estanciaDelLote(loteId) : null;
      if (estancia != null) exigir(req.user, estancia);
    }
  }
  next();
}

// Eventos (pesada, vacuna...): la estancia, los potreros y los lotes elegidos.
export async function alcanceRegistroEvento(req, res, next) {
  if (!veTodas(req.user)) {
    const b = req.body;
    await controlar(req.user, 'campo', b.campoId);
    for (const id of b.potreroIds ?? []) await controlar(req.user, 'potrero', id);
    for (const linea of b.lineas ?? []) await controlar(req.user, 'lote', linea.loteId);
  }
  next();
}

// Empezar un proceso: la estancia y los lotes (del servicio o, si está en curso, los de enCurso).
export async function alcanceProceso(req, res, next) {
  if (!veTodas(req.user)) {
    const b = req.body;
    await controlar(req.user, 'campo', b.campoId);
    for (const linea of b.lineas ?? []) await controlar(req.user, 'lote', linea.loteId);
    for (const l of b.enCurso?.lotes ?? []) await controlar(req.user, 'lote', l.loteId);
  }
  next();
}

// Anular un evento (o una carga entera): el de su estancia.
export async function alcanceAnularEvento(req, res, next) {
  if (!veTodas(req.user)) {
    const campoId = req.params.grupoId ? await campoDeGrupo(req.params.grupoId) : await campoDeRegistro(req.params.id);
    if (campoId != null && !puedeCampo(req.user, campoId)) throw notFound(NO_ENCONTRADO);
  }
  next();
}

// Entradas y salidas: el lote, el potrero, el lote de las madres y los lotes
// de cada línea. El "otro campo" (de dónde vienen o adónde van) es solo una
// referencia: no se toca, así que no se controla.
export async function alcanceEntradaSalida(req, res, next) {
  if (!veTodas(req.user)) {
    const b = req.body;
    await controlar(req.user, 'lote', b.loteId);
    await controlar(req.user, 'potrero', b.potreroId);
    await controlar(req.user, 'campo', b.campoId);
    await controlar(req.user, 'lote', b.loteMadresId);
    for (const linea of b.lineas ?? []) await controlar(req.user, 'lote', linea.loteId);
  }
  next();
}

// Importar: la estancia va por sigla (?campo=EG al subir; en la importación
// guardada, dentro de sus datos). Si todavía no existe, la importación la
// crearía: eso pide "todas las estancias".
async function exigirSigla(user, sigla) {
  if (veTodas(user)) return;
  const campo = await prisma.campo.findUnique({ where: { sigla }, select: { id: true } });
  if (!campo) throw notFound(NO_ENCONTRADO);
  exigir(user, campo.id);
}

export async function alcanceSubirPlanilla(req, res, next) {
  await exigirSigla(req.user, String(req.query.campo || 'EG').slice(0, 10));
  next();
}

export async function alcanceImportacion(req, res, next) {
  if (!veTodas(req.user)) {
    const id = parseId(req.params.id);
    const imp = id && (await prisma.importacion.findUnique({ where: { id }, select: { datos: true } }));
    if (imp) await exigirSigla(req.user, imp.datos?.campo?.sigla ?? '');
  }
  next();
}

// Middleware: solo quien ve todas las estancias (crear una estancia nueva).
export function soloTodas(req, res, next) {
  exigirTodas(req.user);
  next();
}

// Pasto: una recorrida, cada potrero.
export async function alcanceRecorridaPasto(req, res, next) {
  if (!veTodas(req.user)) {
    for (const l of req.body.lecturas ?? []) await controlar(req.user, 'potrero', l.potreroId);
  }
  next();
}

// Lluvia: la estancia del body.
export async function alcanceLluvia(req, res, next) {
  if (!veTodas(req.user)) await controlar(req.user, 'campo', req.body.campoId);
  next();
}

// Lluvia: anular una carga entera (el grupo es un UUID, no pasa por parseId).
export async function alcanceGrupoLluvia(req, res, next) {
  if (!veTodas(req.user)) {
    const campoId = await campoDeGrupoLluvia(req.params.grupoId);
    if (campoId != null && !puedeCampo(req.user, campoId)) throw notFound(NO_ENCONTRADO);
  }
  next();
}
