// Entradas y salidas de animales: paso 2 del "libro del rodeo"
// (PROPUESTA_MOVIMIENTOS §2 y §3). Qué se registra lo dice el tipo elegido:
//   ENTRA  nacimiento, compra, traslado desde otro campo: los animales llegan a
//          un potrero, a un lote que ya está o a uno nuevo (una línea por lote);
//   SALE   muerte, consumo, venta, traslado a otro campo, pérdida: salen de un
//          lote (una parte o todo; si sale todo, el lote queda cerrado).
// Cada línea es un movimiento con su propia versión de stock, así se puede
// revertir de a uno. Las entradas no tienen origen y las salidas no tienen destino.
// Una venta puede llevar el precio real (USD por kilo o por cabeza): con él y
// el peso de salida se calcula el valor de la venta (calculos.js: valorVenta).
import { prisma } from '../db.js';
import { badRequest } from '../errors.js';
import { MANGA_SIN_OPERACION, esManga, fueraDeSuOperacion, mangaDe } from './manga.js';
import { calcularPotrero, valorVenta } from './calculos.js';
import { aFecha, fechaISO, hoyISO } from './importaciones.service.js';
import { crearGrupo, crearLote, crearVersion, fotoActual, loteDe, nombreOcupado, pareceAutomatico, zafraDe } from './lotes.js';
import { controlarRazas } from './razas.js';
import { comoPedido, composicionDelLote, partidaDeEntrada } from './partidas.js';
import { repartir } from './composicion.js';
import { controlarCorrigeA } from './corrige.js';
import { aItems, avisoManga, cabezasDeLaOperacion, datosOperacion, estadosDe, incluir } from './movimientos.service.js';
import { enOperacion } from './operaciones.service.js';
import { nombreEntrada } from './operaciones.js';
import { detallePotrero, fechaUY, parametrosCarga } from './stock.service.js';
import { avisoNacidosConComprados, avisosDeMezcla, grupoDeManejo } from './mezcla.js';
import { lineaConPartidas } from './partidas.vista.js';

const r2 = (n) => Math.round(n * 100) / 100;
const potreroSelect = { id: true, nombre: true, campoId: true, tipo: true, hectareas: true, hectareasAConfirmar: true, areaUtilizable: true };
const copiar = (lineas) => lineas.map((l) => ({ ...l }));

async function tipoValido(db, tipoId) {
  const tipo = await db.tipoMovimiento.findUnique({ where: { id: tipoId } });
  if (!tipo) throw badRequest('El tipo de movimiento no existe');
  if (!tipo.activo) throw badRequest(`El tipo ${tipo.nombre} está desactivado`);
  if (tipo.efecto !== 'ENTRA' && tipo.efecto !== 'SALE') throw badRequest(`${tipo.nombre} no es ni una entrada ni una salida`);
  // Por ahora se registra lote por lote (los atajos por potrero o categoría vienen después).
  if (!tipo.niveles.some((n) => n === 'LOTE' || n === 'PARTE_LOTE')) throw badRequest(`${tipo.nombre} no se registra por lote`);
  return tipo;
}

async function categoriaActiva(db, id) {
  const c = await db.categoria.findUnique({ where: { id } });
  if (!c) throw badRequest('La categoría elegida no existe');
  if (!c.activo) throw badRequest(`La categoría ${c.nombre} está desactivada`);
  return c;
}

// Un tipo solo para hembras (o machos) no va con una categoría del otro sexo.
function controlarSexo(tipo, categoria) {
  if (tipo.sexo === 'CUALQUIERA' || !categoria.sexo || categoria.sexo === tipo.sexo) return;
  throw badRequest(`${tipo.nombre} es solo para ${tipo.sexo === 'HEMBRA' ? 'hembras' : 'machos'}: ${categoria.nombre} no corresponde`);
}

// La fecha (por defecto, hoy) no puede ser anterior al último dato del potrero.
function fechaValida(fecha, potrero, foto) {
  const dia = fecha ?? hoyISO();
  const ultima = fechaISO(foto.version?.fecha);
  if (ultima && dia < ultima) throw badRequest(`La fecha no puede ser anterior al último dato de ${potrero.nombre} (${fechaUY(ultima)})`);
  return dia;
}

