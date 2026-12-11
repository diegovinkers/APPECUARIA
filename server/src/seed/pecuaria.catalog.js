// Catálogos iniciales de Pecuaria, tomados de cómo escribe la planilla de
// cargas el encargado (DECISIONES §10). Son vocabulario ganadero genérico,
// sin datos de la empresa. Se editan desde la app: el seed solo los crea si
// el catálogo está vacío.

// grupo = columna del resumen por campo. CN y VERDEO son un supuesto hasta
// que lo confirme el encargado; se cambia desde la app.
export const USOS_SUELO = [
  { nombre: 'Campo natural', grupo: 'CN', alias: ['CN', 'C. Natural'] },
  { nombre: 'Raygras', grupo: 'VERDEO' },
  { nombre: 'Festuca nueva', grupo: 'VERDEO' },
  { nombre: 'Festuca vieja', grupo: 'VERDEO' },
  // Sin distinguir forrajero (F) de silero (S) por ahora.
  { nombre: 'Sorgo', grupo: 'VERDEO', alias: ['S. Silero', 'Sorgo silero'] },
  // De las otras estancias (decisión del 18/11/2026).
  { nombre: 'Avena', grupo: 'VERDEO' },
  { nombre: 'Megamix', grupo: 'VERDEO' },
  { nombre: 'PP+', grupo: 'VERDEO' },
  { nombre: 'Semillero', grupo: 'OTRO' },
  { nombre: 'Arroz', grupo: 'OTRO' },
  // Los pivots y cualquier potrero sin uso en la planilla.
  { nombre: 'Sin uso cargado', grupo: 'OTRO' },
  { nombre: 'Corral', grupo: 'CORRAL' },
];

// Las 11 formas en que la planilla de EG escribe las categorías. Las que solo
// cambian en singular o plural van como alias de la misma categoría.
// "Terneros chicos" es una categoría propia (decisión del 17/11/2026).
export const CATEGORIAS = [
  { nombre: 'Terneros', alias: ['Ternero'] },
  { nombre: 'Terneros chicos', alias: ['Ternero chico', 'Ternero chicos'] },
  { nombre: 'Terneras', alias: ['Ternera'] },
  { nombre: 'Terneras chicas', alias: ['Ternera chica'] },
  // Los recién nacidos de la parición, sin el sexo (24/11): se sexan después.
  { nombre: 'Terneros/as', alias: ['Terneros y terneras'] },
  { nombre: 'Vacas', alias: ['Vaca'] },
  { nombre: 'Vacas paridas', alias: ['Vaca parida'] },
  { nombre: 'Vacas invernar', alias: ['Vaca invernar', 'Vacas de invernada'] },
  { nombre: 'Vacas CUT', alias: ['Vaca CUT'] },
  { nombre: 'Vaquillonas paridas', alias: ['VAQ. PARIDA', 'Vaq parida', 'Vaquillona parida', 'Vacas primiparas', 'Vaca primipara'] },
  // Las otras estancias escriben "Novillos" y "Vaquillonas" sin la edad: van
  // como categorías generales, que se recategorizan después (18/11/2026).
  { nombre: 'Novillos', alias: ['Novillo'] },
  { nombre: 'Vaquillonas', alias: ['Vaquillona'] },
];

