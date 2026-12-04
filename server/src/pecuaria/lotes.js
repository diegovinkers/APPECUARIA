// Funciones comunes de lotes. Reciben `db`: el cliente de Prisma o una
// transacción, así se pueden usar dentro de una.
import { AsyncLocalStorage } from 'node:async_hooks';
import { badRequest } from '../errors.js';
import { prisma } from '../db.js';
import { componer } from './partidas.js';
import { controlarRazas } from './razas.js';

// Dentro de una transacción, los potreros se bloquean antes de leer su foto:
// quien lee para después guardar una versión nueva espera a que termine el
// otro. Si no, dos que escriben a la vez (dos operaciones que llevan animales
// a la misma Manga) leen la misma foto y el segundo pisa al primero
// (revisión de la fase 6). En orden de id, para que no se traben entre sí.
export async function bloquearPotreros(db, ids) {
  if (db === prisma) return; // lectura suelta (fuera de una transacción)
  const lista = [...new Set(ids.filter((id) => Number.isInteger(id)))].sort((a, b) => a - b);
  for (const id of lista) await db.$queryRaw`SELECT id FROM potrero WHERE id = ${id} FOR UPDATE`;
}

// La foto actual de un potrero: su última versión de stock, con cada lote.
// En una transacción, bloquea el potrero (ver bloquearPotreros).
export async function fotoActual(db, potreroId) {
  await bloquearPotreros(db, [potreroId]);
  const version = await db.versionStock.findFirst({
    where: { potreroId },
    orderBy: [{ fecha: 'desc' }, { id: 'desc' }],
    select: {
      id: true,
      fecha: true,
      lineas: {
        select: {
          loteId: true,
          categoriaId: true,
          cabezas: true,
          pesoPromedioKg: true,
          lote: { select: { nombre: true } },
          categoria: { select: { nombre: true, orden: true } },
        },
      },
    },
  });
  return {
    version,
    lineas: (version?.lineas ?? []).map((l) => ({
      loteId: l.loteId,
      lote: l.lote.nombre,
      categoriaId: l.categoriaId,
      categoria: l.categoria.nombre,
      orden: l.categoria.orden,
      cabezas: l.cabezas,
      pesoPromedioKg: l.pesoPromedioKg == null ? null : Number(l.pesoPromedioKg),
    })),
  };
}

// ¿Hay otro lote en el campo con ese nombre? (sin distinguir mayúsculas)
// Solo cuentan los lotes (la raíz): sus grupos llevan el mismo nombre
// (plan 2026-12-02-lotes-grupos). exceptoId: el lote (o uno de sus grupos) que se renombra.
export async function nombreOcupado(db, campoId, nombre, exceptoId = null) {
  const propio = exceptoId ? await loteDe(db, exceptoId) : null;
  return db.lote.findFirst({
    where: { campoId, raizId: null, nombre: { equals: nombre, mode: 'insensitive' }, ...(propio && { NOT: { id: propio } }) },
    select: { id: true },
  });
}

// --- Lotes en grupos (plan 2026-12-02-lotes-grupos) ---
// Cada renglón de la tabla lote es un GRUPO: un lugar, una categoría y un
// estado en los procesos. El LOTE es la raíz (raiz_id null): el número, la
// zafra y el apodo. Un grupo copia los tres, así se muestra como su lote.

// El id del lote (la raíz) de un grupo: un id, o un renglón con { id, raizId }.
export async function loteDe(db, grupo) {
  if (grupo && typeof grupo === 'object') return grupo.raizId ?? grupo.id;
  const g = await db.lote.findUnique({ where: { id: grupo }, select: { raizId: true } });
  return g?.raizId ?? grupo;
}

// Un nombre automático libre: "10.3 · Terneros", o "10.3 · Terneros (2)" si ya existe.
export async function nombreLibre(db, campoId, base) {
  const raiz = base.slice(0, 74);
  for (let i = 1; ; i++) {
    const nombre = i === 1 ? raiz : `${raiz} (${i})`;
    if (!(await nombreOcupado(db, campoId, nombre))) return nombre;
  }
}