// Causa, guía y otro campo: lo que pide el tipo.
async function datosDelTipo(db, tipo, body, campoId) {
  let causa = null;
  if (tipo.pideCausa) {
    if (!body.causaId) throw badRequest(`Elegí la causa: ${tipo.nombre} la pide`);
    causa = await db.causaMovimiento.findUnique({ where: { id: body.causaId }, include: { tipos: { where: { tipoId: tipo.id } } } });
    if (!causa) throw badRequest('La causa elegida no existe');
    if (!causa.tipos.length) throw badRequest(`La causa ${causa.codigo} (${causa.nombre}) no corresponde a ${tipo.nombre}`);
    if (!causa.activo) throw badRequest(`La causa ${causa.codigo} (${causa.nombre}) está desactivada`);
  } else if (body.causaId) {
    throw badRequest(`${tipo.nombre} no lleva causa`);
  }

  const guia = body.guia ?? null;
  if (tipo.pideGuia && !guia) throw badRequest(`Escribí el número de guía: ${tipo.nombre} lo pide`);

  let campoOtro = null;
  if (body.campoOtroId) {
    if (body.campoOtroId === campoId) throw badRequest('El traslado tiene que ser desde o hacia otro campo');
    campoOtro = await db.campo.findUnique({ where: { id: body.campoOtroId }, select: { id: true, sigla: true, nombre: true } });
    if (!campoOtro) throw badRequest('El otro campo no existe');
  }
  return { causa, guia, campoOtro };
}

// El precio de venta (opcional): solo en una venta. Por kilo, pide el peso de
// salida. Devuelve { precioVentaUsd, precioVentaPor } (null si no hay precio).
export function precioDeVenta(tipo, { precioVentaUsd = null, precioVentaPor = null, pesoPromedioKg = null }) {
  if (precioVentaUsd == null) return { precioVentaUsd: null, precioVentaPor: null };
  if (tipo.clave !== 'VENTA') throw badRequest(`${tipo.nombre} no lleva precio de venta`);
  if (!precioVentaPor) throw badRequest('Elegí si el precio de venta es por kilo o por cabeza');
  if (precioVentaPor === 'KG' && pesoPromedioKg == null) throw badRequest('Para el precio por kilo, escribí el peso de salida');
  return { precioVentaUsd, precioVentaPor };
}

// --- Salidas ---

async function planSalida(db, tipo, body) {
  if (!body.loteId) throw badRequest('Elegí el lote del que salen los animales');
  if (!body.cabezas) throw badRequest('Escribí cuántas cabezas salen');
  const lote = await db.lote.findUnique({ where: { id: body.loteId }, include: { categoria: true, potrero: { select: potreroSelect } } });
  if (!lote) throw badRequest('El lote elegido no existe');
  if (!lote.activo) throw badRequest(`El lote ${lote.nombre} está cerrado: no tiene animales`);
  controlarSexo(tipo, lote.categoria);

  const potrero = lote.potrero;
  const foto = await fotoActual(db, potrero.id);
  const linea = foto.lineas.find((l) => l.loteId === lote.id);
  if (!linea) throw badRequest(`El lote ${lote.nombre} no tiene animales cargados`);
  const n = linea.cabezas;
  const m = body.cabezas;
  if (m > n) throw badRequest(`El lote ${lote.nombre} solo tiene ${n} cabezas`);
  const dia = fechaValida(body.fecha, potrero, foto);
  const extra = await datosDelTipo(db, tipo, body, lote.campoId);
  const precio = precioDeVenta(tipo, body);

  // El peso de los que quedan, si se cargó el de los que salen.
  const p = linea.pesoPromedioKg;
  const pm = body.pesoPromedioKg ?? null;
  let pesoQuedan = p;
  if (m < n && p != null && pm != null) {
    pesoQuedan = r2((n * p - m * pm) / (n - m));
    if (!(pesoQuedan > 0)) {
      throw badRequest('Con ese peso de los que salen, el promedio de los que quedan da imposible: revisá el peso');
    }
  }
  const lineas = copiar(foto.lineas);
  const en = lineas.find((l) => l.loteId === lote.id);
  en.cabezas = n - m;
  en.pesoPromedioKg = pesoQuedan;

  return {
    tipo,
    dia,
    campoId: lote.campoId,
    potrero,
    foto,
    operacionDelLote: lote.operacionId,
    ...extra,
    nota: body.nota ?? null,
    cierraLote: m === n,
    pasos: [
      {
        cabezas: m,
        pesoPromedioKg: pm,
        ...precio,
        lote: { id: lote.id, nombre: lote.nombre },
        categoria: { id: lote.categoriaId, nombre: lote.categoria.nombre },
        lineas: lineas.filter((l) => l.cabezas > 0),
      },
    ],
  };
}

