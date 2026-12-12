// Movimientos de animales entre lotes (DECISIONES §10):
//   SUMAR  una parte (o todo) de un lote se suma a otro lote: toman su categoría;
//   NUEVO  una parte (o todo) forma un lote nuevo, con nombre y categoría; con
//          mismoLote, la parte sigue siendo del mismo lote (familia de lotes,
//          docs/LOGISTICA_MOVIMIENTOS.md §2): misma categoría, nombre
//          "<lote raíz> · <potrero>" y la misma raíz;
//   ENTERO el lote entero cambia de potrero (mantiene su nombre; puede
//          cambiar de categoría);
//   CATEGORIA el lote entero cambia de categoría, en el mismo potrero;
//   REVERSION deshace un movimiento (ver `revertir`).
// Las entradas y salidas (ENTRADA, SALIDA) están en entradas-salidas.service.js;
// la lista, la reversión y el historial de este archivo las incluyen.
// `planificar` arma el resultado sin guardar: lo usan la vista previa y el
// registro (dentro de la transacción), así lo que se ve es lo que se guarda.
import { resumenOperaciones } from './historial.js';
import { prisma } from '../db.js';
import { HttpError, badRequest, conflict, notFound, parseId } from '../errors.js';
import { calcularPotrero, valorVenta } from './calculos.js';
import { aFecha, fechaISO, hoyISO } from './importaciones.service.js';
import { automaticoDe, bloquearPotreros, controlarApodo, crearLote, crearVersion, fotoActual, nombreLibre, nombreOcupado, simular } from './lotes.js';
import { categoriasDeRaza, controlarMismaRaza, controlarRazas } from './razas.js';
import { detallePotrero, fechaUY, llegadasDeLotes, parametrosCarga } from './stock.service.js';
import { estadosProceso } from './procesos.configuracion.js';
import { tipoDeModo, tipoPorClave } from './tipos.repository.js';
import { listarEventos } from './eventos.service.js';
import { listPotrerosTodas } from './lugares.repository.js';
import { avisosDeMezcla, avisoNacidosConComprados, choque } from './mezcla.js';
import { mezclaDeProcesoAlLlegar } from './procesos.mezcla.js';
import { anularPastoDeMovimientos, guardarPastoMovimiento, pastoDelMovimiento, textoPastoMovimiento } from './pasto.service.js';
import { MANGA_SIN_OPERACION, esManga, fueraDeSuOperacion, llevaManga, mangaDe, restaurarEnManga } from './manga.js';
import { stockManga } from './manga.service.js';
import { abrirOperacion, actualizarEstado, bloquearOperacion, enOperacion, lotesEnManga, revertirOperacionEn, siguientePaso } from './operaciones.service.js';
import { errorPosterior, operacionDeVersion } from './revertir.js';
import { EN_LA_MANGA, conDestino, nombreViaje, textoAvisoManga } from './operaciones.js';
import { repartir } from './composicion.js';
import { comoPedido, composicionDelLote } from './partidas.js';
import { conAparte, lineaConPartidas, partidasDeLinea, textoSale } from './partidas.vista.js';
import { anularApartesDeMovimientos, apartesDelMovimiento, apartesVigentes, historialApartes } from './apartes.js';
import { controlarCorrigeA } from './corrige.js';
import { DIRECCION, TIPO_DE_DIRECCION, direccionEntre, direccionEntreIds, usarFeedlot } from './feedlot.pareja.js';

const r2 = (n) => Math.round(n * 100) / 100;
const potreroSelect = { id: true, nombre: true, campoId: true, tipo: true, hectareas: true, hectareasAConfirmar: true, areaUtilizable: true };

async function categoriaActiva(db, id) {
  const c = await db.categoria.findUnique({ where: { id } });
  if (!c) throw badRequest('La categoría elegida no existe');
  if (!c.activo) throw badRequest(`La categoría ${c.nombre} está desactivada`);
  return c;
}

// entreCampos: el destino es de otra estancia (paso 5 del rediseño). Solo se
// puede formar un lote nuevo o llevar el lote entero: el que registra puede no
// ver la estancia de destino, así que no se suma a un lote de allá.
// manga: { operacionId, porManga } de la operación del paso (null: ninguna).
// aplicando: es un paso de verdad (no una vista previa): un lote de la Manga
// solo sale con su operación.
// --- Lotes en grupos (plan 2026-12-02-lotes-grupos) ---
// Un grupo es lote + lugar + estado en el proceso + categoría (en la Manga, el
// lugar incluye la operación). Mover nunca crea un lote: lo que se va es un
// grupo del mismo lote, que se junta solo con el grupo igual del destino. Dos
// lotes distintos nunca se juntan.

// El estado en los procesos de cada grupo: sus roles abiertos, como texto para comparar.
export async function estadosDe(db, loteIds) {
  const pls = await db.procesoLote.findMany({
    where: { loteId: { in: loteIds }, hasta: null, proceso: { estado: 'ABIERTO' } },
    select: { loteId: true, procesoId: true, rol: true, mes: true, destino: true },
  });
  const m = new Map(loteIds.map((id) => [id, []]));
  for (const p of pls) m.get(p.loteId).push(`${p.procesoId}:${p.rol}:${p.mes ?? ''}:${p.destino ?? ''}`);
  return new Map([...m].map(([id, l]) => [id, l.sort().join('|')]));
}

// El grupo de la foto que es del mismo lote, con la misma categoría, el mismo
// estado y (en la Manga) la misma operación. null si no hay.
export async function grupoIgual(db, { foto, raiz, categoriaId, estado, operacionId = null, excepto = null }) {
  const candidatos = foto.lineas.filter((l) => l.loteId !== excepto && l.categoriaId === categoriaId);
  if (!candidatos.length) return null;
  const filas = await db.lote.findMany({ where: { id: { in: candidatos.map((c) => c.loteId) }, activo: true }, select: { id: true, raizId: true, operacionId: true } });
  const est = await estadosDe(db, filas.map((g) => g.id));
  return filas.find((g) => (g.raizId ?? g.id) === raiz && (g.operacionId ?? null) === (operacionId ?? null) && est.get(g.id) === estado) ?? null;
}

// Las reglas de los grupos en un movimiento del "+" (no en las cargas de los
// procesos): devuelve el pedido como hay que hacerlo.
async function reglasDeGrupos(db, body, { lote, origen, destino, fotoOrigen, fotoDestino, mismoPotrero, entreCampos, manga, n, controlMezcla }) {
  const raiz = lote.raizId ?? lote.id;
  // Dos lotes distintos nunca se juntan.
  if (body.modo === 'SUMAR' && body.loteDestinoId) {
    const d = await db.lote.findUnique({ where: { id: body.loteDestinoId }, select: { raizId: true, nombre: true } });
    if (d && (d.raizId ?? body.loteDestinoId) !== raiz) {
      throw badRequest(`Son lotes distintos (${lote.nombre} y ${d.nombre}): no se juntan. Los que van siguen siendo del lote ${lote.nombre}`);
    }
  }
  // "Lote nuevo": un movimiento no crea lotes; los que van son un grupo del
  // mismo lote, con la categoría elegida.
  if (body.modo === 'NUEVO' && !body.mismoLote) {
    if (body.nuevoLote?.nombre?.trim()) throw badRequest(`Un movimiento no crea lotes: los que van siguen siendo del lote ${lote.nombre}`);
    const categoriaId = body.nuevoLote?.categoriaId ?? body.categoriaId;
    body = { ...body, mismoLote: true, ...(categoriaId && { categoriaId }) };
    if (body.cabezas === n) body = { ...body, modo: mismoPotrero ? 'CATEGORIA' : 'ENTERO' };
  }
  // Separar animales de lotes distintos que estaban juntos (con la misma
  // categoría): solo en la Manga (P1, 02/12). El bastón se suma cuando exista.
  const sale = !mismoPotrero && body.modo !== 'CATEGORIA';
  if (sale && controlMezcla && !esManga(origen) && !esManga(destino)) {
    const otro = await otroLoteJunto(db, fotoOrigen, lote);
    if (otro) {
      throw badRequest(
        `El lote ${lote.nombre} está junto con el ${otro.lote} (${lote.categoria.nombre}) en ${origen.nombre}: para separarlos, pasalos por la Manga`,
      );
    }
  }
  // Juntar solo con el grupo igual del destino (no entre campos: llega a la Manga de allá).
  if (entreCampos || !['NUEVO', 'ENTERO', 'CATEGORIA'].includes(body.modo)) return body;
  const categoriaId = body.modo === 'CATEGORIA' ? body.categoriaId : (body.categoriaId ?? lote.categoriaId);
  if (!categoriaId) return body;
  const estado = (await estadosDe(db, [lote.id])).get(lote.id);
  const operacionId = esManga(destino) ? (manga?.operacionId ?? null) : null;
  const igual = await grupoIgual(db, { foto: fotoDestino, raiz, categoriaId, estado, operacionId, excepto: lote.id });
  if (!igual) return body;
  return { ...body, modo: 'SUMAR', loteDestinoId: igual.id, mismoLote: undefined };
}

// Otro lote (no un grupo del mismo) con la misma categoría en la foto.
export async function otroLoteJunto(db, foto, lote) {
  const raiz = lote.raizId ?? lote.id;
  const mismos = foto.lineas.filter((l) => l.loteId !== lote.id && l.categoriaId === lote.categoriaId);
  if (!mismos.length) return null;
  const filas = await db.lote.findMany({ where: { id: { in: mismos.map((l) => l.loteId) } }, select: { id: true, raizId: true } });
  const ajeno = filas.find((g) => (g.raizId ?? g.id) !== raiz);
  return ajeno ? mismos.find((l) => l.loteId === ajeno.id) : null;
}

