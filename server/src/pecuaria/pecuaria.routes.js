import { envio } from '../envio.js';
import { badRequest, forbidden, notFound, parseId } from '../errors.js';
import { datosAlDia } from './datos-al-dia.service.js';
import express, { Router } from 'express';
import {
  camposController,
  categoriasController,
  causasController,
  confirmarImportacion,
  createPotrero,
  descartarImportacion,
  getHistorial,
  getHistorialExcel,
  getImportacion,
  getLote,
  patchPartida,
  postAparte,
  postAnularAparte,
  getOpcionesCategoria,
  getRazas,
  postRaza,
  getMovimientos,
  getMovimientosTodas,
  getParametros,
  getPotrero,
  getManga,
  postSacarDeLaManga,
  postSalidaRapida,
  getOperaciones,
  getOperacion,
  postRevertirOperacion,
  postAnularUltimoPaso,
  getMangas,
  getResumen,
  getResumenTodas,
  getEvolucion,
  getEvolucionTodas,
  getDestinosEntreCampos,
  getFeedlot,
  getFeedlots,
  postEntreCampos,
  getDestinosFeedlot,
  postVistaPreviaFeedlot,
  postFeedlot,
  postAnularEvento,
  postAnularGrupoEventos,
  postEvento,
  postVistaPreviaEvento,
  getProceso,
  getProcesos,
  getProcesosTodas,
  patchProceso,
  postEtapa,
  postDecision,
  postAnularCarga,
  postCerrarProceso,
  postAnularProceso,
  getSueltos,
  postAsociar,
  postVistaPreviaDecision,
  postProceso,
  postVistaPreviaEtapa,
  postVistaPreviaProceso,
  postMultiple,
  postRevertirEvento,
  postVistaPreviaEntreCampos,
  postVistaPreviaMultiple,
  listPotreros,
  listPotrerosTodas,
  patchLote,
  postEntradaSalida,
  postMovimiento,
  postRevertirMovimiento,
  postVistaPreviaEntradaSalida,
  postVistaPreviaMovimiento,
  putParametro,
  putParametros,
  putStock,
  putUso,
  subirPlanilla,
  tiposMovimientoController,
  updatePotrero,
  usosSueloController,
  getConfiguracionProcesos,
  putConfiguracionProcesos,
  getToros,
  postToro,
  patchToro,
  postSugerencia,
  postRecorridaPasto,
  postAnularPasto,
  getPastoPotrero,
  postLluvia,
  getClima,
  putCoordenadas,
  getLluviaDelDia,
  postAnularLluvia,
  postAnularGrupoLluvia,
  getHistorialOperacion,
  getHistorialCarga,
  postCorregirRegistro,
  postCorregirPesoMovimiento,
} from './pecuaria.controller.js';
import {
  confirmarImportacionSchema,
  crearCampoSchema,
  crearCategoriaSchema,
  crearRazaSchema,
  crearCausaSchema,
  crearPotreroSchema,
  crearTipoSchema,
  crearUsoSchema,
  editarCampoSchema,
  editarCategoriaSchema,
  editarCausaSchema,
  editarPotreroSchema,
  editarTipoSchema,
  editarUsoSchema,
  entradaSalidaSchema,
  eventoSchema,
  procesoSchema,
  etapaProcesoSchema,
  editarProcesoSchema,
  cerrarProcesoSchema,
  asociarSchema,
  entreCamposSchema,
  feedlotSchema,
  multipleSchema,
  loteSchema,
  partidaSchema,
  aparteSchema,
  movimientoSchema,
  coordenadasSchema,
  parametroSchema,
  parametrosSchema,
  stockSchema,
  sacarSchema,
  salidaRapidaSchema,
  usoSchema,
  configuracionProcesosSchema,
  toroSchema,
  editarToroSchema,
  sugerenciaSchema,
  recorridaPastoSchema,
  lluviaSchema,
  revertirSchema,
  motivoSchema,
  corregirSchema,
  corregirPesoSchema,
} from './pecuaria.schema.js';
import { authRequired } from '../auth/auth.middleware.js';
import { requirePermission } from '../auth/permisos.js';
import { requireValor, veValor } from '../auth/plata.js';
import { cargarProcesos, desteteDeProcesos, eventoDeReproduccion } from './procesos.permiso.js';
import { validateBody } from '../middlewares/validate.js';
import {
  alcance,
  alcanceAnularEvento,
  alcanceProceso,
  alcanceEntradaSalida,
  alcanceRegistroEvento,
  alcanceEvento,
  alcanceMultiple,
  alcanceImportacion,
  alcanceMovimiento,
  alcanceOperacion,
  alcanceEnLaManga,
  alcanceFeedlot,
  alcanceConsulta,
  alcanceDeshacerOperacion,
  soloTodasEntreCampos,
  alcanceSubirPlanilla,
  soloTodas,
  alcanceRecorridaPasto,
  alcanceLluvia,
  alcanceGrupoLluvia,
  puedeCampo,
} from './alcance.js';
import {
  conToken,
  getHistorial as getHistorialPrecios,
  getImportaciones as getImportacionesPrecios,
  getUltimos as getUltimosPrecios,
  patchPrecio,
  postActualizar as postActualizarPrecios,
  postActualizarProgramado,
  postAprobar as postAprobarPrecios,
  postPrecio,
} from './precios.controller.js';
import { cargarPrecioSchema, corregirPrecioSchema } from './precios.schema.js';

