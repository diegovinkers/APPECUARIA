// Al feedlot y Sacar a campo (diseño 2026-12-07-feedlot-y-campo): mover entre
// una estancia y su feedlot no es mover de potrero ni mandar a otra estancia.
// Entrar al corral empieza un encierre, con un motivo; salir lo termina, con
// un resultado (días, kilos ganados, GMD).
//
// Es una operación FEEDLOT, como el entre campos pero sin guía y para quien
// tiene las dos (la estancia y su feedlot):
//   Al feedlot, derecho:      potrero → corral
//   Al feedlot, por la Manga: potrero → Manga de la estancia [→ corral]
//   Sacar a campo, derecho:   corral → potrero
//   Sacar a campo, por la Manga: corral → Manga de la estancia [→ potrero]
// Sin el último lugar, quedan en la Manga (la operación queda abierta) y se
// sigue después: a un corral con Al feedlot (desde la Manga), a un potrero con
// "sacar" de la operación. El paso que cruza (al corral o desde el corral)
// lleva el motivo y, al salir, el resultado del encierre.
import { prisma } from '../db.js';
import { badRequest, notFound } from '../errors.js';
import { calcularPotrero } from './calculos.js';
import { aFecha, fechaISO, hoyISO } from './importaciones.service.js';
import { fotoActual, simular } from './lotes.js';
import { esManga, mangaDe } from './manga.js';
import { listPotrerosTodas } from './lugares.repository.js';
import { parametrosCarga } from './stock.service.js';
import { diasEntre, parametrosFeedlot, sumarDias } from './feedlot.service.js';
import { abrirOperacion, actualizarEstado, bloquearOperacion, siguientePaso } from './operaciones.service.js';
import { EN_LA_MANGA, conDestino } from './operaciones.js';
import { aplicar, auditoriaPaso, avisoManga, avisosDeMezclaMover, datosOperacion } from './movimientos.service.js';
import { CAUSAS_OTRO, CAUSA_ENGORDE, DIRECCION, NOMBRE_DIRECCION, TIPO_DE_DIRECCION, direccionEntre, esFeedlot, parejaDe } from './feedlot.pareja.js';

const r1 = (n) => Math.round(n * 10) / 10;
const r2 = (n) => Math.round(n * 100) / 100;
const campoSelect = { id: true, sigla: true, nombre: true, tipo: true, estanciaId: true, activo: true };
const potreroSelect = { id: true, nombre: true, campoId: true, tipo: true, hectareas: true, hectareasAConfirmar: true, areaUtilizable: true };

// --- Cuentas puras ---

// El resultado del encierre al salir del corral. pesadas: las últimas del lote
// (la más nueva primero), [{ fecha, pesoKg }]. Sin peso de salida, se estima
// como en el análisis del feedlot (desde la última pesada, o desde la entrada,
// con la GMD esperada) y queda marcado `estimado`.
export function resultadoEncierre({ fechaEntrada = null, pesoEntradaKg = null, fecha, pesoSalidaKg = null, pesadas = [], gmdKg }) {
  const dias = fechaEntrada ? Math.max(diasEntre(fechaEntrada, fecha), 0) : null;
  const entrada = pesoEntradaKg == null ? null : Number(pesoEntradaKg);
  const pesada = pesadas.find((p) => p.fecha <= fecha) ?? null;
  const estimado =
    pesada != null ? r1(pesada.pesoKg + Math.max(diasEntre(pesada.fecha, fecha), 0) * gmdKg) : entrada != null && dias != null ? r1(entrada + dias * gmdKg) : null;
  const salida = pesoSalidaKg == null ? estimado : Number(pesoSalidaKg);
  const kgGanados = salida != null && entrada != null ? r1(salida - entrada) : null;
  return {
    fechaEntrada,
    pesoEntradaKg: entrada,
    fechaSalida: fecha,
    dias,
    pesoSalidaKg: salida,
    estimado: pesoSalidaKg == null,
    kgGanados,
    gmdKg: kgGanados != null && dias > 0 ? r2(kgGanados / dias) : null,
    gmdEsperadaKg: gmdKg,
  };
}