// --- Entradas ---

// Lotes en grupos (plan 2026-12-02-lotes-grupos): una compra o un traslado
// forman siempre un lote nuevo (P3). Un nacimiento va al lote de terneros del
// potrero de parición en esa zafra (uno por potrero; lo crea el primero).
const SIEMPRE_LOTE_NUEVO = ['COMPRA', 'TRASLADO_ENTRADA'];

// El lote de terneros del potrero en la zafra de la fecha (la raíz), o null.
export async function loteDeTerneros(db, potreroId, dia) {
  const z = await db.zafra.findUnique({ where: { nombre: zafraDe(dia).nombre }, select: { id: true } });
  if (!z) return null;
  return db.lote.findFirst({ where: { potreroNacimientoId: potreroId, zafraId: z.id, raizId: null }, orderBy: { id: 'asc' }, select: { id: true, nombre: true } });
}

// Las madres de un nacimiento: los lotes de vacas que había en el potrero (sin
// los terneros, las terneras destetadas ni la recría) y el elegido.
async function lotesDeMadres(db, lineas, { sin = null, elegido = null } = {}) {
  const ids = lineas.map((l) => l.loteId).filter(Boolean);
  const filas = await db.lote.findMany({ where: { id: { in: ids } }, select: { id: true, raizId: true, categoria: { select: { nombre: true, sexo: true, grupoManejo: true } } } });
  const raices = new Set();
  for (const g of filas) {
    const grupo = g.categoria.grupoManejo ?? grupoDeManejo(g.categoria.nombre);
    if (g.categoria.sexo !== 'HEMBRA' || grupo === 'DESTETADOS' || grupo === 'RECRIA') continue;
    const raiz = g.raizId ?? g.id;
    if (raiz !== sin) raices.add(raiz);
  }
  if (elegido) raices.add(await loteDe(db, elegido));
  return [...raices];
}

