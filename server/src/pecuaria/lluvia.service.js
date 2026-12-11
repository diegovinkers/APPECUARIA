// Lluvia de los potreros (docs/superpowers/specs/2026-11-30-lluvia-design.md).
//
// Se anota para una estancia de una vez: un número para todos y los potreros
// que se quiera, corregidos (la pantalla manda el valor final de cada uno).
// Las lecturas de una carga comparten `grupoId`. Se puede anotar más de una
// lluvia el mismo día en un potrero. Nada se edita: se anula una lectura o la
// carga entera, y se vuelve a anotar.
// Los corrales y los feedlots no llevan lluvia.
import { randomUUID } from 'node:crypto';
import { prisma } from '../db.js';
import { badRequest, conflict, notFound, parseId } from '../errors.js';
import { sinPastoNiLluvia } from './pasto.js';
import { aFecha, fechaISO, hoyISO } from './importaciones.service.js';
import { aguaCaidaM3, llevaLluvia, lluviaEntre, mediaEstancia, periodos } from './lluvia.js';

const potreroSelect = { id: true, nombre: true, campoId: true, tipo: true, activo: true, campo: { select: { tipo: true } } };
const redondear = (mm) => Math.round(Number(mm) * 10) / 10;

export const aLecturaLluvia = (l) => ({
  id: l.id,
  potreroId: l.potreroId,
  fecha: fechaISO(l.fecha),
  mm: Number(l.mm),
  grupoId: l.grupoId,
  nota: l.nota,
  anulada: l.anulada,
  usuario: l.usuario?.nombre ?? null,
  creadoEn: l.creadoEn,
});

// --- Anotar ---

// body: { campoId, fecha?, nota?, mmParaTodos?, lecturas: [{ potreroId, mm }] }
export async function registrarLluvia(body, usuarioId) {
  const ids = body.lecturas.map((l) => l.potreroId);
  if (new Set(ids).size !== ids.length) throw badRequest('Hay un potrero elegido dos veces');
  const potreros = await prisma.potrero.findMany({ where: { id: { in: ids } }, select: potreroSelect });
  if (potreros.length !== ids.length || potreros.some((p) => p.campoId !== body.campoId)) {
    throw badRequest('Los potreros tienen que ser de la estancia elegida');
  }
  for (const p of potreros) {
    if (!p.activo) throw badRequest(`${p.nombre} está dado de baja`);
    if (!llevaLluvia(p)) throw badRequest(sinPastoNiLluvia(p, 'lluvia'));
  }
  const fecha = body.fecha ?? hoyISO();
  const grupoId = randomUUID();
  const nombre = new Map(potreros.map((p) => [p.id, p.nombre]));
  const lineas = body.lecturas.map((l) => ({ potreroId: l.potreroId, mm: redondear(l.mm) }));
  const creadas = await prisma.$transaction(
    lineas.map((l) =>
      prisma.lecturaLluvia.create({
        data: { potreroId: l.potreroId, campoId: body.campoId, fecha: aFecha(fecha), mm: l.mm, grupoId, nota: body.nota ?? null, usuarioId },
        include: { usuario: { select: { nombre: true } } },
      }),
    ),
  );
  const paraTodos = body.mmParaTodos == null ? null : redondear(body.mmParaTodos);
  return {
    grupoId,
    fecha,
    lecturas: creadas.map(aLecturaLluvia),
    auditoria: {
      grupoId,
      fecha,
      campoId: body.campoId,
      ...(paraTodos != null && { mmParaTodos: paraTodos }),
      corregidos: paraTodos == null ? 0 : lineas.filter((l) => l.mm !== paraTodos).length,
      lecturas: lineas.map((l) => ({ potrero: nombre.get(l.potreroId), mm: l.mm })),
      ...(body.nota && { nota: body.nota }),
    },
  };
}

// Lo anotado un día en una estancia (sin las anuladas), para avisar "ya tiene".
export async function lluviaDelDia(campoId, fecha = hoyISO()) {
  const rows = await prisma.lecturaLluvia.findMany({
    where: { campoId, fecha: aFecha(fecha), anulada: false },
    orderBy: { id: 'asc' },
    select: { id: true, potreroId: true, mm: true },
  });
  return { fecha, lecturas: rows.map((r) => ({ id: r.id, potreroId: r.potreroId, mm: Number(r.mm) })) };
}

// --- Alcance ---

export async function campoDeLecturaLluvia(id) {
  const lid = parseId(id);
  return lid ? ((await prisma.lecturaLluvia.findUnique({ where: { id: lid }, select: { campoId: true } }))?.campoId ?? null) : null;
}

