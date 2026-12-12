// Eventos: lo que se les hace a los animales sin cambiar dónde están ni
// cuántos son (diseño docs/superpowers/specs/2026-11-20-eventos-design.md).
// Pesada, recuento, vacunas, tratamientos, ecografía, inseminación, entore,
// aborto, castración, caravaneo, alimentación... Los tipos salen del catálogo
// (TipoMovimiento con efecto REGISTRO).
//
// A quién (body.nivel):
//   CAMPO     la estancia entera (campoId): todos sus lotes con animales;
//   POTRERO   uno o varios potreros enteros (potreroIds): todos sus lotes;
//   CATEGORIA todos los lotes de una categoría en la estancia (campoId + categoriaId);
//   LOTE      los lotes de `lineas` (uno o varios; con menos cabezas, una parte).
// Los niveles grandes son atajos: se registra un EventoRegistro por lote, con
// el nivel anotado. Un tipo solo para hembras (o machos) no se aplica a lotes
// del otro sexo: en un atajo se saltean (y se avisa); elegidos uno por uno, es un error.
// `lineas` trae lo de cada lote (el peso, las cabezas contadas...).
//
// Efecto en el stock (una versión nueva del potrero, origen EVENTO):
//   PESADA    el peso nuevo del lote (las cabezas no cambian);
//   RECUENTO  si hay diferencia, las cabezas contadas (con el motivo); sin
//             diferencia, solo el registro.
// La fecha de lo que cambia el stock no puede ser anterior al último dato del
// potrero (como un movimiento). Lo demás, cualquier fecha que no sea futura.
//
// Anular: lo que no tocó el stock se anula y listo. Una pesada o un recuento
// con diferencia, solo si después no hubo otro cambio en ese potrero (como
// revertir un movimiento): se anulan juntos los del mismo potrero de esa
// carga y otra versión deja el stock como estaba.
import { nombreEtapa } from './historial.js';
import { coincideRaza, exigirFiltroRaza } from './razas.js';
import { randomUUID } from 'node:crypto';
import { prisma } from '../db.js';
import { badRequest, conflict, notFound, parseId } from '../errors.js';
import { aFecha, fechaISO, hoyISO } from './importaciones.service.js';
import { crearVersion, fotoActual } from './lotes.js';
import { fechaUY } from './stock.service.js';
import { lineaDelLote, textoDatos, validarComunes } from './eventos.datos.js';
import { colgarDeProceso } from './procesos.service.js';
import { abrirOperacion, actualizarEstado, bloquearOperacion, enOperacion, siguientePaso } from './operaciones.service.js';
import { esManga, llevaManga, mangaDe, restaurarEnManga } from './manga.js';
import { aplicar, avisoManga, cabezasDeLaOperacion } from './movimientos.service.js';
import { EN_LA_MANGA } from './operaciones.js';
import { controlarCorrigeA } from './corrige.js';
import { errorPosterior, operacionDeVersion } from './revertir.js';

const NOMBRE_NIVEL = {
  CAMPO: 'a la estancia entera',
  POTRERO: 'por potrero entero',
  CATEGORIA: 'por categoría',
  LOTE: 'por lote',
  PARTE_LOTE: 'a una parte de un lote',
};
const NOMBRE_SEXO = { HEMBRA: 'hembras', MACHO: 'machos' };
const MAX_LOTES = 500;

async function tipoDeEvento(db, tipoId) {
  const tipo = await db.tipoMovimiento.findUnique({ where: { id: tipoId } });
  if (!tipo) throw badRequest('El tipo de evento no existe');
  if (!tipo.activo) throw badRequest(`El tipo ${tipo.nombre} está desactivado`);
  if (tipo.efecto !== 'REGISTRO') throw badRequest(`${tipo.nombre} no es un evento: se registra con el botón +`);
  // La parición mueve animales (las madres, los terneros que entran): se carga desde su proceso.
  if (tipo.clave === 'PARICION') throw badRequest('La parición se carga desde su proceso (Registro → Procesos)');
  return tipo;
}

export const tipoDeEventoPorId = (tipoId) => tipoDeEvento(prisma, tipoId);

// ¿Este tipo se le puede aplicar a una categoría de ese sexo? (null = mixta o sin definir: sí)
const sexoCorresponde = (tipo, sexo) => tipo.sexo === 'CUALQUIERA' || !sexo || sexo === tipo.sexo;