async function planEntrada(db, tipo, body, manga) {
  if (!body.potreroId && !(body.porManga && body.campoId)) throw badRequest('Elegí el potrero al que entran los animales');
  if (!body.lineas?.length) throw badRequest('Escribí cuántos animales entran');
  // Por la Manga: entran a la Manga de la estancia (diseño 2026-11-30-operaciones §6.2).
  const potrero = body.porManga
    ? await mangaDe(db, body.campoId)
    : await db.potrero.findUnique({ where: { id: body.potreroId }, select: potreroSelect });
  if (!potrero) throw badRequest('El potrero elegido no existe');
  if (esManga(potrero) && !manga?.porManga) throw badRequest(MANGA_SIN_OPERACION);
  for (const l of body.lineas) {
    if (!l.loteId || !esManga(potrero)) continue;
    const ld = await db.lote.findUnique({ where: { id: l.loteId }, select: { operacionId: true } });
    if (ld && ld.operacionId !== (manga?.operacionId ?? null)) throw badRequest(`Ese lote de la Manga es de otra operación (#${ld.operacionId})`);
  }
  const foto = await fotoActual(db, potrero.id);
  const dia = fechaValida(body.fecha, potrero, foto);
  const extra = await datosDelTipo(db, tipo, body, potrero.campoId);

  let madres = null;
  if (body.loteMadresId) {
    const lote = await db.lote.findUnique({ where: { id: body.loteMadresId }, include: { categoria: true } });
    if (!lote || lote.campoId !== potrero.campoId) throw badRequest('El lote de las madres no es de este campo');
    if (lote.categoria.sexo === 'MACHO') {
      throw badRequest(`El lote de las madres tiene que ser de hembras: ${lote.nombre} es de ${lote.categoria.nombre}`);
    }
    madres = { id: lote.id, nombre: lote.nombre };
  }

  // Los nombres de los lotes nuevos: libres en el campo y sin repetirse entre sí.
  const usados = new Set();
  const libre = async (nombre) => !usados.has(nombre.toLowerCase()) && !(await nombreOcupado(db, potrero.campoId, nombre));

  const actuales = copiar(foto.lineas);
  const pasos = [];
  for (const [i, l] of body.lineas.entries()) {
    let lote;
    let categoria;
    // Un nacimiento sin lote elegido: al grupo de esa categoría del lote de
    // terneros del potrero (sin roles de un proceso), si ya hay uno.
    let loteId = l.loteId;
    const nace = tipo.clave === 'NACIMIENTO' && !esManga(potrero);
    if (!loteId && nace && l.nuevoLote?.categoriaId) {
      const T = await loteDeTerneros(db, potrero.id, dia);
      if (T) {
        const candidatos = actuales.filter((x) => x.loteId && x.categoriaId === l.nuevoLote.categoriaId);
        const filas = await db.lote.findMany({ where: { id: { in: candidatos.map((x) => x.loteId) } }, select: { id: true, raizId: true } });
        const est = await estadosDe(db, filas.map((g) => g.id));
        loteId = filas.find((g) => (g.raizId ?? g.id) === T.id && est.get(g.id) === '')?.id ?? null;
      }
    }
    if (l.loteId && SIEMPRE_LOTE_NUEVO.includes(tipo.clave)) {
      throw badRequest(`${tipo.nombre}: los que entran forman un lote nuevo (no se suman a otro lote)`);
    }
    if (l.loteId && nace) {
      const raiz = await db.lote.findUnique({ where: { id: await loteDe(db, l.loteId) }, select: { potreroNacimientoId: true } });
      if (raiz?.potreroNacimientoId == null) throw badRequest('Los que nacen van al lote de terneros del potrero (no a otro lote)');
    }
    if (loteId) {
      const d = actuales.find((x) => x.loteId === loteId);
      if (!d) {
        const otro = await db.lote.findUnique({ where: { id: l.loteId }, select: { nombre: true } });
        throw badRequest(`El lote ${otro?.nombre ?? 'elegido'} no está en ${potrero.nombre}`);
      }
      controlarSexo(tipo, await db.categoria.findUnique({ where: { id: d.categoriaId } }));
      d.pesoPromedioKg = d.pesoPromedioKg != null && l.pesoPromedioKg != null ? r2((d.cabezas * d.pesoPromedioKg + l.cabezas * l.pesoPromedioKg) / (d.cabezas + l.cabezas)) : null;
      d.cabezas += l.cabezas;
      lote = { id: d.loteId, nombre: d.lote };
      categoria = { id: d.categoriaId, nombre: d.categoria };
    } else if (l.nuevoLote?.categoriaId) {
      const c = await categoriaActiva(db, l.nuevoLote.categoriaId);
      controlarSexo(tipo, c);
      // Sin nombre, "26-07": el número se asigna al registrar, así la vista
      // previa no gasta números (02/12: sin agregados).
      const elegido = l.nuevoLote.nombre?.trim() || null;
      if (elegido) {
        if (pareceAutomatico(elegido)) throw badRequest(`"${elegido}" parece el nombre de otro lote: dejalo vacío y la app le pone su número`);
        if (!(await libre(elegido))) throw badRequest(`Ya existe un lote "${elegido}" en este campo`);
        usados.add(elegido.toLowerCase());
      }
      // Un nacimiento: grupo del lote de terneros del potrero (si ya existe) o el lote nuevo.
      const T = nace ? await loteDeTerneros(db, potrero.id, dia) : null;
      if (T && elegido) throw badRequest(`Los que nacen van al lote de terneros de ${potrero.nombre} (${T.nombre}): no llevan otro nombre`);
      const nombre = T?.nombre ?? elegido ?? 'Lote nuevo';
      // `nuevo` marca la línea hasta que el lote exista (al registrar).
      actuales.push({ loteId: null, nuevo: i, lote: nombre, categoriaId: c.id, categoria: c.nombre, orden: c.orden, cabezas: l.cabezas, pesoPromedioKg: l.pesoPromedioKg ?? null });
      lote = { id: null, nuevo: i, nombre, elegido, nace };
      categoria = { id: c.id, nombre: c.nombre };
    } else {
      throw badRequest('Elegí a qué lote van los animales: uno que ya está en el potrero o uno nuevo');
    }
    pasos.push({ cabezas: l.cabezas, pesoPromedioKg: l.pesoPromedioKg ?? null, lote, categoria, lineas: copiar(actuales) });
  }

  return { tipo, dia, campoId: potrero.campoId, potrero, foto, ...extra, madres, nota: body.nota ?? null, pasos };
}