export const PARAMETROS = [
  { clave: 'KG_POR_UG', valor: 380, descripcion: 'Kilos de peso vivo que equivalen a 1 UG (unidad ganadera)' },
  // Feedlot (confinamiento): los valores de CIGAM (TEA4SISTMANEJO), editables.
  { clave: 'GMD_FEEDLOT_KG', valor: 1.5, descripcion: 'Feedlot: ganancia diaria de peso esperada, en kg por día' },
  { clave: 'CICLO_FEEDLOT_DIAS', valor: 120, descripcion: 'Feedlot: días del ciclo de encierre, de la entrada a la salida' },
  // Las etapas del encierre (Resumen del feedlot): valores genéricos, editables.
  // Adaptación < engorde < ciclo.
  { clave: 'FEEDLOT_ADAPTACION_DIAS', valor: 20, descripcion: 'Feedlot: días de adaptación (de 0 a este número)' },
  { clave: 'FEEDLOT_ENGORDE_DIAS', valor: 90, descripcion: 'Feedlot: días hasta el final del engorde (después viene la terminación)' },
  // Tabla de Corrales (25/11): por debajo, el corral está "apretado". Provisorio
  // (referencias: 30 a 50 cm con entrega diaria); lo confirma el jefe.
  { clave: 'FEEDLOT_CM_COMEDERO', valor: 30, descripcion: 'Feedlot: centímetros de comedero por cabeza que se consideran bien' },
  // Clima (11/12/2026): si lo previsto para ayer llega a esto, se pregunta. Supuesto.
  { clave: 'CLIMA_UMBRAL_MM', valor: 2, descripcion: 'Clima: si lo previsto para ayer llega a estos milímetros, se pregunta si llovió' },
  // Los plazos de los procesos están en etapa_plantilla (procesos.plazos.js).
];

// Niveles a los que se aplica un movimiento (PROPUESTA_MOVIMIENTOS §5). Las
// casillas "a veces" (~) cuentan como permitidas: se ajustan desde la app.
const TODOS = ['CAMPO', 'POTRERO', 'CATEGORIA', 'LOTE', 'PARTE_LOTE'];
const MOVER = ['POTRERO', 'CATEGORIA', 'LOTE', 'PARTE_LOTE'];