// Los lotes a los que se aplica, con su foto de hoy:
//   [{ lote: { id, nombre, campoId, categoriaId }, potrero, linea, categoria }]
// y cuántos se saltearon por el sexo.
async function resolverLotes(db, tipo, body) {
  const nivel = body.nivel ?? 'LOTE';
  if (nivel !== 'LOTE' && !tipo.niveles.includes(nivel)) throw badRequest(`${tipo.nombre} no se anota ${NOMBRE_NIVEL[nivel]}`);

  const fotos = new Map(); // potreroId → foto
  const foto = async (potreroId) => {
    if (!fotos.has(potreroId)) fotos.set(potreroId, await fotoActual(db, potreroId));
    return fotos.get(potreroId);
  };
  const potreroSelect = { id: true, nombre: true, campoId: true, tipo: true };
  const candidatos = [];
  const agregarPotrero = async (potrero, filtro = () => true) => {
    for (const l of (await foto(potrero.id)).lineas) {
      if (l.cabezas > 0 && filtro(l)) candidatos.push({ potrero, linea: l });
    }
  };

  let campoId = null;
  let referencia = null; // para la oración de la vista previa
  if (nivel === 'CAMPO' || nivel === 'CATEGORIA') {
    const campo = body.campoId && (await db.campo.findUnique({ where: { id: body.campoId }, select: { id: true, nombre: true } }));
    if (!campo) throw badRequest('Elegí la estancia');
    campoId = campo.id;
    let categoria = null;
    if (nivel === 'CATEGORIA') {
      categoria = body.categoriaId && (await db.categoria.findUnique({ where: { id: body.categoriaId } }));
      if (!categoria) throw badRequest('Elegí la categoría');
      if (!sexoCorresponde(tipo, categoria.sexo)) {
        throw badRequest(`${tipo.nombre} es solo para ${NOMBRE_SEXO[tipo.sexo]}: ${categoria.nombre} no corresponde`);
      }
    }
    referencia = nivel === 'CAMPO' ? { campo: campo.nombre } : { categoria: categoria.nombre };
    const potreros = await db.potrero.findMany({ where: { campoId: campo.id, activo: true }, select: potreroSelect, orderBy: [{ orden: 'asc' }, { nombre: 'asc' }] });
    for (const p of potreros) await agregarPotrero(p, (l) => !categoria || l.categoriaId === categoria.id);
  } else if (nivel === 'POTRERO') {
    const ids = [...new Set(body.potreroIds ?? [])];
    if (!ids.length) throw badRequest('Elegí al menos un potrero');
    const potreros = await db.potrero.findMany({ where: { id: { in: ids } }, select: potreroSelect });
    if (potreros.length !== ids.length) throw badRequest('Hay potreros elegidos que no existen');
    campoId = potreros[0].campoId;
    if (potreros.some((p) => p.campoId !== campoId)) throw badRequest('Los potreros tienen que ser de la misma estancia');
    referencia = { potreros: potreros.map((p) => p.nombre) };
    for (const id of ids) await agregarPotrero(potreros.find((p) => p.id === id));
  } else {
    if (!body.lineas?.length) throw badRequest('Elegí a qué lotes se lo hiciste');
    const vistos = new Set();
    for (const linea of body.lineas) {
      if (vistos.has(linea.loteId)) throw badRequest('Hay un lote elegido dos veces');
      vistos.add(linea.loteId);
      const lote = await db.lote.findUnique({ where: { id: linea.loteId }, include: { potrero: { select: potreroSelect } } });
      if (!lote) throw badRequest('Hay lotes elegidos que no existen');
      if (!lote.activo) throw badRequest('Ese lote está cerrado: no tiene animales');
      const l = (await foto(lote.potreroId)).lineas.find((x) => x.loteId === lote.id);
      if (!l || !(l.cabezas > 0)) throw badRequest('Ese lote no tiene animales cargados');
      candidatos.push({ potrero: lote.potrero, linea: l });
    }
    campoId = candidatos[0].potrero.campoId;
    if (candidatos.some((c) => c.potrero.campoId !== campoId)) throw badRequest('Los lotes tienen que ser de la misma estancia');
  }

  // El sexo y la raza de cada categoría.
  await exigirFiltroRaza(body.raza, db);
  const cats = await db.categoria.findMany({ where: { id: { in: [...new Set(candidatos.map((c) => c.linea.categoriaId))] } }, select: { id: true, sexo: true, raza: true } });
  const sexos = new Map(cats.map((c) => [c.id, c.sexo]));
  const razas = new Map(cats.map((c) => [c.id, c.raza]));
  let omitidos = 0;
  const elegidos = [];
  for (const c of candidatos) {
    // Con el filtro de raza (04/12), los atajos solo toman los lotes de esa
    // raza: los otros no se ven en la pantalla, así que no se tocan.
    if (body.raza && nivel !== 'LOTE' && !coincideRaza(razas.get(c.linea.categoriaId), body.raza)) continue;
    if (sexoCorresponde(tipo, sexos.get(c.linea.categoriaId))) {
      elegidos.push(c);
    } else if (nivel === 'LOTE') {
      throw badRequest(`${tipo.nombre} es solo para ${NOMBRE_SEXO[tipo.sexo]}: no para ${c.linea.categoria}`);
    } else {
      omitidos += 1;
    }
  }
  if (!elegidos.length) {
    throw badRequest(omitidos ? `No hay lotes de ${NOMBRE_SEXO[tipo.sexo]} en lo elegido: ${tipo.nombre} es solo para ${NOMBRE_SEXO[tipo.sexo]}` : 'No hay lotes con animales en lo elegido');
  }
  if (elegidos.length > MAX_LOTES) throw badRequest(`Son demasiados lotes juntos (${elegidos.length}): anotalo por partes`);
  return { nivel, campoId, referencia, elegidos, omitidos, fotos };
}