// manga: { operacionId, porManga } de la operación del paso (null: ninguna).
async function planificar(db, body, manga = null) {
  const tipo = await tipoValido(db, body.tipoId);
  return tipo.efecto === 'SALE' ? planSalida(db, tipo, body) : planEntrada(db, tipo, body, manga);
}

// --- Vista previa y registro ---

const calc = (potrero, lineas, kg) =>
  calcularPotrero(
    {
      hectareas: potrero.hectareas == null ? null : Number(potrero.hectareas),
      hectareasAConfirmar: potrero.hectareasAConfirmar,
      areaUtilizable: potrero.areaUtilizable,
      lineas,
    },
    kg,
  );
const sinMarcas = (lineas) => lineas.map(({ orden, nuevo, ...l }) => l);

export async function vistaPrevia(body) {
  const manga = body.porManga || body.operacionId ? { operacionId: body.operacionId ?? null, porManga: true } : null;
  const plan = await planificar(prisma, body, manga);
  const aviso = body.porManga ? await avisoManga(plan.campoId, body.operacionId ?? null) : null;
  const kg = await parametrosCarga();
  const final = plan.pasos.at(-1).lineas;
  // Wagyu y General nunca juntos (04/12): la vista previa ya lo dice. Un
  // nacimiento se controla al registrar (sus terneros son crías al pie).
  if (plan.tipo.efecto === 'ENTRA' && plan.tipo.clave !== 'NACIMIENTO') {
    await controlarRazas(prisma, { potreroId: plan.potrero.id, lineas: final, anteriorId: plan.foto.version?.id ?? null });
  }
  return {
    fecha: plan.dia,
    efecto: plan.tipo.efecto,
    potreroId: plan.potrero.id,
    potrero: plan.potrero.nombre,
    antes: calc(plan.potrero, plan.foto.lineas, kg),
    despues: calc(plan.potrero, final, kg),
    lineas: sinMarcas(final),
    // Una venta con precio: lo que vale (null si no hay precio).
    valorVentaUsd: plan.tipo.efecto === 'SALE' ? valorVenta(plan.pasos[0]) : null,
    avisos: [...(aviso ? [aviso] : []), ...(await avisosDeEntrada(plan))],
  };
}

// Una entrada (fase 2): el mismo control de mezcla que mover, en el potrero
// como queda, y si en un lote se juntan nacidos acá con comprados.
async function avisosDeEntrada(plan) {
  if (plan.tipo.efecto !== 'ENTRA' || esManga(plan.potrero)) return [];
  const final = plan.pasos.at(-1).lineas.filter((l) => l.cabezas > 0);
  const cats = await prisma.categoria.findMany({ where: { id: { in: [...new Set(final.map((l) => l.categoriaId))] } }, select: { id: true, nombre: true, sexo: true, grupoManejo: true } });
  const porId = new Map(cats.map((c) => [c.id, c]));
  const avisos = avisosDeMezcla(
    final.map((l) => ({ nombre: l.lote, categoria: l.categoria, sexo: porId.get(l.categoriaId)?.sexo, grupo: porId.get(l.categoriaId)?.grupoManejo ?? null })),
    { potrero: plan.potrero.nombre },
  );
  const origen = plan.tipo.clave === 'NACIMIENTO' ? 'NACIDO' : plan.tipo.clave === 'COMPRA' ? 'COMPRADO' : null;
  for (const paso of plan.pasos) {
    if (!origen || paso.lote.id == null) continue;
    const linea = await lineaConPartidas(prisma, plan.foto.version?.id, paso.lote.id);
    const aviso = avisoNacidosConComprados([{ cabezas: paso.cabezas, partida: { origen } }], linea?.composicion, paso.lote.nombre);
    if (aviso && !avisos.includes(aviso)) avisos.push(aviso);
  }
  return avisos;
}

const textoCausa = (c) => (c ? `${c.codigo} ${c.nombre}` : undefined);