// interno: lo pide un proceso (sus cargas tienen sus propias reglas de juntar y
// separar): no se aplican las reglas de grupos del "+" (plan 2026-12-02-lotes-grupos).
// controlMezcla: false en un múltiple (lo controla al final, separanLotes).
// feedlot: { direccion } (Al feedlot o Sacar a campo, feedlot.movimientos.js):
// cruza de una estancia a su feedlot o al revés, como entre campos.
async function planificar(db, pedido, { entreCampos = false, feedlot = null, manga = null, aplicando = false, interno = false, controlMezcla = true } = {}) {
  let body = pedido;
  const { loteOrigenId, cabezas: m, destinoPotreroId } = body;
  let { modo } = body;

  const lote = await db.lote.findUnique({
    where: { id: loteOrigenId },
    include: { categoria: true, potrero: { select: potreroSelect } },
  });
  if (!lote) throw badRequest('El lote de origen no existe');
  if (!lote.activo) throw badRequest('Ese lote está cerrado: no tiene animales');
  const origen = lote.potrero;
  // Los dos potreros juntos y en orden (un A→B y un B→A a la vez no se traban).
  await bloquearPotreros(db, [origen.id, destinoPotreroId]);
  if (aplicando && esManga(origen) && lote.operacionId != null && lote.operacionId !== (manga?.operacionId ?? null)) {
    throw badRequest(fueraDeSuOperacion(lote.operacionId));
  }
  const fotoOrigen = await fotoActual(db, origen.id);
  const lineaO = fotoOrigen.lineas.find((l) => l.loteId === lote.id);
  if (!lineaO) throw badRequest('Ese lote no tiene animales cargados');
  const n = lineaO.cabezas;
  if (m > n) throw badRequest(`El lote tiene ${n} cabezas, pusiste ${m}`);

  const destino = await db.potrero.findUnique({ where: { id: destinoPotreroId }, select: potreroSelect });
  if (!destino) throw badRequest('El potrero de destino no existe');
  if (esManga(destino) && !manga?.porManga) throw badRequest(MANGA_SIN_OPERACION);
  // Al salir de la Manga, los estados de un proceso no se mezclan (R1/R4).
  if (esManga(origen) && !esManga(destino) && destino.id !== origen.id) {
    const mezcla = await mezclaDeProcesoAlLlegar(db, lote.id, destino.id);
    if (mezcla) throw badRequest(mezcla);
  }
  const cruza = entreCampos || feedlot != null;
  if (cruza) {
    if (destino.campoId === origen.campoId) {
      throw badRequest('El destino tiene que ser de otro campo: para moverlos dentro del mismo, usá "Mover entre potreros"');
    }
    if (modo !== 'NUEVO' && modo !== 'ENTERO') throw badRequest('Entre campos se forma un lote nuevo o se lleva el lote entero');
    // Entre una estancia y su feedlot, solo con Al feedlot o Sacar a campo
    // (diseño 2026-12-07-feedlot-y-campo); y esos, solo entre los dos.
    const direccion = await direccionEntreIds(db, origen.campoId, destino.campoId);
    if (feedlot && direccion !== feedlot.direccion) {
      throw badRequest(
        feedlot.direccion === DIRECCION.ENTRADA ? 'El destino tiene que ser un corral del feedlot de esta estancia' : 'El destino tiene que ser un potrero de la estancia de este feedlot',
      );
    }
    if (!feedlot && direccion) throw badRequest(usarFeedlot(direccion, await db.campo.findUnique({ where: { id: destino.campoId }, select: { nombre: true } })));
  } else if (destino.campoId !== origen.campoId) {
    const direccion = await direccionEntreIds(db, origen.campoId, destino.campoId);
    if (direccion) throw badRequest(usarFeedlot(direccion, await db.campo.findUnique({ where: { id: destino.campoId }, select: { nombre: true } })));
    throw badRequest('El potrero de destino es de otro campo: usá "Mover entre campos"');
  }
  const mismoPotrero = destino.id === origen.id;
  const fotoDestino = mismoPotrero ? fotoOrigen : await fotoActual(db, destino.id);
  if (!interno && !body.parteFamilia) {
    body = await reglasDeGrupos(db, body, { lote, origen, destino, fotoOrigen, fotoDestino, mismoPotrero, entreCampos: cruza, manga, n, controlMezcla });
    modo = body.modo;
  }
  const madres = body.destete ? await controlarDestete(db, body, { lote, origen, mismoPotrero, entreCampos: cruza }) : null;

  const dia = body.fecha ?? hoyISO();
  for (const [p, foto] of [[origen, fotoOrigen], [destino, fotoDestino]]) {
    const ultima = fechaISO(foto.version?.fecha);
    if (ultima && dia < ultima) {
      throw badRequest(`La fecha no puede ser anterior al último dato de ${p.nombre} (${fechaUY(ultima)})`);
    }
  }

  // Peso: el de los que salen (si se cargó) o el promedio del lote.
  const p = lineaO.pesoPromedioKg;
  const pm = body.pesoPromedioKg ?? p;
  let pesoQuedan = p;
  if (m < n && p != null && pm != null) {
    pesoQuedan = r2((n * p - m * pm) / (n - m));
    if (!(pesoQuedan > 0)) {
      throw badRequest('Con ese peso de los que salen, el promedio de los que quedan da imposible: revisá el peso de los que salen');
    }
  }

  if (modo === 'CATEGORIA') {
    if (!mismoPotrero) throw badRequest('Para cambiar la categoría, el lote se queda en su potrero');
    if (m !== n) throw badRequest(`Para cambiar la categoría tienen que ser todas sus cabezas (${n})`);
    if (!body.categoriaId) throw badRequest('Elegí la categoría nueva');
    if (body.categoriaId === lote.categoriaId) throw badRequest(`El lote ya es ${lote.categoria.nombre}`);
    const c = await categoriaActiva(db, body.categoriaId);
    const lineas = fotoOrigen.lineas.map((l) => (l.loteId === lote.id ? { ...l, categoriaId: c.id, categoria: c.nombre } : { ...l }));
    // Un animal no cambia de raza, y el potrero no queda mezclado (04/12).
    controlarMismaRaza(lote.categoria, c);
    await controlarRazas(db, { potreroId: origen.id, lineas, anteriorId: fotoOrigen.version?.id ?? null });
    return {
      pedido: body,
      dia,
      modo,
      cabezas: m,
      pesoPromedioKg: null,
      nota: body.nota ?? null,
      lote,
      origen,
      destino,
      mismoPotrero,
      categoriaOrigen: { id: lote.categoriaId, nombre: lote.categoria.nombre },
      categoriaDestino: { id: c.id, nombre: c.nombre },
      loteDestino: { id: lote.id, nombre: lote.nombre },
      fotoOrigen,
      fotoDestino,
      lineasOrigen: lineas,
      lineasDestino: lineas,
    };
  }

  // Las fotos nuevas de los potreros (copias de las actuales, con el cambio).
  const lineasOrigen = fotoOrigen.lineas.map((l) => ({ ...l }));
  const lineasDestino = mismoPotrero ? lineasOrigen : fotoDestino.lineas.map((l) => ({ ...l }));
  const enOrigen = lineasOrigen.find((l) => l.loteId === lote.id);
  enOrigen.cabezas = n - m;
  enOrigen.pesoPromedioKg = pesoQuedan;

  let categoriaDestino;
  let loteDestino; // { id?, nombre }
  if (modo === 'SUMAR') {
    if (!body.loteDestinoId) throw badRequest('Elegí el lote al que se suman los animales');
    if (body.loteDestinoId === lote.id) throw badRequest('No se puede sumar un lote a sí mismo');
    const d = lineasDestino.find((l) => l.loteId === body.loteDestinoId);
    if (!d) throw badRequest('El lote elegido no está en el potrero de destino');
    // En la Manga, cada lote es de una sola operación: no se mezclan.
    if (esManga(destino)) {
      const ld = await db.lote.findUnique({ where: { id: d.loteId }, select: { operacionId: true } });
      if (ld.operacionId !== (manga?.operacionId ?? null)) throw badRequest('Ese lote está en la Manga por otro trabajo: no se juntan');
    }
    categoriaDestino = { id: d.categoriaId, nombre: d.categoria };
    loteDestino = { id: d.loteId, nombre: d.lote };
    d.pesoPromedioKg = d.pesoPromedioKg != null && pm != null ? r2((d.cabezas * d.pesoPromedioKg + m * pm) / (d.cabezas + m)) : null;
    d.cabezas += m;
  } else if (modo === 'NUEVO' && body.parteFamilia) {
    // Procesos (diagnóstico, parición): una parte de la familia que puede
    // quedarse en el mismo potrero y cambiar de categoría. Solo la usa el
    // servicio de procesos (la ruta pública no la acepta).
    if (m === n) throw badRequest(`Van todas sus cabezas (${n}): el lote entero no se aparta`);
    const raizId = lote.raizId ?? lote.id;
    const c = body.parteFamilia.categoriaId && body.parteFamilia.categoriaId !== lote.categoriaId ? await categoriaActiva(db, body.parteFamilia.categoriaId) : lote.categoria;
    categoriaDestino = { id: c.id, nombre: c.nombre };
    // Un grupo del mismo lote, con su número (plan 2026-12-02-lotes-grupos).
    loteDestino = { id: null, nombre: lote.nombre, raizId };
    lineasDestino.push({ loteId: null, lote: loteDestino.nombre, categoriaId: c.id, categoria: c.nombre, cabezas: m, pesoPromedioKg: pm, raizId });
  } else if (modo === 'NUEVO' && body.mismoLote) {
    if (m === n) throw badRequest(`Van todas sus cabezas (${n}): mové el lote entero`);
    // Un grupo nuevo del mismo lote (plan 2026-12-02-lotes-grupos): en otro
    // lugar, o en el mismo con otra categoría. Lleva el número del lote.
    const c = body.categoriaId && body.categoriaId !== lote.categoriaId ? await categoriaActiva(db, body.categoriaId) : lote.categoria;
    if (mismoPotrero && c.id === lote.categoriaId) {
      throw badRequest(`Ya están juntos en ${destino.nombre}: para separarlos, cambiales la categoría o llevalos a otro potrero`);
    }
    const raizId = lote.raizId ?? lote.id;
    categoriaDestino = { id: c.id, nombre: c.nombre };
    loteDestino = { id: null, nombre: lote.nombre, raizId };
    lineasDestino.push({ loteId: null, lote: lote.nombre, categoriaId: c.id, categoria: c.nombre, cabezas: m, pesoPromedioKg: pm, raizId });
  } else if (modo === 'NUEVO') {
    if (!body.nuevoLote?.categoriaId) throw badRequest('Elegí la categoría del lote nuevo');
    const c = await categoriaActiva(db, body.nuevoLote.categoriaId);
    categoriaDestino = { id: c.id, nombre: c.nombre };
    const nombre = body.nuevoLote.nombre?.trim();
    // El lote nuevo es de la estancia del destino (la misma, salvo entre campos).
    if (nombre) await controlarApodo(db, destino.campoId, nombre);
    // Sin nombre, "26-07": el número se asigna al registrar (la vista previa no gasta números).
    loteDestino = { id: null, nombre: nombre || 'Lote nuevo', nombreElegido: nombre };
    lineasDestino.push({ loteId: null, lote: loteDestino.nombre, categoriaId: c.id, categoria: c.nombre, cabezas: m, pesoPromedioKg: pm });
  } else {
    if (m !== n) throw badRequest(`Para mover el lote entero tienen que ser todas sus cabezas (${n})`);
    if (mismoPotrero) throw badRequest(`Ese lote ya está en ${destino.nombre}`);
    const c = body.categoriaId && body.categoriaId !== lote.categoriaId ? await categoriaActiva(db, body.categoriaId) : lote.categoria;
    categoriaDestino = { id: c.id, nombre: c.nombre };
    loteDestino = { id: lote.id, nombre: lote.nombre };
    lineasDestino.push({ loteId: lote.id, lote: lote.nombre, categoriaId: c.id, categoria: c.nombre, cabezas: m, pesoPromedioKg: pm });
  }

  // Wagyu y General nunca juntos (04/12): un animal no cambia de raza y el
  // destino no queda mezclado (crearVersion lo vuelve a controlar al registrar;
  // acá, para que la vista previa ya lo diga).
  const catDestino = categoriaDestino.id === lote.categoriaId ? lote.categoria : await db.categoria.findUnique({ where: { id: categoriaDestino.id }, select: { nombre: true, raza: true } });
  controlarMismaRaza(lote.categoria, catDestino);
  await controlarRazas(db, { potreroId: destino.id, lineas: lineasDestino, anteriorId: (mismoPotrero ? fotoOrigen : fotoDestino).version?.id ?? null });

  return {
    pedido: body,
    dia,
    modo,
    entreCampos,
    feedlot,
    madres,
    pesoMovidos: pm ?? null,
    // Para el resultado del encierre (Sacar a campo): el peso que tenía el lote.
    pesoLote: p ?? null,
    guia: entreCampos ? (body.guia ?? null) : null,
    cabezas: m,
    pesoPromedioKg: body.pesoPromedioKg ?? null,
    nota: body.nota ?? null,
    lote,
    origen,
    destino,
    mismoPotrero,
    categoriaOrigen: { id: lote.categoriaId, nombre: lote.categoria.nombre },
    categoriaDestino,
    loteDestino,
    fotoOrigen,
    fotoDestino,
    lineasOrigen: lineasOrigen.filter((l) => l.cabezas > 0),
    lineasDestino: lineasDestino.filter((l) => l.cabezas > 0),
  };
}

// Destete (eventos, paso 5): el lote de terneros (o una parte) se va del
// potrero de las madres a otro potrero, a un lote que ya está, a uno nuevo o
// entero (la categoría al llegar es opcional). El lote de las madres tiene que
// estar en el mismo potrero y no ser de machos. Devuelve { id, nombre } de las madres.
async function controlarDestete(db, body, { lote, origen, mismoPotrero, entreCampos }) {
  const tipo = await tipoPorClave(db, 'DESTETE');
  const activo = (await db.tipoMovimiento.findUnique({ where: { id: tipo.id }, select: { activo: true } }))?.activo;
  if (!activo) throw badRequest('El tipo Destete está desactivado');
  if (entreCampos) throw badRequest('El destete se hace dentro de la estancia');
  if (body.modo === 'CATEGORIA') throw badRequest('En un destete los terneros se van a otro potrero');
  if (mismoPotrero) throw badRequest('En un destete los terneros se van a otro potrero, lejos de las madres');
  if (!body.loteMadresId) throw badRequest('Elegí el lote de las madres');
  if (body.loteMadresId === lote.id) throw badRequest('El lote de las madres no puede ser el mismo de los terneros');
  const madres = await db.lote.findUnique({ where: { id: body.loteMadresId }, include: { categoria: true } });
  if (!madres || !madres.activo || madres.potreroId !== origen.id) throw badRequest(`El lote de las madres tiene que estar en ${origen.nombre}`);
  if (madres.categoria.sexo === 'MACHO') throw badRequest(`El lote de las madres tiene que ser de hembras: ${madres.nombre} es de ${madres.categoria.nombre}`);
  return { id: madres.id, nombre: madres.nombre };
}

const ha = (p) => (p.hectareas == null ? null : Number(p.hectareas));
const calc = (potrero, lineas, kg) =>
  calcularPotrero({ hectareas: ha(potrero), hectareasAConfirmar: potrero.hectareasAConfirmar, areaUtilizable: potrero.areaUtilizable, lineas }, kg);
const sinOrden = (lineas) => lineas.map(({ orden, ...l }) => l);