// Arma todo lo que se va a guardar, sin guardar nada: lo usan la vista previa
// y el registro (dentro de la transacción).
export async function planificar(db, body) {
  const tipo = await tipoDeEvento(db, body.tipoId);
  const comunes = validarComunes(tipo.clave, body.datos);
  if (comunes.error) throw badRequest(comunes.error);
  const { nivel, campoId, referencia, elegidos, omitidos, fotos } = await resolverLotes(db, tipo, body);
  const porLote = new Map((body.lineas ?? []).map((l) => [l.loteId, l]));
  const ids = new Set(elegidos.map((c) => c.linea.loteId));
  for (const loteId of porLote.keys()) {
    if (!ids.has(loteId)) throw badRequest('Hay datos de un lote que no es parte de lo elegido');
  }

  const dia = body.fecha ?? hoyISO();
  const registros = [];
  const cambios = new Map(); // potreroId → { potrero, lineas } (la foto nueva)
  for (const { potrero, linea } of elegidos) {
    const r = lineaDelLote(tipo.clave, porLote.get(linea.loteId), { nombre: linea.lote, cabezas: linea.cabezas, pesoPromedioKg: linea.pesoPromedioKg });
    if (r.error) throw badRequest(r.error);
    if (r.parte && !tipo.niveles.includes('PARTE_LOTE')) {
      throw badRequest(`${tipo.nombre} se anota al lote entero: son ${linea.cabezas} ${linea.categoria}`);
    }
    if (!r.parte && nivel === 'LOTE' && !tipo.niveles.includes('LOTE')) throw badRequest(`${tipo.nombre} no se anota por lote`);
    let despues = null;
    if (r.cambia) {
      const ultima = fechaISO(fotos.get(potrero.id).version?.fecha);
      if (ultima && dia < ultima) throw badRequest(`La fecha no puede ser anterior al último dato de ${potrero.nombre} (${fechaUY(ultima)})`);
      if (!cambios.has(potrero.id)) cambios.set(potrero.id, { potrero, lineas: fotos.get(potrero.id).lineas.map((l) => ({ ...l })) });
      const nueva = cambios.get(potrero.id).lineas.find((l) => l.loteId === linea.loteId);
      Object.assign(nueva, r.cambia);
      despues = { cabezas: nueva.cabezas, pesoPromedioKg: nueva.pesoPromedioKg };
    }
    registros.push({
      potrero,
      lote: { id: linea.loteId, nombre: linea.lote },
      categoria: { id: linea.categoriaId, nombre: linea.categoria },
      nivel: nivel === 'LOTE' ? (r.parte ? 'PARTE_LOTE' : 'LOTE') : nivel,
      cabezas: r.cabezas,
      datos: { ...comunes.datos, ...r.datos },
      antes: { cabezas: linea.cabezas, pesoPromedioKg: linea.pesoPromedioKg },
      despues,
    });
  }
  // Procesos: un evento de reproducción de un lote que está en un proceso
  // abierto se cuelga solo, con la etapa que le toca.
  const deProceso = await colgarDeProceso(db, tipo, registros);
  registros.forEach((r, i) => {
    r.proceso = deProceso[i];
  });
  const corrigeAId = await controlarCorrigeA(db, 'registro', body.corrigeAId);
  return { tipo, dia, nivel, campoId, referencia, omitidos, registros, cambios, nota: body.nota ?? null, corrigeAId };
}

const plural = (n, uno, varios) => `${n.toLocaleString('es-UY')} ${n === 1 ? uno : varios}`;

// Lo que se va a hacer, en una frase de campo (12/12): "Vas a pesar 100
// Terneros chicos de 8.1 en la Manga". El verbo sale del tipo; los demás,
// "Vas a anotar <evento> a …". La fecha, solo si no es hoy.
const VERBOS = {
  PESADA: ['pesar', 'Pesaste'],
  RECUENTO: ['contar', 'Contaste'],
  CASTRACION: ['castrar', 'Castraste'],
  IDENTIFICACION: ['caravanear', 'Caravaneaste'],
  ECOGRAFIA: ['ecografiar', 'Ecografiaste'],
  VACUNA_AFTOSA: ['vacunar', 'Vacunaste', ' contra aftosa'],
  VACUNA_CARBUNCLO: ['vacunar', 'Vacunaste', ' contra carbunclo'],
};

export function oracion(plan, { hecho = false, enManga = false } = {}) {
  const regs = plan.registros;
  const total = regs.reduce((s, r) => s + r.cabezas, 0);
  const categorias = [...new Set(regs.map((r) => r.categoria?.nombre).filter(Boolean))];
  const quienes = categorias.length === 1 ? `${total.toLocaleString('es-UY')} ${categorias[0]}` : plural(total, 'cabeza', 'cabezas');
  const potreros = [...new Set(regs.map((r) => (esManga(r.potrero) ? 'la Manga' : r.potrero.nombre)))];
  let donde = '';
  if (plan.nivel === 'CAMPO') donde = ` de toda ${plan.referencia.campo}`;
  else if (potreros.length === 1) donde = potreros[0] === 'la Manga' ? ' en la Manga' : ` de ${potreros[0]}`;
  else if (potreros.length > 1) donde = ` de ${potreros.length} potreros`;
  const lotes = regs.length > 1 ? ` (${plural(regs.length, 'lote', 'lotes')})` : '';
  const manga = enManga && !donde.endsWith('en la Manga') ? ' en la Manga' : '';
  const fecha = plan.dia && plan.dia !== hoyISO() ? `, el ${fechaUY(plan.dia)}` : '';
  const [verbo, pasado, cola = ''] = VERBOS[plan.tipo.clave] ?? [`anotar ${plan.tipo.nombre.toLowerCase()} a`, `Anotaste ${plan.tipo.nombre.toLowerCase()} a`];
  return `${hecho ? pasado : `Vas a ${verbo}`}${cola} ${quienes}${donde}${lotes}${manga}${fecha}`; // el punto lo pone la pantalla
}

const avisosDe = (plan) =>
  plan.omitidos ? [`No se incluyen ${plural(plan.omitidos, 'lote', 'lotes')} de ${plan.tipo.sexo === 'HEMBRA' ? 'machos' : 'hembras'}: ${plan.tipo.nombre} es solo para ${NOMBRE_SEXO[plan.tipo.sexo]}`] : [];

const lineaVista = (r, clave) => ({
  loteId: r.lote.id,
  lote: r.lote.nombre,
  potreroId: r.potrero.id,
  potrero: r.potrero.nombre,
  categoria: r.categoria.nombre,
  nivel: r.nivel,
  cabezas: r.cabezas,
  datos: r.datos,
  texto: textoDatos(clave, r.datos),
  antes: r.antes,
  despues: r.despues,
  proceso: r.proceso ? { id: r.proceso.procesoId, nombre: r.proceso.nombre, etapa: r.proceso.etapa } : null,
});