// El texto del resultado: "85 días · entraron con 180 kg, salen con 290 kg ·
// +110 kg · GMD 1,29 kg/día". Con el peso estimado, "≈".
export function textoEncierre(e) {
  if (!e) return null;
  const kg = (n) => `${String(n).replace('.', ',')} kg`;
  const aprox = e.estimado ? '≈' : '';
  const partes = [];
  if (e.dias != null) partes.push(`${e.dias} ${e.dias === 1 ? 'día' : 'días'} en el corral`);
  if (e.pesoEntradaKg != null && e.pesoSalidaKg != null) partes.push(`entraron con ${kg(e.pesoEntradaKg)}, salen con ${aprox}${kg(e.pesoSalidaKg)}`);
  else if (e.pesoSalidaKg != null) partes.push(`salen con ${aprox}${kg(e.pesoSalidaKg)}`);
  if (e.kgGanados != null) partes.push(`${e.kgGanados >= 0 ? '+' : ''}${aprox}${kg(e.kgGanados)} por cabeza`);
  if (e.gmdKg != null) partes.push(`GMD ${aprox}${String(e.gmdKg).replace('.', ',')} kg/día`);
  return partes.join(' · ') || null;
}

// --- Datos ---

// Las causas (motivos) de la dirección, activas, en orden.
async function causasDe(db, direccion) {
  const rows = await db.causaMovimiento.findMany({
    where: { activo: true, tipos: { some: { tipo: { clave: TIPO_DE_DIRECCION[direccion] } } } },
    select: { id: true, codigo: true, nombre: true },
    orderBy: [{ orden: 'asc' }, { id: 'asc' }],
  });
  return rows.map((c) => ({ ...c, pideNota: CAUSAS_OTRO.includes(c.codigo), pidePeso: c.codigo === CAUSA_ENGORDE }));
}

async function causaElegida(db, direccion, causaId) {
  const causa = (await causasDe(db, direccion)).find((c) => c.id === causaId);
  if (!causa) throw badRequest(direccion === DIRECCION.ENTRADA ? 'Elegí para qué entran al feedlot' : 'Elegí por qué salen del feedlot');
  return causa;
}

// Las dos últimas pesadas de un lote (dentro de la transacción).
async function pesadasDe(db, loteId) {
  const rows = await db.eventoRegistro.findMany({
    where: { loteId, anulado: false, tipo: { clave: 'PESADA' } },
    select: { fecha: true, datos: true },
    orderBy: [{ fecha: 'desc' }, { id: 'desc' }],
    take: 5,
  });
  return rows.filter((r) => r.datos?.pesoPromedioKg != null).slice(0, 2).map((r) => ({ fecha: fechaISO(r.fecha), pesoKg: Number(r.datos.pesoPromedioKg) }));
}

const cabezasDe = async (db, loteId, potreroId) => (await fotoActual(db, potreroId)).lineas.find((l) => l.loteId === loteId)?.cabezas ?? 0;

// El modo de un paso: todas las cabezas, el lote entero; una parte, un grupo del mismo lote.
const modoPara = (cabezas, tiene) => (cabezas >= tiene ? { modo: 'ENTERO' } : { modo: 'NUEVO', mismoLote: true });

// --- La cadena ---

