import { z } from 'zod';
import { VALORES_ALTURA } from './pasto.js';
import { MM_MAXIMO } from './lluvia.js';
import { CLAVES_DICOSE } from './dicose.js';
import { FORMA_CLAVE } from './razas.js';

// Texto opcional: "", "   ", null o ausente se guardan como null.
const textoOpcional = (max, mensaje) =>
  z
    .preprocess((v) => (typeof v === 'string' && v.trim() === '' ? null : v), z.string().trim().max(max, mensaje).nullish())
    .transform((v) => v ?? null);

const nombre = (max, que) =>
  z
    .string({ error: `El nombre ${que} es obligatorio` })
    .trim()
    .min(1, `El nombre ${que} es obligatorio`)
    .max(max, `El nombre ${que} no puede superar los ${max} caracteres`);

const orden = z.int({ error: 'El orden tiene que ser un número entero' }).min(0).max(9999);
const activo = z.boolean({ error: 'activo tiene que ser true o false' });
const claveCigam = textoOpcional(30, 'La clave de CIGAM no puede superar los 30 caracteres');

// Las formas en que la planilla puede escribirlo. Se normalizan al guardar.
const alias = z
  .array(z.string({ error: 'Cada alias tiene que ser un texto' }).trim().max(60, 'Un alias no puede superar los 60 caracteres'), {
    error: 'Los alias tienen que ser una lista de textos',
  })
  .max(50, 'Demasiados alias');

const grupo = z.enum(['CN', 'VERDEO', 'CORRAL', 'OTRO'], { error: 'El grupo tiene que ser CN, VERDEO, CORRAL u OTRO' });
const especie = z.enum(['VACUNO', 'OVINO'], { error: 'La especie tiene que ser VACUNO u OVINO' });
// null = mixta o sin definir.
const sexoCategoria = z.enum(['MACHO', 'HEMBRA'], { error: 'El sexo tiene que ser MACHO, HEMBRA o vacío' }).nullable();
const tipoCampo = z.enum(['ESTANCIA', 'GRANJA', 'CONFINAMIENTO'], {
  error: 'El tipo de campo tiene que ser ESTANCIA, GRANJA o CONFINAMIENTO',
});
const tipoPotrero = z.enum(['POTRERO', 'CORRAL'], { error: 'El tipo de potrero tiene que ser POTRERO o CORRAL' });

// Acepta 171.73, "171.73" o "171,73" (como en la planilla). Vacío = sin dato.
// Área utilizable (ha): lo que usa de verdad el uso de suelo. null = todas.
const areaUtilizable = z.preprocess(
  (v) => (v === '' || v == null ? null : typeof v === 'string' ? Number(v.trim().replace(',', '.')) : v),
  z
    .number({ error: 'El área utilizable tiene que ser un número mayor que cero' })
    .positive('El área utilizable tiene que ser un número mayor que cero')
    .max(99_999_999, 'El área utilizable es demasiada')
    .nullable(),
);

const hectareas = z.preprocess(
  (v) => (v === '' || v == null ? null : typeof v === 'string' ? Number(v.trim().replace(',', '.')) : v),
  z
    .number({ error: 'Las hectáreas tienen que ser un número mayor que cero' })
    .positive('Las hectáreas tienen que ser un número mayor que cero')
    .max(99_999_999, 'Las hectáreas son demasiadas')
    .nullable(),
);

// Metros de comedero de un corral (feedlot). Vacío = sin dato.
const metrosComedero = z.preprocess(
  (v) => (v === '' || v == null ? null : typeof v === 'string' ? Number(v.trim().replace(',', '.')) : v),
  z
    .number({ error: 'Los metros de comedero tienen que ser un número mayor que cero' })
    .positive('Los metros de comedero tienen que ser un número mayor que cero')
    .max(99_999, 'Son demasiados metros de comedero')
    .nullable(),
);

const subdivisiones = z
  .array(z.string({ error: 'Cada subdivisión tiene que ser un texto' }).trim().min(1).max(20, 'Una subdivisión no puede superar los 20 caracteres'), {
    error: 'Las subdivisiones tienen que ser una lista de textos',
  })
  .max(50, 'Demasiadas subdivisiones')
  .transform((lista) => [...new Set(lista)]);

const sigla = z
  .string({ error: 'La sigla es obligatoria' })
  .trim()
  .toUpperCase()
  .min(1, 'La sigla es obligatoria')
  .max(10, 'La sigla no puede superar los 10 caracteres');

// --- Usos de suelo ---

export const crearUsoSchema = z.object({
  nombre: nombre(60, 'del uso de suelo'),
  grupo,
  orden: orden.default(0),
  alias: alias.default([]),
});

export const editarUsoSchema = z.object({
  nombre: nombre(60, 'del uso de suelo').optional(),
  grupo: grupo.optional(),
  orden: orden.optional(),
  activo: activo.optional(),
  alias: alias.optional(),
});

// --- Categorías ---

// Peso promedio (kg) y precio (USD) de una categoría: opcionales; null = sin dato.
const numeroOpcional = (mensaje, max) =>
  z.preprocess(
    (v) => (v === '' || v == null ? null : typeof v === 'string' ? Number(v.trim().replace(',', '.')) : v),
    z.number({ error: mensaje }).positive(mensaje).max(max, mensaje).nullable(),
  );
const pesoCategoria = numeroOpcional('El peso promedio tiene que ser un número de kilos mayor que cero', 2000);
const precioCategoria = numeroOpcional('El precio tiene que ser un número de dólares mayor que cero', 10_000_000);
const precioPor = z.enum(['KG', 'CABEZA'], { error: 'El precio es por KG o por CABEZA' });

// Grupo de manejo (avisos de mezcla) y línea de DICOSE (fase 2). null = ninguno.
const grupoManejo = z.enum(['VIENTRES', 'ENGORDE_HEMBRAS', 'RECRIA', 'DESTETADOS', 'ENGORDE_MACHOS', 'TOROS'], { error: 'Ese grupo de manejo no existe' }).nullable();
const lineaDicose = z.enum(CLAVES_DICOSE, { error: 'Esa línea de DICOSE no existe' }).nullable();
// La raza (04/12): nunca vacía.
const raza = z.string({ error: 'Esa raza no existe' }).regex(FORMA_CLAVE, 'Esa raza no existe');