// Procesos: avisa si los animales salen del proceso de su lote (se suman a un
// lote de afuera o forman un lote nuevo que no es parte de la familia).
async function avisosDeProceso(db, plan, body) {
  const pl = await db.procesoLote.findFirst({ where: { loteId: plan.lote.id, hasta: null, proceso: { estado: 'ABIERTO' } }, include: { proceso: { select: { nombre: true } } } });
  if (!pl) return [];
  const sale = `El lote ${plan.lote.nombre} está en el proceso "${pl.proceso.nombre}"`;
  if (plan.modo === 'SUMAR') {
    const destino = await db.procesoLote.findFirst({ where: { loteId: plan.loteDestino.id, procesoId: pl.procesoId, hasta: null } });
    if (!destino) return [`${sale}: si los sumás a ${plan.loteDestino.nombre}, salen del proceso`];
  }
  if (plan.modo === 'NUEVO' && !(plan.pedido ?? body).mismoLote) return [`${sale}: el lote nuevo no va a ser parte del proceso (con "sigue siendo el mismo lote", sí)`];
  return [];
}

// R10 (reglas del campo): lo que queda junto en el potrero de destino después
// de mover. Si se suman a un lote, toman su lugar (no se agregan aparte).
export async function avisosDeMezclaMover(db, plan) {
  if (plan.mismoPotrero) return [];
  const ids = plan.fotoDestino.lineas.filter((l) => l.cabezas > 0).map((l) => l.loteId);
  const conProcesos = { procesos: { where: { hasta: null, proceso: { estado: 'ABIERTO' } }, select: { rol: true, proceso: { select: { id: true, nombre: true } } } } };
  const cat = { select: { nombre: true, sexo: true, grupoManejo: true } };
  const lotes = await db.lote.findMany({ where: { id: { in: ids } }, include: { categoria: cat, ...conProcesos } });
  const fila = (l, categoria) => {
    const base = { nombre: l.nombre, categoria: categoria.nombre, sexo: categoria.sexo, grupo: categoria.grupoManejo };
    return l.procesos.length ? l.procesos.map((pl) => ({ ...base, rol: pl.rol, proceso: pl.proceso })) : [base];
  };
  const filas = lotes.flatMap((l) => fila(l, l.categoria));
  const avisos = [];
  if (plan.modo !== 'SUMAR') {
    const propio = await db.lote.findUnique({ where: { id: plan.lote.id }, include: conProcesos });
    filas.push(...fila(propio, await db.categoria.findUnique({ where: { id: plan.categoriaDestino.id }, ...cat })));
  } else {
    avisos.push(...(await avisosAlSumar(db, plan)));
  }
  return [...avisos, ...avisosDeMezcla(filas, { potrero: plan.destino.nombre })];
}

// Al sumar a otro lote (fase 2): los que se suman toman la categoría del lote
// destino (hoy pasaba sin avisar), y si se juntan nacidos acá con comprados.
async function avisosAlSumar(db, plan) {
  const avisos = [];
  const origen = plan.lote.categoria;
  if (origen.id !== plan.categoriaDestino.id) {
    const destino = await db.categoria.findUnique({ where: { id: plan.categoriaDestino.id }, select: { nombre: true, sexo: true, grupoManejo: true } });
    const c = choque({ nombre: origen.nombre, grupo: origen.grupoManejo, sexo: origen.sexo }, { nombre: destino.nombre, grupo: destino.grupoManejo, sexo: destino.sexo });
    avisos.push(
      `${plan.cabezas} ${origen.nombre} se suman a un lote de ${destino.nombre}: pasan a ser ${destino.nombre}` + (c ? ` (no se suelen mezclar: ${c})` : ''),
    );
  }
  const linea = await lineaConPartidas(db, plan.fotoOrigen.version?.id, plan.lote.id);
  const destinoLinea = await lineaConPartidas(db, plan.fotoDestino.version?.id, plan.loteDestino.id);
  const aviso = avisoNacidosConComprados(linea?.composicion, destinoLinea?.composicion, plan.loteDestino.nombre);
  if (aviso) avisos.push(aviso);
  return avisos;
}

export async function vistaPrevia(body) {
  const lote = await prisma.lote.findUnique({ where: { id: body.loteOrigenId }, select: { campoId: true, operacionId: true, potrero: { select: { tipo: true } } } });
  const deLaManga = lote && esManga(lote.potrero) ? lote.operacionId : null;
  const operacionId = body.operacionId ?? deLaManga ?? null;
  const manga = body.porManga || operacionId ? { operacionId, porManga: true } : null;
  const plan = await planificar(prisma, await cuerpoPorManga(prisma, body), { manga });
  const aviso = body.porManga && lote ? await avisoManga(lote.campoId, operacionId) : null;
  const kg = await parametrosCarga();
  const lado = (potrero, foto, lineas) => ({
    potreroId: potrero.id,
    potrero: potrero.nombre,
    antes: calc(potrero, foto.lineas, kg),
    despues: calc(potrero, lineas, kg),
    lineas: sinOrden(lineas),
  });
  return {
    fecha: plan.dia,
    mismoPotrero: plan.mismoPotrero,
    loteDestino: plan.loteDestino.nombre,
    categoriaDestino: plan.categoriaDestino.nombre,
    // Destete: el lote de las madres (null si no es un destete).
    loteMadres: plan.madres?.nombre ?? null,
    origen: lado(plan.origen, plan.fotoOrigen, plan.lineasOrigen),
    destino: plan.mismoPotrero ? null : lado(plan.destino, plan.fotoDestino, plan.lineasDestino),
    avisos: [...(aviso ? [aviso] : []), ...(await avisosDeProceso(prisma, plan, body)), ...(esManga(plan.destino) ? [] : await avisosDeMezclaMover(prisma, plan))],
    // Pasto (opcional): { salida?: 'Bajo en P1', entrada?: 'Alto en P2' } o null.
    pasto: textoPastoMovimiento(await pastoDelMovimiento(prisma, plan, body)) ?? null,
    // De qué partidas salen (fase 2); null si el lote tiene una sola.
    partidas: await partidasDelMovimiento(plan, body),
  };
}

// Qué partidas salen en un movimiento (para la vista previa): las del lote, lo
// que sale (a mano con body.partidas, o proporcional) y el texto. null si el
// lote tiene una sola partida (no hay nada que elegir) o en un cambio de
// categoría (no sale nada del potrero).
async function partidasDelMovimiento(plan, body) {
  if (plan.modo === 'CATEGORIA') return null;
  const linea = await lineaConPartidas(prisma, plan.fotoOrigen.version?.id, plan.lote.id);
  const comp = linea?.composicion ?? [];
  if (comp.length < 2) return null;
  const { sale } = comoPedido(() => repartir(comp, plan.cabezas, body.partidas ?? null));
  return {
    delLote: partidasDeLinea(linea).partidas,
    sale,
    aMano: Boolean(body.partidas),
    texto: textoSale(comp, sale),
  };
}

// Planifica y guarda un movimiento dentro de una transacción ya abierta. Lo
// usan mover, mover entre campos y cada paso de un movimiento múltiple.
export async function aplicar(
  tx,
  body,
  usuarioId,
  { entreCampos = false, feedlot = null, eventoId = null, procesoId = null, registroId = null, paso = null, porManga = false, controlMezcla = true } = {},
) {
  // feedlot: { direccion, causaId, encierre? } (feedlot.movimientos.js).
  const plan = await planificar(tx, body, { entreCampos, feedlot, manga: eventoId ? { operacionId: eventoId, porManga } : null, aplicando: true, interno: procesoId != null, controlMezcla });
  // El pedido como se hace (las reglas de grupos lo pueden cambiar).
  body = plan.pedido ?? body;
  const { lote, origen, destino, dia } = plan;
  const fecha = aFecha(dia);
  plan.pasto = await pastoDelMovimiento(tx, plan, body);

  if (plan.modo === 'NUEVO') {
    const nuevo = await crearLote(tx, {
      campoId: destino.campoId,
      potrero: destino,
      categoria: plan.categoriaDestino,
      nombre: plan.loteDestino.nombreElegido || undefined,
      raizId: plan.loteDestino.raizId ?? null,
      fecha,
    });
    plan.loteDestino.id = nuevo.id;
    plan.loteDestino.nombre = nuevo.nombre;
    for (const l of plan.lineasDestino) {
      if (l.loteId === null) {
        l.loteId = nuevo.id;
        l.lote = nuevo.nombre;
      }
    }
    // Procesos: una parte que "sigue siendo el mismo lote", apartada con el +,
    // sigue en el proceso del lote con el mismo rol.
    // Una parte apartada por un proceso (parteFamilia) sigue en los OTROS
    // procesos del lote con el mismo rol (fase 7: una parida con cría al pie
    // está en el proceso viejo y en el entore nuevo); en el suyo, el rol lo
    // pone el proceso.
    if (body.mismoLote || body.parteFamilia) {
      const pls = await tx.procesoLote.findMany({
        where: { loteId: lote.id, hasta: null, proceso: { estado: 'ABIERTO' }, ...(body.parteFamilia && procesoId != null && { procesoId: { not: procesoId } }) },
      });
      for (const pl of pls) {
        await tx.procesoLote.create({ data: { procesoId: pl.procesoId, loteId: nuevo.id, rol: pl.rol, mes: pl.mes, destino: pl.destino, desde: fecha } });
      }
    }
  }
  const encierre = await entradaAlCorral(tx, plan, { entreCampos, feedlot });
  if (plan.modo === 'ENTERO' || plan.modo === 'CATEGORIA') {
    // Entre campos, el lote entero pasa a la otra estancia. Con un apodo que
    // allá ya usa otro lote, se le suma "(2)" (el nombre es único por estancia).
    // El nombre es único solo entre los lotes (no sus grupos): si es el lote
    // (la raíz), se renombra con todos sus grupos (plan 2026-12-02-lotes-grupos).
    const cambia = destino.campoId !== lote.campoId && lote.raizId == null;
    const nombre = cambia && (await nombreOcupado(tx, destino.campoId, lote.nombre, lote.id)) ? await nombreLibre(tx, destino.campoId, lote.nombre) : undefined;
    if (nombre) await tx.lote.updateMany({ where: { raizId: lote.id }, data: { nombre } });
    await tx.lote.update({ where: { id: lote.id }, data: { potreroId: destino.id, campoId: destino.campoId, categoriaId: plan.categoriaDestino.id, ...(nombre && { nombre }) } });
    if (nombre && plan.loteDestino?.id === lote.id) plan.loteDestino.nombre = nombre;
  } else if (!plan.lineasOrigen.some((l) => l.loteId === lote.id)) {
    // Se movió todo: el lote de origen queda cerrado.
    await tx.lote.update({ where: { id: lote.id }, data: { activo: false } });
  }

  // Partidas (plan 2026-12-02-partidas-fase1): lo que sale del lote (a mano con
  // body.partidas, o proporcional) es justo lo que llega al destino. Un cambio
  // de categoría no cambia la composición (crearVersion la copia).
  if (plan.modo !== 'CATEGORIA') {
    const comp = await composicionDelLote(tx, plan.fotoOrigen.version?.id ?? null, lote.id, usuarioId);
    const { sale, queda } = comoPedido(() => repartir(comp, plan.cabezas, body.partidas ?? null));
    const enOrigen = plan.lineasOrigen.find((l) => l.loteId === lote.id);
    if (enOrigen) enOrigen.composicion = queda;
    plan.lineasDestino.find((l) => l.loteId === plan.loteDestino.id).entran = sale;
    plan.partidas = sale;
  }

  const comun = { fecha, origen: 'MOVIMIENTO', usuarioId, nota: plan.nota };
  const vOrigen = await crearVersion(tx, { ...comun, potreroId: origen.id, lineas: plan.lineasOrigen });
  const vDestino = plan.mismoPotrero ? vOrigen : await crearVersion(tx, { ...comun, potreroId: destino.id, lineas: plan.lineasDestino });

  const tipo = feedlot
    ? await tipoPorClave(tx, TIPO_DE_DIRECCION[feedlot.direccion])
    : entreCampos
      ? await tipoPorClave(tx, 'ENTRE_CAMPOS')
      : plan.madres
        ? await tipoPorClave(tx, 'DESTETE')
        : await tipoDeModo(tx, plan.modo);
  plan.movimiento = await tx.movimiento.create({
    data: {
      campoId: lote.campoId,
      tipoId: tipo.id,
      fecha,
      loteOrigenId: lote.id,
      loteDestinoId: plan.loteDestino.id,
      potreroOrigenId: origen.id,
      potreroDestinoId: destino.id,
      cabezas: plan.cabezas,
      pesoPromedioKg: plan.pesoPromedioKg,
      categoriaOrigenId: plan.categoriaOrigen.id,
      categoriaDestinoId: plan.categoriaDestino.id,
      modo: plan.modo,
      nota: plan.nota,
      // Entre campos: la otra estancia (así aparece también en su lista) y la guía.
      ...(entreCampos && { campoOtroId: destino.campoId, guia: plan.guia }),
      // Al feedlot / Sacar a campo: el otro lado, el motivo y el encierre.
      ...(feedlot && { campoOtroId: destino.campoId, causaId: feedlot.causaId, encierre: encierre ?? undefined }),
      // Destete: el lote de las madres.
      ...(plan.madres && { loteMadresId: plan.madres.id }),
      eventoId,
      // Procesos: el proceso y el ancla de la etapa de la que cuelga.
      procesoId,
      registroId,
      paso,
      versionOrigenId: vOrigen.id,
      versionDestinoId: vDestino.id,
      corrigeAId: await controlarCorrigeA(tx, 'movimiento', body.corrigeAId),
      usuarioId,
    },
  });
  plan.tipoNombre = tipo.nombre;
  await marcarOperacionDeLotes(tx, plan, eventoId);
  await guardarPastoMovimiento(tx, plan.pasto, plan.movimiento, usuarioId);
  // El aparte (punta / medio / cola, fase 2): lo anotado, o lo que hereda una parte nueva.
  await apartesDelMovimiento(tx, plan, body.aparte, usuarioId);
  return plan;
}