// Planifica y guarda una entrada o una salida dentro de una transacción ya
// abierta (la usan registrar y los procesos: la venta de las vacías, los
// nacimientos de la parición). extra: { eventoId, procesoId, registroId }.
// Devuelve { plan, ids } (los movimientos creados).
export async function aplicarEntradaSalida(
  tx,
  body,
  usuarioId,
  { eventoId = null, procesoId = null, registroId = null, paso = null, porManga = false } = {},
) {
  const plan = await planificar(tx, body, eventoId ? { operacionId: eventoId, porManga } : null);
  if (esManga(plan.potrero) && plan.operacionDelLote != null && plan.operacionDelLote !== eventoId) {
    throw badRequest(fueraDeSuOperacion(plan.operacionDelLote));
  }
  const fecha = aFecha(plan.dia);
  const sale = plan.tipo.efecto === 'SALE';
  const comun = {
    campoId: plan.campoId,
    tipoId: plan.tipo.id,
    fecha,
    modo: sale ? 'SALIDA' : 'ENTRADA',
    causaId: plan.causa?.id ?? null,
    guia: plan.guia,
    campoOtroId: plan.campoOtro?.id ?? null,
    loteMadresId: plan.madres?.id ?? null,
    nota: plan.nota,
    eventoId,
    procesoId,
    registroId,
    paso,
    corrigeAId: await controlarCorrigeA(tx, 'movimiento', body.corrigeAId),
    usuarioId,
  };
  const version = { fecha, origen: 'MOVIMIENTO', usuarioId, nota: plan.nota };

  const ids = [];
  const creados = new Map(); // línea `nuevo` → id del lote creado
  for (const paso of plan.pasos) {
    if (paso.lote.id == null) {
      // Un nacimiento: al lote de terneros del potrero (lo crea el primero).
      const T = paso.lote.nace ? await loteDeTerneros(tx, plan.potrero.id, plan.dia) : null;
      const nuevo = T
        ? await crearGrupo(tx, { lote: T.id, campoId: plan.campoId, potrero: plan.potrero, categoria: paso.categoria })
        : await crearLote(tx, { campoId: plan.campoId, potrero: plan.potrero, categoria: paso.categoria, nombre: paso.lote.elegido ?? undefined, fecha });
      if (paso.lote.nace && !T) await tx.lote.update({ where: { id: nuevo.id }, data: { potreroNacimientoId: plan.potrero.id } });
      creados.set(paso.lote.nuevo, nuevo.id);
      paso.lote.id = nuevo.id;
      paso.lote.nombre = nuevo.nombre;
    }
    const lineas = paso.lineas.map((l) => ({ ...l, loteId: l.loteId ?? creados.get(l.nuevo) }));
    // Partidas (plan 2026-12-02-partidas-fase1): lo que entra es una partida
    // nueva; lo que sale se reparte (a mano con body.partidas, o proporcional).
    const delPaso = lineas.find((l) => l.loteId === paso.lote.id);
    let partida = null;
    if (!sale) {
      partida = await partidaDeEntrada(tx, { tipo: plan.tipo, fecha, usuarioId, zafraDe });
      delPaso.entran = [{ partidaId: partida.id, cabezas: paso.cabezas }];
    } else if (body.partidas) {
      // El reparto a mano se controla aunque salga el lote entero (y su línea no quede).
      const comp = await composicionDelLote(tx, plan.foto.version?.id ?? null, paso.lote.id, usuarioId);
      comoPedido(() => repartir(comp, paso.cabezas, body.partidas));
      if (delPaso) delPaso.salen = body.partidas;
    }
    // Un nacimiento: de qué lotes de madres viene el lote de terneros (exacto o
    // mixto). Antes de la foto: así crearVersion sabe que son crías al pie (los
    // terneros Wagyu de una receptora General pueden estar con su madre).
    if (!sale && plan.tipo.clave === 'NACIMIENTO' && !esManga(plan.potrero)) {
      const terneros = await loteDe(tx, paso.lote.id);
      const madres = await lotesDeMadres(tx, plan.foto.lineas, { sin: terneros, elegido: plan.madres?.id ?? null });
      if (madres.length) await tx.loteMadres.createMany({ data: madres.map((loteMadresId) => ({ loteId: terneros, loteMadresId })), skipDuplicates: true });
    }
    const v = await crearVersion(tx, { ...version, potreroId: plan.potrero.id, lineas });
    const lado = sale
      ? { loteOrigenId: paso.lote.id, potreroOrigenId: plan.potrero.id, categoriaOrigenId: paso.categoria.id, versionOrigenId: v.id }
      : { loteDestinoId: paso.lote.id, potreroDestinoId: plan.potrero.id, categoriaDestinoId: paso.categoria.id, versionDestinoId: v.id };
    const venta = paso.precioVentaUsd != null ? { precioVentaUsd: paso.precioVentaUsd, precioVentaPor: paso.precioVentaPor } : {};
    const m = await tx.movimiento.create({ data: { ...comun, ...lado, cabezas: paso.cabezas, pesoPromedioKg: paso.pesoPromedioKg, ...venta } });
    if (partida) await tx.partida.update({ where: { id: partida.id }, data: { movimientoId: m.id } });
    ids.push(m.id);
  }
  if (sale && plan.cierraLote) await tx.lote.update({ where: { id: plan.pasos[0].lote.id }, data: { activo: false, operacionId: null } });
  // Lo que entra a la Manga es de la operación del paso.
  if (!sale && esManga(plan.potrero)) {
    await tx.lote.updateMany({ where: { id: { in: plan.pasos.map((p) => p.lote.id) } }, data: { operacionId: eventoId } });
  }
  return { plan, ids };
}