// Tipos de movimiento y evento ("libro del rodeo", PROPUESTA_MOVIMIENTOS).
// cigam = id en TEA4TIPOEVENTO. El orden de la lista es el orden en la app.
// Los 5 primeros son los que ya usa la app para mover (ver MODO_A_TIPO); la
// migración `tipos_de_movimiento` los crea igual que acá.
export const TIPOS_MOVIMIENTO = [
  // 1. Cambios de lugar o de grupo
  { clave: 'SUMAR_LOTE', nombre: 'Sumar a otro lote', efecto: 'MUEVE', niveles: MOVER, cigam: '5' },
  { clave: 'LOTE_NUEVO', nombre: 'Formar un lote nuevo', efecto: 'MUEVE', niveles: MOVER, cigam: '5' },
  { clave: 'LOTE_ENTERO', nombre: 'Mover el lote entero', efecto: 'MUEVE', niveles: ['POTRERO', 'CATEGORIA', 'LOTE'], cigam: '4' },
  { clave: 'CAMBIO_CATEGORIA', nombre: 'Cambio de categoría', efecto: 'CATEGORIA', niveles: MOVER },
  { clave: 'REVERSION', nombre: 'Reversión', efecto: 'MUEVE', niveles: ['LOTE', 'PARTE_LOTE'] },
  // Paso 5 del rediseño: un lote (o parte) a un potrero de otra estancia.
  { clave: 'ENTRE_CAMPOS', nombre: 'Movimiento entre campos', efecto: 'MUEVE', niveles: ['LOTE', 'PARTE_LOTE'] },
  // Entre una estancia y su feedlot (diseño 2026-12-07-feedlot-y-campo), con su motivo.
  { clave: 'ENTRADA_FEEDLOT', nombre: 'Al feedlot', efecto: 'MUEVE', pideCausa: true, niveles: ['LOTE', 'PARTE_LOTE'] },
  { clave: 'SALIDA_FEEDLOT', nombre: 'Sacar a campo', efecto: 'MUEVE', pideCausa: true, niveles: ['LOTE', 'PARTE_LOTE'] },
  // 2. Entradas
  { clave: 'NACIMIENTO', nombre: 'Nacimiento / parto', efecto: 'ENTRA', niveles: ['LOTE', 'PARTE_LOTE'], cigam: '12' },
  { clave: 'COMPRA', nombre: 'Compra', efecto: 'ENTRA', pideGuia: true, niveles: ['LOTE'] },
  { clave: 'TRASLADO_ENTRADA', nombre: 'Traslado desde otro campo', efecto: 'ENTRA', pideGuia: true, niveles: ['LOTE'] },
  // 3. Salidas
  { clave: 'MUERTE', nombre: 'Muerte', efecto: 'SALE', pideCausa: true, niveles: ['LOTE', 'PARTE_LOTE'], cigam: '6' },
  { clave: 'CONSUMO', nombre: 'Consumo', efecto: 'SALE', pideCausa: true, niveles: ['PARTE_LOTE'], cigam: '7' },
  { clave: 'VENTA', nombre: 'Venta o faena', efecto: 'SALE', pideGuia: true, niveles: MOVER },
  { clave: 'TRASLADO_SALIDA', nombre: 'Traslado a otro campo', efecto: 'SALE', pideGuia: true, niveles: MOVER },
  { clave: 'PERDIDA', nombre: 'Pérdida o abigeato', efecto: 'SALE', niveles: ['LOTE', 'PARTE_LOTE'] },
  // 4. Eventos que no cambian cuántos animales hay
  { clave: 'PESADA', nombre: 'Pesada', efecto: 'REGISTRO', niveles: MOVER, cigam: '3' },
  { clave: 'ECOGRAFIA', nombre: 'Ecografía', efecto: 'REGISTRO', sexo: 'HEMBRA', niveles: ['CATEGORIA', 'LOTE', 'PARTE_LOTE'], cigam: '11' },
  { clave: 'INSEMINACION', nombre: 'Inseminación', efecto: 'REGISTRO', sexo: 'HEMBRA', niveles: ['CATEGORIA', 'LOTE', 'PARTE_LOTE'], cigam: '2' },
  // Embriones Wagyu comprados, en receptoras (26/11): empieza un proceso como la IATF.
  { clave: 'TRANSFERENCIA_EMBRIONES', nombre: 'Transferencia de embriones', efecto: 'REGISTRO', sexo: 'HEMBRA', niveles: ['CATEGORIA', 'LOTE', 'PARTE_LOTE'] },
  { clave: 'ENTORE', nombre: 'Entore o servicio', efecto: 'REGISTRO', niveles: MOVER },
  { clave: 'ABORTO', nombre: 'Aborto', efecto: 'REGISTRO', sexo: 'HEMBRA', niveles: ['LOTE', 'PARTE_LOTE'] },
  // Separa a los terneros de las madres: forma un lote nuevo.
  { clave: 'DESTETE', nombre: 'Destete', efecto: 'MUEVE', niveles: ['POTRERO', 'LOTE', 'PARTE_LOTE'] },
  { clave: 'CASTRACION', nombre: 'Castración', efecto: 'REGISTRO', sexo: 'MACHO', niveles: ['CATEGORIA', 'LOTE', 'PARTE_LOTE'] },
  { clave: 'IDENTIFICACION', nombre: 'Caravaneo o señalada', efecto: 'REGISTRO', niveles: MOVER, cigam: '1' },
  { clave: 'VACUNA_CARBUNCLO', nombre: 'Vacuna carbunclo', efecto: 'REGISTRO', niveles: TODOS, cigam: '8' },
  { clave: 'VACUNA_AFTOSA', nombre: 'Vacuna aftosa', efecto: 'REGISTRO', niveles: TODOS, cigam: '9' },
  { clave: 'TRATAMIENTO', nombre: 'Otros tratamientos sanitarios', efecto: 'REGISTRO', niveles: TODOS },
  { clave: 'ALIMENTACION', nombre: 'Alimentación', efecto: 'REGISTRO', niveles: ['POTRERO', 'CATEGORIA', 'LOTE'], cigam: '13' },
  { clave: 'RECUENTO', nombre: 'Recuento', efecto: 'REGISTRO', niveles: ['CAMPO', 'POTRERO', 'LOTE'] },
  // Procesos (ciclo reproductivo): las etapas que no tenían su tipo.
  { clave: 'FIN_SERVICIO', nombre: 'Fin del servicio', efecto: 'REGISTRO', sexo: 'HEMBRA', niveles: ['LOTE', 'PARTE_LOTE'] },
  { clave: 'PARICION', nombre: 'Parición', efecto: 'REGISTRO', sexo: 'HEMBRA', niveles: ['LOTE', 'PARTE_LOTE'] },
].map((t, i) => ({
  clave: t.clave,
  nombre: t.nombre,
  efecto: t.efecto,
  pideCausa: t.pideCausa ?? false,
  pideGuia: t.pideGuia ?? false,
  sexo: t.sexo ?? 'CUALQUIERA',
  niveles: t.niveles,
  idTipoEventoCigam: t.cigam ?? null,
  orden: (i + 1) * 10,
}));