// En la Manga, cada lote es de una operación (lote.operacionId): el que queda
// en una Manga es de la operación del paso; el que sale de ella (o se cierra)
// ya no es de ninguna.
async function marcarOperacionDeLotes(tx, plan, eventoId) {
  const { lote, destino, loteDestino } = plan;
  if (loteDestino.id != null) {
    const operacionId = esManga(destino) ? eventoId : null;
    await tx.lote.update({ where: { id: loteDestino.id }, data: { operacionId } });
  }
  const quedo = plan.lineasOrigen.some((l) => l.loteId === lote.id);
  if (loteDestino.id !== lote.id && !quedo && lote.operacionId != null) {
    await tx.lote.update({ where: { id: lote.id }, data: { operacionId: null } });
  }
}

// Feedlot: cuando un lote llega a un corral, su entrada (fecha y peso) queda
// cargada si estaba vacía. Entre campos (de la estancia al feedlot), con la
// fecha del movimiento y el peso de los que llegan. Dentro del mismo campo
// (de un corral a otro), una parte que forma un lote nuevo conserva la
// entrada del lote del que salió: los animales entraron al feedlot ese día.
// Al feedlot (diseño 2026-12-07-feedlot-y-campo): la entrada es siempre la de
// hoy (una vuelta al corral empieza de cero); se guarda la de antes en el
// movimiento, para revertir. Sacar a campo: el lote entero que sale deja su
// entrada (queda en el resultado del encierre). Devuelve lo que va en
// movimiento.encierre (o null).
async function entradaAlCorral(tx, plan, { entreCampos, feedlot = null }) {
  if (feedlot?.direccion === DIRECCION.SALIDA) {
    if (plan.loteDestino.id !== plan.lote.id) return feedlot.encierre ?? null;
    await tx.lote.update({ where: { id: plan.lote.id }, data: { fechaEntrada: null, pesoEntradaKg: null } });
    return { ...feedlot.encierre, loteEntero: true };
  }
  if (plan.destino.tipo !== 'CORRAL' || plan.mismoPotrero) return null;
  const lote = await tx.lote.findUnique({ where: { id: plan.loteDestino.id }, select: { fechaEntrada: true, pesoEntradaKg: true } });
  if (feedlot?.direccion === DIRECCION.ENTRADA) {
    const fechaEntrada = aFecha(plan.dia);
    const pesoEntradaKg = plan.pesoMovidos ?? null;
    await tx.lote.update({ where: { id: plan.loteDestino.id }, data: { fechaEntrada, pesoEntradaKg } });
    return {
      fechaEntrada: plan.dia,
      pesoEntradaKg: pesoEntradaKg == null ? null : Number(pesoEntradaKg),
      // La entrada que tenía el lote (si es el mismo que entra), para revertir.
      antes: plan.loteDestino.id === plan.lote.id ? { fechaEntrada: fechaISO(lote.fechaEntrada), pesoEntradaKg: lote.pesoEntradaKg == null ? null : Number(lote.pesoEntradaKg) } : null,
    };
  }
  const nuevoDeOtro = !entreCampos && plan.modo === 'NUEVO';
  const fecha = entreCampos ? aFecha(plan.dia) : nuevoDeOtro ? plan.lote.fechaEntrada : null;
  const peso = entreCampos ? (plan.pesoMovidos ?? null) : nuevoDeOtro ? plan.lote.pesoEntradaKg : null;
  const data = {
    ...(lote.fechaEntrada == null && fecha != null && { fechaEntrada: fecha }),
    ...(lote.pesoEntradaKg == null && peso != null && { pesoEntradaKg: peso }),
  };
  if (Object.keys(data).length) await tx.lote.update({ where: { id: plan.loteDestino.id }, data });
  return null;
}

// Lo que se audita de un paso.
export const auditoriaPaso = (plan) => ({
  fecha: plan.dia,
  cabezas: plan.cabezas,
  pesoPromedioKg: plan.pesoPromedioKg,
  modo: plan.modo,
  origen: { lote: plan.lote.nombre, potrero: plan.origen.nombre },
  destino: { lote: plan.loteDestino.nombre, potrero: plan.destino.nombre },
  categoriaOrigen: plan.categoriaOrigen.nombre,
  categoriaDestino: plan.categoriaDestino.nombre,
  ...(plan.madres && { tipo: 'Destete', loteMadres: plan.madres.nombre }),
  ...(plan.pasto && { pasto: textoPastoMovimiento(plan.pasto) }),
  ...(plan.nota && { nota: plan.nota }),
});

// Un movimiento es un paso de una operación (diseño 2026-11-30-operaciones
// §6.1): derecho, una operación SIMPLE de un paso, ya cerrada.
export async function registrar(body, usuarioId) {
  const { plan, operacion } = await prisma.$transaction(
    async (tx) => {
      const lote = await tx.lote.findUnique({ where: { id: body.loteOrigenId }, select: { campoId: true, operacionId: true, potrero: { select: { tipo: true } } } });
      if (!lote) throw badRequest('El lote de origen no existe');
      const cuerpo = await cuerpoPorManga(tx, body);
      const opciones = {
        campoId: lote.campoId,
        fecha: aFecha(body.fecha ?? hoyISO()),
        usuarioId,
        nota: body.nota ?? null,
        operacionId: body.operacionId ?? null,
        porManga: Boolean(body.porManga),
        loteEnManga: esManga(lote.potrero) ? lote : null,
      };
      return enOperacion(tx, opciones, async ({ operacion, paso }) => {
        const plan = await aplicar(tx, cuerpo, usuarioId, { eventoId: operacion.id, paso, porManga: operacion.porManga });
        return { plan, paso: clasePaso(plan) };
      });
    },
    { timeout: 30_000, maxWait: 10_000 },
  );
  const movimiento = {
    id: plan.movimiento.id,
    fecha: plan.dia,
    cabezas: plan.cabezas,
    pesoPromedioKg: plan.pesoPromedioKg,
    modo: plan.modo,
    loteOrigen: plan.lote.nombre,
    loteDestino: plan.loteDestino.nombre,
    potreroOrigen: plan.origen.nombre,
    potreroDestino: plan.destino.nombre,
    categoriaOrigen: plan.categoriaOrigen.nombre,
    categoriaDestino: plan.categoriaDestino.nombre,
    tipo: plan.madres ? 'DESTETE' : null,
    loteMadres: plan.madres?.nombre ?? null,
    // Para seguir con el paso siguiente (operaciones, fase 3).
    loteOrigenId: plan.lote.id,
    loteDestinoId: plan.loteDestino.id,
    potreroDestinoId: plan.destino.id,
    aLaManga: esManga(plan.destino),
  };
  return {
    movimiento,
    operacion: { ...datosOperacion(operacion), cabezasEnManga: await cabezasDeLaOperacion(operacion) },
    origen: await detallePotrero(plan.origen.id),
    destino: plan.mismoPotrero ? null : await detallePotrero(plan.destino.id),
    auditoria: { ...auditoriaPaso(plan), operacionId: operacion.id, paso: plan.movimiento.paso },
    operacionAuditoria: operacion,
  };
}

// Cuántas cabezas de la operación quedan en una Manga (0 si es derecha).
export async function cabezasDeLaOperacion(operacion) {
  if (!operacion?.porManga) return 0;
  return (await lotesEnManga(prisma, operacion.id)).reduce((s, l) => s + l.cabezas, 0);
}

// La clase del paso (operaciones.js), para el título de la operación.
function clasePaso(plan) {
  if (esManga(plan.destino) && !plan.mismoPotrero) return { clase: 'A_MANGA', nombre: 'A la Manga' };
  if (esManga(plan.origen) && !plan.mismoPotrero) return { clase: 'DE_MANGA', nombre: 'De la Manga' };
  return { clase: 'MOVIMIENTO', nombre: plan.mismoPotrero && esManga(plan.origen) ? 'Aparte' : plan.tipoNombre };
}

// Por la Manga (diseño §6.2 y decisión 3 del plan de la fase 2): el destino
// es la Manga de la estancia del lote; con todas sus cabezas va el lote
// entero, con una parte, "sigue siendo el mismo lote".
async function cuerpoPorManga(db, body) {
  if (!body.porManga) return body;
  const lote = await db.lote.findUnique({ where: { id: body.loteOrigenId }, select: { campoId: true, potreroId: true } });
  if (!lote) return body;
  const linea = (await fotoActual(db, lote.potreroId)).lineas.find((l) => l.loteId === body.loteOrigenId);
  const manga = await mangaDe(db, lote.campoId);
  const todas = body.cabezas >= (linea?.cabezas ?? 0);
  const { loteDestinoId, nuevoLote, ...resto } = body;
  return { ...resto, destinoPotreroId: manga.id, modo: todas ? 'ENTERO' : 'NUEVO', mismoLote: todas ? undefined : true };
}

// El aviso de que la Manga de la estancia ya tiene animales de otras
// operaciones (diseño §6.2). null si no hay.
export async function avisoManga(campoId, operacionId = null) {
  if (!(await prisma.potrero.findFirst({ where: { campoId, tipo: 'MANGA' }, select: { id: true } }))) return null;
  const { operaciones } = await stockManga(campoId);
  return textoAvisoManga(operaciones.filter((g) => g.operacion && g.operacion.id !== operacionId).map((g) => ({ operacionId: g.operacion.id, lotes: g.lotes })));
}

// Lo que va en la respuesta (sin las marcas para la auditoría).
export const datosOperacion = ({ id, tipo, titulo, estado }) => ({ id, tipo, titulo, estado });

// --- Mover entre campos (paso 5 del rediseño) ---

// A dónde se puede mandar desde una estancia: las demás estancias activas con
// los nombres de sus potreros (nada de su stock: el que registra puede no
// tener esas estancias).
// Las estancias a las que se puede mandar. De las que el usuario ve
// (filtro: filtroCampos de alcance.js; undefined = todas), cada potrero viene
// completo, como en la lista de potreros: qué hay (categorías y cabezas) y su
// uso, para elegir bien el destino. De las otras, solo el id y el nombre.
// El feedlot de la propia estancia (o la estancia del propio feedlot) no se
// ofrece: entre los dos se mueve con Al feedlot y Sacar a campo (diseño
// 2026-12-07-feedlot-y-campo).
export async function destinosEntreCampos(origenCampoId, filtro) {
  const origen = await prisma.campo.findUnique({ where: { id: origenCampoId }, select: { id: true, tipo: true, estanciaId: true } });
  const donde = { activo: true, id: { not: origenCampoId } };
  const todos = await prisma.campo.findMany({
    where: donde,
    select: {
      id: true,
      sigla: true,
      nombre: true,
      // Con Manga (estancia o granja) se puede dejar ahí, sin potrero de destino.
      tipo: true,
      estanciaId: true,
      potreros: { where: { activo: true, tipo: { not: 'MANGA' } }, select: { id: true, nombre: true }, orderBy: [{ orden: 'asc' }, { nombre: 'asc' }] },
    },
    orderBy: [{ orden: 'asc' }, { sigla: 'asc' }],
  });
  const campos = todos.filter((c) => !direccionEntre(origen, c));
  const completos = new Map((await listPotrerosTodas({ ...donde, ...filtro })).map((p) => [p.id, p]));
  return campos.map(({ estanciaId, ...c }) => ({ ...c, potreros: c.potreros.map((p) => completos.get(p.id) ?? p) }));
}