export async function vistaPrevia(body) {
  if (body.porManga) return vistaPreviaPorManga(body);
  const plan = await planificar(prisma, body);
  return vistaDe(plan);
}

function vistaDe(plan) {
  return {
    tipo: { id: plan.tipo.id, clave: plan.tipo.clave, nombre: plan.tipo.nombre },
    fecha: plan.dia,
    nivel: plan.nivel,
    oracion: oracion(plan),
    lotes: plan.registros.length,
    cabezas: plan.registros.reduce((s, r) => s + r.cabezas, 0),
    cambiaStock: plan.cambios.size > 0,
    avisos: avisosDe(plan),
    lineas: plan.registros.map((r) => lineaVista(r, plan.tipo.clave)),
  };
}

// Guarda un evento ya planificado. operacionDe(registro) da la operación de
// cada registro ({ id, paso }) o null (los anclas de procesos no son de una
// operación). Devuelve el grupoId.
export async function guardarEvento(tx, plan, usuarioId, operacionDe = () => null) {
  const grupoId = randomUUID();
  const fecha = aFecha(plan.dia);
  // Una versión por potrero que cambia (con todos sus lotes).
  const versiones = new Map();
  for (const [potreroId, { lineas }] of plan.cambios) {
    const v = await crearVersion(tx, { potreroId, fecha, origen: 'EVENTO', lineas, usuarioId, nota: plan.nota });
    versiones.set(potreroId, v.id);
    // Un recuento que da 0: el lote queda cerrado (como al corregir el stock).
    for (const l of lineas) if (l.cabezas === 0) await tx.lote.update({ where: { id: l.loteId }, data: { activo: false } });
  }
  const operaciones = [];
  for (const r of plan.registros) operaciones.push(await operacionDe(r));
  await tx.eventoRegistro.createMany({
    data: plan.registros.map((r, i) => ({
      tipoId: plan.tipo.id,
      fecha,
      campoId: plan.campoId,
      potreroId: r.potrero.id,
      loteId: r.lote.id,
      categoriaId: r.categoria.id,
      nivel: r.nivel,
      cabezas: r.cabezas,
      datos: r.datos,
      nota: plan.nota,
      grupoId,
      versionId: r.despues ? versiones.get(r.potrero.id) : null,
      procesoId: r.proceso?.procesoId ?? null,
      etapa: r.proceso?.etapa ?? null,
      eventoId: operaciones[i]?.id ?? null,
      paso: operaciones[i]?.paso ?? null,
      corrigeAId: plan.corrigeAId ?? null,
      usuarioId,
    })),
  });
  return grupoId;
}

// Guarda un evento con sus operaciones (diseño 2026-11-30-operaciones §6.1 y
// §6.2): los registros de lotes que están en la Manga son un paso de la
// operación de cada lote; los demás, una SIMPLE de un paso (cerrada). Los
// anclas de procesos no son de ninguna. Devuelve { grupoId, operaciones }
// (cada operación tocada, con lo que hace falta para la auditoría).
export async function guardarEventoEnOperaciones(tx, plan, usuarioId) {
  const sinProceso = plan.registros.filter((r) => !r.proceso);
  const deLote = new Map(
    (await tx.lote.findMany({ where: { id: { in: sinProceso.map((r) => r.lote.id) } }, select: { id: true, operacionId: true } })).map((l) => [l.id, l.operacionId]),
  );
  const enManga = (r) => esManga(r.potrero) && deLote.get(r.lote.id) != null;
  const abiertas = new Map(); // operacionId → { op, paso }
  for (const r of sinProceso.filter(enManga)) {
    const id = deLote.get(r.lote.id);
    if (!abiertas.has(id)) {
      const op = await bloquearOperacion(tx, id);
      abiertas.set(id, { op, paso: await siguientePaso(tx, id) });
    }
  }
  const sueltos = sinProceso.filter((r) => !enManga(r));
  const simple = sueltos.length
    ? await abrirOperacion(tx, { tipo: 'SIMPLE', campoId: plan.campoId, fecha: aFecha(plan.dia), usuarioId, nota: plan.nota, titulo: plan.tipo.nombre.slice(0, 80) })
    : null;
  const grupoId = await guardarEvento(tx, plan, usuarioId, (r) => {
    if (r.proceso) return null;
    if (enManga(r)) {
      const { op, paso } = abiertas.get(deLote.get(r.lote.id));
      return { id: op.id, paso };
    }
    return { id: simple.id, paso: 1 };
  });
  const operaciones = [];
  for (const { op } of abiertas.values()) {
    const titulo = op.titulo && op.titulo !== EN_LA_MANGA ? op.titulo : plan.tipo.nombre.slice(0, 80);
    if (titulo !== op.titulo) await tx.eventoMovimiento.update({ where: { id: op.id }, data: { titulo } });
    const estado = await actualizarEstado(tx, op.id, usuarioId);
    operaciones.push({ id: op.id, tipo: op.tipo, titulo, estado: estado.despues, porManga: op.porManga, abrio: false, cerro: estado.antes === 'ABIERTA' && estado.despues === 'CERRADA' });
  }
  if (simple) operaciones.push({ id: simple.id, tipo: simple.tipo, titulo: simple.titulo, estado: 'CERRADA', porManga: false, abrio: false, cerro: false });
  return { grupoId, operaciones };
}

