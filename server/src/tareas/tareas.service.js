// Objetivos y tareas (vistas por rol, 06/12; docs/superpowers/plans/2026-12-06-vistas-por-rol.md).
//
// Lo que el encargado le deja al capataz: una tarea (para un día) o un
// objetivo (con un plazo), de una estancia y, si se quiere, de un potrero.
// Se ve por estancia, como todo Pecuaria: lo de otra estancia contesta 404.
import { prisma } from '../db.js';
import { badRequest, notFound, parseId } from '../errors.js';
import { filtroCampos, puedeCampo } from '../pecuaria/alcance.js';
import { aFecha, fechaISO, hoyISO } from '../pecuaria/importaciones.service.js';
import { conAvance, tituloDe } from './tareas.medida.js';
import { preguntasDelClima } from '../clima/clima.service.js';

const NO_ENCONTRADA = 'Tarea no encontrada';

// Las hechas se muestran un mes; después quedan en la base (y en la auditoría).
export const DIAS_HECHAS = 30;

const select = {
  id: true,
  tipo: true,
  titulo: true,
  fecha: true,
  estado: true,
  medida: true,
  meta: true,
  hechaEn: true,
  creadoEn: true,
  campo: { select: { id: true, sigla: true, nombre: true } },
  potrero: { select: { id: true, nombre: true } },
  hechaPor: { select: { nombre: true } },
  creadoPor: { select: { nombre: true } },
};

const aTarea = (t) => ({
  id: t.id,
  tipo: t.tipo,
  titulo: t.titulo,
  fecha: fechaISO(t.fecha),
  estado: t.estado,
  // Un objetivo que se mide solo (11/12): la medida, la meta y (en la lista) el avance.
  medida: t.medida ?? null,
  meta: t.meta ?? null,
  campo: t.campo,
  potrero: t.potrero,
  hechaEn: t.hechaEn,
  hechaPor: t.hechaPor?.nombre ?? null,
  creadoPor: t.creadoPor?.nombre ?? null,
  creadoEn: t.creadoEn,
});

// Para la auditoría: lo que se lee sin ir a buscar nada.
const resumen = (t) => ({
  tipo: t.tipo,
  titulo: t.titulo,
  campo: t.campo.sigla,
  potrero: t.potrero?.nombre ?? null,
  fecha: fechaISO(t.fecha),
});

// Las pendientes (todas) y las hechas del último mes, de las estancias que ve
// el usuario (o de una sola: campoId).
export async function listar(user, { campoId } = {}) {
  const id = campoId == null ? null : parseId(campoId);
  if (campoId != null && !id) throw badRequest('La estancia no es válida');
  if (id && !puedeCampo(user, id)) throw notFound('No encontrado');
  const desde = new Date(Date.now() - DIAS_HECHAS * 24 * 60 * 60 * 1000);
  const filas = await prisma.tarea.findMany({
    where: {
      ...(id ? { campoId: id } : { campo: filtroCampos(user) }),
      OR: [{ estado: 'PENDIENTE' }, { hechaEn: { gte: desde } }],
    },
    select,
    orderBy: [{ fecha: 'asc' }, { id: 'asc' }],
  });
  const hoy = hoyISO();
  // La pregunta del clima (11/12): por cada estancia, si hoy se pregunta. Sin milímetros.
  const campos = await prisma.campo.findMany({ where: id ? { id } : { ...filtroCampos(user), activo: true }, select: { id: true, tipo: true } });
  const [conMedida, clima] = await Promise.all([conAvance(filas.map(aTarea), hoy), preguntasDelClima(campos, hoy)]);
  return { hoy, tareas: conMedida, clima };
}

async function buscar(user, valor) {
  const id = parseId(valor);
  const t = id && (await prisma.tarea.findUnique({ where: { id }, select: { ...select, campoId: true } }));
  if (!t || !puedeCampo(user, t.campoId)) throw notFound(NO_ENCONTRADA);
  return t;
}