const campoDe = (db, id) => db.campo.findUnique({ where: { id }, select: { id: true, sigla: true, nombre: true } });

class Simulacion extends Error {
  constructor(resultado) {
    super('simulación');
    this.resultado = resultado;
  }
}

// --- Entre campos por las dos Mangas (diseño 2026-11-30-operaciones §6.4) ---
// Todo en una misma operación: 1) del potrero a la Manga de origen (si el lote
// no está ya ahí y la estancia tiene Manga); 2) el viaje, de la Manga de
// origen a la de destino (o al corral, si el destino es un feedlot); 3) si se
// eligió el potrero de destino, de la Manga de destino a ese potrero. Queda
// abierta mientras le queden animales en alguna de las dos Mangas.

const campoSelect = { id: true, sigla: true, nombre: true, tipo: true, estanciaId: true };

async function cadenaEntreCampos(tx, body, usuarioId) {
  const lote = await tx.lote.findUnique({
    where: { id: body.loteOrigenId },
    include: { potrero: { select: potreroSelect }, campo: { select: campoSelect } },
  });
  if (!lote) throw badRequest('El lote de origen no existe');
  let final = body.destinoPotreroId
    ? await tx.potrero.findUnique({ where: { id: body.destinoPotreroId }, select: { ...potreroSelect, campo: { select: campoSelect } } })
    : null;
  if (body.destinoPotreroId && !final) throw badRequest('El potrero de destino no existe');
  const campoDestino = final?.campo ?? (body.campoDestinoId ? await tx.campo.findUnique({ where: { id: body.campoDestinoId }, select: campoSelect }) : null);
  if (!campoDestino) throw badRequest('Elegí la estancia de destino');
  if (campoDestino.id === lote.campoId) throw badRequest('El destino tiene que ser de otro campo: para moverlos dentro del mismo, usá "Mover entre potreros"');
  const alFeedlot = direccionEntre(lote.campo, campoDestino);
  if (alFeedlot) throw badRequest(usarFeedlot(alFeedlot, campoDestino));
  if (esManga(final)) final = null; // a la Manga de destino: quedan esperando ahí
  const mangaDestino = llevaManga(campoDestino) ? await mangaDe(tx, campoDestino.id) : null;
  if (!mangaDestino && !final) throw badRequest('Elegí el corral de destino');

  const fecha = aFecha(body.fecha ?? hoyISO());
  const enMangaOrigen = esManga(lote.potrero);
  const seguida = enMangaOrigen && lote.operacionId != null;
  const operacion = seguida
    ? await bloquearOperacion(tx, lote.operacionId)
    : await abrirOperacion(tx, { tipo: 'ENTRE_CAMPOS', campoId: lote.campoId, fecha, usuarioId, porManga: true, estado: 'ABIERTA', nota: body.nota ?? null, campoDestinoId: campoDestino.id });
  const opciones = async (extra = {}) => ({ eventoId: operacion.id, paso: await siguientePaso(tx, operacion.id), porManga: true, ...extra });
  const comun = { fecha: body.fecha, nota: body.nota };
  const cabezasDe = async (loteId, potreroId) => (await fotoActual(tx, potreroId)).lineas.find((l) => l.loteId === loteId)?.cabezas ?? 0;
  const planes = [];

  // 1. Al corral de origen.
  let loteViaje = lote.id;
  if (!enMangaOrigen && llevaManga(lote.campo)) {
    const mangaOrigen = await mangaDe(tx, lote.campoId);
    const todas = body.cabezas >= (await cabezasDe(lote.id, lote.potreroId));
    const cuerpo = {
      ...comun,
      loteOrigenId: lote.id,
      cabezas: body.cabezas,
      pesoPromedioKg: body.pesoPromedioKg,
      destinoPotreroId: mangaOrigen.id,
      pastoOrigen: body.pastoOrigen,
      ...(todas ? { modo: 'ENTERO' } : { modo: 'NUEVO', mismoLote: true }),
    };
    const plan = await aplicar(tx, cuerpo, usuarioId, await opciones());
    planes.push(plan);
    loteViaje = plan.loteDestino.id;
  }

  // 2. El viaje.
  const destinoViaje = mangaDestino ?? final;
  const origenViaje = await tx.lote.findUnique({ where: { id: loteViaje }, select: { potreroId: true } });
  const todasViaje = body.cabezas >= (await cabezasDe(loteViaje, origenViaje.potreroId));
  const conLoteNuevo = body.modo === 'NUEVO' && body.nuevoLote;
  const viaje = {
    ...comun,
    loteOrigenId: loteViaje,
    cabezas: body.cabezas,
    destinoPotreroId: destinoViaje.id,
    guia: body.guia,
    categoriaId: body.categoriaId,
    ...(conLoteNuevo ? { modo: 'NUEVO', nuevoLote: body.nuevoLote } : todasViaje ? { modo: 'ENTERO' } : { modo: 'NUEVO', mismoLote: true }),
    ...(!planes.length && { pesoPromedioKg: body.pesoPromedioKg, pastoOrigen: body.pastoOrigen }),
    ...(destinoViaje === final && { pastoDestino: body.pastoDestino }),
  };
  const planViaje = await aplicar(tx, viaje, usuarioId, await opciones({ entreCampos: true }));
  planes.push(planViaje);

  // 3. Al potrero de destino.
  if (destinoViaje === mangaDestino && final) {
    const cuerpo = { ...comun, loteOrigenId: planViaje.loteDestino.id, cabezas: body.cabezas, destinoPotreroId: final.id, modo: 'ENTERO', pastoDestino: body.pastoDestino };
    planes.push(await aplicar(tx, cuerpo, usuarioId, await opciones()));
  }

  const titulo = operacion.titulo && operacion.titulo !== EN_LA_MANGA ? operacion.titulo : nombreViaje(lote.campo.sigla, campoDestino.sigla);
  // Repartir a varias estancias desde la Manga (Diego, 01/12): la primera
  // queda como destino ("EG → ER") y la lista suma cada una; así cada estancia
  // ve la operación y saca lo suyo.
  await tx.eventoMovimiento.update({
    where: { id: operacion.id },
    data: { titulo, campoDestinoId: operacion.campoDestinoId ?? campoDestino.id, camposDestino: conDestino(operacion, campoDestino.id) },
  });
  const estado = await actualizarEstado(tx, operacion.id, usuarioId);
  return {
    operacion: {
      id: operacion.id,
      tipo: operacion.tipo,
      titulo,
      estado: estado.despues,
      porManga: true,
      abrio: !seguida,
      cerro: estado.antes === 'ABIERTA' && estado.despues === 'CERRADA',
    },
    planes,
    planViaje,
    lote,
    campoDestino,
  };
}

const pasosDeCadena = (planes) => planes.map((p) => ({ paso: p.movimiento.paso, desde: p.origen.nombre, hasta: p.destino.nombre, cabezas: p.cabezas }));

// Del origen, el antes y el después; del destino, solo lo que llega. La cadena
// se hace de verdad en una transacción y se deshace al final.
export async function vistaPreviaEntreCampos(body) {
  const kg = await parametrosCarga();
  const lote = await prisma.lote.findUnique({ where: { id: body.loteOrigenId }, select: { campoId: true, operacionId: true } });
  const destino = body.destinoPotreroId
    ? (await prisma.potrero.findUnique({ where: { id: body.destinoPotreroId }, select: { campoId: true } }))?.campoId
    : body.campoDestinoId;
  const avisos = [];
  for (const campoId of new Set([lote?.campoId, destino].filter((c) => c != null))) {
    const aviso = await avisoManga(campoId, lote?.operacionId ?? null);
    if (aviso) avisos.push(aviso);
  }
  try {
    await simular(() => prisma.$transaction(
      async (tx) => {
        const r = await cadenaEntreCampos(tx, body, null);
        const [primero] = r.planes;
        const ultimo = r.planes.at(-1);
        throw new Simulacion({
          fecha: primero.dia,
          origen: {
            campo: await campoDe(prisma, primero.origen.campoId),
            potreroId: primero.origen.id,
            potrero: primero.origen.nombre,
            antes: calc(primero.origen, primero.fotoOrigen.lineas, kg),
            despues: calc(primero.origen, primero.lineasOrigen, kg),
            lineas: sinOrden(primero.lineasOrigen),
          },
          destino: {
            campo: await campoDe(prisma, ultimo.destino.campoId),
            potreroId: ultimo.destino.id,
            potrero: ultimo.destino.nombre,
            lote: ultimo.loteDestino.nombre,
            categoria: ultimo.categoriaDestino.nombre,
            cabezas: ultimo.cabezas,
            loteEntero: r.planViaje.modo === 'ENTERO',
          },
          pasos: pasosDeCadena(r.planes),
          avisos,
        });
      },
      { timeout: 60_000, maxWait: 10_000 },
    ));
  } catch (error) {
    if (error instanceof Simulacion) return error.resultado;
    throw error;
  }
  throw new Error('La simulación no devolvió nada');
}

export async function registrarEntreCampos(body, usuarioId) {
  const r = await prisma.$transaction((tx) => cadenaEntreCampos(tx, body, usuarioId), { timeout: 60_000, maxWait: 10_000 });
  const ultimo = r.planes.at(-1);
  const pasos = pasosDeCadena(r.planes);
  const { planViaje } = r;
  return {
    evento: { id: r.operacion.id, tipo: r.operacion.tipo },
    operacion: datosOperacion(r.operacion),
    movimiento: {
      id: planViaje.movimiento.id,
      cabezas: planViaje.cabezas,
      loteOrigen: r.lote.nombre,
      potreroOrigen: r.lote.potrero.nombre,
      campoDestino: r.campoDestino.nombre,
      potreroDestino: ultimo.destino.nombre,
      loteDestino: ultimo.loteDestino.nombre,
    },
    pasos,
    origen: await detallePotrero(r.lote.potrero.id),
    auditoria: {
      evento: r.operacion.id,
      operacionId: r.operacion.id,
      campoDestino: r.campoDestino.sigla,
      ...(planViaje.guia && { guia: planViaje.guia }),
      ...auditoriaPaso(planViaje),
      pasos,
    },
    operacionAuditoria: r.operacion,
  };
}

// --- Movimiento múltiple (paso 5 del rediseño) ---
// Una cadena de movimientos simples dentro de una estancia (A → B, B → C...),
// que se guardan todos juntos o ninguno. Cada paso mueve lo que había antes de
// empezar: no puede salir de un lote que recibió animales en un paso anterior.

async function aplicarMultiple(tx, body, usuarioId, eventoId, kg) {
  const recibieron = new Map(); // loteId → número de paso
  const antes = new Map(); // potreroId → { potrero, lineas } antes de empezar
  const planes = [];
  let campoId = null;
  for (const [i, paso] of body.pasos.entries()) {
    const n = i + 1;
    try {
      if (recibieron.has(paso.loteOrigenId)) {
        throw badRequest(`ese lote recibió animales en el paso ${recibieron.get(paso.loteOrigenId)}: cada paso mueve lo que había antes de empezar`);
      }
      const lote = await tx.lote.findUnique({ where: { id: paso.loteOrigenId }, select: { campoId: true, potreroId: true } });
      if (lote) {
        if (campoId === null) campoId = lote.campoId;
        else if (lote.campoId !== campoId) throw badRequest('todos los pasos tienen que ser de la misma estancia');
      }
      for (const potreroId of [lote?.potreroId, paso.destinoPotreroId]) {
        if (potreroId && !antes.has(potreroId)) {
          const p = await tx.potrero.findUnique({ where: { id: potreroId }, select: potreroSelect });
          if (p) antes.set(potreroId, { potrero: p, lineas: (await fotoActual(tx, potreroId)).lineas });
        }
      }
      const plan = await aplicar(tx, { ...paso, fecha: body.fecha, nota: body.nota }, usuarioId, { eventoId, paso: eventoId ? n : null, controlMezcla: false });
      recibieron.set(plan.loteDestino.id, n);
      planes.push(plan);
    } catch (error) {
      if (error instanceof HttpError) error.message = `Paso ${n}: ${error.message}`;
      throw error;
    }
  }

  // Dos lotes de la misma categoría que estaban juntos no se separan acá: solo en la Manga (P1).
  const separados = await separanLotes(tx, antes, planes);
  if (separados) throw badRequest(separados);

  // Cómo queda cada potrero que tocó la cadena, y si quedan categorías mezcladas.
  const potreros = [];
  for (const { potrero, lineas } of antes.values()) {
    const despues = (await fotoActual(tx, potrero.id)).lineas;
    const categorias = [...new Set(despues.filter((l) => l.cabezas > 0).map((l) => l.categoria))];
    potreros.push({
      potreroId: potrero.id,
      potrero: potrero.nombre,
      antes: calc(potrero, lineas, kg),
      despues: calc(potrero, despues, kg),
      lineas: sinOrden(despues),
      ...(categorias.length > 1 && { aviso: `En ${potrero.nombre} quedan juntos: ${categorias.join(', ')}` }),
    });
  }
  return { campoId, planes, potreros };
}