// La estancia de una entrada (la del potrero) o de una salida (la del lote).
async function campoDe(db, body) {
  if (body.loteId) return (await db.lote.findUnique({ where: { id: body.loteId }, select: { campoId: true } }))?.campoId ?? null;
  if (body.potreroId) return (await db.potrero.findUnique({ where: { id: body.potreroId }, select: { campoId: true } }))?.campoId ?? null;
  return body.campoId ?? null;
}

// Una entrada o una salida es un paso de una operación (diseño
// 2026-11-30-operaciones §6.1): derecho, una SIMPLE de un paso, cerrada.
export async function registrar(body, usuarioId) {
  const { plan, ids, operacion, numero } = await prisma.$transaction(
    async (tx) => {
      const campoId = await campoDe(tx, body);
      // Sin estancia, que la planificación diga qué falta (el lote o el potrero).
      if (campoId == null) await planificar(tx, body);
      const lote = body.loteId ? await tx.lote.findUnique({ where: { id: body.loteId }, select: { operacionId: true, potrero: { select: { tipo: true } } } }) : null;
      const opciones = {
        campoId,
        fecha: aFecha(body.fecha ?? hoyISO()),
        usuarioId,
        nota: body.nota ?? null,
        operacionId: body.operacionId ?? null,
        porManga: Boolean(body.porManga),
        loteEnManga: lote && esManga(lote.potrero) ? lote : null,
      };
      return enOperacion(tx, opciones, async ({ operacion, paso }) => {
        const r = await aplicarEntradaSalida(tx, body, usuarioId, { eventoId: operacion.id, paso, porManga: operacion.porManga });
        const entra = r.plan.tipo.efecto !== 'SALE';
        return { ...r, numero: paso, paso: { clase: entra ? 'ENTRADA' : 'SALIDA', nombre: entra ? nombreEntrada(r.plan.tipo) : r.plan.tipo.nombre } };
      });
    },
    { timeout: 30_000, maxWait: 10_000 },
  );

  const movimientos = await aItems(prisma, await prisma.movimiento.findMany({ where: { id: { in: ids } }, include: incluir, orderBy: { id: 'asc' } }));
  const sale = plan.tipo.efecto === 'SALE';
  const auditorias = movimientos.map((m) => ({
    id: m.id,
    detalle: {
      tipo: plan.tipo.nombre,
      fecha: m.fecha,
      cabezas: m.cabezas,
      pesoPromedioKg: m.pesoPromedioKg,
      modo: m.modo,
      [sale ? 'origen' : 'destino']: { lote: (sale ? m.loteOrigen : m.loteDestino).nombre, potrero: plan.potrero.nombre },
      categoria: sale ? m.categoriaOrigen : m.categoriaDestino,
      ...(plan.causa && { causa: textoCausa(plan.causa) }),
      ...(plan.guia && { guia: plan.guia }),
      ...(m.precioVentaUsd != null && { precioVentaUsd: m.precioVentaUsd, precioVentaPor: m.precioVentaPor, valorVentaUsd: m.valorVentaUsd }),
      ...(plan.campoOtro && { campoOtro: plan.campoOtro.sigla }),
      ...(plan.madres && { loteMadres: plan.madres.nombre }),
      ...(plan.nota && { nota: plan.nota }),
      operacionId: operacion.id,
      paso: numero,
    },
  }));
  return {
    movimientos,
    operacion: { ...datosOperacion(operacion), cabezasEnManga: await cabezasDeLaOperacion(operacion) },
    potrero: await detallePotrero(plan.potrero.id),
    auditorias,
    operacionAuditoria: operacion,
  };
}