export async function registrar(body, usuarioId) {
  if (body.porManga) return registrarPorManga(body, usuarioId);
  const { plan, grupoId, operaciones } = await prisma.$transaction(
    async (tx) => {
      const plan = await planificar(tx, body);
      return { plan, ...(await guardarEventoEnOperaciones(tx, plan, usuarioId)) };
    },
    { timeout: 60_000, maxWait: 10_000 },
  );
  return respuesta(plan, grupoId, operaciones);
}

// --- Por la Manga (diseño 2026-11-30-operaciones §6.2; fase 3) ---
// Primero los lotes elegidos van enteros a la Manga de su estancia (un paso
// de una operación por la Manga: nueva, o la abierta que dice operacionId);
// después se anota el evento ahí (el paso siguiente). Todo en una transacción.

const sinManga = ({ porManga, operacionId, ...resto }) => resto;

// Los lotes que van a la Manga, cada uno con todas sus cabezas (o el error).
async function lotesALaManga(db, plan) {
  if (!plan.registros.length) throw badRequest('No hay animales para llevar a la Manga');
  const campo = await db.campo.findUnique({ where: { id: plan.campoId }, select: { nombre: true, tipo: true } });
  if (!llevaManga(campo)) throw badRequest(`${campo?.nombre ?? 'Ese campo'} es un feedlot: no tiene Manga`);
  if (!plan.tipo.niveles.includes('LOTE')) throw badRequest(`${plan.tipo.nombre} no se anota por lote: anotalo derecho`);
  if (plan.registros.some((r) => r.proceso)) throw badRequest(`Ese ${plan.tipo.nombre.toLowerCase()} es parte de un proceso: anotalo derecho`);
  if (plan.registros.some((r) => esManga(r.potrero))) throw badRequest('Hay animales que ya están en la Manga: anotalo derecho');
  return plan.registros.map((r) => ({ id: r.lote.id, nombre: r.lote.nombre, cabezas: r.antes.cabezas, potrero: r.potrero.nombre }));
}

// El evento, ahora sobre los mismos lotes en la Manga (lote por lote).
function cuerpoEnLaManga(body, lotes) {
  const porLote = new Map((body.lineas ?? []).map((l) => [l.loteId, l]));
  const { nivel, campoId, potreroIds, categoriaId, ...resto } = sinManga(body);
  return { ...resto, nivel: 'LOTE', lineas: lotes.map((l) => ({ ...porLote.get(l.id), loteId: l.id })) };
}

async function vistaPreviaPorManga(body) {
  const plan = await planificar(prisma, sinManga(body));
  const lotes = await lotesALaManga(prisma, plan);
  const aviso = await avisoManga(plan.campoId, body.operacionId ?? null);
  const vista = vistaDe(plan);
  return {
    ...vista,
    oracion: oracion(plan, { enManga: true }),
    avisos: [...(aviso ? [aviso] : []), ...vista.avisos],
    manga: { lotes: lotes.length, cabezas: lotes.reduce((s, l) => s + l.cabezas, 0), ...(body.operacionId && { operacionId: body.operacionId }) },
  };
}

async function registrarPorManga(body, usuarioId) {
  const { plan, grupoId, operaciones, lotes } = await prisma.$transaction(
    async (tx) => {
      const antes = await planificar(tx, sinManga(body));
      const lotes = await lotesALaManga(tx, antes);
      const opciones = { campoId: antes.campoId, fecha: aFecha(antes.dia), usuarioId, operacionId: body.operacionId ?? null, porManga: true, nota: antes.nota };
      const { operacion } = await enOperacion(tx, opciones, async ({ operacion, paso }) => {
        const manga = await mangaDe(tx, antes.campoId);
        for (const l of lotes) {
          await aplicar(tx, { fecha: antes.dia, loteOrigenId: l.id, cabezas: l.cabezas, destinoPotreroId: manga.id, modo: 'ENTERO' }, usuarioId, {
            eventoId: operacion.id,
            paso,
            porManga: true,
          });
        }
        return { paso: { clase: 'A_MANGA', nombre: 'A la Manga' } };
      });
      const plan = await planificar(tx, cuerpoEnLaManga(body, lotes));
      const r = await guardarEventoEnOperaciones(tx, plan, usuarioId);
      // La operación con el título y el estado de después del evento (abrió con los movimientos).
      const despues = r.operaciones.find((o) => o.id === operacion.id);
      const juntas = [{ ...operacion, ...(despues && { titulo: despues.titulo, estado: despues.estado, cerro: despues.cerro }) }];
      return { plan, lotes, grupoId: r.grupoId, operaciones: [...juntas, ...r.operaciones.filter((o) => o.id !== operacion.id)] };
    },
    { timeout: 60_000, maxWait: 10_000 },
  );
  return respuesta(plan, grupoId, operaciones, { aLaManga: lotes.map((l) => ({ lote: l.nombre, potrero: l.potrero, cabezas: l.cabezas })) });
}

async function respuesta(plan, grupoId, operaciones, extra = {}) {
  const operacion = operaciones[0] ?? null;
  const eventos = await listarEventos(undefined, { grupoId });
  return {
    grupoId,
    eventos,
    operacion: operacion && {
      id: operacion.id,
      tipo: operacion.tipo,
      titulo: operacion.titulo,
      estado: operacion.estado,
      cabezasEnManga: await cabezasDeLaOperacion(operacion),
    },
    operacionesAuditoria: operaciones,
    oracion: oracion(plan, { hecho: true }),
    auditoria: {
      grupoId,
      tipo: plan.tipo.nombre,
      fecha: plan.dia,
      nivel: plan.nivel,
      ...(plan.referencia && { referencia: plan.referencia }),
      lotes: plan.registros.length,
      cabezas: plan.registros.reduce((s, r) => s + r.cabezas, 0),
      cambiaStock: plan.cambios.size > 0,
      ...(operacion && { operacionId: operacion.id }),
      ...extra,
      lineas: plan.registros.map((r) => ({ lote: r.lote.nombre, potrero: r.potrero.nombre, cabezas: r.cabezas, ...r.datos })),
      ...(plan.nota && { nota: plan.nota }),
    },
  };
}