// Una raza nueva (05/12): solo el nombre; la clave sale de él.
export const crearRazaSchema = z.object({
  nombre: nombre(60, 'de la raza'),
});

export const crearCategoriaSchema = z.object({
  nombre: nombre(60, 'de la categoría'),
  especie: especie.default('VACUNO'),
  idCategoriaCigam: claveCigam,
  // Si no viene, se deduce del nombre.
  sexo: sexoCategoria.optional(),
  orden: orden.default(0),
  alias: alias.default([]),
  pesoPromedioKg: pesoCategoria.optional(),
  precioUsd: precioCategoria.optional(),
  precioPor: precioPor.optional(),
  // Si no vienen, salen del nombre.
  grupoManejo: grupoManejo.optional(),
  lineaDicose: lineaDicose.optional(),
  raza: raza.optional(),
});

export const editarCategoriaSchema = z.object({
  nombre: nombre(60, 'de la categoría').optional(),
  especie: especie.optional(),
  idCategoriaCigam: claveCigam.optional(),
  sexo: sexoCategoria.optional(),
  orden: orden.optional(),
  activo: activo.optional(),
  alias: alias.optional(),
  pesoPromedioKg: pesoCategoria.optional(),
  precioUsd: precioCategoria.optional(),
  precioPor: precioPor.optional(),
  grupoManejo: grupoManejo.optional(),
  lineaDicose: lineaDicose.optional(),
  raza: raza.optional(),
});

// --- Tipos de movimiento y causas ("libro del rodeo") ---

const efecto = z.enum(['ENTRA', 'SALE', 'MUEVE', 'CATEGORIA', 'REGISTRO'], {
  error: 'El efecto tiene que ser ENTRA, SALE, MUEVE, CATEGORIA o REGISTRO',
});
const sexoAplica = z.enum(['CUALQUIERA', 'HEMBRA', 'MACHO'], { error: 'El sexo tiene que ser CUALQUIERA, HEMBRA o MACHO' });
const niveles = z
  .array(
    z.enum(['CAMPO', 'POTRERO', 'CATEGORIA', 'LOTE', 'PARTE_LOTE'], {
      error: 'Nivel desconocido: tiene que ser CAMPO, POTRERO, CATEGORIA, LOTE o PARTE_LOTE',
    }),
    { error: 'Los niveles tienen que ser una lista' },
  )
  .min(1, 'Elegí al menos un nivel')
  .transform((lista) => [...new Set(lista)]);
const siNo = (que) => z.boolean({ error: `${que} tiene que ser true o false` });

export const crearTipoSchema = z.object({
  nombre: nombre(60, 'del tipo'),
  // Si no viene, sale del nombre ("Venta o faena" → VENTA_O_FAENA). No se edita después.
  clave: z
    .string({ error: 'La clave tiene que ser un texto' })
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9_]{2,30}$/, 'La clave lleva de 2 a 30 letras sin tilde, números o guiones bajos (por ejemplo, VENTA_FAENA)')
    .optional(),
  efecto,
  pideCausa: siNo('pideCausa').default(false),
  pideGuia: siNo('pideGuia').default(false),
  sexo: sexoAplica.default('CUALQUIERA'),
  niveles,
  idTipoEventoCigam: claveCigam,
  orden: orden.default(0),
});

export const editarTipoSchema = z.object({
  nombre: nombre(60, 'del tipo').optional(),
  efecto: efecto.optional(),
  pideCausa: siNo('pideCausa').optional(),
  pideGuia: siNo('pideGuia').optional(),
  sexo: sexoAplica.optional(),
  niveles: niveles.optional(),
  idTipoEventoCigam: claveCigam.optional(),
  orden: orden.optional(),
  activo: activo.optional(),
});

const codigoCausa = z
  .string({ error: 'El código es obligatorio' })
  .trim()
  .toUpperCase()
  .min(1, 'El código es obligatorio')
  .max(20, 'El código no puede superar los 20 caracteres');
const tipoIds = z
  .array(z.int({ error: 'Cada tipo tiene que ser un id' }).positive('Cada tipo tiene que ser un id'), {
    error: 'Los tipos tienen que ser una lista de ids',
  })
  .max(100, 'Demasiados tipos')
  .transform((lista) => [...new Set(lista)]);

export const crearCausaSchema = z.object({
  codigo: codigoCausa,
  nombre: nombre(80, 'de la causa'),
  orden: orden.default(0),
  tipoIds: tipoIds.default([]),
});

export const editarCausaSchema = z.object({
  codigo: codigoCausa.optional(),
  nombre: nombre(80, 'de la causa').optional(),
  orden: orden.optional(),
  activo: activo.optional(),
  tipoIds: tipoIds.optional(),
});

// --- Parámetros ---

const valorParametro = z
  .number({ error: 'El valor tiene que ser un número mayor que cero' })
  .positive('El valor tiene que ser un número mayor que cero')
  .max(99_999_999, 'El valor es demasiado grande');

export const parametroSchema = z.object({ valor: valorParametro });

// Varios a la vez: { valores: { CLAVE: valor } }.
export const parametrosSchema = z.object({
  valores: z
    .record(z.string().regex(/^[A-Z0-9_]{2,50}$/, 'La clave del parámetro no es válida'), valorParametro, { error: 'Mandá los valores como { CLAVE: valor }' })
    .refine((v) => Object.keys(v).length > 0, 'No hay valores para guardar')
    .refine((v) => Object.keys(v).length <= 10, 'Demasiados valores juntos'),
});

// --- Campos ---

// Un feedlot es de una estancia (diseño 2026-12-07-feedlot-y-campo); null: de ninguna.
const estanciaDelFeedlot = z.int({ error: 'La estancia del feedlot no es válida' }).positive('La estancia del feedlot no es válida').nullable();

export const crearCampoSchema = z.object({
  sigla,
  nombre: nombre(100, 'del campo'),
  tipo: tipoCampo.default('ESTANCIA'),
  estanciaId: estanciaDelFeedlot.optional(),
  idFazendaCigam: claveCigam,
  orden: orden.default(0),
});

export const editarCampoSchema = z.object({
  sigla: sigla.optional(),
  nombre: nombre(100, 'del campo').optional(),
  tipo: tipoCampo.optional(),
  estanciaId: estanciaDelFeedlot.optional(),
  idFazendaCigam: claveCigam.optional(),
  orden: orden.optional(),
  activo: activo.optional(),
});