// --- Nombres automáticos (plan 2026-12-02-lotes-por-zafra) ---
// "26-07": la zafra en que se creó el lote (del 1/7 al 30/6, por la fecha del
// hecho) y su número en esa zafra, que vuelve a 1 en cada zafra. Sin letras ni
// agregados (el estado reproductivo está en el proceso). No cambia nunca: ni al
// moverse, ni al cambiar de categoría, ni entre estancias. Una parte que se
// separa es un grupo del mismo lote, con su número (plan 2026-12-02-lotes-grupos).

const HOY_UY = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Montevideo' });
const dosCifras = (n) => String(n).padStart(2, '0');

// La zafra de una fecha (un Date de un campo de fecha, o 'YYYY-MM-DD'; sin
// fecha, hoy en Uruguay): { nombre: '26', inicio: '2026-07-01', fin: '2027-06-30' }.
export function zafraDe(fecha = null) {
  const dia = fecha == null ? HOY_UY.format(new Date()) : typeof fecha === 'string' ? fecha.slice(0, 10) : fecha.toISOString().slice(0, 10);
  const [y, m] = dia.split('-').map(Number);
  const anio = m >= 7 ? y : y - 1;
  return { nombre: dosCifras(anio % 100), inicio: `${anio}-07-01`, fin: `${anio + 1}-06-30` };
}

export const nombreAuto = (zafra, numero) => `${zafra}-${dosCifras(numero)}`;
// El nombre automático de un lote leído con su zafra: { numero, zafra: { nombre } }.
export const automaticoDe = (lote) => nombreAuto(lote.zafra.nombre, lote.numero);

// ¿Tiene forma de nombre automático? ("26-07", "26 - 7")
export const pareceAutomatico = (nombre) => /^\d{2}\s*-\s*\d+$/.test(nombre.trim());

// Un apodo (nombre puesto a mano) para un lote nuevo: libre en el campo y sin
// forma de "26-07" (confundiría con otro lote).
export async function controlarApodo(db, campoId, nombre) {
  if (pareceAutomatico(nombre)) throw badRequest(`"${nombre}" parece el nombre de otro lote: dejalo vacío y la app le pone su número`);
  if (await nombreOcupado(db, campoId, nombre)) throw badRequest(`Ya existe un lote "${nombre}" en este campo`);
}

// Las vistas previas que hacen la carga de verdad y la deshacen (Simulacion)
// corren dentro de simular(): ahí un lote nuevo no gasta un número y se llama
// "Lote nuevo" (lleva un número negativo, que se deshace con la transacción).
const simulacion = new AsyncLocalStorage();
export const simular = (fn) => simulacion.run({ n: 0 }, fn);

// La zafra de la fecha (la crea si no existe) y el número que sigue en ella.
// Es una sola sentencia: dos que crean lotes a la vez esperan uno al otro y no
// repiten número (además, la base no deja repetir zafra + número).
export async function zafraYNumero(db, fecha = null) {
  const z = zafraDe(fecha);
  const sim = simulacion.getStore();
  if (sim) {
    await db.$executeRaw`INSERT INTO zafra (nombre, inicio, fin) VALUES (${z.nombre}, ${z.inicio}::date, ${z.fin}::date) ON CONFLICT (nombre) DO NOTHING`;
    const [{ id }] = await db.$queryRaw`SELECT id FROM zafra WHERE nombre = ${z.nombre}`;
    sim.n += 1;
    return { zafraId: id, numero: -sim.n, zafra: z.nombre };
  }
  const [{ id, numero }] = await db.$queryRaw`
    INSERT INTO zafra (nombre, inicio, fin, ultimo_numero) VALUES (${z.nombre}, ${z.inicio}::date, ${z.fin}::date, 1)
    ON CONFLICT (nombre) DO UPDATE SET ultimo_numero = zafra.ultimo_numero + 1
    RETURNING id, ultimo_numero AS numero`;
  return { zafraId: id, numero, zafra: z.nombre };
}