const router = Router();

// Permisos (paso 3 del rediseño, docs/superpowers/plans/2026-11-18-permisos.md):
//   VER: mirar · CREAR: registrar (mover, entradas, salidas, corrección, uso)
//   ANULAR: revertir · EDITAR: importar la planilla y la Configuración.
// Además, cada ruta que toca una estancia controla que sea del usuario
// (alcance.js); la Configuración (catálogos, parámetros) es común a todas.
const ver = requirePermission('pecuaria', 'VER');
const registrar = requirePermission('pecuaria', 'CREAR');
const revertir = requirePermission('pecuaria', 'ANULAR');
// Empezar procesos y cargar sus pasos (11/12): además de registrar, pecuaria-procesos:CREAR.
const procesar = [registrar, cargarProcesos];
const configurar = requirePermission('pecuaria', 'EDITAR');

// Quien configura pero no ve el valor en USD no toca el precio de una
// categoría (no lo ve: si lo mandara vacío, lo borraría).
function sinPrecioSiNoVe(req, res, next) {
  if (!veValor(req.user)) {
    delete req.body.precioUsd;
    delete req.body.precioPor;
  }
  next();
}

// Precios de INAC: GitHub Actions dispara la importación semanal con un token
// (sin sesión). Va antes de authRequired; sin el encabezado Authorization sigue
// a la ruta de abajo, la del botón (docs/PRECIOS_INAC.md).
router.post('/precios/actualizar', conToken, postActualizarProgramado);

router.use(authRequired);

router.get('/usos-suelo', ver, usosSueloController.list);
router.post('/usos-suelo', configurar, validateBody(crearUsoSchema), usosSueloController.create);
router.patch('/usos-suelo/:id', configurar, validateBody(editarUsoSchema), usosSueloController.update);

router.get('/categorias', ver, categoriasController.list);
router.get('/categorias/opciones', ver, getOpcionesCategoria);
router.post('/categorias', configurar, validateBody(crearCategoriaSchema), sinPrecioSiNoVe, categoriasController.create);
router.patch('/categorias/:id', configurar, validateBody(editarCategoriaSchema), sinPrecioSiNoVe, categoriasController.update);

// Las razas (05/12): salen de los datos; se agregan en Configuración.
router.get('/razas', ver, getRazas);
router.post('/razas', configurar, validateBody(crearRazaSchema), postRaza);

// Catálogo del "libro del rodeo".
router.get('/tipos-movimiento', ver, tiposMovimientoController.list);
router.post('/tipos-movimiento', configurar, validateBody(crearTipoSchema), tiposMovimientoController.create);
router.patch('/tipos-movimiento/:id', configurar, validateBody(editarTipoSchema), tiposMovimientoController.update);

