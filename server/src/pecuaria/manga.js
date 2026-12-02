// La Manga (docs/superpowers/specs/2026-11-30-operaciones-design.md §5.1): el
// área común de cada estancia y granja, fuera de los potreros numerados, por
// donde pasan los animales antes y después de cada tarea. Es un potrero de
// tipo MANGA, uno por campo (índice único parcial potrero_una_manga_por_campo),
// sin hectáreas ni uso de suelo; no lleva pasto ni lluvia y no entra en la
// carga por hectárea. Los feedlots (CONFINAMIENTO) no tienen.
import { badRequest, conflict, notFound } from '../errors.js';
import { crearVersion, fotoActual } from './lotes.js';

export const NOMBRE_MANGA = 'Manga';

// A la Manga solo se llega dentro de una operación por la Manga (los
// procesos y el movimiento múltiple, por ahora, no).
export const MANGA_SIN_OPERACION = 'A la Manga se llega con una operación: elegí "Por la Manga"';
// Un lote de la Manga sale solo con su operación (un proceso o un movimiento
// múltiple la dejarían abierta para siempre).
export const fueraDeSuOperacion = (operacionId) => `Ese lote está en la Manga, en la operación #${operacionId}: sacalo desde la operación`;

export const llevaManga = (campo) => campo?.tipo === 'ESTANCIA' || campo?.tipo === 'GRANJA';
export const esManga = (potrero) => potrero?.tipo === 'MANGA';

const choque = (campo) => `${campo.sigla} ya tiene un potrero llamado "${NOMBRE_MANGA}": cambiale el nombre para que la estancia tenga su Manga`;

// Crea la Manga del campo. null si el campo no lleva Manga o ya la tiene.
// Si hay un potrero común llamado "Manga", conflicto (no se pisa).
export async function crearManga(db, campo) {
  if (!llevaManga(campo)) return null;
  const ya = await db.potrero.findFirst({ where: { campoId: campo.id, tipo: 'MANGA' } });
  if (ya) return null;
  const mismoNombre = await db.potrero.findUnique({ where: { campoId_nombre: { campoId: campo.id, nombre: NOMBRE_MANGA } } });
  if (mismoNombre) throw conflict(choque(campo));
  return db.potrero.create({
    data: { campoId: campo.id, nombre: NOMBRE_MANGA, tipo: 'MANGA', orden: -1, hectareas: null, hectareasAConfirmar: false },
  });
}

// La Manga del campo; si todavía no la tiene, la crea.
export async function mangaDe(db, campoId) {
  const campo = await db.campo.findUnique({ where: { id: campoId }, select: { id: true, sigla: true, nombre: true, tipo: true } });
  if (!campo) throw notFound('Campo no encontrado');
  if (!llevaManga(campo)) throw badRequest(`${campo.nombre} es un feedlot: no tiene Manga`);
  return (await db.potrero.findFirst({ where: { campoId: campo.id, tipo: 'MANGA' } })) ?? crearManga(db, campo);
}

// Que cada estancia y granja tenga su Manga (lo corre el seed, también al
// arrancar en Render). Nunca tira: un campo con un potrero llamado "Manga"
// queda en `conflictos` y se avisa por `log`.
export async function asegurarMangas(db, log = console.log) {
  const campos = await db.campo.findMany({
    where: { tipo: { in: ['ESTANCIA', 'GRANJA'] }, potreros: { none: { tipo: 'MANGA' } } },
    select: { id: true, sigla: true, nombre: true, tipo: true },
    orderBy: [{ orden: 'asc' }, { sigla: 'asc' }],
  });
  let creadas = 0;
  const conflictos = [];
  for (const campo of campos) {
    try {
      if (await crearManga(db, campo)) creadas++;
    } catch (error) {
      if (error.status !== 409) throw error;
      conflictos.push(campo.sigla);
      log(`Aviso: ${error.message}`);
    }
  }
  if (creadas) log(`Mangas creadas: ${creadas}`);
  return { creadas, conflictos };
}

// Las cabezas que hay hoy en la Manga del campo (0 si no tiene).
export async function cabezasEnLaManga(db, campoId) {
  const manga = await db.potrero.findFirst({ where: { campoId, tipo: 'MANGA' }, select: { id: true } });
  if (!manga) return 0;
  const v = await db.versionStock.findFirst({
    where: { potreroId: manga.id },
    orderBy: [{ fecha: 'desc' }, { id: 'desc' }],
    select: { lineas: { select: { cabezas: true } } },
  });
  return (v?.lineas ?? []).reduce((s, l) => s + l.cabezas, 0);
}

// Deshacer o anular en la Manga sin pisar a las otras operaciones (diseño
// 2026-11-30-operaciones §6.6): la versión nueva es la de hoy, salvo los lotes
// de este paso, que vuelven a como estaban justo antes de `versionDelPaso`
// (o salen, si no estaban).
export async function restaurarEnManga(tx, { mangaId, loteIds, versionDelPaso, fecha, origen, usuarioId, nota }) {
  const ids = new Set(loteIds.filter((id) => id != null));
  const actual = await fotoActual(tx, mangaId);
  const anterior = await tx.versionStock.findFirst({
    where: { potreroId: mangaId, OR: [{ fecha: { lt: versionDelPaso.fecha } }, { fecha: versionDelPaso.fecha, id: { lt: versionDelPaso.id } }] },
    orderBy: [{ fecha: 'desc' }, { id: 'desc' }],
    include: { lineas: true },
  });
  const copiar = (l) => ({ loteId: l.loteId, categoriaId: l.categoriaId, cabezas: l.cabezas, pesoPromedioKg: l.pesoPromedioKg });
  // Los lotes del paso vuelven con la composición que tenían (desdeLineaId).
  const volver = (l) => ({ ...copiar(l), desdeLineaId: l.id });
  const lineas = [...actual.lineas.filter((l) => !ids.has(l.loteId)).map(copiar), ...(anterior?.lineas ?? []).filter((l) => ids.has(l.loteId)).map(volver)];
  return crearVersion(tx, { potreroId: mangaId, fecha, origen, lineas, usuarioId, nota });
}