// Lo que hace falta antes de mover: el lote, la dirección, los dos campos, el
// destino (o null: quedan en la Manga) y el motivo. Tira si algo no cierra.
async function prepararCadena(db, body) {
  const lote = await db.lote.findUnique({ where: { id: body.loteOrigenId }, include: { potrero: { select: potreroSelect }, campo: { select: campoSelect } } });
  if (!lote) throw badRequest('El lote de origen no existe');
  const { direccion } = body;
  let final = body.destinoPotreroId ? await db.potrero.findUnique({ where: { id: body.destinoPotreroId }, select: { ...potreroSelect, activo: true, campo: { select: campoSelect } } }) : null;
  if (body.destinoPotreroId && (!final || !final.activo)) throw badRequest(direccion === DIRECCION.ENTRADA ? 'El corral de destino no existe' : 'El potrero de destino no existe');
  // "A la Manga" como destino: quedan esperando ahí.
  if (esManga(final)) {
    if (direccion === DIRECCION.ENTRADA || final.campoId !== lote.campo.estanciaId) throw badRequest('Esa Manga no es de la estancia de este feedlot');
    final = null;
  }
  const porManga = Boolean(body.porManga) || (!final && body.destinoPotreroId != null);
  if (!final && !porManga) throw badRequest(direccion === DIRECCION.ENTRADA ? 'Elegí el corral' : 'Elegí el potrero');

  let estancia;
  let feedlot;
  if (direccion === DIRECCION.ENTRADA) {
    if (esFeedlot(lote.campo)) throw badRequest('Estos animales ya están en el feedlot: para cambiarlos de corral, usá "Mover de corral"');
    estancia = lote.campo;
    if (final) {
      if (direccionEntre(estancia, final.campo) !== DIRECCION.ENTRADA) throw badRequest('El destino tiene que ser un corral del feedlot de esta estancia');
      feedlot = final.campo;
    } else {
      const { otros } = await parejaDe(db, estancia.id);
      if (!otros.length) throw badRequest(`${estancia.nombre} no tiene feedlot`);
      feedlot = otros[0];
    }
  } else {
    if (!esFeedlot(lote.campo)) {
      throw badRequest(esManga(lote.potrero) ? 'Estos animales ya salieron del feedlot: sacalos de la Manga a un potrero' : 'Estos animales no están en el feedlot');
    }
    feedlot = lote.campo;
    const { otros } = await parejaDe(db, feedlot.id);
    if (!otros.length) throw badRequest(`${feedlot.nombre} no es de ninguna estancia: elegila en Configuración`);
    estancia = otros[0];
    if (final && direccionEntre(feedlot, final.campo) !== DIRECCION.SALIDA) throw badRequest(`El destino tiene que ser un potrero de ${estancia.nombre}`);
  }
  const causa = await causaElegida(db, direccion, body.causaId);
  if (causa.pideNota && !body.nota?.trim()) throw badRequest('Con "Otro", escribí el motivo en la nota');
  if (direccion === DIRECCION.ENTRADA && causa.pidePeso && body.pesoPromedioKg == null) {
    throw badRequest('Para engorde, cargá el peso de entrada: sin él, el corral no puede calcular cuánto ganan');
  }
  return { lote, direccion, final, porManga, estancia, feedlot, causa };
}