router.get('/causas', ver, causasController.list);
router.post('/causas', configurar, validateBody(crearCausaSchema), causasController.create);
router.patch('/causas/:id', configurar, validateBody(editarCausaSchema), causasController.update);

router.get('/parametros', ver, getParametros);
router.put('/parametros', configurar, validateBody(parametrosSchema), putParametros);
router.put('/parametros/:clave', configurar, validateBody(parametroSchema), putParametro);

// Estancias: cada uno ve las suyas. Crear una nueva es de alcance general.
router.get('/campos', ver, camposController.list);
router.post('/campos', configurar, soloTodas, validateBody(crearCampoSchema), camposController.create);
router.patch('/campos/:id', configurar, alcance('campo'), validateBody(editarCampoSchema), camposController.update);

router.get('/campos/:campoId/potreros', ver, alcance('campo', 'campoId'), listPotreros);
router.get('/campos/:campoId/resumen', ver, alcance('campo', 'campoId'), getResumen);
// Todas sus estancias juntas (cada uno, las que tiene). Con ?grupo=feedlots,
// todos sus feedlots (no se mezclan con las estancias).
router.get('/resumen', ver, getResumenTodas);
// Datos al día (bloque 8 de la noche del 12/12): pasto, lluvia y recuentos de
// cada estancia, para el jefe pecuario (EDITAR: el capataz no lo ve).
router.get('/datos-al-dia', configurar, async (req, res) => {
  const campoId = req.query.campoId == null || req.query.campoId === '' ? null : parseId(req.query.campoId);
  if (req.query.campoId && !campoId) throw badRequest('La estancia no es válida');
  if (campoId && !puedeCampo(req.user, campoId)) throw notFound('No encontrado');
  res.json(await datosAlDia(req.user, { campoId }));
});
router.get('/campos/:campoId/evolucion', ver, alcance('campo', 'campoId'), getEvolucion);
router.get('/evolucion', ver, getEvolucionTodas);
router.get('/campos/:campoId/manga', ver, alcance('campo', 'campoId'), getManga);
router.get('/manga', ver, getMangas);
router.get('/potreros', ver, listPotrerosTodas);
router.get('/movimientos', ver, getMovimientosTodas);
// El análisis del feedlot, corral por corral (feedlot.service.js).
router.get('/campos/:campoId/feedlot', ver, alcance('campo', 'campoId'), getFeedlot);
router.get('/feedlots', ver, getFeedlots);
// Agregar un potrero o un corral es configurar la estancia (09/12, Diego): lo
// hace quien configura (jefe pecuario, encargado), no el capataz.
router.post('/campos/:campoId/potreros', configurar, alcance('campo', 'campoId'), validateBody(crearPotreroSchema), createPotrero);
router.get('/potreros/:id', ver, alcance('potrero'), getPotrero);
router.patch('/potreros/:id', configurar, alcance('potrero'), validateBody(editarPotreroSchema), updatePotrero);
router.get('/potreros/:id/historial', ver, alcance('potrero'), getHistorial);
// Descargar Excel de la ficha (01/12).
router.get('/potreros/:id/historial.xlsx', ver, alcance('potrero'), getHistorialExcel);
// Corrección del stock a mano: solo el superadmin, con motivo (Diego, 02/12; plan
// 2026-12-02-partidas-fase1). Lo de todos los días va por Recuento.
const soloSuperadmin = (req, res, next) => {
  if (!req.user.esSuperadmin) throw forbidden('Corregir el stock a mano lo hace solo el superadministrador: para un conteo, usá Eventos → Recuento');
  next();
};
router.put('/potreros/:id/stock', registrar, alcance('potrero'), soloSuperadmin, validateBody(stockSchema), putStock);
// Cambiar el uso de suelo es configurar el potrero (noche del 12/12): EDITAR.
router.put('/potreros/:id/uso', configurar, alcance('potrero'), validateBody(usoSchema), putUso);
// Pasto (docs/superpowers/plans/2026-11-26-pasto.md): una recorrida sin mover
// ganado; el que se anota al mover va con el movimiento. Anular pide revertir.
router.get('/potreros/:id/pasto', ver, alcance('potrero'), getPastoPotrero);
router.post('/pasto', registrar, validateBody(recorridaPastoSchema), alcanceRecorridaPasto, postRecorridaPasto);
router.post('/pasto/:id/anular', revertir, alcance('lecturaPasto'), validateBody(motivoSchema), postAnularPasto);
// Lluvia (docs/superpowers/specs/2026-11-30-lluvia-design.md): una lluvia para
// la estancia (con los potreros corregidos); anular una lectura o la carga.
router.get('/campos/:campoId/lluvia', ver, alcance('campo', 'campoId'), getLluviaDelDia);
// Clima (MET Norway, 11/12/2026): coordenadas de cada estancia y el umbral (Configuración).
router.get('/clima', configurar, getClima);
router.put('/campos/:campoId/coordenadas', configurar, alcance('campo', 'campoId'), validateBody(coordenadasSchema), putCoordenadas);
router.post('/lluvia', registrar, validateBody(lluviaSchema), alcanceLluvia, postLluvia);
router.post('/lluvia/:id/anular', revertir, alcance('lecturaLluvia'), validateBody(motivoSchema), postAnularLluvia);
router.post('/lluvia/grupo/:grupoId/anular', revertir, alcanceGrupoLluvia, validateBody(motivoSchema), postAnularGrupoLluvia);

