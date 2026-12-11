// El stock de la Manga (docs/superpowers/specs/2026-11-30-operaciones-design.md
// §5.2 y §6.10): lo que hay hoy en la Manga de cada estancia, agrupado por la
// operación de cada lote (lote.operacionId), con desde cuándo está ahí.
import { prisma } from '../db.js';
import { fechaISO } from './importaciones.service.js';
import { mangaDe } from './manga.js';

const num = (d) => (d == null ? null : Number(d));

// Desde cuándo está cada lote en la Manga: el movimiento más nuevo que lo
// trajo; si no hay (un lote cargado de otra forma), la versión más vieja de la
// Manga en la que aparece sin cortes hasta hoy.
async function desdeDeLotes(mangaId, loteIds) {
  const desde = new Map();
  if (!loteIds.length) return desde;
  const movs = await prisma.movimiento.findMany({
    where: { potreroDestinoId: mangaId, loteDestinoId: { in: loteIds } },
    orderBy: [{ fecha: 'desc' }, { id: 'desc' }],
    select: { loteDestinoId: true, fecha: true },
  });
  for (const m of movs) if (!desde.has(m.loteDestinoId)) desde.set(m.loteDestinoId, fechaISO(m.fecha));

  const faltan = new Set(loteIds.filter((id) => !desde.has(id)));
  if (!faltan.size) return desde;
  const versiones = await prisma.versionStock.findMany({
    where: { potreroId: mangaId },
    orderBy: [{ fecha: 'desc' }, { id: 'desc' }],
    take: 500,
    select: { fecha: true, lineas: { select: { loteId: true, cabezas: true } } },
  });
  for (const loteId of faltan) {
    let fecha = null;
    for (const v of versiones) {
      if (!v.lineas.some((l) => l.loteId === loteId && l.cabezas > 0)) break;
      fecha = fechaISO(v.fecha);
    }
    desde.set(loteId, fecha);
  }
  return desde;
}

const minFecha = (a, b) => (a == null ? b : b == null ? a : a < b ? a : b);

// La Manga de una estancia o granja (la crea si todavía no la tiene; un
// feedlot da 400).
export async function stockManga(campoId) {
  const manga = await mangaDe(prisma, campoId);
  const campo = await prisma.campo.findUnique({ where: { id: manga.campoId }, select: { id: true, sigla: true, nombre: true } });
  const version = await prisma.versionStock.findFirst({
    where: { potreroId: manga.id },
    orderBy: [{ fecha: 'desc' }, { id: 'desc' }],
    select: {
      lineas: {
        where: { cabezas: { gt: 0 } },
        select: {
          loteId: true,
          cabezas: true,
          pesoPromedioKg: true,
          categoria: { select: { id: true, nombre: true, orden: true, raza: true } },
          lote: { select: { nombre: true, operacion: { select: { id: true, titulo: true, estado: true, creadoEn: true } } } },
        },
      },
    },
  });
  const lineas = version?.lineas ?? [];
  const desde = await desdeDeLotes(manga.id, lineas.map((l) => l.loteId));

  const grupos = new Map();
  for (const l of [...lineas].sort((a, b) => a.categoria.orden - b.categoria.orden || a.lote.nombre.localeCompare(b.lote.nombre))) {
    const op = l.lote.operacion;
    const clave = op?.id ?? null;
    if (!grupos.has(clave)) grupos.set(clave, { operacion: op ?? null, desde: null, cabezas: 0, lotes: [] });
    const g = grupos.get(clave);
    g.cabezas += l.cabezas;
    g.desde = minFecha(g.desde, desde.get(l.loteId));
    g.lotes.push({
      loteId: l.loteId,
      lote: l.lote.nombre,
      categoriaId: l.categoria.id,
      categoria: l.categoria.nombre,
      // La raza (04/12): para el filtro de arriba.
      raza: l.categoria.raza,
      cabezas: l.cabezas,
      pesoPromedioKg: num(l.pesoPromedioKg),
    });
  }
  // La que está hace más tiempo, primero (sin fecha, al final).
  const operaciones = [...grupos.values()].sort((a, b) => (a.desde ?? '9999').localeCompare(b.desde ?? '9999'));
  return {
    campo,
    mangaId: manga.id,
    cabezas: lineas.reduce((s, l) => s + l.cabezas, 0),
    operaciones,
  };
}

// Las Mangas de las estancias y granjas que el usuario ve (filtroCampos: el de
// alcance.js, con el grupo "estancias"), vacías incluidas, en el orden de las estancias.
export async function stockMangas(filtroCampos) {
  const campos = await prisma.campo.findMany({
    where: { activo: true, ...filtroCampos, tipo: { in: ['ESTANCIA', 'GRANJA'] } },
    select: { id: true, sigla: true, nombre: true },
    orderBy: [{ orden: 'asc' }, { sigla: 'asc' }],
  });
  const res = [];
  for (const c of campos) {
    try {
      res.push(await stockManga(c.id));
    } catch (error) {
      // Una estancia con un potrero común llamado "Manga" no tiene Manga
      // (asegurarMangas lo avisa): se marca, sin tirar abajo la lista.
      if (error.status !== 409) throw error;
      res.push({ campo: c, mangaId: null, cabezas: 0, operaciones: [], conflicto: true });
    }
  }
  return res;
}