// La cadena entera dentro de una transacción. Devuelve la operación, los
// planes de cada paso y lo que hace falta para contestar.
async function cadenaFeedlot(tx, body, usuarioId) {
  const c = await prepararCadena(tx, body);
  const { lote, direccion, final, porManga, estancia, feedlot, causa } = c;
  const otroCampo = direccion === DIRECCION.ENTRADA ? feedlot : estancia;
  const fecha = aFecha(body.fecha ?? hoyISO());
  const dia = body.fecha ?? hoyISO();
  const enManga = esManga(lote.potrero);
  const seguida = enManga && lote.operacionId != null;
  const titulo = `${NOMBRE_DIRECCION[direccion]} · ${causa.nombre}`;
  const operacion = seguida
    ? await bloquearOperacion(tx, lote.operacionId)
    : await abrirOperacion(tx, {
        tipo: 'FEEDLOT',
        campoId: lote.campoId,
        fecha,
        usuarioId,
        porManga,
        estado: porManga ? 'ABIERTA' : 'CERRADA',
        titulo,
        nota: body.nota ?? null,
        campoDestinoId: otroCampo.id,
      });
  const opciones = async (extra = {}) => ({ eventoId: operacion.id, paso: await siguientePaso(tx, operacion.id), porManga: operacion.porManga, ...extra });
  const comun = { fecha: body.fecha, nota: body.nota };
  const deUnaVez = { pesoPromedioKg: body.pesoPromedioKg, partidas: body.partidas, aparte: body.aparte };
  const marca = { direccion, causaId: causa.id };
  const planes = [];
  let encierre = null;

  if (direccion === DIRECCION.ENTRADA) {
    // 1. A la Manga de la estancia (si va por la Manga y no está ya ahí).
    let loteViaje = lote.id;
    let primero = true;
    if (porManga && !enManga) {
      const manga = await mangaDe(tx, estancia.id);
      const cuerpo = { ...comun, ...deUnaVez, loteOrigenId: lote.id, cabezas: body.cabezas, destinoPotreroId: manga.id, pastoOrigen: body.pastoOrigen, ...modoPara(body.cabezas, await cabezasDe(tx, lote.id, lote.potreroId)) };
      const plan = await aplicar(tx, cuerpo, usuarioId, await opciones({ porManga: true }));
      planes.push(plan);
      loteViaje = plan.loteDestino.id;
      primero = false;
    }
    // 2. Al corral.
    if (final) {
      const desde = await tx.lote.findUnique({ where: { id: loteViaje }, select: { potreroId: true } });
      const cuerpo = {
        ...comun,
        loteOrigenId: loteViaje,
        cabezas: body.cabezas,
        destinoPotreroId: final.id,
        ...modoPara(body.cabezas, await cabezasDe(tx, loteViaje, desde.potreroId)),
        // El peso de entrada al corral: el que se cargó (aunque se haya pesado en la Manga).
        pesoPromedioKg: body.pesoPromedioKg,
        ...(primero && { partidas: body.partidas, aparte: body.aparte }),
        // El pasto del potrero que dejan (desde la Manga no hay).
        ...(primero && !enManga && { pastoOrigen: body.pastoOrigen }),
      };
      const plan = await aplicar(tx, cuerpo, usuarioId, await opciones({ feedlot: marca }));
      planes.push(plan);
      encierre = plan.movimiento.encierre;
    }
  } else {
    // El resultado del encierre, con lo que tenía el lote en el corral.
    const { gmdKg } = await parametrosFeedlot(tx);
    encierre = resultadoEncierre({
      fechaEntrada: fechaISO(lote.fechaEntrada),
      pesoEntradaKg: lote.pesoEntradaKg,
      fecha: dia,
      pesoSalidaKg: body.pesoPromedioKg ?? null,
      pesadas: await pesadasDe(tx, lote.id),
      gmdKg,
    });
    // 1. Del corral a la Manga de la estancia, o derecho al potrero.
    const destinoViaje = porManga ? await mangaDe(tx, estancia.id) : final;
    const llegaAlFinal = destinoViaje === final;
    const cuerpo = {
      ...comun,
      ...deUnaVez,
      loteOrigenId: lote.id,
      cabezas: body.cabezas,
      destinoPotreroId: destinoViaje.id,
      ...modoPara(body.cabezas, await cabezasDe(tx, lote.id, lote.potreroId)),
      ...((llegaAlFinal || !final) && body.categoriaId && { categoriaId: body.categoriaId }),
      ...(llegaAlFinal && { pastoDestino: body.pastoDestino }),
    };
    const plan = await aplicar(tx, cuerpo, usuarioId, await opciones({ feedlot: { ...marca, encierre } }));
    planes.push(plan);
    // 2. De la Manga al potrero.
    if (!llegaAlFinal && final) {
      const paso2 = { ...comun, loteOrigenId: plan.loteDestino.id, cabezas: body.cabezas, destinoPotreroId: final.id, modo: 'ENTERO', categoriaId: body.categoriaId, pastoDestino: body.pastoDestino };
      planes.push(await aplicar(tx, paso2, usuarioId, await opciones()));
    }
  }

  // El título: el de la operación que ya tenía uno (una operación de la
  // Manga que sigue al feedlot), si no "Al feedlot · Engorde".
  const tituloFinal = operacion.titulo && operacion.titulo !== EN_LA_MANGA ? operacion.titulo : titulo;
  const llegoAlOtro = planes.some((p) => p.feedlot);
  await tx.eventoMovimiento.update({
    where: { id: operacion.id },
    data: {
      titulo: tituloFinal,
      ...(llegoAlOtro && { campoDestinoId: operacion.campoDestinoId ?? otroCampo.id, camposDestino: conDestino(operacion, otroCampo.id) }),
    },
  });
  const estado = await actualizarEstado(tx, operacion.id, usuarioId);
  return {
    ...c,
    operacion: {
      id: operacion.id,
      tipo: operacion.tipo,
      titulo: tituloFinal,
      estado: estado.despues,
      porManga: operacion.porManga,
      abrio: !seguida,
      cerro: estado.antes === 'ABIERTA' && estado.despues === 'CERRADA',
    },
    planes,
    encierre,
  };
}