router.get('/lotes/:id', ver, alcance('lote'), getLote);
router.patch('/lotes/:id', registrar, alcance('lote'), validateBody(loteSchema), patchLote);
// Completar lo que es "no sé" de una partida del lote (fase 2, la carga firme).
router.patch('/lotes/:id/partidas/:partidaId', configurar, alcance('lote'), validateBody(partidaSchema), patchPartida);
// El aparte suelto de un lote: punta / medio / cola (fase 2).
router.post('/lotes/:id/apartes', registrar, alcance('lote'), validateBody(aparteSchema), postAparte);
router.post('/apartes/:id/anular', revertir, alcance('aparte'), validateBody(motivoSchema), postAnularAparte);
router.get('/campos/:campoId/movimientos', ver, alcance('campo', 'campoId'), getMovimientos);
// La vista previa no guarda nada, pero solo tiene sentido para quien registra.
router.post('/movimientos/vista-previa', registrar, validateBody(movimientoSchema), desteteDeProcesos, alcanceMovimiento, postVistaPreviaMovimiento);
router.post('/movimientos', registrar, envio('movimientos'), validateBody(movimientoSchema), desteteDeProcesos, alcanceMovimiento, postMovimiento);
// Operaciones (diseño 2026-11-30-operaciones §6.10).
router.get('/operaciones', ver, getOperaciones);
router.get('/operaciones/:id', ver, alcanceOperacion, getOperacion);
router.post('/operaciones/:id/sacar', registrar, alcanceOperacion, validateBody(sacarSchema), alcanceEnLaManga, postSacarDeLaManga);
router.post('/operaciones/:id/salidas-rapidas', registrar, alcanceOperacion, validateBody(salidaRapidaSchema), alcanceEnLaManga, postSalidaRapida);
router.post('/operaciones/:id/revertir', revertir, alcanceOperacion, alcanceDeshacerOperacion, validateBody(revertirSchema), postRevertirOperacion);
router.post('/operaciones/:id/anular-ultimo', revertir, alcanceOperacion, alcanceDeshacerOperacion, validateBody(revertirSchema), postAnularUltimoPaso);
router.post('/movimientos/:id/revertir', revertir, alcance('movimiento'), validateBody(revertirSchema), postRevertirMovimiento);
// Paso 5 del rediseño: mover entre campos (el destino puede ser una estancia
// que el usuario no tiene) y movimiento múltiple. Los dos quedan como un
// evento con sus pasos, que se revierte entero.
// Entre estancias: solo quien ve todas (Diego, 01/12).
router.get('/movimientos/entre-campos/destinos', registrar, soloTodasEntreCampos, getDestinosEntreCampos);
router.post('/movimientos/entre-campos/vista-previa', registrar, soloTodasEntreCampos, validateBody(entreCamposSchema), postVistaPreviaEntreCampos);
router.post('/movimientos/entre-campos', registrar, soloTodasEntreCampos, validateBody(entreCamposSchema), postEntreCampos);
// Al feedlot y Sacar a campo (diseño 2026-12-07-feedlot-y-campo): entre una
// estancia y su feedlot, para quien tiene las dos (no pide "todas").
router.get('/movimientos/feedlot/destinos', registrar, alcanceConsulta('lote', 'lote'), getDestinosFeedlot);
router.post('/movimientos/feedlot/vista-previa', registrar, validateBody(feedlotSchema), alcanceFeedlot, postVistaPreviaFeedlot);
router.post('/movimientos/feedlot', registrar, envio('feedlot'), validateBody(feedlotSchema), alcanceFeedlot, postFeedlot);
router.post('/movimientos/multiple/vista-previa', registrar, validateBody(multipleSchema), desteteDeProcesos, alcanceMultiple, postVistaPreviaMultiple);
router.post('/movimientos/multiple', registrar, validateBody(multipleSchema), desteteDeProcesos, alcanceMultiple, postMultiple);
router.post('/eventos/:id/revertir', revertir, alcanceEvento, validateBody(revertirSchema), postRevertirEvento);
// Entradas (nacimiento, compra...) y salidas (muerte, venta...). Quedan en la
// misma lista que los movimientos y se revierten igual.
router.post('/entradas-salidas/vista-previa', registrar, validateBody(entradaSalidaSchema), alcanceEntradaSalida, postVistaPreviaEntradaSalida);
router.post('/entradas-salidas', registrar, envio('entradas-salidas'), validateBody(entradaSalidaSchema), alcanceEntradaSalida, postEntradaSalida);
// Eventos (pesada, recuento, vacuna...): no cambian dónde están ni cuántos son
// (salvo la pesada, el peso, y el recuento con diferencia). Se listan con los
// movimientos (?ver=eventos o ?ver=todo). Anular pide el permiso de revertir.
router.post('/eventos-registro/vista-previa', registrar, validateBody(eventoSchema), eventoDeReproduccion, alcanceRegistroEvento, postVistaPreviaEvento);
router.post('/eventos-registro', registrar, envio('eventos-registro'), validateBody(eventoSchema), eventoDeReproduccion, alcanceRegistroEvento, postEvento);
router.post('/eventos-registro/grupo/:grupoId/anular', revertir, alcanceAnularEvento, validateBody(revertirSchema), postAnularGrupoEventos);
router.post('/eventos-registro/:id/anular', revertir, alcanceAnularEvento, validateBody(revertirSchema), postAnularEvento);
// El detalle de una fila de Historial y corregir sin revertir (fase 4 del
// diseño, 02/12/2026). Corregir pide el permiso de revertir (Diego, 02/12).
router.get('/historial/operaciones/:id', ver, alcanceOperacion, getHistorialOperacion);
router.get('/historial/cargas/:grupoId', ver, alcanceAnularEvento, getHistorialCarga);
router.post('/eventos-registro/:id/corregir', revertir, alcanceAnularEvento, validateBody(corregirSchema), postCorregirRegistro);
router.post('/movimientos/:id/corregir-peso', revertir, alcance('movimiento'), validateBody(corregirPesoSchema), postCorregirPesoMovimiento);