// El potrero tiene que ser de la estancia, estar activo y no ser la Manga.
async function controlarPotrero(campoId, potreroId) {
  if (potreroId == null) return;
  const p = await prisma.potrero.findUnique({ where: { id: potreroId }, select: { campoId: true, activo: true, tipo: true, nombre: true } });
  if (!p || p.campoId !== campoId) throw badRequest('El potrero tiene que ser de la estancia elegida');
  if (!p.activo) throw badRequest(`${p.nombre} está dado de baja`);
  if (p.tipo === 'MANGA') throw badRequest('Elegí un potrero, no la Manga');
}

export async function crear(user, body) {
  if (!puedeCampo(user, body.campoId)) throw notFound('No encontrado');
  const campo = await prisma.campo.findUnique({ where: { id: body.campoId }, select: { id: true } });
  if (!campo) throw badRequest('La estancia no existe');
  await controlarPotrero(body.campoId, body.potreroId ?? null);
  // Un objetivo que se mide solo: el título dice la meta; la fecha (no se
  // muestra: se renueva cada semana) es el día en que se creó.
  const medida = body.medida ?? null;
  const t = await prisma.tarea.create({
    data: {
      tipo: body.tipo,
      titulo: medida ? tituloDe(medida, body.meta) : body.titulo,
      campoId: body.campoId,
      potreroId: medida ? null : (body.potreroId ?? null),
      fecha: aFecha(body.fecha ?? hoyISO()),
      medida,
      meta: medida ? body.meta : null,
      creadoPorId: user.id,
    },
    select,
  });
  const [tarea] = await conAvance([aTarea(t)], hoyISO());
  return { tarea, auditoria: { ...resumen(t), ...(medida && { medida, meta: t.meta }) } };
}

export async function editar(user, valor, body) {
  const antes = await buscar(user, valor);
  const data = {};
  if (antes.medida) {
    // Un objetivo que se mide solo: solo cambia la meta (y con ella el título).
    if (body.meta == null) throw badRequest('De este objetivo solo se cambia la meta');
    data.meta = body.meta;
    data.titulo = tituloDe(antes.medida, body.meta);
  } else {
    if (body.meta != null) throw badRequest('La meta va con un objetivo que se mide solo');
    if (body.potreroId !== undefined) await controlarPotrero(antes.campoId, body.potreroId);
    if (body.tipo) data.tipo = body.tipo;
    if (body.titulo) data.titulo = body.titulo;
    if (body.fecha) data.fecha = aFecha(body.fecha);
    if (body.potreroId !== undefined) data.potreroId = body.potreroId ?? null;
  }
  const t = await prisma.tarea.update({ where: { id: antes.id }, data, select });
  const a = resumen(antes);
  const d = resumen(t);
  const cambio = { antes: {}, despues: {} };
  for (const k of ['tipo', 'titulo', 'potrero', 'fecha']) {
    if (a[k] !== d[k]) {
      cambio.antes[k] = a[k];
      cambio.despues[k] = d[k];
    }
  }
  if (antes.meta !== t.meta) {
    cambio.antes.meta = antes.meta;
    cambio.despues.meta = t.meta;
  }
  const [tarea] = await conAvance([aTarea(t)], hoyISO());
  return { tarea, auditoria: { titulo: t.titulo, ...cambio } };
}

export async function cambiarEstado(user, valor, estado) {
  const antes = await buscar(user, valor);
  // Se mide solo y se renueva cada semana: no se marca a mano.
  if (antes.medida) throw badRequest('Este objetivo se cuenta solo: no se marca');
  if (antes.estado === estado) return { tarea: aTarea(antes), auditoria: null };
  const hecha = estado === 'HECHA';
  const t = await prisma.tarea.update({
    where: { id: antes.id },
    data: { estado, hechaEn: hecha ? new Date() : null, hechaPorId: hecha ? user.id : null },
    select,
  });
  return { tarea: aTarea(t), auditoria: { titulo: t.titulo, estado } };
}

export async function borrar(user, valor) {
  const t = await buscar(user, valor);
  await prisma.tarea.delete({ where: { id: t.id } });
  return { id: t.id, auditoria: { ...resumen(t), estado: t.estado } };
}