// Clima (11/12/2026): las coordenadas de una estancia, las dos o ninguna.
const coordenada = (nombre, max) =>
  z
    .number({ error: `La ${nombre} tiene que ser un número` })
    .min(-max, `La ${nombre} va de -${max} a ${max}`)
    .max(max, `La ${nombre} va de -${max} a ${max}`)
    .nullable();
export const coordenadasSchema = z
  .object({ latitud: coordenada('latitud', 90), longitud: coordenada('longitud', 180) })
  .refine((d) => (d.latitud == null) === (d.longitud == null), { message: 'Completá la latitud y la longitud, o borrá las dos' });

// --- Potreros ---

export const crearPotreroSchema = z.object({
  nombre: nombre(60, 'del potrero'),
  tipo: tipoPotrero.default('POTRERO'),
  hectareas: hectareas.default(null),
  hectareasAConfirmar: z.boolean({ error: 'hectareasAConfirmar tiene que ser true o false' }).default(false),
  areaUtilizable: areaUtilizable.default(null),
  metrosComedero: metrosComedero.default(null),
  idAreaManejoCigam: claveCigam,
  orden: orden.optional(),
  subdivisiones: subdivisiones.default([]),
});

export const editarPotreroSchema = z.object({
  nombre: nombre(60, 'del potrero').optional(),
  tipo: tipoPotrero.optional(),
  hectareas: hectareas.optional(),
  hectareasAConfirmar: z.boolean({ error: 'hectareasAConfirmar tiene que ser true o false' }).optional(),
  areaUtilizable: areaUtilizable.optional(),
  metrosComedero: metrosComedero.optional(),
  idAreaManejoCigam: claveCigam.optional(),
  orden: orden.optional(),
  activo: activo.optional(),
  subdivisiones: subdivisiones.optional(),
});

// --- Importaciones ---