// --- Lista ---

const incluir = {
  tipo: { select: { id: true, clave: true, nombre: true } },
  campo: { select: { id: true, sigla: true, nombre: true } },
  potrero: { select: { id: true, nombre: true, campoId: true, tipo: true, campo: { select: { sigla: true } } } },
  lote: { select: { id: true, nombre: true } },
  categoria: { select: { id: true, nombre: true } },
  usuario: { select: { nombre: true } },
  anuladoPor: { select: { nombre: true } },
  proceso: { select: { id: true, nombre: true } },
  evento: { select: { id: true, tipo: true, titulo: true, estado: true, porManga: true } },
  // Corregir sin revertir (fase 4 del diseño): lo que corrige y quién lo corrigió.
  corrigeA: { select: { id: true, fecha: true, datos: true, tipo: { select: { clave: true } } } },
  correcciones: {
    where: { anulado: false },
    orderBy: { id: 'desc' },
    take: 1,
    select: { id: true, fecha: true, datos: true, nota: true, creadoEn: true, tipo: { select: { clave: true } }, usuario: { select: { nombre: true } } },
  },
};

// La última versión de cada potrero (para saber qué se puede anular).
async function ultimasVersiones(db, potreroIds) {
  const ultimas = new Map();
  for (const id of new Set(potreroIds.filter((p) => p != null))) {
    const v = await db.versionStock.findFirst({ where: { potreroId: id }, orderBy: [{ fecha: 'desc' }, { id: 'desc' }], select: { id: true } });
    ultimas.set(id, v?.id ?? null);
  }
  return ultimas;
}

async function aItems(db, rows) {
  const ultimas = await ultimasVersiones(db, rows.filter((r) => r.versionId != null).map((r) => r.potreroId));
  return rows.map((r) => ({
    id: r.id,
    grupoId: r.grupoId,
    fecha: fechaISO(r.fecha),
    tipo: r.tipo,
    nivel: r.nivel,
    cabezas: r.cabezas,
    datos: r.datos,
    texto: textoDatos(r.tipo.clave, r.datos),
    nota: r.nota,
    campo: r.campo,
    potrero: r.potrero,
    lote: r.lote,
    categoria: r.categoria?.nombre ?? null,
    usuario: r.usuario?.nombre ?? null,
    creadoEn: r.creadoEn,
    cambiaStock: r.versionId != null,
    // Cambió las cabezas (un recuento con diferencia): también va en la
    // pestaña Movimientos. La pesada cambia el stock (los kilos) pero no las
    // cabezas ni el lugar, así que no (pedido de Diego, 20/11).
    cambiaCabezas: r.versionId != null && r.tipo.clave !== 'PESADA',
    anulado: r.anulado,
    anuladoEn: r.anuladoEn,
    anuladoPor: r.anuladoPor?.nombre ?? null,
    motivoAnulacion: r.motivoAnulacion ?? null,
    // Corregir sin revertir: lo que corrige (un registro o el peso de un
    // movimiento) y, si a este lo corrigieron, la corrección.
    corrigeA: r.corrigeA ? { id: r.corrigeA.id, fecha: fechaISO(r.corrigeA.fecha), texto: textoDatos(r.corrigeA.tipo.clave, r.corrigeA.datos) } : null,
    corrigeMovimientoId: r.datos?.corrigeMovimientoId ?? null,
    corregidoPor: r.correcciones?.[0]
      ? {
          id: r.correcciones[0].id,
          fecha: fechaISO(r.correcciones[0].fecha),
          texto: textoDatos(r.correcciones[0].tipo.clave, r.correcciones[0].datos),
          motivo: r.correcciones[0].nota,
          usuario: r.correcciones[0].usuario?.nombre ?? null,
          creadoEn: r.correcciones[0].creadoEn,
        }
      : null,
    // Procesos: si es una etapa de un proceso.
    proceso: r.proceso ?? null,
    // La operación de la que es un paso (null: un ancla de un proceso).
    operacion: r.evento ?? null,
    etapa: r.etapa ?? null,
    // Cómo se llama la etapa en Historial ("Ecografía", "Parición").
    etapaNombre: nombreEtapa(r.etapa),
    // Lo que cambió el stock solo si después no hubo otros cambios en el potrero.
    puedeAnular: !r.anulado && (r.versionId == null || ultimas.get(r.potreroId) === r.versionId),
  }));
}