// ¿La cadena separa dos lotes distintos de la misma categoría que estaban en
// el mismo potrero? Cada grupo de antes termina en un conjunto de potreros (a
// donde fue y, si le quedó algo, el suyo): si dos no terminan en los mismos,
// se separaron. Devuelve el texto del error o null.
async function separanLotes(db, antes, planes) {
  const destinos = new Map(); // grupo de antes → potreros donde terminó
  for (const plan of planes) {
    if (!destinos.has(plan.lote.id)) destinos.set(plan.lote.id, new Set());
    destinos.get(plan.lote.id).add(plan.destino.id);
  }
  for (const { potrero, lineas } of antes.values()) {
    if (esManga(potrero)) continue;
    const despues = (await fotoActual(db, potrero.id)).lineas;
    const filas = await db.lote.findMany({ where: { id: { in: lineas.map((l) => l.loteId) } }, select: { id: true, raizId: true } });
    const raiz = new Map(filas.map((g) => [g.id, g.raizId ?? g.id]));
    const donde = (l) => {
      const s = new Set(destinos.get(l.loteId) ?? []);
      if (!destinos.has(l.loteId) || despues.some((d) => d.loteId === l.loteId)) s.add(potrero.id);
      return [...s].sort().join(',');
    };
    for (const a of lineas) {
      for (const b of lineas) {
        if (a.loteId >= b.loteId || a.categoriaId !== b.categoriaId || raiz.get(a.loteId) === raiz.get(b.loteId)) continue;
        if (!destinos.has(a.loteId) && !destinos.has(b.loteId)) continue;
        if (donde(a) !== donde(b)) {
          return `Los lotes ${a.lote} y ${b.lote} (${a.categoria}) estaban juntos en ${potrero.nombre}: para separarlos, pasalos por la Manga`;
        }
      }
    }
  }
  return null;
}

const resumenPaso = (plan, i) => ({
  paso: i + 1,
  cabezas: plan.cabezas,
  modo: plan.modo,
  loteOrigen: plan.lote.nombre,
  categoriaOrigen: plan.categoriaOrigen.nombre,
  potreroOrigen: plan.origen.nombre,
  potreroDestino: plan.destino.nombre,
  loteDestino: plan.loteDestino.nombre,
  categoriaDestino: plan.categoriaDestino.nombre,
});

// La vista previa hace la cadena de verdad dentro de una transacción y la
// deshace al final: lo que se ve es exactamente lo que se guardaría.
export async function vistaPreviaMultiple(body, usuarioId) {
  const kg = await parametrosCarga();
  try {
    await simular(() => prisma.$transaction(
      async (tx) => {
        const r = await aplicarMultiple(tx, body, usuarioId, null, kg);
        throw new Simulacion({ fecha: body.fecha ?? hoyISO(), pasos: r.planes.map(resumenPaso), potreros: r.potreros });
      },
      { timeout: 60_000, maxWait: 10_000 },
    ));
  } catch (error) {
    if (error instanceof Simulacion) return error.resultado;
    throw error;
  }
  throw new Error('La simulación no devolvió nada');
}

export async function registrarMultiple(body, usuarioId) {
  const kg = await parametrosCarga();
  const { evento, r } = await prisma.$transaction(
    async (tx) => {
      const primero = await tx.lote.findUnique({ where: { id: body.pasos[0].loteOrigenId }, select: { campoId: true } });
      if (!primero) throw badRequest('Paso 1: el lote de origen no existe');
      const evento = await abrirOperacion(tx, {
        tipo: 'MULTIPLE',
        campoId: primero.campoId,
        fecha: aFecha(body.fecha ?? hoyISO()),
        nota: body.nota ?? null,
        usuarioId,
        titulo: 'Movimiento múltiple',
      });
      const r = await aplicarMultiple(tx, body, usuarioId, evento.id, kg);
      return { evento, r };
    },
    { timeout: 60_000, maxWait: 10_000 },
  );
  const pasos = r.planes.map(resumenPaso);
  return {
    evento: { id: evento.id, tipo: evento.tipo },
    operacion: datosOperacion(evento),
    pasos,
    potreros: r.potreros,
    auditoria: { evento: evento.id, fecha: fechaISO(evento.fecha), pasos, ...(body.nota && { nota: body.nota }) },
  };
}

// --- Lista, reversión e historial de lote ---

export const incluir = {
  loteOrigen: { select: { id: true, nombre: true } },
  loteDestino: { select: { id: true, nombre: true } },
  potreroOrigen: { select: { id: true, nombre: true, campoId: true, tipo: true, campo: { select: { sigla: true } } } },
  potreroDestino: { select: { id: true, nombre: true, campoId: true, tipo: true, campo: { select: { sigla: true } } } },
  usuario: { select: { nombre: true } },
  evento: {
    select: {
      id: true,
      tipo: true,
      titulo: true,
      estado: true,
      porManga: true,
      nota: true,
      revierteAId: true,
      revertidoPor: { select: { id: true } },
      revierteA: { select: { tipo: true } },
    },
  },
  revertidoPor: { select: { id: true } },
  tipo: { select: { id: true, clave: true, nombre: true, efecto: true } },
  causa: { select: { id: true, codigo: true, nombre: true } },
  campo: { select: { id: true, sigla: true, nombre: true } },
  campoOtro: { select: { id: true, sigla: true, nombre: true } },
  loteMadres: { select: { id: true, nombre: true } },
  proceso: { select: { id: true, nombre: true } },
};

// Los potreros que toca un movimiento, con su versión. Las entradas no tienen
// origen y las salidas no tienen destino.
const lados = (m) =>
  [
    [m.potreroOrigenId, m.versionOrigenId],
    [m.potreroDestinoId, m.versionDestinoId],
  ].filter(([potreroId]) => potreroId != null);

// La última versión de cada potrero (para saber qué se puede revertir).
async function ultimasVersiones(db, potreroIds) {
  const ultimas = new Map();
  for (const id of new Set(potreroIds.filter((p) => p != null))) {
    const v = await db.versionStock.findFirst({ where: { potreroId: id }, orderBy: [{ fecha: 'desc' }, { id: 'desc' }], select: { id: true } });
    ultimas.set(id, v?.id ?? null);
  }
  return ultimas;
}

const sePuedeRevertir = (m, ultimas) =>
  m.modo !== 'REVERSION' && !m.revertidoPor && lados(m).every(([potreroId, versionId]) => ultimas.get(potreroId) === versionId);

// La última versión que dejó un evento en cada potrero que tocó (la del último
// paso que pasó por ahí). Sirve para saber si después hubo otros cambios.
function ultimasDelEvento(pasos) {
  const porPotrero = new Map();
  for (const m of [...pasos].sort((a, b) => a.id - b.id)) {
    for (const [potreroId, versionId] of lados(m)) porPotrero.set(potreroId, versionId);
  }
  return porPotrero;
}

// Para cada evento: si ya se revirtió y si se puede revertir hoy.
async function estadoEventos(db, eventoIds) {
  const estado = new Map();
  if (!eventoIds.length) return estado;
  const eventos = await db.eventoMovimiento.findMany({
    where: { id: { in: eventoIds } },
    select: {
      id: true,
      tipo: true,
      revertidoPor: { select: { id: true } },
      movimientos: { select: { id: true, potreroOrigenId: true, potreroDestinoId: true, versionOrigenId: true, versionDestinoId: true } },
    },
  });
  for (const e of eventos) {
    const deEvento = ultimasDelEvento(e.movimientos);
    const ultimas = await ultimasVersiones(db, [...deEvento.keys()]);
    const intacto = [...deEvento].every(([potreroId, versionId]) => ultimas.get(potreroId) === versionId);
    estado.set(e.id, {
      pasos: e.movimientos.length,
      revertido: Boolean(e.revertidoPor),
      // Los de un proceso se anulan desde el proceso.
      puedeRevertir: e.tipo !== 'REVERSION' && e.tipo !== 'PROCESO' && !e.revertidoPor && intacto,
    });
  }
  return estado;
}

const AGRUPAN = new Set(['MULTIPLE', 'ENTRE_CAMPOS', 'FEEDLOT', 'PROCESO']);
const seAgrupa = (ev) => AGRUPAN.has(ev.tipo) || (ev.tipo === 'REVERSION' && ev.revierteA != null && AGRUPAN.has(ev.revierteA.tipo));
// Un movimiento suelto: sin operación (lo de antes de la fase 2) o de una SIMPLE.
export const suelto = (m) => m.eventoId == null || m.evento?.tipo === 'SIMPLE';

export async function aItems(db, movimientos) {
  const ids = [...new Set(movimientos.flatMap((m) => [m.categoriaOrigenId, m.categoriaDestinoId]).filter((c) => c != null))];
  const categorias = new Map((await db.categoria.findMany({ where: { id: { in: ids } }, select: { id: true, nombre: true } })).map((c) => [c.id, c.nombre]));
  const ultimas = await ultimasVersiones(db, movimientos.flatMap((m) => [m.potreroOrigenId, m.potreroDestinoId]));
  const eventos = await estadoEventos(db, [...new Set(movimientos.map((m) => m.eventoId).filter((e) => e != null))]);
  return movimientos.map((m) => ({
    id: m.id,
    fecha: fechaISO(m.fecha),
    modo: m.modo,
    tipo: m.tipo,
    cabezas: m.cabezas,
    pesoPromedioKg: m.pesoPromedioKg == null ? null : Number(m.pesoPromedioKg),
    // Ventas: el precio real y el valor que da (null si no se cargó).
    precioVentaUsd: m.precioVentaUsd == null ? null : Number(m.precioVentaUsd),
    precioVentaPor: m.precioVentaUsd == null ? null : m.precioVentaPor,
    valorVentaUsd: valorVenta(m),
    loteOrigen: m.loteOrigen,
    loteDestino: m.loteDestino,
    potreroOrigen: m.potreroOrigen,
    potreroDestino: m.potreroDestino,
    categoriaOrigen: categorias.get(m.categoriaOrigenId) ?? null,
    categoriaDestino: categorias.get(m.categoriaDestinoId) ?? null,
    causa: m.causa ?? null,
    guia: m.guia ?? null,
    campo: m.campo ?? null,
    campoOtro: m.campoOtro ?? null,
    loteMadres: m.loteMadres ?? null,
    // Al feedlot / Sacar a campo: la entrada al corral y, al salir, el resultado del encierre.
    encierre: m.encierre ?? null,
    nota: m.nota,
    usuario: m.usuario?.nombre ?? null,
    creadoEn: m.creadoEn,
    revierteA: m.revierteAId,
    revertido: Boolean(m.revertidoPor),
    // Un paso de un evento no se revierte suelto: se revierte el evento entero.
    puedeRevertir: suelto(m) && sePuedeRevertir(m, ultimas),
    // Solo los que se agrupan en Historial (múltiple, entre campos, proceso y
    // sus reversiones); un movimiento derecho o por la Manga va como suelto.
    evento:
      m.evento && seAgrupa(m.evento)
        ? { id: m.evento.id, tipo: m.evento.tipo, nota: m.evento.nota, revierteA: m.evento.revierteAId, revierteATipo: m.evento.revierteA?.tipo ?? null, ...eventos.get(m.evento.id) }
        : null,
    operacion: m.evento ? { id: m.evento.id, tipo: m.evento.tipo, titulo: m.evento.titulo, estado: m.evento.estado, porManga: m.evento.porManga } : null,
  }));
}

const ORDEN = [{ fecha: 'desc' }, { id: 'desc' }];

// Todos los movimientos de un campo, del más nuevo al más viejo. Filtros:
// desde / hasta (fecha), potreroId, loteId y categoriaId (de origen o de
// destino) y tipoId.
export async function listar(campoId, filtros = {}) {
  const id = parseId(campoId);
  const campo = id && (await prisma.campo.findUnique({ where: { id }, select: { id: true } }));
  if (!campo) throw notFound('Campo no encontrado');
  return listarDonde({ id: campo.id }, filtros);
}

// Los de todas las estancias del usuario ("Todas las estancias" arriba), con
// los mismos filtros. filtro: lo de alcance.js (filtroCampos); undefined =
// todas. Un movimiento entre campos es un solo registro: aparece una vez.
export function listarTodas(filtro, filtros = {}) {
  return listarDonde(filtro, filtros);
}