// Fecha del dato ("AAAA-MM-DD"): real, y no puede ser futura (hora de Uruguay).
const fechaDato = z
  .string({ error: 'La fecha tiene que tener el formato AAAA-MM-DD' })
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'La fecha tiene que tener el formato AAAA-MM-DD')
  .refine((v) => new Date(`${v}T00:00:00Z`).toISOString().startsWith(v), 'La fecha no es válida')
  .refine((v) => v <= new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Montevideo' }), 'La fecha no puede ser futura');

export const confirmarImportacionSchema = z.object({
  fecha: fechaDato.optional(),
  // Solo se usa si el campo todavía no existe.
  nombreCampo: textoOpcional(100, 'El nombre del campo no puede superar los 100 caracteres').optional(),
});

// --- Stock y uso de un potrero ---

export const stockSchema = z.object({
  fecha: fechaDato.optional(),
  lineas: z
    .array(
      z.object({
        // Un lote del potrero, o uno nuevo (con nombre opcional).
        loteId: z.int({ error: 'El lote no es válido' }).positive('El lote no es válido').optional(),
        nombreLote: textoOpcional(80, 'El nombre del lote no puede superar los 80 caracteres').optional(),
        categoriaId: z.int({ error: 'Elegí una categoría' }).positive('Elegí una categoría'),
        cabezas: z
          .int({ error: 'Las cabezas tienen que ser un número entero' })
          .min(0, 'Las cabezas no pueden ser negativas')
          .max(1_000_000, 'Demasiadas cabezas'),
        pesoPromedioKg: z
          .number({ error: 'El peso promedio tiene que ser un número' })
          .positive('El peso promedio tiene que ser mayor que cero')
          .max(2000, 'El peso promedio es demasiado alto')
          .nullish(),
      }),
      { error: 'Las líneas tienen que ser una lista' },
    )
    .max(50, 'Demasiadas categorías'),
  // El motivo de la corrección es obligatorio (Diego, 02/12): queda en la foto.
  nota: z
    .string({ error: 'Escribí el motivo de la corrección' })
    .trim()
    .min(1, 'Escribí el motivo de la corrección')
    .max(255, 'El motivo no puede superar los 255 caracteres'),
});

export const usoSchema = z.object({
  usoSueloId: z.int({ error: 'Elegí un uso de suelo' }).positive('Elegí un uso de suelo'),
  desde: fechaDato.optional(),
  // Lo que ocupa el uso nuevo. Si no se manda: todas las hectáreas.
  areaUtilizable: areaUtilizable.optional(),
});

// --- Lotes y movimientos ---

const idPositivo = (mensaje) => z.int({ error: mensaje }).positive(mensaje);

// Partidas (plan 2026-12-02-partidas-fase1): de qué partidas son los que
// salen, si se sabe. Opcional: si no viene, se reparte proporcional.
const repartoPartidas = z
  .array(
    z.object({
      partidaId: idPositivo('La partida no es válida'),
      cabezas: z.int({ error: 'Las cabezas tienen que ser un número entero' }).min(1, 'Cada partida tiene que llevar al menos una cabeza'),
    }),
    { error: 'Las partidas tienen que ser una lista' },
  )
  .min(1, 'Elegí de qué partidas salen')
  .max(50, 'Demasiadas partidas')
  .optional();

// G3: el ajuste de hoy que corrige algo viejo (el movimiento o el registro que corrige).
const corrigeA = idPositivo('Lo que se corrige no es válido').optional();

// Editar un lote: el nombre y, en el feedlot, la entrada al corral (fecha y
// peso promedio). Vacío (null) borra el dato. Tiene que venir algo.
export const loteSchema = z
  .object({
    nombre: z
      // Vacío: vuelve al nombre automático ("Lote 12", o su letra si es una parte).
      .string({ error: 'El nombre del lote tiene que ser un texto' })
      .trim()
      .max(80, 'El nombre del lote no puede superar los 80 caracteres')
      .optional(),
    fechaEntrada: z.preprocess((v) => (v === '' ? null : v), fechaDato.nullable()).optional(),
    pesoEntradaKg: z
      .preprocess(
        (v) => (v === '' || v == null ? null : typeof v === 'string' ? Number(v.trim().replace(',', '.')) : v),
        z
          .number({ error: 'El peso de entrada tiene que ser un número' })
          .positive('El peso de entrada tiene que ser mayor que cero')
          .max(2000, 'El peso de entrada es demasiado alto')
          .nullable(),
      )
      .optional(),
  })
  .refine((d) => Object.values(d).some((v) => v !== undefined), 'No hay nada para cambiar');

// Completar lo que es "no sé" de una partida (fase 2, la carga firme). Cada
// campo es opcional; los que ya tienen dato solo los corrige el superadmin,
// con motivo (lo controla el servicio).
export const partidaSchema = z
  .object({
    origen: z.enum(['NACIDO', 'COMPRADO'], { error: 'El origen tiene que ser "nacidos acá" o "comprados"' }).optional(),
    zafra: z
      .string({ error: 'La zafra tiene que ser un texto' })
      .trim()
      .regex(/^\d{2}$/, 'La zafra son dos números (por ejemplo, 26 para la de julio 2026 a junio 2027)')
      .optional(),
    nacimientoDesde: fechaDato.optional(),
    nacimientoHasta: fechaDato.optional(),
    fechaCompra: fechaDato.optional(),
    motivo: textoOpcional(255, 'El motivo no puede superar los 255 caracteres').optional(),
  })
  .refine((d) => ['origen', 'zafra', 'nacimientoDesde', 'nacimientoHasta', 'fechaCompra'].some((k) => d[k] !== undefined), 'No hay nada para cambiar')
  .refine((d) => !d.nacimientoHasta || d.nacimientoDesde, { message: 'Falta desde cuándo nacieron', path: ['nacimientoDesde'] })
  .refine((d) => !d.nacimientoDesde || !d.nacimientoHasta || d.nacimientoDesde <= d.nacimientoHasta, {
    message: 'La fecha "desde" no puede ser posterior a "hasta"',
    path: ['nacimientoHasta'],
  });

// Una sola escala para todos los potreros (pasto.js).
const alturaPasto = z.enum(VALORES_ALTURA, { error: 'El pasto tiene que ser Bajo, Medio o Alto' });

// El aparte (fase 2): punta / medio / cola.
export const tamanoAparte = z.enum(['PUNTA', 'MEDIO', 'COLA'], { error: 'El aparte tiene que ser punta, medio o cola' });
const aparteMovimiento = z
  .object({ sale: tamanoAparte.optional(), queda: tamanoAparte.optional() }, { error: 'El aparte tiene que decir qué sale y qué queda' })
  .optional();

export const aparteSchema = z.object({ tamano: tamanoAparte, fecha: fechaDato.default(() => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Montevideo' })) });

const movimientoBase = z.object({
  fecha: fechaDato.optional(),
  loteOrigenId: idPositivo('Elegí el lote de origen'),
  cabezas: z
    .int({ error: 'Las cabezas tienen que ser un número entero' })
    .min(1, 'Tiene que moverse al menos una cabeza')
    .max(1_000_000, 'Demasiadas cabezas'),
  pesoPromedioKg: z
    .number({ error: 'El peso tiene que ser un número' })
    .positive('El peso tiene que ser mayor que cero')
    .max(2000, 'El peso es demasiado alto')
    .nullish(),
  destinoPotreroId: idPositivo('Elegí el potrero de destino'),
  modo: z.enum(['SUMAR', 'NUEVO', 'ENTERO', 'CATEGORIA'], { error: 'El modo tiene que ser SUMAR, NUEVO, ENTERO o CATEGORIA' }),
  loteDestinoId: idPositivo('El lote de destino no es válido').optional(),
  nuevoLote: z
    .object({
      nombre: textoOpcional(80, 'El nombre del lote no puede superar los 80 caracteres').optional(),
      categoriaId: idPositivo('Elegí la categoría del lote nuevo'),
    })
    .optional(),
  // ENTERO: la categoría nueva del lote (opcional). CATEGORIA: la categoría nueva (obligatoria).
  categoriaId: idPositivo('La categoría no es válida').optional(),
  // NUEVO: la parte sigue siendo del mismo lote (familia de lotes): misma
  // categoría y nombre automático; nuevoLote no hace falta.
  mismoLote: z.boolean({ error: 'mismoLote tiene que ser true o false' }).optional(),
  // Destete (eventos, paso 5): el lote de terneros (o una parte) se va del
  // potrero de las madres; queda anotado el lote de las madres.
  destete: z.boolean({ error: 'destete tiene que ser true o false' }).optional(),
  loteMadresId: idPositivo('El lote de las madres no es válido').optional(),
  // Pasto (opcional): cómo quedó el potrero que dejan y cómo está al que llegan.
  pastoOrigen: alturaPasto.nullish(),
  pastoDestino: alturaPasto.nullish(),
  partidas: repartoPartidas,
  aparte: aparteMovimiento,
  corrigeAId: corrigeA,
  nota: textoOpcional(255, 'La nota no puede superar los 255 caracteres').optional(),
});

// Mover (diseño 2026-11-30-operaciones §6.2): por la Manga (porManga) el
// destino es la Manga de la estancia y el modo lo elige el servidor;
// operacionId suma el paso a una operación abierta.
export const movimientoSchema = movimientoBase
  .extend({
    destinoPotreroId: idPositivo('Elegí el potrero de destino').optional(),
    modo: movimientoBase.shape.modo.optional(),
    porManga: z.boolean({ error: 'porManga tiene que ser true o false' }).optional(),
    operacionId: idPositivo('El trabajo en la Manga no es válido').optional(),
  })
  .superRefine((b, ctx) => {
    if (b.porManga) return;
    if (!b.destinoPotreroId) ctx.addIssue({ code: 'custom', path: ['destinoPotreroId'], message: 'Elegí el potrero de destino' });
    else if (!b.modo) ctx.addIssue({ code: 'custom', path: ['modo'], message: 'El modo tiene que ser SUMAR, NUEVO, ENTERO o CATEGORIA' });
  });

// Sacar de la Manga en un paso (diseño 2026-11-30-operaciones §6.2): una o
// varias partes a potreros de la estancia. Sin modo: con todas las cabezas
// del lote, el lote entero; si no, "sigue siendo el mismo lote".
export const sacarSchema = z.object({
  fecha: fechaDato.optional(),
  nota: textoOpcional(255, 'La nota no puede superar los 255 caracteres').optional(),
  partes: z
    .array(
      movimientoBase.pick({ cabezas: true, pesoPromedioKg: true, loteDestinoId: true, nuevoLote: true, categoriaId: true, pastoDestino: true, aparte: true }).extend({
        loteId: idPositivo('Elegí el lote de la Manga'),
        destinoPotreroId: idPositivo('Elegí el potrero de destino'),
        modo: movimientoBase.shape.modo.optional(),
      }),
      { error: 'Las partes tienen que ser una lista' },
    )
    .min(1, 'Elegí a dónde van los animales')
    .max(30, 'Son demasiadas partes de una vez'),
});

// Lo que queda en la Manga (diseño 2026-11-30-operaciones §3.1).
export const salidaRapidaSchema = z.object({
  loteId: idPositivo('Elegí el lote de la Manga'),
  como: z.enum(['VOLVER', 'NO_ESTA', 'MURIO'], { error: 'Elegí qué pasó: VOLVER, NO_ESTA o MURIO' }),
  cabezas: z.int({ error: 'Las cabezas tienen que ser un número entero' }).min(1, 'Tiene que ser al menos una cabeza').max(1_000_000, 'Demasiadas cabezas'),
  causaId: idPositivo('La causa no es válida').optional(),
  motivo: textoOpcional(120, 'El motivo no puede superar los 120 caracteres').optional(),
  fecha: fechaDato.optional(),
});

// Pasto de los potreros: una recorrida, sin mover ganado (docs/superpowers/plans/2026-11-26-pasto.md).
export const recorridaPastoSchema = z.object({
  fecha: fechaDato.optional(),
  lecturas: z
    .array(
      z.object({
        potreroId: idPositivo('Elegí el potrero'),
        altura: alturaPasto,
      }),
      { error: 'Las lecturas tienen que ser una lista' },
    )
    .min(1, 'Marcá el pasto de al menos un potrero')
    .max(300, 'Son demasiados potreros de una vez'),
  nota: textoOpcional(255, 'La nota no puede superar los 255 caracteres').optional(),
});

// Paso 5 del rediseño. Mover entre campos: como mover, con la guía (opcional).
// Entre campos (diseño 2026-11-30-operaciones §6.4): el potrero de destino es
// opcional (sin él, quedan esperando en la Manga de destino); entonces va la
// estancia de destino.
export const entreCamposSchema = movimientoBase
  .extend({
    modo: z.enum(['NUEVO', 'ENTERO'], { error: 'Entre campos se forma un lote nuevo (NUEVO) o se lleva el lote entero (ENTERO)' }),
    guia: textoOpcional(30, 'La guía no puede superar los 30 caracteres').optional(),
    destinoPotreroId: idPositivo('Elegí el potrero de destino').optional(),
    campoDestinoId: idPositivo('La estancia de destino no es válida').optional(),
  })
  .superRefine((b, ctx) => {
    if (!b.destinoPotreroId && !b.campoDestinoId) ctx.addIssue({ code: 'custom', path: ['campoDestinoId'], message: 'Elegí la estancia de destino' });
  });

// Al feedlot y Sacar a campo (diseño 2026-12-07-feedlot-y-campo): entre una
// estancia y su feedlot, con el motivo. Sin destino, por la Manga: quedan
// esperando en la Manga de la estancia. El servidor elige el modo (todas: el
// lote entero; una parte: un grupo del mismo lote). categoriaId: al salir a
// campo, la categoría al llegar (opcional).
export const feedlotSchema = movimientoBase
  .pick({ fecha: true, loteOrigenId: true, cabezas: true, pesoPromedioKg: true, categoriaId: true, pastoOrigen: true, pastoDestino: true, partidas: true, aparte: true, nota: true })
  .extend({
    direccion: z.enum(['ENTRADA', 'SALIDA'], { error: 'La dirección tiene que ser ENTRADA (al feedlot) o SALIDA (a campo)' }),
    destinoPotreroId: idPositivo('El destino no es válido').optional(),
    causaId: idPositivo('Elegí el motivo'),
    porManga: z.boolean({ error: 'porManga tiene que ser true o false' }).optional(),
  });

// Movimiento múltiple: varios movimientos simples, con una fecha y una nota.
export const multipleSchema = z.object({
  fecha: fechaDato.optional(),
  nota: textoOpcional(255, 'La nota no puede superar los 255 caracteres').optional(),
  pasos: z
    .array(movimientoBase.omit({ fecha: true, nota: true }), { error: 'Los pasos tienen que ser una lista de movimientos' })
    .min(1, 'Agregá al menos un movimiento')
    .max(20, 'Hasta 20 movimientos en un movimiento múltiple'),
});

// --- Entradas y salidas ---
// Qué hace falta depende del tipo (lo controla el servicio): una salida sale
// de un lote (loteId + cabezas); una entrada llega a un potrero (potreroId +
// lineas, cada una a un lote que ya está o a uno nuevo).

const cabezasEntradaSalida = z
  .int({ error: 'Las cabezas tienen que ser un número entero' })
  .min(1, 'Tiene que ser al menos una cabeza')
  .max(1_000_000, 'Demasiadas cabezas');
const pesoOpcional = z
  .number({ error: 'El peso tiene que ser un número' })
  .positive('El peso tiene que ser mayor que cero')
  .max(2000, 'El peso es demasiado alto')
  .nullish();

export const entradaSalidaSchema = z.object({
  tipoId: idPositivo('Elegí qué pasó (el tipo de movimiento)'),
  fecha: fechaDato.optional(),
  nota: textoOpcional(255, 'La nota no puede superar los 255 caracteres').optional(),
  causaId: idPositivo('La causa no es válida').optional(),
  guia: textoOpcional(30, 'El número de guía no puede superar los 30 caracteres').optional(),
  campoOtroId: idPositivo('El otro campo no es válido').optional(),
  // Salidas
  loteId: idPositivo('El lote no es válido').optional(),
  cabezas: cabezasEntradaSalida.optional(),
  pesoPromedioKg: pesoOpcional,
  // Ventas: el precio real (opcional), en dólares por kilo o por cabeza.
  precioVentaUsd: z
    .number({ error: 'El precio de venta tiene que ser un número de dólares' })
    .positive('El precio de venta tiene que ser mayor que cero')
    .max(10_000_000, 'El precio de venta es demasiado alto')
    .nullish(),
  precioVentaPor: z.enum(['KG', 'CABEZA'], { error: 'El precio de venta es por KG o por CABEZA' }).nullish(),
  // Entradas
  potreroId: idPositivo('El potrero no es válido').optional(),
  // Por la Manga (diseño 2026-11-30-operaciones §6.2): entran a la Manga de esta estancia.
  porManga: z.boolean({ error: 'porManga tiene que ser true o false' }).optional(),
  campoId: idPositivo('La estancia no es válida').optional(),
  operacionId: idPositivo('El trabajo en la Manga no es válido').optional(),
  loteMadresId: idPositivo('El lote de las madres no es válido').optional(),
  // Salidas: de qué partidas salen (opcional).
  partidas: repartoPartidas,
  corrigeAId: corrigeA,
  lineas: z
    .array(
      z.object({
        cabezas: cabezasEntradaSalida,
        pesoPromedioKg: pesoOpcional,
        loteId: idPositivo('El lote no es válido').optional(),
        nuevoLote: z
          .object({
            nombre: textoOpcional(80, 'El nombre del lote no puede superar los 80 caracteres').optional(),
            categoriaId: idPositivo('Elegí la categoría del lote nuevo'),
          })
          .optional(),
      }),
      { error: 'Las líneas tienen que ser una lista' },
    )
    .min(1, 'Escribí cuántos animales entran')
    .max(10, 'Demasiadas líneas: registralas en partes')
    .optional(),
});

// --- Eventos (pesada, recuento, vacunas...: docs/superpowers/specs/2026-11-20-eventos-design.md) ---
// A quién: la estancia (CAMPO + campoId), potreros enteros (POTRERO +
// potreroIds), una categoría (CATEGORIA + campoId + categoriaId) o lotes
// (LOTE + lineas). Lo propio del tipo (el peso, las cabezas contadas, el
// producto...) lo valida el servicio según la clave (eventos.datos.js).
export const eventoSchema = z.object({
  tipoId: idPositivo('Elegí qué le hiciste (el tipo de evento)'),
  fecha: fechaDato.optional(),
  nota: textoOpcional(255, 'La nota no puede superar los 255 caracteres').optional(),
  nivel: z.enum(['CAMPO', 'POTRERO', 'CATEGORIA', 'LOTE'], { error: 'El nivel tiene que ser CAMPO, POTRERO, CATEGORIA o LOTE' }).default('LOTE'),
  campoId: idPositivo('La estancia no es válida').optional(),
  categoriaId: idPositivo('La categoría no es válida').optional(),
  potreroIds: z
    .array(idPositivo('El potrero no es válido'), { error: 'Los potreros tienen que ser una lista' })
    .max(200, 'Demasiados potreros juntos')
    .optional(),
  // El filtro de raza de la app (04/12): en la estancia, una categoría o
  // potreros enteros, solo los lotes de esa raza (lo que no se ve no se toca).
  // RAZA: todo lo que no es General.
  raza: raza.optional(),
  // Lo común a toda la carga (el producto de la vacuna, la ración).
  datos: z.looseObject({}, { error: 'Los datos tienen que ser un objeto' }).optional(),
  // Lo de cada lote: { loteId, cabezas?, pesoPromedioKg?, pesadas?, contadas?, motivo?, prenadas?, vacias? }.
  lineas: z
    .array(z.looseObject({ loteId: idPositivo('El lote no es válido') }), { error: 'Las líneas tienen que ser una lista' })
    .max(500, 'Demasiados lotes juntos: anotalo por partes')
    .optional(),
  // Por la Manga (operaciones, fase 3): los lotes van enteros a la Manga y el
  // evento se anota ahí; operacionId suma esos pasos a una operación abierta.
  porManga: z.boolean({ error: 'porManga tiene que ser true o false' }).optional(),
  operacionId: idPositivo('El trabajo en la Manga no es válido').optional(),
  // G3: el registro viejo que esta carga corrige (sin pantalla todavía).
  corrigeAId: corrigeA,
  // Procesos: un entore o una inseminación que empieza un servicio.
  empezarServicio: z
    .object({ nombre: textoOpcional(120, 'El nombre del proceso no puede superar los 120 caracteres').optional() }, { error: 'empezarServicio tiene que ser un objeto' })
    .optional(),
});

// Filtros de la lista de movimientos (vienen en la URL, como texto).
const idEnUrl = z.preprocess((v) => (v === undefined || v === '' ? undefined : Number(v)), z.int().positive().optional());
// Uno o varios ids separados por coma (12/12: el filtro Tipo del Historial
// junta en "Cambio de potrero" los tres modos de mover).
const idsEnUrl = z.preprocess(
  (v) => (v === undefined || v === '' ? undefined : String(v).split(',').map(Number)),
  z.array(z.int().positive(), { error: 'Los ids tienen que ser números' }).optional(),
);
const fechaEnUrl = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'La fecha tiene que tener el formato AAAA-MM-DD')
  .optional()
  .or(z.literal('').transform(() => undefined));

// ?raza= (04/12): WAGYU o GENERAL; vacío o sin él, todas.
const razaEnUrl = z
  .preprocess((v) => (v === '' ? undefined : v), raza.optional())
  .transform((v) => v ?? null);
export const razaSchema = z.object({ raza: razaEnUrl });

export const filtrosMovimientosSchema = z.object({
  desde: fechaEnUrl,
  hasta: fechaEnUrl,
  potreroId: idEnUrl,
  loteId: idEnUrl,
  categoriaId: idEnUrl,
  tipoId: idsEnUrl,
  raza: razaEnUrl,
  // Qué se lista (eventos, 20/11): todo, los movimientos (como antes) o los eventos.
  ver: z
    .enum(['todo', 'movimientos', 'eventos'], { error: 'ver tiene que ser todo, movimientos o eventos' })
    .optional()
    .or(z.literal('').transform(() => undefined))
    .transform((v) => v ?? 'movimientos'),
  // "Lo mío" (11/12, cambios del sábado §6): solo lo que cargó quien pregunta.
  mio: z
    .enum(['1', '0'], { error: 'mio tiene que ser 1 o 0' })
    .optional()
    .or(z.literal('').transform(() => undefined))
    .transform((v) => v === '1'),
});

// La lista de operaciones (diseño 2026-11-30-operaciones §7.2).
export const filtrosOperacionesSchema = z.object({
  campoId: idEnUrl,
  estado: z
    .enum(['ABIERTA', 'CERRADA'], { error: 'estado tiene que ser ABIERTA o CERRADA' })
    .optional()
    .or(z.literal('').transform(() => undefined)),
  desde: fechaEnUrl,
  hasta: fechaEnUrl,
  pagina: z.coerce.number({ error: 'La página tiene que ser un número' }).int('La página tiene que ser un número').min(1, 'La página tiene que ser 1 o más').max(10_000).optional(),
  raza: razaEnUrl,
});

// "Todas las estancias" o "Todos los feedlots" (?grupo=): sin el parámetro,
// las estancias, como antes.
export const grupoSchema = z.object({
  grupo: z
    .enum(['estancias', 'feedlots'], { error: 'El grupo tiene que ser estancias o feedlots' })
    .optional()
    .or(z.literal('').transform(() => undefined))
    .transform((v) => v ?? 'estancias'),
});

// --- Procesos (diseño docs/superpowers/specs/2026-11-20-procesos-design.md) ---

const enteroPositivo = (mensaje) => z.int({ error: mensaje }).positive(mensaje).max(1_000_000, mensaje);
const enteroCero = (mensaje) => z.int({ error: mensaje }).min(0, mensaje).max(1_000_000, mensaje);
const mesProceso = z.string().regex(/^\d{4}-\d{2}$/, 'El mes tiene que tener el formato AAAA-MM');
const rolProceso = z.enum(['VIENTRES', 'PRENADAS', 'VACIAS', 'PARIDAS', 'CRIAS'], { error: 'El rol del lote no es válido' });

// Los embriones de una transferencia (al crear y en otra tanda).
export const embrionesSchema = z.object(
  {
    usados: enteroCero('Los embriones usados tienen que ser un número entero').optional(),
    detalle: textoOpcional(120, 'De qué embriones: hasta 120 caracteres').optional(),
  },
  { error: 'Los embriones tienen que ser un objeto' },
);

// Empezar un proceso: un servicio (con sus lotes) o uno que ya está en curso
// (con sus números de antes y los lotes como están hoy).
export const procesoSchema = z
  .object({
    campoId: idPositivo('La estancia no es válida').optional(),
    nombre: textoOpcional(120, 'El nombre del proceso no puede superar los 120 caracteres').optional(),
    fecha: fechaDato.optional(),
    // La inseminación "común" se sacó (ajustes del 20/11): entore, IATF o
    // transferencia de embriones (TE, 26/11).
    modalidad: z.enum(['TOROS', 'IATF', 'TE'], { error: 'Elegí cómo es el servicio: entore con toros, IATF o transferencia de embriones' }),
    // TE: cuántos embriones se usaron (por defecto, uno por transferida) y de cuáles.
    embriones: embrionesSchema.optional(),
    toros: enteroCero('Los toros tienen que ser un número entero').optional(),
    // Los toros uno por uno (fase 6): cada uno, al potrero elegido o al de las vacas.
    asignarToros: z
      .array(
        z.object({
          toroId: idPositivo('El toro no es válido'),
          potreroId: idPositivo('El potrero del toro no es válido').optional(),
        }),
        { error: 'Los toros tienen que ser una lista' },
      )
      .max(50, 'Demasiados toros juntos')
      .optional(),
    nota: textoOpcional(255, 'La nota no puede superar los 255 caracteres').optional(),
    lineas: z
      .array(
        z.object({
          loteId: idPositivo('El lote no es válido'),
          cabezas: enteroPositivo('Las cabezas tienen que ser un número entero mayor que cero').optional(),
          // IATF: el potrero al que van las inseminadas (si no, se quedan).
          potreroId: idPositivo('El potrero no es válido').optional(),
          // IATF con menos inseminadas que el lote (reglas del campo, R2): o se
          // van las inseminadas (potreroId) o se van las sin inseminar (acá).
          sinInseminarA: idPositivo('El potrero de las sin inseminar no es válido').optional(),
          // Repartirlas en potreros: cada fila, una parte del mismo lote.
          reparto: z
            .array(
              z.object({
                potreroId: idPositivo('El potrero del reparto no es válido'),
                cabezas: enteroPositivo('Las cabezas del reparto tienen que ser un número entero mayor que cero'),
                toros: enteroCero('Los toros tienen que ser un número entero').optional(),
              }),
            )
            .max(50, 'Demasiados potreros en el reparto')
            .optional(),
        }),
        { error: 'Los lotes tienen que ser una lista' },
      )
      .max(200, 'Demasiados lotes juntos')
      .optional(),
    enCurso: z
      .object({
        etapa: z.enum(['DIAGNOSTICADO', 'PARIENDO'], { error: 'La etapa tiene que ser DIAGNOSTICADO o PARIENDO' }),
        inicio: fechaDato,
        fin: fechaDato,
        fechaDiagnostico: fechaDato.optional(),
        servidas: enteroPositivo('Las servidas tienen que ser un número entero mayor que cero'),
        prenadas: enteroCero('Las preñadas tienen que ser un número entero').optional(),
        vacias: enteroCero('Las vacías tienen que ser un número entero').optional(),
        lotes: z
          .array(z.object({ loteId: idPositivo('El lote no es válido'), rol: rolProceso, mes: mesProceso.optional() }))
          .min(1, 'Elegí los lotes del proceso')
          .max(200, 'Demasiados lotes juntos'),
      })
      .optional(),
  })
  .refine((b) => b.enCurso || b.lineas?.length, 'Elegí los lotes que se sirven');

// Una carga de una etapa: lo común y una línea por lote (lo propio de cada
// etapa se valida en procesos.datos.js).
export const etapaProcesoSchema = z.looseObject({
  fecha: fechaDato.optional(),
  // Por la Manga (operaciones, fase 5): los lotes van primero a la Manga y la
  // carga se hace ahí; operacionId: la operación abierta a la que se suma.
  porManga: z.boolean({ error: 'porManga tiene que ser true o false' }).optional(),
  operacionId: idPositivo('El trabajo en la Manga no es válido').optional(),
  nota: textoOpcional(255, 'La nota no puede superar los 255 caracteres').optional(),
  lineas: z
    .array(z.looseObject({ loteId: idPositivo('El lote no es válido') }), { error: 'Las líneas tienen que ser una lista' })
    .max(500, 'Demasiados lotes juntos')
    .optional(),
});

export const editarProcesoSchema = z
  .object({
    nombre: nombre(120, 'del proceso').optional(),
    nota: textoOpcional(255, 'La nota no puede superar los 255 caracteres').optional(),
  })
  .refine((b) => b.nombre !== undefined || b.nota !== undefined, 'No hay nada para cambiar');

const textoEnUrl = (max) => z.string().max(max).optional().or(z.literal('').transform(() => undefined));

export const filtrosProcesosSchema = z.object({
  estado: z
    .enum(['ABIERTO', 'CERRADO', 'ANULADO', 'TODOS'], { error: 'El estado tiene que ser ABIERTO, CERRADO, ANULADO o TODOS' })
    .optional()
    .or(z.literal('').transform(() => undefined)),
  campania: textoEnUrl(7),
  etapa: textoEnUrl(30),
  desde: fechaEnUrl,
  hasta: fechaEnUrl,
  raza: razaEnUrl,
});

export const cerrarProcesoSchema = z.object({
  nota: textoOpcional(255, 'La nota no puede superar los 255 caracteres').optional(),
});

export const asociarSchema = z.object({
  registroIds: z.array(idPositivo('El evento no es válido'), { error: 'Elegí los eventos' }).min(1, 'Elegí los eventos').max(200, 'Demasiados eventos juntos'),
});

// --- Procesos: configuración (docs/PECUARIA.md §9) ---
// Los límites del plazo dependen de la unidad de la etapa: los controla
// procesos.configuracion.js.
const enteroConfig = (mensaje) => z.int({ error: mensaje }).min(0, mensaje).max(400, mensaje);
export const configuracionProcesosSchema = z
  .object({
    etapas: z
      .array(
        z.object({
          clave: z.string({ error: 'Falta la etapa' }).regex(/^[A-Z_]{2,20}$/, 'La etapa no es válida'),
          nombre: nombre(60, 'de la etapa').optional(),
          plazo: enteroConfig('El plazo tiene que ser un número entero').optional(),
          avisoDias: enteroConfig('El aviso tiene que ser un número entero de días').optional(),
        }),
        { error: 'Las etapas tienen que ser una lista' },
      )
      .max(20)
      .optional(),
    estados: z
      .array(
        z.object({
          rol: z.string({ error: 'Falta el estado' }).regex(/^[A-Z_]{2,20}$/, 'El estado no es válido'),
          nombre: nombre(40, 'del estado'),
        }),
        { error: 'Los estados tienen que ser una lista' },
      )
      .max(20)
      .optional(),
  })
  .refine((b) => b.etapas?.length || b.estados?.length, 'No hay nada para guardar');

// Descartar una sugerencia del cronograma, o volver a activarla.
export const sugerenciaSchema = z.object({
  clave: z.string({ error: 'Falta la sugerencia' }).regex(/^[A-Z_]{2,20}(:[0-9-]{7,10})?$/, 'La sugerencia no es válida'),
  descartada: z.boolean({ error: 'descartada tiene que ser true o false' }),
});

// --- Toros (uno por uno) ---
const loteToro = z.int({ error: 'El lote no es válido' }).positive('El lote no es válido').nullable();
export const toroSchema = z.object({
  identificacion: z
    .string({ error: 'La identificación del toro es obligatoria' })
    .trim()
    .min(1, 'La identificación del toro es obligatoria')
    .max(40, 'La identificación no puede superar los 40 caracteres'),
  raza: textoOpcional(60, 'La raza no puede superar los 60 caracteres').optional(),
  genetica: textoOpcional(255, 'La genética no puede superar los 255 caracteres').optional(),
  loteId: loteToro.optional(),
  nota: textoOpcional(255, 'La nota no puede superar los 255 caracteres').optional(),
});
export const editarToroSchema = toroSchema
  .partial()
  .extend({ activo: activo.optional() })
  .refine((b) => Object.values(b).some((v) => v !== undefined), 'No hay nada para cambiar');

// Lluvia de los potreros (docs/superpowers/specs/2026-11-30-lluvia-design.md):
// una lluvia para la estancia, con el valor final de cada potrero.
const mmLluvia = z
  .number({ error: 'Los mm tienen que ser un número' })
  .min(0, 'Los mm no pueden ser negativos')
  .max(MM_MAXIMO, `Son demasiados mm para una lluvia (máximo ${MM_MAXIMO})`);

export const lluviaSchema = z.object({
  campoId: idPositivo('Elegí la estancia'),
  fecha: fechaDato.optional(),
  // Solo para la auditoría (cuántos potreros se corrigieron).
  mmParaTodos: mmLluvia.nullish(),
  lecturas: z
    .array(z.object({ potreroId: idPositivo('Elegí el potrero'), mm: mmLluvia }), { error: 'Las lecturas tienen que ser una lista' })
    .min(1, 'Anotá la lluvia de al menos un potrero')
    .max(300, 'Son demasiados potreros de una vez'),
  nota: textoOpcional(255, 'La nota no puede superar los 255 caracteres').optional(),
});

// Revertir y anular (fase 4 de las mejoras de diseño, 02/12/2026): el motivo
// es obligatorio y queda guardado (quién, cuándo y por qué).
const motivoObligatorio = z
  .string({ error: 'Escribí por qué' })
  .trim()
  .min(3, 'Escribí por qué (al menos 3 letras)')
  .max(255, 'El motivo no puede superar los 255 caracteres');
// paso: "Anular el último paso" manda el que la pantalla cree que es el último.
export const revertirSchema = z.object({ motivo: motivoObligatorio, paso: z.number().int().positive().optional() });
// Toda anulación pide el motivo (11/12/2026): pasto, lluvia, apartes y procesos.
export const motivoSchema = z.object({ motivo: motivoObligatorio });

// Corregir sin revertir (regla d): el peso de una pesada o de un movimiento,
// el conteo de un recuento. Queda un registro nuevo que dice qué corrige.
const pesoCorregido = z
  .number({ error: 'Escribí el peso' })
  .positive('El peso tiene que ser mayor que cero')
  .max(2000, 'El peso es demasiado alto');
export const corregirSchema = z
  .object({
    motivo: motivoObligatorio,
    pesoPromedioKg: pesoCorregido.optional(),
    contadas: z.number({ error: 'Escribí cuántas se contaron' }).int('Las cabezas tienen que ser un número entero').min(0, 'No pueden ser menos de 0').optional(),
  })
  .refine((b) => (b.pesoPromedioKg != null) !== (b.contadas != null), 'Escribí el peso o el conteo nuevo');
export const corregirPesoSchema = z.object({ motivo: motivoObligatorio, pesoPromedioKg: pesoCorregido });
