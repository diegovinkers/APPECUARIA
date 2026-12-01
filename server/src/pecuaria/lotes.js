// Funciones comunes de lotes. Reciben `db`: el cliente de Prisma o una
// transacción, así se pueden usar dentro de una.
import { AsyncLocalStorage } from 'node:async_hooks';
import { badRequest } from '../errors.js';
import { prisma } from '../db.js';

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
export async function nombreOcupado(db, campoId, nombre, exceptoId = null) {
  return db.lote.findFirst({
    where: { campoId, nombre: { equals: nombre, mode: 'insensitive' }, ...(exceptoId && { NOT: { id: exceptoId } }) },
    select: { id: true },
  });
}

// Un nombre automático libre: "10.3 · Terneros", o "10.3 · Terneros (2)" si ya existe.
export async function nombreLibre(db, campoId, base) {
  const raiz = base.slice(0, 74);
  for (let i = 1; ; i++) {
    const nombre = i === 1 ? raiz : `${raiz} (${i})`;
    if (!(await nombreOcupado(db, campoId, nombre))) return nombre;
  }
}

// --- Nombres automáticos (diseño 2026-12-01-nombres-de-lote-y-ficha) ---
// "Lote 12": un número fijo y global, sin el potrero ni la categoría (que se
// muestran aparte, tomados del dato). Las partes de una familia: "Lote 12-a".
// Un agregado que no es un lugar se suma: "Lote 12-a · vacías", "Lote 15 · sep-2027".

// 1 → a … 26 → z, 27 → aa, 28 → ab…
export function letraDeParte(n) {
  let texto = '';
  for (let x = n; x > 0; x = Math.floor((x - 1) / 26)) texto = String.fromCharCode(97 + ((x - 1) % 26)) + texto;
  return texto;
}

const conAgregado = (base, agregado) => (agregado ? `${base} · ${agregado}` : base).slice(0, 80);
export const nombreAuto = (numero, agregado = null) => conAgregado(`Lote ${numero}`, agregado);

// El nombre de una parte nueva de la familia de `raiz` ({ id, numero, campoId }):
// la primera letra que ninguna parte de la familia usa y que está libre en la estancia.
// exceptoId: una parte que ya existe y busca su nombre (no cuenta como ocupada).
export async function nombreDeParte(db, raiz, agregado = null, campoId = raiz.campoId, exceptoId = null) {
  const partes = await db.lote.findMany({ where: { raizId: raiz.id, ...(exceptoId && { NOT: { id: exceptoId } }) }, select: { nombre: true } });
  const usada = (base) => partes.some((p) => p.nombre === base || p.nombre.startsWith(`${base} ·`));
  for (let i = 1; ; i++) {
    const base = `Lote ${raiz.numero}-${letraDeParte(i)}`;
    if (usada(base)) continue;
    const nombre = conAgregado(base, agregado);
    if (!(await nombreOcupado(db, campoId, nombre, exceptoId))) return nombre;
  }
}

// ¿Tiene forma de nombre automático? ("Lote 12", "lote 3-b · vacías")
export const pareceAutomatico = (nombre) => /^lote \d+(-[a-z]+)?(\s|·|$)/i.test(nombre.trim());

// Las vistas previas que hacen la carga de verdad y la deshacen (Simulacion)
// corren dentro de simular(): ahí un lote nuevo no gasta un número (la
// secuencia no vuelve atrás con la transacción) y se llama "Lote nuevo".
const simulacion = new AsyncLocalStorage();
export const simular = (fn) => simulacion.run(true, fn);

// El número que sigue (sin crear el lote): para armar su nombre antes.
async function siguienteNumero(db) {
  const [{ n }] = await db.$queryRaw`SELECT nextval(pg_get_serial_sequence('"lote"', 'numero'))::int AS n`;
  return n;
}

// Crea un lote. Con nombre: tiene que estar libre en el campo (un apodo, o el
// de una parte ya armado). Sin nombre: "Lote N" (+ agregado). raizId: si es
// una parte de otro lote (familia): lleva el número de la raíz.
export async function crearLote(db, { campoId, potrero, categoria, nombre, raizId = null, agregado = null }) {
  let elegido = nombre?.trim();
  let numero;
  if (raizId) {
    const raiz = await db.lote.findUnique({ where: { id: raizId }, select: { id: true, numero: true, campoId: true } });
    numero = raiz.numero;
    if (!elegido) elegido = await nombreDeParte(db, raiz, agregado, campoId);
  } else if (!elegido && simulacion.getStore()) {
    numero = 0;
    elegido = await nombreLibre(db, campoId, conAgregado('Lote nuevo', agregado));
  } else if (!elegido) {
    numero = await siguienteNumero(db);
    elegido = await nombreLibre(db, campoId, nombreAuto(numero, agregado));
  }
  if (nombre?.trim() && (await nombreOcupado(db, campoId, elegido))) throw badRequest(`Ya existe un lote "${elegido}" en este campo`);
  return db.lote.create({ data: { campoId, potreroId: potrero.id, categoriaId: categoria.id, nombre: elegido, raizId, ...(numero != null && { numero }) } });
}

// Guarda una foto nueva del potrero con estas líneas (las de 0 cabezas no van).
export function crearVersion(db, { potreroId, fecha, origen, lineas, usuarioId, nota = null, importacionId = null }) {
  return db.versionStock.create({
    data: {
      potreroId,
      fecha,
      origen,
      usuarioId,
      nota,
      importacionId,
      lineas: {
        create: lineas
          .filter((l) => l.cabezas > 0)
          .map((l) => ({ loteId: l.loteId, categoriaId: l.categoriaId, cabezas: l.cabezas, pesoPromedioKg: l.pesoPromedioKg ?? null })),
      },
    },
  });
}