const ha = (p) => (p.hectareas == null ? null : Number(p.hectareas));
const calc = (potrero, lineas, kg) =>
  calcularPotrero({ hectareas: ha(potrero), hectareasAConfirmar: potrero.hectareasAConfirmar, areaUtilizable: potrero.areaUtilizable, lineas }, kg);
const sinOrden = (lineas) => lineas.map(({ orden, ...l }) => l);
const campoCorto = ({ id, sigla, nombre }) => ({ id, sigla, nombre });
const pasosDe = (planes) => planes.map((p) => ({ paso: p.movimiento.paso, desde: p.origen.nombre, hasta: p.destino.nombre, cabezas: p.cabezas }));

// Al entrar: la salida probable (la entrada más los días del ciclo).
async function datosDeEntrada(db, encierre) {
  if (!encierre) return null;
  const { cicloDias } = await parametrosFeedlot(db);
  return { fechaEntrada: encierre.fechaEntrada, pesoEntradaKg: encierre.pesoEntradaKg, cicloDias, salidaProbable: sumarDias(encierre.fechaEntrada, cicloDias) };
}

class Simulacion extends Error {
  constructor(resultado) {
    super('simulación');
    this.resultado = resultado;
  }
}

// La vista previa: la cadena de verdad, en una transacción que se deshace.
// Del origen, el antes y el después; del destino (corral o potrero), el antes
// y el después; los pasos, el resultado del encierre (o la salida probable) y
// los avisos.
export async function vistaPreviaFeedlot(body) {
  const kg = await parametrosCarga();
  try {
    await simular(() =>
      prisma.$transaction(
        async (tx) => {
          const r = await cadenaFeedlot(tx, body, null);
          const [primero] = r.planes;
          const ultimo = r.planes.at(-1);
          const avisos = [];
          if (r.porManga) {
            const aviso = await avisoManga(r.estancia.id, r.lote.operacionId ?? null);
            if (aviso) avisos.push(aviso);
          }
          if (r.final) avisos.push(...(await avisosDeMezclaMover(tx, ultimo)));
          if (body.pesoPromedioKg == null) {
            avisos.push(r.direccion === DIRECCION.ENTRADA ? 'Sin peso de entrada, el corral no puede calcular cuánto ganan' : 'Sin peso de salida, el resultado del encierre es estimado');
          }
          throw new Simulacion({
            fecha: primero.dia,
            direccion: r.direccion,
            causa: { id: r.causa.id, nombre: r.causa.nombre },
            estancia: campoCorto(r.estancia),
            feedlot: campoCorto(r.feedlot),
            origen: {
              campo: campoCorto(r.lote.campo),
              potreroId: primero.origen.id,
              potrero: primero.origen.nombre,
              antes: calc(primero.origen, primero.fotoOrigen.lineas, kg),
              despues: calc(primero.origen, primero.lineasOrigen, kg),
              lineas: sinOrden(primero.lineasOrigen),
            },
            destino: {
              campo: campoCorto(await tx.campo.findUnique({ where: { id: ultimo.destino.campoId }, select: campoSelect })),
              potreroId: ultimo.destino.id,
              potrero: ultimo.destino.nombre,
              enLaManga: esManga(ultimo.destino),
              lote: ultimo.loteDestino.nombre,
              categoria: ultimo.categoriaDestino.nombre,
              cabezas: ultimo.cabezas,
              loteEntero: ultimo.modo === 'ENTERO',
              antes: calc(ultimo.destino, ultimo.fotoDestino.lineas, kg),
              despues: calc(ultimo.destino, ultimo.lineasDestino, kg),
              lineas: sinOrden(ultimo.lineasDestino),
            },
            pasos: pasosDe(r.planes),
            // Al salir: el resultado del encierre. Al entrar: la salida probable.
            encierre: r.direccion === DIRECCION.SALIDA ? { ...r.encierre, texto: textoEncierre(r.encierre) } : null,
            entrada: r.direccion === DIRECCION.ENTRADA ? await datosDeEntrada(tx, r.encierre) : null,
            avisos,
          });
        },
        { timeout: 60_000, maxWait: 10_000 },
      ),
    );
  } catch (error) {
    if (error instanceof Simulacion) return error.resultado;
    throw error;
  }
  throw new Error('La simulación no devolvió nada');
}