// Los eventos de esas estancias (campos: { id } o { id: { in } }; undefined =
// todas), del más nuevo al más viejo. Filtros: desde / hasta, potreroId,
// loteId, categoriaId, tipoId y grupoId. soloCabezas: solo los que cambiaron
// las cabezas (ver cambiaCabezas).
//   ids: solo esos eventos (los de la Manga que van en la ficha de un potrero).
//   operacionId: los de esa operación (el detalle de Historial).
export async function listarEventos(campos, { desde, hasta, potreroId, loteId, categoriaId, categoriaIds, tipoId, grupoId, soloCabezas = false, ids, operacionId, usuarioId } = {}) {
  const y = [];
  if (usuarioId) y.push({ usuarioId });
  if (ids) y.push({ id: { in: ids } });
  if (operacionId) y.push({ eventoId: operacionId });
  if (soloCabezas) y.push({ versionId: { not: null } }, { tipo: { clave: { not: 'PESADA' } } });
  // La decisión de un proceso (qué se hizo con las vacías) no es un evento:
  // se ve en el proceso y en sus movimientos.
  y.push({ OR: [{ etapa: null }, { etapa: { not: 'DECISION' } }] });
  if (campos) y.push({ campo: campos });
  if (grupoId) y.push({ grupoId });
  // Uno o varios tipos (12/12: "Cambio de potrero" son tres).
  const tipos = [tipoId].flat().filter(Boolean);
  if (tipos.length) y.push({ tipoId: { in: tipos } });
  if (desde) y.push({ fecha: { gte: aFecha(desde) } });
  if (hasta) y.push({ fecha: { lte: aFecha(hasta) } });
  if (potreroId) y.push({ potreroId });
  if (loteId) y.push({ loteId });
  if (categoriaId) y.push({ categoriaId });
  if (categoriaIds) y.push({ categoriaId: { in: categoriaIds } });
  const rows = await prisma.eventoRegistro.findMany({ where: { AND: y }, include: incluir, orderBy: [{ fecha: 'desc' }, { id: 'desc' }], take: 2000 });
  return aItems(prisma, rows);
}

// --- Para el historial de un potrero ---

const fmt = (n) => (n == null ? '?' : Number(n).toLocaleString('es-UY', { maximumFractionDigits: 1 }));

// Cómo cuenta el historial del potrero la versión que dejó un evento.
export function textoVersionEvento(r) {
  const d = r.datos ?? {};
  if (r.tipo.clave === 'PESADA') {
    const antes = d.pesoAnteriorKg != null ? `de ${fmt(d.pesoAnteriorKg)} a` : 'a';
    return `Pesada del lote ${r.lote.nombre}: ${antes} ${fmt(d.pesoPromedioKg)} kg`;
  }
  if (r.tipo.clave === 'RECUENTO') return `Recuento del lote ${r.lote.nombre}: había ${d.anteriores}, se contaron ${d.contadas}${d.motivo ? ` (${d.motivo})` : ''}`;
  return `${r.tipo.nombre} del lote ${r.lote.nombre}`;
}

// versionId → { texto, titulo }, para las versiones que dejaron los eventos de
// un potrero (y sus anulaciones). El título es el corto de la tabla de la
// ficha ("Pesada", "Anulación de recuento").
export async function textosDeVersiones(potreroId) {
  const rows = await prisma.eventoRegistro.findMany({
    where: { potreroId, OR: [{ versionId: { not: null } }, { versionAnulacionId: { not: null } }] },
    include: { tipo: { select: { clave: true, nombre: true } }, lote: { select: { nombre: true } } },
    orderBy: { id: 'asc' },
  });
  const textos = new Map();
  const sumar = (id, texto, titulo) => {
    const antes = textos.get(id);
    textos.set(id, antes ? { texto: `${antes.texto}; ${texto}`, titulo: antes.titulo === titulo ? titulo : 'Varios eventos' } : { texto, titulo });
  };
  for (const r of rows) {
    if (r.versionId) sumar(r.versionId, textoVersionEvento(r), r.tipo.nombre);
    if (r.versionAnulacionId) sumar(r.versionAnulacionId, `Anulación: ${textoVersionEvento(r)}`, `Anulación de ${r.tipo.nombre.toLowerCase()}`);
  }
  return textos;
}

// --- Anular ---

// La estancia de un evento o de una carga (para el control de alcance).
export async function campoDeRegistro(id) {
  const rid = parseId(id);
  return rid ? ((await prisma.eventoRegistro.findUnique({ where: { id: rid }, select: { campoId: true } }))?.campoId ?? null) : null;
}

export async function campoDeGrupo(grupoId) {
  return (await prisma.eventoRegistro.findFirst({ where: { grupoId: String(grupoId) }, select: { campoId: true } }))?.campoId ?? null;
}

// La versión de un potrero justo antes de otra (null: estaba vacío).
function versionAnterior(db, version) {
  return db.versionStock.findFirst({
    where: { potreroId: version.potreroId, OR: [{ fecha: { lt: version.fecha } }, { fecha: version.fecha, id: { lt: version.id } }] },
    orderBy: [{ fecha: 'desc' }, { id: 'desc' }],
    include: { lineas: true },
  });
}

export const incluirAnular = { ...incluir, version: true };