// Procesos (ciclo reproductivo): un servicio con sus etapas. Las cargas se
// anulan como los eventos (/eventos-registro/grupo/:grupoId/anular).
router.get('/procesos', ver, getProcesosTodas);
// Plazos, avisos y nombres de los estados (docs/PECUARIA.md §9). Antes de /procesos/:id.
router.get('/procesos/configuracion', ver, getConfiguracionProcesos);
router.put('/procesos/configuracion', configurar, validateBody(configuracionProcesosSchema), putConfiguracionProcesos);
// Los toros, uno por uno, de cada estancia. ?todos=1 trae también los dados de baja.
router.get('/campos/:campoId/toros', ver, alcance('campo', 'campoId'), getToros);
router.post('/campos/:campoId/toros', configurar, alcance('campo', 'campoId'), validateBody(toroSchema), postToro);
router.patch('/toros/:id', configurar, alcance('toro'), validateBody(editarToroSchema), patchToro);
router.get('/campos/:campoId/procesos', ver, alcance('campo', 'campoId'), getProcesos);
router.get('/procesos/:id', ver, alcance('proceso'), getProceso);
router.post('/procesos/vista-previa', ...procesar, validateBody(procesoSchema), alcanceProceso, postVistaPreviaProceso);
router.post('/procesos', ...procesar, validateBody(procesoSchema), alcanceProceso, postProceso);
router.patch('/procesos/:id', ...procesar, alcance('proceso'), validateBody(editarProcesoSchema), patchProceso);
router.post('/procesos/:id/etapas/:etapa/vista-previa', ...procesar, alcance('proceso'), validateBody(etapaProcesoSchema), postVistaPreviaEtapa);
router.post('/procesos/:id/etapas/:etapa', ...procesar, envio('procesos-etapas'), alcance('proceso'), validateBody(etapaProcesoSchema), postEtapa);
// Lo que quedó para decidir después con las vacías (venta, invernada, reentore).
router.post('/procesos/:id/decision/vista-previa', ...procesar, alcance('proceso'), validateBody(etapaProcesoSchema), postVistaPreviaDecision);
router.post('/procesos/:id/decision', ...procesar, alcance('proceso'), validateBody(etapaProcesoSchema), postDecision);
router.post('/procesos/:id/cargas/:grupoId/anular', revertir, alcance('proceso'), validateBody(motivoSchema), postAnularCarga);
router.post('/procesos/:id/cerrar', ...procesar, alcance('proceso'), validateBody(cerrarProcesoSchema), postCerrarProceso);
router.post('/procesos/:id/anular', revertir, alcance('proceso'), validateBody(motivoSchema), postAnularProceso);
router.post('/procesos/:id/sugerencias', ...procesar, alcance('proceso'), validateBody(sugerenciaSchema), postSugerencia);
// Eventos de reproducción sueltos de los lotes del proceso, para sumarlos.
router.get('/procesos/:id/sueltos', ver, alcance('proceso'), getSueltos);
router.post('/procesos/:id/asociar', ...procesar, alcance('proceso'), validateBody(asociarSchema), postAsociar);