export async function registrarFeedlot(body, usuarioId) {
  const r = await prisma.$transaction((tx) => cadenaFeedlot(tx, body, usuarioId), { timeout: 60_000, maxWait: 10_000 });
  const ultimo = r.planes.at(-1);
  const cruce = r.planes.find((p) => p.feedlot) ?? ultimo;
  const pasos = pasosDe(r.planes);
  return {
    operacion: datosOperacion(r.operacion),
    direccion: r.direccion,
    causa: { id: r.causa.id, nombre: r.causa.nombre },
    movimiento: {
      id: cruce.movimiento.id,
      cabezas: cruce.cabezas,
      lote: ultimo.loteDestino.nombre,
      loteDestinoId: ultimo.loteDestino.id,
      potreroOrigen: r.planes[0].origen.nombre,
      potreroDestino: ultimo.destino.nombre,
      potreroDestinoId: ultimo.destino.id,
      enLaManga: esManga(ultimo.destino),
    },
    pasos,
    encierre: r.direccion === DIRECCION.SALIDA ? { ...r.encierre, texto: textoEncierre(r.encierre) } : null,
    entrada: r.direccion === DIRECCION.ENTRADA ? await datosDeEntrada(prisma, r.encierre) : null,
    auditoria: {
      operacionId: r.operacion.id,
      direccion: r.direccion,
      motivo: r.causa.nombre,
      estancia: r.estancia.sigla,
      feedlot: r.feedlot.sigla,
      ...auditoriaPaso(cruce),
      ...(r.encierre && { encierre: r.encierre }),
      pasos,
    },
    operacionAuditoria: r.operacion,
  };
}

// A dónde puede ir un lote (para la pantalla): la dirección (según dónde
// está), el otro lado con sus potreros o corrales completos (como la lista de
// potreros), si va por la Manga y los motivos. filtro: filtroCampos de
// alcance.js (los lugares de estancias que el usuario no tiene no se listan).
export async function destinosFeedlot(loteId, filtro) {
  const lote = await prisma.lote.findUnique({ where: { id: loteId }, select: { id: true, activo: true, campoId: true, operacionId: true, potrero: { select: { tipo: true } } } });
  if (!lote) throw notFound('Lote no encontrado');
  const { campo, otros } = await parejaDe(prisma, lote.campoId);
  const direccion = esFeedlot(campo) ? DIRECCION.SALIDA : DIRECCION.ENTRADA;
  const ids = otros.map((c) => c.id).filter((id) => !filtro?.id?.in || filtro.id.in.includes(id));
  const potreros = ids.length ? await listPotrerosTodas({ id: { in: ids } }) : [];
  const deCampo = (c) => potreros.filter((p) => p.campoId === c.id && (direccion === DIRECCION.ENTRADA ? p.tipo === 'CORRAL' : p.tipo !== 'CORRAL'));
  return {
    direccion,
    nombre: NOMBRE_DIRECCION[direccion],
    desde: campoCorto(campo),
    enLaManga: esManga(lote.potrero),
    // La Manga es la de la estancia (el feedlot no tiene).
    manga: direccion === DIRECCION.SALIDA || !esManga(lote.potrero),
    campos: otros.filter((c) => ids.includes(c.id)).map((c) => ({ ...campoCorto(c), tipo: c.tipo, potreros: deCampo(c) })),
    // Hay otro lado, pero el usuario no lo tiene asignado.
    sinAcceso: otros.length > 0 && ids.length === 0,
    causas: await causasDe(prisma, direccion),
  };
}

// El campo de un lote (para el control de alcance cuando quedan en la Manga
// de la estancia sin destino): la estancia del feedlot, si el lote está en uno.
export async function estanciaDelLote(loteId) {
  const lote = await prisma.lote.findUnique({ where: { id: loteId }, select: { campo: { select: campoSelect } } });
  if (!lote) return null;
  return esFeedlot(lote.campo) ? lote.campo.estanciaId : lote.campoId;
}