// Anula estos registros dentro de una transacción. Los que cambiaron el stock
// arrastran a los demás de la misma versión (el mismo potrero, la misma carga).
//   motivo: por qué se anula (obligatorio desde la pantalla, fase 4 del diseño).
export async function anularVarios(tx, registros, usuarioId, { motivo = null } = {}) {
  const porVersion = new Map();
  for (const r of registros) if (r.versionId) porVersion.set(r.versionId, r);
  // Antes de tocar nada: que nada haya cambiado después en esos potreros. En
  // la Manga lo controla la operación, por lote (la comparten varias).
  const comunes = [...porVersion.values()].filter((r) => !esManga(r.potrero));
  const ultimas = await ultimasVersiones(tx, comunes.map((r) => r.potreroId));
  for (const r of comunes) {
    if (ultimas.get(r.potreroId) !== r.versionId) {
      // Regla b (fase 4 del diseño): dice qué operación va primero.
      throw await errorPosterior(tx, await operacionDeVersion(tx, ultimas.get(r.potreroId)), r.potrero.nombre, { verbo: 'anular' });
    }
  }
  const ahora = new Date();
  const anulados = new Set(registros.map((r) => r.id));
  for (const [versionId, r] of porVersion) {
    const nota = `Anulación de la ${r.tipo.nombre.toLowerCase()} del ${fechaUY(fechaISO(r.fecha))}`;
    // En la Manga, una carga puede dejar en la misma versión lotes de varias
    // operaciones: solo se anulan los de la operación de este registro.
    const donde = { versionId, anulado: false, ...(esManga(r.potrero) && { eventoId: r.eventoId }) };
    const hermanos = await tx.eventoRegistro.findMany({ where: donde, select: { id: true, loteId: true } });
    const comun = { fecha: aFecha(hoyISO()), origen: 'EVENTO', usuarioId, nota };
    let v;
    if (esManga(r.potrero)) {
      v = await restaurarEnManga(tx, { ...comun, mangaId: r.potreroId, loteIds: hermanos.map((h) => h.loteId), versionDelPaso: r.version });
    } else {
      const anterior = await versionAnterior(tx, r.version);
      const lineasAntes = (anterior?.lineas ?? []).map((l) => ({ loteId: l.loteId, categoriaId: l.categoriaId, cabezas: l.cabezas, pesoPromedioKg: l.pesoPromedioKg, desdeLineaId: l.id }));
      v = await crearVersion(tx, { ...comun, potreroId: r.potreroId, lineas: lineasAntes });
    }
    const lineas = (await tx.versionStock.findUnique({ where: { id: v.id }, include: { lineas: true } })).lineas;
    // Los lotes vuelven a estar abiertos si estaban (un recuento que había dado 0).
    for (const h of hermanos) {
      anulados.add(h.id);
      if (h.loteId && lineas.some((l) => l.loteId === h.loteId)) await tx.lote.update({ where: { id: h.loteId }, data: { activo: true } });
    }
    await tx.eventoRegistro.updateMany({ where: donde, data: { versionAnulacionId: v.id } });
  }
  await tx.eventoRegistro.updateMany({ where: { id: { in: [...anulados] }, anulado: false }, data: { anulado: true, anuladoEn: ahora, anuladoPorId: usuarioId, motivoAnulacion: motivo } });
  return [...anulados];
}

async function anularDonde(where, usuarioId, siVacio, motivo = null) {
  const ids = await prisma.$transaction(
    async (tx) => {
      const registros = await tx.eventoRegistro.findMany({ where, include: incluirAnular, orderBy: { id: 'asc' } });
      if (!registros.length) throw siVacio();
      // Una etapa de un proceso se anula desde el proceso (deshace también sus movimientos).
      const deProceso = registros.find((r) => r.procesoId != null);
      if (deProceso) throw badRequest(`Es parte del proceso "${deProceso.proceso.nombre}": anulalo desde el proceso`);
      // Un paso de una operación de varios pasos se anula desde la operación.
      const deOperacion = registros.find((r) => r.evento && r.evento.tipo !== 'SIMPLE');
      if (deOperacion) throw badRequest('Se hizo en la Manga: se anula desde la Manga, con "Anular el último paso"');
      const vigentes = registros.filter((r) => !r.anulado);
      if (!vigentes.length) throw conflict(registros.length === 1 ? 'Este evento ya está anulado' : 'Estos eventos ya están anulados');
      return anularVarios(tx, vigentes, usuarioId, { motivo });
    },
    { timeout: 60_000, maxWait: 10_000 },
  );
  const eventos = await aItems(prisma, await prisma.eventoRegistro.findMany({ where: { id: { in: ids } }, include: incluir, orderBy: { id: 'asc' } }));
  const [primero] = eventos;
  return {
    eventos,
    auditoria: {
      tipo: primero.tipo.nombre,
      fecha: primero.fecha,
      grupoId: primero.grupoId,
      registros: eventos.map((e) => e.id),
      lotes: eventos.map((e) => ({ lote: e.lote?.nombre ?? null, potrero: e.potrero?.nombre ?? null, cabezas: e.cabezas })),
      cambiaStock: eventos.some((e) => e.cambiaStock),
    },
  };
}

// Un evento (y, si cambió el stock, los de su mismo potrero en esa carga).
export function anular(id, usuarioId, { motivo = null } = {}) {
  const rid = parseId(id);
  if (!rid) throw notFound('Evento no encontrado');
  return anularDonde({ id: rid }, usuarioId, () => notFound('Evento no encontrado'), motivo);
}

// Todo lo que se cargó junto (una campaña entera).
export function anularGrupo(grupoId, usuarioId, { motivo = null } = {}) {
  return anularDonde({ grupoId: String(grupoId).slice(0, 36) }, usuarioId, () => notFound('Evento no encontrado'), motivo);
}

// --- Para el feedlot ---

// Las dos últimas pesadas (sin anular) de cada lote: Map loteId → [{ fecha, pesoKg }]
// (la más nueva primero).
export async function ultimasPesadas(loteIds) {
  const porLote = new Map();
  if (!loteIds.length) return porLote;
  const rows = await prisma.eventoRegistro.findMany({
    where: { loteId: { in: loteIds }, anulado: false, tipo: { clave: 'PESADA' } },
    select: { loteId: true, fecha: true, datos: true },
    orderBy: [{ fecha: 'desc' }, { id: 'desc' }],
  });
  for (const r of rows) {
    const lista = porLote.get(r.loteId) ?? [];
    if (lista.length < 2 && r.datos?.pesoPromedioKg != null) lista.push({ fecha: fechaISO(r.fecha), pesoKg: Number(r.datos.pesoPromedioKg) });
    porLote.set(r.loteId, lista);
  }
  return porLote;
}