export async function campoDeGrupoLluvia(grupoId) {
  if (typeof grupoId !== 'string' || grupoId.length > 36) return null;
  return (await prisma.lecturaLluvia.findFirst({ where: { grupoId }, select: { campoId: true } }))?.campoId ?? null;
}

// --- Anular ---

async function anular(where, usuarioId, motivo = null) {
  const rows = await prisma.lecturaLluvia.findMany({ where: { ...where, anulada: false }, orderBy: { id: 'asc' }, include: { potrero: { select: { nombre: true } } } });
  await prisma.lecturaLluvia.updateMany({
    where: { id: { in: rows.map((r) => r.id) }, anulada: false },
    data: { anulada: true, anuladaEn: new Date(), anuladaPorId: usuarioId, motivoAnulacion: motivo },
  });
  return rows;
}

const potrerosAnulados = (rows) => rows.map((r) => ({ potrero: r.potrero.nombre, fecha: fechaISO(r.fecha), mm: Number(r.mm) }));

export async function anularLecturaLluvia(id, usuarioId, { motivo = null } = {}) {
  const lid = parseId(id);
  const l = lid && (await prisma.lecturaLluvia.findUnique({ where: { id: lid }, select: { id: true, anulada: true, grupoId: true } }));
  if (!l) throw notFound('Lluvia no encontrada');
  if (l.anulada) throw conflict('Esta lluvia ya está anulada');
  const rows = await anular({ id: l.id }, usuarioId, motivo);
  return { anuladas: rows.length, auditoria: { id: l.id, grupoId: l.grupoId, potreros: potrerosAnulados(rows), motivo } };
}

export async function anularGrupoLluvia(grupoId, usuarioId, { motivo = null } = {}) {
  if (!(await campoDeGrupoLluvia(grupoId))) throw notFound('Lluvia no encontrada');
  const rows = await anular({ grupoId }, usuarioId, motivo);
  if (!rows.length) throw conflict('Esta lluvia ya está anulada');
  return { anuladas: rows.length, auditoria: { grupoId, potreros: potrerosAnulados(rows), motivo } };
}

// --- Para la ficha ---

// Las lecturas de un potrero, de la más nueva a la más vieja (con las anuladas).
export async function lecturasLluviaDePotrero(potreroId, { limite = 200 } = {}) {
  const rows = await prisma.lecturaLluvia.findMany({
    where: { potreroId },
    orderBy: [{ fecha: 'desc' }, { id: 'desc' }],
    take: limite,
    include: { usuario: { select: { nombre: true } } },
  });
  return rows.map(aLecturaLluvia);
}

// El resumen de la ficha: el potrero y la media de su estancia en cada período
// (semana, mes, ejercicio y año), más la última lluvia. Dos consultas en total.
// potrero: { id, campoId, hectareas, tipo, campo: { tipo } }. null si no lleva lluvia.
export async function resumenLluvia(potrero, hoy = hoyISO()) {
  if (!llevaLluvia(potrero)) return null;
  const pers = periodos(hoy);
  const desde = Object.values(pers).reduce((min, p) => (p.desde < min ? p.desde : min), hoy);
  const [potreros, rows] = await Promise.all([
    prisma.potrero.findMany({
      where: { campoId: potrero.campoId, activo: true },
      select: { id: true, hectareas: true, tipo: true, campo: { select: { tipo: true } } },
    }),
    prisma.lecturaLluvia.findMany({
      where: { campoId: potrero.campoId, anulada: false, fecha: { gte: aFecha(desde), lte: aFecha(hoy) } },
      select: { potreroId: true, fecha: true, mm: true },
    }),
  ]);
  const porPotrero = new Map();
  for (const r of rows) {
    const l = { fecha: fechaISO(r.fecha), mm: Number(r.mm) };
    porPotrero.set(r.potreroId, [...(porPotrero.get(r.potreroId) ?? []), l]);
  }
  const conLluvia = potreros.filter(llevaLluvia);
  const propias = porPotrero.get(potrero.id) ?? [];
  const hectareas = potrero.hectareas == null ? null : Number(potrero.hectareas);
  const resultado = {};
  for (const [clave, p] of Object.entries(pers)) {
    const propio = lluviaEntre(propias, p.desde, p.hasta);
    const { ultima, ...resto } = propio;
    const estancia = mediaEstancia(
      conLluvia.map((q) => ({ hectareas: q.hectareas == null ? null : Number(q.hectareas), ...lluviaEntre(porPotrero.get(q.id) ?? [], p.desde, p.hasta) })),
    );
    resultado[clave] = { ...p, ...resto, aguaM3: aguaCaidaM3(propio.mm, hectareas), estancia };
  }
  return { ultima: lluviaEntre(propias, desde, hoy).ultima, periodos: resultado };
}