// campos: el filtro de las estancias ({ id } o { id: { in } }); undefined = todas.
// ver (pestañas de Registro, 20/11): 'movimientos' (por defecto) trae los
// movimientos y los eventos que cambiaron las cabezas (un recuento con
// diferencia); 'eventos', todos los eventos (pesada, vacuna...;
// eventos.service.js); 'todo', todo. Los eventos van en su propia lista.
async function listarDonde(campos, { ver = 'movimientos', raza = null, ...filtros } = {}) {
  // Una raza (04/12): los de las categorías de esa raza.
  if (raza) filtros.categoriaIds = await categoriasDeRaza(raza);
  const conMovimientos = ver !== 'eventos';
  const soloCabezas = ver === 'movimientos';
  const [movimientos, eventos] = await Promise.all([
    conMovimientos ? listarMovimientos(campos, filtros) : [],
    listarEventos(campos, { ...filtros, soloCabezas }),
  ]);
  // Sin contar las reversiones ni lo que se revirtió: las cabezas movidas
  // (dentro del campo), las que entraron y las que salieron.
  const vigentes = movimientos.filter((m) => m.modo !== 'REVERSION' && !m.revertido);
  const suma = (filtro) => vigentes.filter(filtro).reduce((s, m) => s + m.cabezas, 0);
  // Las mismas cabezas no se cuentan dos veces al pasar por la Manga
  // (operaciones, fase 4): en un entre campos cuenta solo el viaje; en lo
  // demás, no cuenta el paso que entra a la Manga (cuenta el que sale).
  const cuentaMovida = (m) => (m.operacion?.tipo === 'ENTRE_CAMPOS' ? m.tipo?.clave === 'ENTRE_CAMPOS' : m.potreroDestino?.tipo !== 'MANGA');
  // Las operaciones de varios pasos (Manga, múltiple, entre campos, proceso):
  // una fila cada una en Historial (fase 3 del diseño, 02/12; historial.js).
  const opIds = [
    ...new Set(
      [...movimientos.map((m) => m.operacion), ...eventos.map((e) => e.operacion)]
        .filter((o) => o && o.tipo !== 'SIMPLE' && o.tipo !== 'REVERSION')
        .map((o) => o.id),
    ),
  ];
  const operaciones = await resumenOperaciones(prisma, opIds, await estadoEventos(prisma, opIds));
  return {
    movimientos,
    eventos,
    operaciones,
    resumen: {
      movimientos: movimientos.length,
      cabezas: suma((m) => m.modo !== 'ENTRADA' && m.modo !== 'SALIDA' && cuentaMovida(m)),
      entradas: suma((m) => m.modo === 'ENTRADA'),
      salidas: suma((m) => m.modo === 'SALIDA'),
      // Los eventos sin anular (uno por lote).
      eventos: eventos.filter((e) => !e.anulado).length,
    },
  };
}

// El detalle de una fila de Historial (fase 4 del diseño, 02/12/2026): una
// operación (todo movimiento y toda carga de eventos es parte de una) o una
// carga de eventos sin operación (los anclas de un proceso). Lo mismo que la
// lista, para armar la fila igual, más quién, cuándo y por qué se revirtió, y
// las correcciones del peso de sus movimientos.
export async function detalleHistorial({ operacionId = null, grupoId = null }) {
  let eventos = null;
  let opId = operacionId;
  if (grupoId) {
    eventos = await listarEventos(undefined, { grupoId: String(grupoId).slice(0, 36) });
    if (!eventos.length) throw notFound('No encontrado');
    opId = eventos[0].operacion?.id ?? null;
  }
  const op = opId
    ? await prisma.eventoMovimiento.findUnique({
        where: { id: opId },
        select: { id: true, tipo: true, revertidoPor: { select: { fecha: true, creadoEn: true, motivo: true, usuario: { select: { nombre: true } } } } },
      })
    : null;
  if (operacionId && (!op || op.tipo === 'REVERSION')) throw notFound('No se encontró ese trabajo en la Manga');
  const filas = op ? await prisma.movimiento.findMany({ where: { eventoId: op.id, modo: { not: 'REVERSION' } }, include: incluir, orderBy: ORDEN }) : [];
  const movimientos = await aItems(prisma, filas);
  if (!eventos) eventos = op ? await listarEventos(undefined, { operacionId: op.id }) : [];
  const deVarios = op && op.tipo !== 'SIMPLE';
  const operaciones = deVarios ? await resumenOperaciones(prisma, [op.id], await estadoEventos(prisma, [op.id])) : {};
  // Las correcciones del peso de los movimientos (una pesada que dice cuál corrige).
  const correcciones = {};
  if (filas.length) {
    const pesadas = await prisma.eventoRegistro.findMany({
      where: { anulado: false, tipo: { clave: 'PESADA' }, OR: filas.map((m) => ({ datos: { path: ['corrigeMovimientoId'], equals: m.id } })) },
      orderBy: { id: 'desc' },
      select: { id: true, fecha: true, datos: true, nota: true, creadoEn: true, usuario: { select: { nombre: true } } },
    });
    for (const p of pesadas) {
      const movId = p.datos?.corrigeMovimientoId;
      if (correcciones[movId]) continue;
      correcciones[movId] = { id: p.id, fecha: fechaISO(p.fecha), pesoPromedioKg: Number(p.datos.pesoPromedioKg), motivo: p.nota, usuario: p.usuario?.nombre ?? null, creadoEn: p.creadoEn };
    }
  }
  const rev = op?.revertidoPor;
  return {
    operacionId: op?.id ?? null,
    tipoOperacion: op?.tipo ?? null,
    movimientos,
    eventos,
    operaciones,
    reversion: rev ? { fecha: fechaISO(rev.fecha), creadoEn: rev.creadoEn, motivo: rev.motivo, usuario: rev.usuario?.nombre ?? null } : null,
    correcciones,
  };
}

async function listarMovimientos(campos, { desde, hasta, potreroId, loteId, categoriaId, categoriaIds, tipoId, usuarioId } = {}) {
  const y = [];
  if (usuarioId) y.push({ usuarioId });
  // Lo de estas estancias y lo que llegó o salió entre campos (un movimiento
  // entre campos tiene un potrero en cada una).
  if (campos) y.push({ OR: [{ campo: campos }, { potreroOrigen: { campo: campos } }, { potreroDestino: { campo: campos } }] });
  // Uno o varios tipos (12/12: "Cambio de potrero" son tres).
  const tipos = [tipoId].flat().filter(Boolean);
  if (tipos.length) y.push({ tipoId: { in: tipos } });
  if (desde) y.push({ fecha: { gte: aFecha(desde) } });
  if (hasta) y.push({ fecha: { lte: aFecha(hasta) } });
  if (potreroId) y.push({ OR: [{ potreroOrigenId: potreroId }, { potreroDestinoId: potreroId }] });
  if (loteId) y.push({ OR: [{ loteOrigenId: loteId }, { loteDestinoId: loteId }] });
  if (categoriaId) y.push({ OR: [{ categoriaOrigenId: categoriaId }, { categoriaDestinoId: categoriaId }] });
  if (categoriaIds) y.push({ OR: [{ categoriaOrigenId: { in: categoriaIds } }, { categoriaDestinoId: { in: categoriaIds } }] });
  return aItems(prisma, await prisma.movimiento.findMany({ where: { AND: y }, include: incluir, orderBy: ORDEN, take: 1000 }));
}

// La versión de un potrero justo antes de otra (null: estaba vacío).
async function versionAnterior(db, potreroId, version) {
  return db.versionStock.findFirst({
    where: {
      potreroId,
      OR: [{ fecha: { lt: version.fecha } }, { fecha: version.fecha, id: { lt: version.id } }],
    },
    orderBy: [{ fecha: 'desc' }, { id: 'desc' }],
    include: { lineas: true },
  });
}

// Deshace un movimiento dentro de una transacción: los potreros vuelven a su
// foto de antes y los lotes a su estado (potrero, estancia, categoría,
// activo). Se registra como un movimiento REVERSION; nada se borra. Quien
// llama controla antes que se pueda (que después no hubo otros cambios).
export async function deshacer(tx, m, usuarioId, eventoId = null, paso = null) {
  // Una entrada no tiene origen y una salida no tiene destino.
  const conOrigen = m.potreroOrigenId != null;
  const conDestino = m.potreroDestinoId != null;
  const mismo = conOrigen && m.potreroOrigenId === m.potreroDestinoId;
  const antesOrigen = conOrigen ? await versionAnterior(tx, m.potreroOrigenId, m.versionOrigen) : null;
  const antesDestino = mismo ? antesOrigen : conDestino ? await versionAnterior(tx, m.potreroDestinoId, m.versionDestino) : null;

  // Cada lote vuelve a como estaba en esas fotos (o queda cerrado si no
  // estaba). Entre campos, el lote entero vuelve también a su estancia.
  for (const loteId of new Set([m.loteOrigenId, m.loteDestinoId].filter((l) => l != null))) {
    const enOrigen = antesOrigen?.lineas.find((l) => l.loteId === loteId);
    const enDestino = antesDestino?.lineas.find((l) => l.loteId === loteId);
    const linea = enOrigen ?? enDestino;
    const potrero = enOrigen ? m.potreroOrigen : m.potreroDestino;
    // En la Manga, el lote vuelve a ser de la operación del movimiento.
    await tx.lote.update({
      where: { id: loteId },
      data: linea
        ? { activo: true, categoriaId: linea.categoriaId, potreroId: potrero.id, campoId: potrero.campoId, operacionId: esManga(potrero) ? m.eventoId : null }
        : { activo: false },
    });
  }

  // Al feedlot / Sacar a campo: el lote entero vuelve con la entrada que tenía.
  if (m.encierre && m.loteOrigenId === m.loteDestinoId && m.loteOrigenId != null) {
    const e = m.encierre;
    const entrada = e.loteEntero ? { fechaEntrada: e.fechaEntrada, pesoEntradaKg: e.pesoEntradaKg } : (e.antes ?? null);
    if (entrada) {
      await tx.lote.update({
        where: { id: m.loteOrigenId },
        data: { fechaEntrada: entrada.fechaEntrada ? aFecha(entrada.fechaEntrada) : null, pesoEntradaKg: entrada.pesoEntradaKg ?? null },
      });
    }
  }

  const fecha = aFecha(hoyISO());
  const nota = `Reversión del movimiento del ${fechaUY(fechaISO(m.fecha))}`;
  // Cada línea vuelve con la composición que tenía (desdeLineaId).
  const copiar = (v) => (v?.lineas ?? []).map((l) => ({ loteId: l.loteId, categoriaId: l.categoriaId, cabezas: l.cabezas, pesoPromedioKg: l.pesoPromedioKg, desdeLineaId: l.id }));
  const comun = { fecha, origen: 'MOVIMIENTO', usuarioId, nota };
  // La Manga la comparten varias operaciones: ahí vuelven solo los lotes del movimiento.
  const lotesDelMovimiento = [m.loteOrigenId, m.loteDestinoId];
  const restaurar = (potreroId, potrero, version, antes) =>
    esManga(potrero)
      ? restaurarEnManga(tx, { ...comun, mangaId: potreroId, loteIds: lotesDelMovimiento, versionDelPaso: version })
      : crearVersion(tx, { ...comun, potreroId, lineas: copiar(antes) });
  const vOrigen = conOrigen ? await restaurar(m.potreroOrigenId, m.potreroOrigen, m.versionOrigen, antesOrigen) : null;
  let vDestino = null;
  if (mismo) vDestino = vOrigen;
  else if (conDestino) vDestino = await restaurar(m.potreroDestinoId, m.potreroDestino, m.versionDestino, antesDestino);

  // El pasto que se anotó con el movimiento queda anulado.
  await anularPastoDeMovimientos(tx, [m.id], usuarioId);
  // Y los apartes (fase 2).
  await anularApartesDeMovimientos(tx, [m.id], usuarioId);

  const tipo = await tipoDeModo(tx, 'REVERSION');
  return tx.movimiento.create({
    data: {
      campoId: m.campoId,
      tipoId: tipo.id,
      fecha,
      modo: 'REVERSION',
      revierteAId: m.id,
      loteOrigenId: m.loteDestinoId,
      loteDestinoId: m.loteOrigenId,
      potreroOrigenId: m.potreroDestinoId,
      potreroDestinoId: m.potreroOrigenId,
      cabezas: m.cabezas,
      categoriaOrigenId: m.categoriaDestinoId,
      categoriaDestinoId: m.categoriaOrigenId,
      // Entre campos: así la reversión también se ve en la otra estancia.
      campoOtroId: m.campoOtroId,
      nota,
      eventoId,
      paso,
      versionOrigenId: vDestino?.id ?? null,
      versionDestinoId: vOrigen?.id ?? null,
      usuarioId,
    },
    include: incluir,
  });
}