// La planilla llega como el archivo tal cual en el cuerpo (sin JSON), con el
// nombre en ?archivo=. Opcionales: ?hoja= y ?campo= (por defecto EG).
router.post(
  '/importaciones/planilla',
  configurar,
  alcanceSubirPlanilla,
  express.raw({ type: () => true, limit: '5mb' }),
  subirPlanilla,
);
router.get('/importaciones/:id', configurar, alcanceImportacion, getImportacion);
router.post('/importaciones/:id/confirmar', configurar, alcanceImportacion, validateBody(confirmarImportacionSchema), confirmarImportacion);
router.post('/importaciones/:id/descartar', configurar, alcanceImportacion, descartarImportacion);

// Precios de mercado (INAC y cargados a mano). Comunes a todas las estancias.
// Son solo plata: piden además ver el valor en USD (auth/plata.js, 11/12).
router.get('/precios', ver, requireValor, getHistorialPrecios);
router.get('/precios/ultimos', ver, requireValor, getUltimosPrecios);
router.get('/precios/importaciones', ver, requireValor, getImportacionesPrecios);
router.post('/precios/actualizar', registrar, requireValor, postActualizarPrecios);
router.post('/precios/importaciones/:id/aprobar', registrar, requireValor, postAprobarPrecios);
router.post('/precios', registrar, requireValor, validateBody(cargarPrecioSchema), postPrecio);
router.patch('/precios/:id', registrar, requireValor, validateBody(corregirPrecioSchema), patchPrecio);

export default router;