// Un grupo nuevo de un lote (otro lugar, otra categoría u otro estado): no
// gasta número; lleva el nombre, la zafra y el número de su lote.
export async function crearGrupo(db, { lote: loteId, campoId, potrero, categoria }) {
  const lote = await db.lote.findUnique({ where: { id: loteId }, select: { id: true, raizId: true, nombre: true, zafraId: true, numero: true } });
  if (!lote || lote.raizId != null) throw new Error(`crearGrupo: ${loteId} no es un lote`);
  return db.lote.create({ data: { campoId, potreroId: potrero.id, categoriaId: categoria.id, nombre: lote.nombre, raizId: lote.id, zafraId: lote.zafraId, numero: lote.numero } });
}

// Crea un lote con su zafra y su número, por la fecha del hecho (sin fecha,
// hoy). Sin nombre: "26-07". Con nombre (un apodo): tiene que estar libre en el
// campo. raizId: si es un grupo de un lote que ya existe (crearGrupo: no gasta número).
export async function crearLote(db, { campoId, potrero, categoria, nombre, raizId = null, fecha = null }) {
  if (raizId != null) return crearGrupo(db, { lote: raizId, campoId, potrero, categoria });
  const apodo = nombre?.trim();
  if (apodo) await controlarApodo(db, campoId, apodo);
  const { zafraId, numero, zafra } = await zafraYNumero(db, fecha);
  const elegido = apodo || (numero < 0 ? await nombreLibre(db, campoId, 'Lote nuevo') : nombreAuto(zafra, numero));
  return db.lote.create({ data: { campoId, potreroId: potrero.id, categoriaId: categoria.id, nombre: elegido, raizId, zafraId, numero } });
}

// Guarda una foto nueva del potrero con estas líneas (las de 0 cabezas no van).
// Es la única puerta por la que se escriben fotos: cada línea guarda de qué
// partidas son sus cabezas y la foto guarda en qué se diferencia de la
// anterior del potrero (cambio_stock). Qué puede traer cada línea para decir
// de qué partidas es (composicion, desdeLineaId, entran, salen) y qué pasa si
// no trae nada: ver `componer` en partidas.js.
export async function crearVersion(db, { potreroId, fecha, origen, lineas, usuarioId, nota = null, importacionId = null }) {
  // Dos que escriben a la vez en el mismo potrero no comparan contra la misma foto.
  await bloquearPotreros(db, [potreroId]);
  const anterior = await db.versionStock.findFirst({ where: { potreroId }, orderBy: [{ fecha: 'desc' }, { id: 'desc' }], select: { id: true, fecha: true } });
  // Una foto no se mete en el medio de la historia: el detalle de cada cambio
  // es contra la anterior, y la de hoy tiene que ser la suma de todos.
  if (anterior && fecha < anterior.fecha) {
    const p = await db.potrero.findUnique({ where: { id: potreroId }, select: { nombre: true } });
    const [y, m, d] = anterior.fecha.toISOString().slice(0, 10).split('-');
    throw badRequest(`La fecha no puede ser anterior al último dato de ${p?.nombre ?? 'el potrero'} (${d}/${m}/${y})`);
  }
  // Wagyu y General nunca juntos (04/12/2026): ni al mover, ni al entrar, ni
  // al cambiar la categoría, ni en un proceso, la Manga o la planilla.
  await controlarRazas(db, { potreroId, lineas, anteriorId: anterior?.id ?? null });
  const compuesta = await componer(db, { anteriorId: anterior?.id ?? null, lineas: lineas.filter((l) => l.cabezas > 0), origen, usuarioId });
  const v = await db.versionStock.create({
    data: {
      potreroId,
      fecha,
      origen,
      usuarioId,
      nota,
      importacionId,
      lineas: {
        create: compuesta.lineas.map((l) => ({
          loteId: l.loteId,
          categoriaId: l.categoriaId,
          cabezas: l.cabezas,
          pesoPromedioKg: l.pesoPromedioKg ?? null,
          composicion: { create: l.composicion.map((c) => ({ partidaId: c.partidaId, cabezas: c.cabezas, estimado: Boolean(c.estimado) })) },
        })),
      },
    },
  });
  if (compuesta.cambios.length) await db.cambioStock.createMany({ data: compuesta.cambios.map((c) => ({ versionId: v.id, ...c })) });
  return v;
}