const ladoAuditoria = (lote, potrero) => (potrero ? { lote: lote?.nombre ?? null, potrero: potrero.nombre } : null);

// Revierte un movimiento suelto. Solo si después no hubo otros cambios en sus
// potreros; un paso de un evento (múltiple, entre campos) no se revierte solo.
export async function revertir(id, usuarioId, { motivo = null } = {}) {
  const movId = parseId(id);
  const resultado = await prisma.$transaction(
    async (tx) => {
      const m = movId && (await tx.movimiento.findUnique({ where: { id: movId }, include: { ...incluir, versionOrigen: true, versionDestino: true } }));
      if (!m) throw notFound('Movimiento no encontrado');
      if (m.procesoId != null) throw badRequest(`Este movimiento es parte del proceso "${m.proceso.nombre}": anulalo desde el proceso`);
      if (m.modo === 'REVERSION') throw badRequest('No se puede revertir una reversión: hacé un movimiento nuevo');
      if (!suelto(m)) throw badRequest('Este movimiento va junto con otros: se revierten todos juntos');
      if (m.revertidoPor) throw conflict('Este movimiento ya fue revertido');
      const ultimas = await ultimasVersiones(tx, [m.potreroOrigenId, m.potreroDestinoId]);
      for (const [potrero, versionId] of [
        [m.potreroOrigen, m.versionOrigenId],
        [m.potreroDestino, m.versionDestinoId],
      ]) {
        if (potrero && ultimas.get(potrero.id) !== versionId) {
          // Regla b (fase 4 del diseño): dice qué operación va primero.
          throw await errorPosterior(tx, await operacionDeVersion(tx, ultimas.get(potrero.id)), potrero.nombre);
        }
      }
      // La reversión es una operación REVERSION de un paso.
      const op = await tx.eventoMovimiento.create({
        data: {
          tipo: 'REVERSION',
          campoId: m.campoId,
          fecha: aFecha(hoyISO()),
          usuarioId,
          revierteAId: m.eventoId,
          titulo: 'Reversión',
          motivo,
          cerradaEn: new Date(),
          cerradaPorId: usuarioId,
        },
      });
      return { m, reversion: await deshacer(tx, m, usuarioId, op.id, 1) };
    },
    { timeout: 30_000, maxWait: 10_000 },
  );

  const [movimiento] = await aItems(prisma, [resultado.reversion]);
  const { m } = resultado;
  return {
    movimiento,
    origen: m.potreroOrigenId ? await detallePotrero(m.potreroOrigenId) : null,
    destino: m.potreroDestinoId && m.potreroDestinoId !== m.potreroOrigenId ? await detallePotrero(m.potreroDestinoId) : null,
    auditoria: {
      revierteA: m.id,
      fecha: movimiento.fecha,
      cabezas: m.cabezas,
      modoOriginal: m.modo,
      tipoOriginal: m.tipo.nombre,
      origen: ladoAuditoria(m.loteOrigen, m.potreroOrigen),
      destino: ladoAuditoria(m.loteDestino, m.potreroDestino),
    },
  };
}

const NOMBRE_EVENTO = { MULTIPLE: 'movimiento múltiple', ENTRE_CAMPOS: 'movimiento entre campos', FEEDLOT: 'movimiento del feedlot', REVERSION: 'reversión', PROCESO: 'proceso' };

// La estancia de un evento (para el control de alcance de la ruta).
export async function campoDeEvento(id) {
  const evId = parseId(id);
  return evId ? ((await prisma.eventoMovimiento.findUnique({ where: { id: evId }, select: { campoId: true } }))?.campoId ?? null) : null;
}

// Revierte un evento entero (todos sus pasos, del último al primero) dentro de
// una transacción ya abierta, como un evento REVERSION. Solo si en ninguno de
// sus potreros hubo cambios después. Los de un proceso solo los revierte el
// proceso (desdeProceso), al anular su carga.
export async function revertirEventoEn(tx, evId, usuarioId, { desdeProceso = false, motivo = null } = {}) {
  const ev =
    evId &&
    (await tx.eventoMovimiento.findUnique({
      where: { id: evId },
      include: {
        revertidoPor: { select: { id: true } },
        proceso: { select: { nombre: true } },
        movimientos: { include: { ...incluir, versionOrigen: true, versionDestino: true }, orderBy: { id: 'asc' } },
      },
    }));
  if (!ev) throw notFound('Evento no encontrado');
  if (ev.tipo === 'PROCESO' && !desdeProceso) throw badRequest(`Estos movimientos son parte del proceso "${ev.proceso?.nombre ?? ''}": anulalos desde el proceso`);
  // Una operación (diseño 2026-11-30-operaciones §6.6): por lote en la Manga, con sus eventos.
  if (ev.tipo !== 'PROCESO') {
    const r = await revertirOperacionEn(tx, ev.id, usuarioId, { motivo });
    return { ev, reversion: r.reversion, pasos: r.movimientos };
  }
  if (ev.tipo === 'REVERSION') throw badRequest('No se puede revertir una reversión: hacé un movimiento nuevo');
  if (ev.revertidoPor) throw conflict('Este evento ya fue revertido');

  const deEvento = ultimasDelEvento(ev.movimientos);
  const ultimas = await ultimasVersiones(tx, [...deEvento.keys()]);
  for (const [potreroId, versionId] of deEvento) {
    if (ultimas.get(potreroId) !== versionId) {
      const m = ev.movimientos.find((x) => x.potreroOrigenId === potreroId || x.potreroDestinoId === potreroId);
      const nombre = (m.potreroOrigenId === potreroId ? m.potreroOrigen : m.potreroDestino).nombre;
      throw conflict(`Después de este ${NOMBRE_EVENTO[ev.tipo]} hubo otros cambios en ${nombre}: no se puede revertir. Corregilo con un movimiento nuevo.`);
    }
  }

  const reversion = await tx.eventoMovimiento.create({
    data: {
      tipo: 'REVERSION',
      campoId: ev.campoId,
      fecha: aFecha(hoyISO()),
      nota: `Reversión del ${NOMBRE_EVENTO[ev.tipo]} del ${fechaUY(fechaISO(ev.fecha))}`,
      revierteAId: ev.id,
      usuarioId,
    },
  });
  const pasos = [];
  for (const m of [...ev.movimientos].reverse()) pasos.push(await deshacer(tx, m, usuarioId, reversion.id));
  return { ev, reversion, pasos };
}

export async function revertirEvento(id, usuarioId, { motivo = null } = {}) {
  const evId = parseId(id);
  const r = await prisma.$transaction((tx) => revertirEventoEn(tx, evId, usuarioId, { motivo }), { timeout: 60_000, maxWait: 10_000 });

  return {
    evento: { id: r.reversion.id, tipo: 'REVERSION', revierteA: r.ev.id },
    movimientos: await aItems(prisma, r.pasos),
    auditoria: {
      revierteA: r.ev.id,
      tipoOriginal: r.ev.tipo,
      fechaOriginal: fechaISO(r.ev.fecha),
      pasos: r.ev.movimientos.map((m) => ({
        cabezas: m.cabezas,
        origen: ladoAuditoria(m.loteOrigen, m.potreroOrigen),
        destino: ladoAuditoria(m.loteDestino, m.potreroDestino),
      })),
    },
  };
}

// Un lote: dónde está, qué tiene hoy y por dónde pasó.
// Los grupos de un lote (plan 2026-12-02-lotes-grupos): los renglones activos
// con la misma raíz, con su lugar, categoría, estado en los procesos, cabezas y
// días en el potrero. null si no está repartido (un solo grupo).
// puede(campoId): los grupos de estancias que el usuario no tiene solo se cuentan.
async function familiaDe(lote, puede) {
  const raizId = lote.raizId ?? lote.id;
  const miembros = await prisma.lote.findMany({
    where: { activo: true, OR: [{ id: raizId }, { raizId }] },
    include: {
      categoria: { select: { nombre: true } },
      potrero: { select: { id: true, nombre: true, tipo: true } },
      procesos: { where: { hasta: null, proceso: { estado: 'ABIERTO' } }, select: { rol: true, proceso: { select: { id: true, nombre: true } } } },
    },
    orderBy: { id: 'asc' },
  });
  if (miembros.length < 2) return null;
  const nombres = await estadosProceso();
  const partes = [];
  let otrasEstancias = 0;
  let cabezas = 0;
  for (const l of miembros) {
    if (!puede(l.campoId)) {
      otrasEstancias += 1;
      continue;
    }
    const linea = (await fotoActual(prisma, l.potreroId)).lineas.find((x) => x.loteId === l.id);
    const n = linea?.cabezas ?? 0;
    cabezas += n;
    const desde = (await llegadasDeLotes(l.potreroId, [l.id])).get(l.id) ?? null;
    partes.push({
      id: l.id,
      nombre: l.nombre,
      potrero: l.potrero,
      categoria: l.categoria.nombre,
      cabezas: n,
      pesoPromedioKg: linea?.pesoPromedioKg ?? null,
      // El estado en los procesos abiertos (fuera del proceso no cuenta).
      estados: l.procesos.filter((p) => p.rol !== 'LIBRES').map((p) => ({ rol: p.rol, nombre: nombres[p.rol] ?? p.rol, proceso: p.proceso })),
      desde,
      dias: desde ? Math.max(0, Math.round((Date.parse(`${hoyISO()}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / 86_400_000)) : null,
      operacionId: l.operacionId,
    });
  }
  const raiz = miembros.find((l) => l.id === raizId) ?? (await prisma.lote.findUnique({ where: { id: raizId }, select: { id: true, nombre: true } }));
  return { raiz: { id: raiz.id, nombre: raiz.nombre }, partes, cabezas, otrasEstancias };
}

// Un lote de terneros: de qué lotes de madres viene (regla 8). Uno = exacto;
// más de uno = origen mixto. null si no tiene (no es un lote de terneros).
async function madresDe(raizId) {
  const filas = await prisma.loteMadres.findMany({ where: { loteId: raizId }, select: { madres: { select: { id: true, nombre: true } } }, orderBy: { loteMadresId: 'asc' } });
  if (!filas.length) return null;
  return { mixto: filas.length > 1, lotes: filas.map((f) => f.madres) };
}

export async function historialLote(id, { puede = () => true } = {}) {
  const loteId = parseId(id);
  const lote =
    loteId &&
    (await prisma.lote.findUnique({
      where: { id: loteId },
      include: { categoria: { select: { nombre: true, raza: true } }, potrero: { select: { id: true, nombre: true, tipo: true } }, zafra: { select: { nombre: true } } },
    }));
  if (!lote) throw notFound('Lote no encontrado');
  const automatico = automaticoDe(lote);
  const foto = await fotoActual(prisma, lote.potreroId);
  const linea = foto.lineas.find((l) => l.loteId === lote.id);
  const movimientos = await aItems(
    prisma,
    await prisma.movimiento.findMany({ where: { OR: [{ loteOrigenId: lote.id }, { loteDestinoId: lote.id }] }, include: incluir, orderBy: ORDEN }),
  );
  return {
    lote: {
      id: lote.id,
      nombre: lote.nombre,
      // La zafra y el número ("26-07"), fijos (02/12).
      zafra: lote.zafra.nombre,
      numero: lote.numero,
      // Con apodo: el nombre automático, para verlo al lado ("Vacas del bajo · 26-07").
      automatico: lote.nombre === automatico ? null : automatico,
      activo: lote.activo,
      categoria: lote.categoria.nombre,
      // La raza (04/12): la ficha avisa si no es la del filtro de arriba.
      raza: lote.categoria.raza,
      potrero: lote.potrero,
      campoId: lote.campoId,
      creadoEn: lote.creadoEn,
      // Feedlot: la entrada al corral.
      fechaEntrada: fechaISO(lote.fechaEntrada),
      pesoEntradaKg: lote.pesoEntradaKg == null ? null : Number(lote.pesoEntradaKg),
    },
    actual: linea
      ? {
          cabezas: linea.cabezas,
          pesoPromedioKg: linea.pesoPromedioKg,
          fecha: fechaISO(foto.version.fecha),
          // De qué partidas son y el aparte vigente (fase 2).
          ...conAparte(partidasDeLinea((await lineaConPartidas(prisma, foto.version.id, lote.id)) ?? {}), (await apartesVigentes(prisma, [lote.id])).get(lote.id)),
        }
      : null,
    // El historial de apartes (punta / medio / cola), del más nuevo al más viejo.
    apartes: await historialApartes(prisma, lote.id),
    familia: await familiaDe(lote, puede),
    madres: await madresDe(lote.raizId ?? lote.id),
    movimientos,
    // Lo que se le hizo (pesadas, vacunas...), del más nuevo al más viejo.
    eventos: await listarEventos(undefined, { loteId: lote.id }),
  };
}