// Cada modo de la pantalla Mover → su tipo del catálogo. Estos tipos no se
// pueden desactivar ni cambiar de efecto: la app los usa.
export const MODO_A_TIPO = {
  SUMAR: 'SUMAR_LOTE',
  NUEVO: 'LOTE_NUEVO',
  ENTERO: 'LOTE_ENTERO',
  CATEGORIA: 'CAMBIO_CATEGORIA',
  REVERSION: 'REVERSION',
};

// Causas que hay hoy en CIGAM (TEA4CAUSAMOTIVOCONSTACAO). A qué tipo va cada
// una es un supuesto por el prefijo del código: hay que confirmarlo con el
// encargado y completar la lista (enfermedad, accidente...). "Parto" es de la
// app (procesos: las madres que mueren al parir).
export const CAUSAS = [
  { codigo: 'CA-001', nombre: 'Cobra', tipos: ['MUERTE'] },
  { codigo: 'MO-001', nombre: 'Mordida', tipos: ['MUERTE'] },
  { codigo: 'CO-001', nombre: 'Después de 3 días', tipos: ['CONSUMO'] },
  { codigo: 'CO-002', nombre: 'Después de 7 días', tipos: ['CONSUMO'] },
  { codigo: 'PA-001', nombre: 'Parto', tipos: ['MUERTE'] },
  // Para qué entran al feedlot y por qué salen a campo (07/12, a confirmar con
  // el jefe). FE-001 (engorde) pide el peso de entrada; "Otro" pide la nota.
  { codigo: 'FE-001', nombre: 'Engorde / terminación', tipos: ['ENTRADA_FEEDLOT'] },
  { codigo: 'FE-002', nombre: 'Recría', tipos: ['ENTRADA_FEEDLOT'] },
  { codigo: 'FE-003', nombre: 'Suplementación (falta de pasto)', tipos: ['ENTRADA_FEEDLOT'] },
  { codigo: 'FE-004', nombre: 'Cuarentena / sanidad', tipos: ['ENTRADA_FEEDLOT'] },
  { codigo: 'FE-009', nombre: 'Otro', tipos: ['ENTRADA_FEEDLOT'] },
  { codigo: 'FS-001', nombre: 'Terminó la recría', tipos: ['SALIDA_FEEDLOT'] },
  { codigo: 'FS-002', nombre: 'Vuelven a campo (no se adaptaron)', tipos: ['SALIDA_FEEDLOT'] },
  { codigo: 'FS-003', nombre: 'Recuperación (enfermos o rengos)', tipos: ['SALIDA_FEEDLOT'] },
  { codigo: 'FS-004', nombre: 'Falta de lugar o de comida', tipos: ['SALIDA_FEEDLOT'] },
  { codigo: 'FS-005', nombre: 'Para reproducción (entore)', tipos: ['SALIDA_FEEDLOT'] },
  { codigo: 'FS-009', nombre: 'Otro', tipos: ['SALIDA_FEEDLOT'] },
];
