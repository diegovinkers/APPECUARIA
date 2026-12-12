import api from './axios';

// Sin conexión (plan 2026-12-02-partidas-fase1): cada envío lleva su código.
// Si el mismo envío llega dos veces al servidor, se carga una sola vez. Si se
// cortó la señal antes de la respuesta, volver a mandar lo mismo lleva el
// mismo código (no se carga dos veces); con respuesta, el próximo es otro.
export const nuevoUid = () =>
  globalThis.crypto?.randomUUID?.() ??
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    return (c === 'x' ? r : (r % 4) + 8).toString(16);
  });
const sinRespuesta = new Map(); // ruta + lo enviado → código
export async function enviarConUid(ruta, datos) {
  const clave = `${ruta}|${JSON.stringify(datos)}`;
  const uid = sinRespuesta.get(clave) ?? nuevoUid();
  sinRespuesta.set(clave, uid);
  try {
    const respuesta = await api.post(ruta, { uid, ...datos });
    sinRespuesta.delete(clave);
    return respuesta;
  } catch (e) {
    if (e.response) sinRespuesta.delete(clave);
    throw e;
  }
}

export const getCampos = () => api.get('/pecuaria/campos');
// Editar un campo (07/12: la estancia de un feedlot, { estanciaId }).
export const editarCampo = (id, datos) => api.patch(`/pecuaria/campos/${id}`, datos);
// Clima (MET Norway, 11/12/2026): coordenadas de cada estancia y el umbral.
export const getClima = () => api.get('/pecuaria/clima');
export const guardarCoordenadas = (campoId, latitud, longitud) => api.put(`/pecuaria/campos/${campoId}/coordenadas`, { latitud, longitud });
// conManga (operaciones, fase 3): la Manga primera de su estancia, si tiene animales.
export const getPotreros = (campoId, { conManga = false } = {}) => api.get(`/pecuaria/campos/${campoId}/potreros`, conManga ? { params: { conManga: 1 } } : undefined);
// "Todas las estancias" (grupo 'estancias') o "Todos los feedlots" ('feedlots'):
// los potreros y los movimientos de todos los del usuario en ese grupo.
export const getPotrerosTodas = (grupo = 'estancias', { conManga = false } = {}) => api.get('/pecuaria/potreros', { params: { grupo, ...(conManga && { conManga: 1 }) } });
export const getMovimientosTodas = (filtros = {}, grupo = 'estancias') => api.get('/pecuaria/movimientos', { params: { ...filtros, grupo } });

// La planilla va tal cual en el cuerpo; el nombre y la hoja, en la URL.
export const subirPlanilla = (archivo, { hoja } = {}) =>
  api.post('/pecuaria/importaciones/planilla', archivo, {
    params: { archivo: archivo.name, ...(hoja && { hoja }) },
    headers: { 'Content-Type': archivo.type || 'application/octet-stream' },
  });

export const confirmarImportacion = (id, datos) => api.post(`/pecuaria/importaciones/${id}/confirmar`, datos);
export const descartarImportacion = (id) => api.post(`/pecuaria/importaciones/${id}/descartar`);

export const getCategorias = () => api.get('/pecuaria/categorias');
export const getUsosSuelo = () => api.get('/pecuaria/usos-suelo');

export const getPotrero = (id) => api.get(`/pecuaria/potreros/${id}`);
export const getHistorial = (id) => api.get(`/pecuaria/potreros/${id}/historial`);
export const guardarStock = (id, datos) => api.put(`/pecuaria/potreros/${id}/stock`, datos);
export const cambiarUso = (id, datos) => api.put(`/pecuaria/potreros/${id}/uso`, datos);
export const editarPotrero = (id, datos) => api.patch(`/pecuaria/potreros/${id}`, datos);
export const crearPotrero = (campoId, datos) => api.post(`/pecuaria/campos/${campoId}/potreros`, datos);

// raza (04/12): 'WAGYU' o 'GENERAL' cuenta solo esa raza; sin raza, todo.
const conRaza = (raza) => (raza ? { raza } : {});
export const getResumen = (campoId, { raza } = {}) => api.get(`/pecuaria/campos/${campoId}/resumen`, { params: conRaza(raza) });
// Todas las estancias del usuario, sumadas (con una fila por estancia). Con
// grupo 'feedlots', los feedlots.
export const getResumenTodas = (grupo = 'estancias', { raza } = {}) => api.get('/pecuaria/resumen', { params: { grupo, ...conRaza(raza) } });
// Datos al día (bloque 8, 12/12): pasto, lluvia y recuentos por estancia (el jefe pecuario).
export const getDatosAlDia = (campoId = null) => api.get('/pecuaria/datos-al-dia', { params: campoId ? { campoId } : {} });
// La evolución de cabezas y valor en el tiempo (05/12): de una estancia o de
// todas las del usuario.
export const getEvolucion = (campoId, { raza } = {}) => api.get(`/pecuaria/campos/${campoId}/evolucion`, { params: conRaza(raza) });
export const getEvolucionTodas = (grupo = 'estancias', { raza } = {}) => api.get('/pecuaria/evolucion', { params: { grupo, ...conRaza(raza) } });
// El análisis del feedlot, corral por corral: uno, o todos los del usuario.
export const getFeedlot = (campoId, { raza } = {}) => api.get(`/pecuaria/campos/${campoId}/feedlot`, { params: conRaza(raza) });
export const getFeedlots = ({ raza } = {}) => api.get('/pecuaria/feedlots', { params: conRaza(raza) });

export const getParametros = () => api.get('/pecuaria/parametros');
export const setParametro = (clave, valor) => api.put(`/pecuaria/parametros/${clave}`, { valor });
// Varios juntos ({ CLAVE: valor }): se controlan juntos (las etapas del feedlot).
export const setParametros = (valores) => api.put('/pecuaria/parametros', { valores });
export const crearUso = (datos) => api.post('/pecuaria/usos-suelo', datos);
export const editarUso = (id, datos) => api.patch(`/pecuaria/usos-suelo/${id}`, datos);
export const crearCategoria = (datos) => api.post('/pecuaria/categorias', datos);

export const renombrarLote = (id, nombre) => api.patch(`/pecuaria/lotes/${id}`, { nombre });
// El nombre y, en el feedlot, la entrada al corral (fechaEntrada, pesoEntradaKg).
export const editarLote = (id, datos) => api.patch(`/pecuaria/lotes/${id}`, datos);
export const vistaPreviaMovimiento = (datos) => api.post('/pecuaria/movimientos/vista-previa', datos);
export const registrarMovimiento = (datos) => enviarConUid('/pecuaria/movimientos', datos);
export const getMovimientos = (campoId, filtros = {}) => api.get(`/pecuaria/campos/${campoId}/movimientos`, { params: filtros });
// Revertir y anular piden el motivo (fase 4 del diseño, 02/12/2026).
export const revertirMovimiento = (id, motivo) => api.post(`/pecuaria/movimientos/${id}/revertir`, { motivo });
export const getLote = (id) => api.get(`/pecuaria/lotes/${id}`);
export const editarCategoria = (id, datos) => api.patch(`/pecuaria/categorias/${id}`, datos);

// Catálogo del "libro del rodeo": tipos de movimiento y causas.
export const getTiposMovimiento = () => api.get('/pecuaria/tipos-movimiento');
export const crearTipoMovimiento = (datos) => api.post('/pecuaria/tipos-movimiento', datos);
export const editarTipoMovimiento = (id, datos) => api.patch(`/pecuaria/tipos-movimiento/${id}`, datos);
export const getCausas = () => api.get('/pecuaria/causas');
export const crearCausa = (datos) => api.post('/pecuaria/causas', datos);
export const editarCausa = (id, datos) => api.patch(`/pecuaria/causas/${id}`, datos);

// Entradas (nacimiento, compra...) y salidas (muerte, venta...).
export const vistaPreviaEntradaSalida = (datos) => api.post('/pecuaria/entradas-salidas/vista-previa', datos);
export const registrarEntradaSalida = (datos) => enviarConUid('/pecuaria/entradas-salidas', datos);

// Paso 5 del rediseño: mover entre campos y movimiento múltiple. Los dos se
// guardan como un evento con sus pasos, que se revierte entero.
export const getDestinosEntreCampos = (origen) => api.get('/pecuaria/movimientos/entre-campos/destinos', { params: { origen } });
export const vistaPreviaEntreCampos = (datos) => api.post('/pecuaria/movimientos/entre-campos/vista-previa', datos);
export const registrarEntreCampos = (datos) => api.post('/pecuaria/movimientos/entre-campos', datos);
export const vistaPreviaMultiple = (datos) => api.post('/pecuaria/movimientos/multiple/vista-previa', datos);
export const registrarMultiple = (datos) => api.post('/pecuaria/movimientos/multiple', datos);
export const revertirEvento = (id, motivo) => api.post(`/pecuaria/eventos/${id}/revertir`, { motivo });

// Al feedlot y Sacar a campo (diseño 2026-12-07-feedlot-y-campo): entre una
// estancia y su feedlot. La dirección sale de dónde está el lote.
export const getDestinosFeedlot = (lote) => api.get('/pecuaria/movimientos/feedlot/destinos', { params: { lote } });
export const vistaPreviaFeedlot = (datos) => api.post('/pecuaria/movimientos/feedlot/vista-previa', datos);
export const registrarFeedlot = (datos) => enviarConUid('/pecuaria/movimientos/feedlot', datos);

// Operaciones y la Manga (docs/superpowers/specs/2026-11-30-operaciones-design.md).
// Lo que hay en la Manga de una estancia (por operación), o en las de todas.
export const getManga = (campoId) => api.get(`/pecuaria/campos/${campoId}/manga`);
export const getMangas = (grupo = 'estancias') => api.get('/pecuaria/manga', { params: { grupo } });
export const getOperaciones = (filtros = {}, grupo = 'estancias') => api.get('/pecuaria/operaciones', { params: { ...filtros, grupo } });
export const getOperacion = (id) => api.get(`/pecuaria/operaciones/${id}`);
// Lo que queda en la Manga: { loteId, como: 'VOLVER' | 'NO_ESTA' | 'MURIO', cabezas, causaId?, motivo? }.
export const salidaRapida = (id, datos) => api.post(`/pecuaria/operaciones/${id}/salidas-rapidas`, datos);
export const revertirOperacion = (id, motivo) => api.post(`/pecuaria/operaciones/${id}/revertir`, { motivo });
// paso: el último que se ve; si ya no lo es (doble toque), el servidor no anula otro.
export const anularUltimoPaso = (id, paso, motivo) => api.post(`/pecuaria/operaciones/${id}/anular-ultimo`, { motivo, ...(paso != null && { paso }) });

// Eventos (pesada, recuento, vacuna...): no mueven animales. Se anotan lote por
// lote (con atajos: la estancia, un potrero, una categoría). En la lista de
// movimientos van con ?ver=eventos o ?ver=todo.
export const vistaPreviaEventoRegistro = (datos) => api.post('/pecuaria/eventos-registro/vista-previa', datos);
export const registrarEventoRegistro = (datos) => enviarConUid('/pecuaria/eventos-registro', datos);
export const anularEventoRegistro = (id, motivo) => api.post(`/pecuaria/eventos-registro/${id}/anular`, { motivo });
export const anularGrupoEventos = (grupoId, motivo) => api.post(`/pecuaria/eventos-registro/grupo/${grupoId}/anular`, { motivo });
// El detalle de una fila de Historial y corregir sin revertir (fase 4 del diseño).
export const getHistorialOperacion = (id) => api.get(`/pecuaria/historial/operaciones/${id}`);
export const getHistorialCarga = (grupoId) => api.get(`/pecuaria/historial/cargas/${grupoId}`);
export const corregirRegistro = (id, body) => api.post(`/pecuaria/eventos-registro/${id}/corregir`, body);
export const corregirPesoMovimiento = (id, body) => api.post(`/pecuaria/movimientos/${id}/corregir-peso`, body);

// Procesos (ciclo reproductivo): docs/superpowers/specs/2026-11-20-procesos-design.md.
export const getProcesos = (campoId, filtros = {}) => api.get(`/pecuaria/campos/${campoId}/procesos`, { params: filtros });
export const getProcesosTodas = (filtros = {}, grupo = 'estancias') => api.get('/pecuaria/procesos', { params: { ...filtros, grupo } });
export const getProceso = (id) => api.get(`/pecuaria/procesos/${id}`);
export const vistaPreviaProceso = (datos) => api.post('/pecuaria/procesos/vista-previa', datos);
export const crearProceso = (datos) => api.post('/pecuaria/procesos', datos);
export const editarProceso = (id, datos) => api.patch(`/pecuaria/procesos/${id}`, datos);
export const vistaPreviaEtapa = (id, etapa, datos) => api.post(`/pecuaria/procesos/${id}/etapas/${etapa}/vista-previa`, datos);
export const registrarEtapa = (id, etapa, datos) => enviarConUid(`/pecuaria/procesos/${id}/etapas/${etapa}`, datos);
// Toda anulación pide el motivo (11/12/2026).
export const anularCargaProceso = (id, grupoId, motivo) => api.post(`/pecuaria/procesos/${id}/cargas/${grupoId}/anular`, { motivo });
// Plazos, avisos y nombres de los estados de los procesos (docs/PECUARIA.md §9).
// Descartar una sugerencia del cronograma (o volver a activarla). Devuelve la ficha.
export const descartarSugerencia = (id, clave, descartada) => api.post(`/pecuaria/procesos/${id}/sugerencias`, { clave, descartada });
export const getConfiguracionProcesos = () => api.get('/pecuaria/procesos/configuracion');
export const guardarConfiguracionProcesos = (datos) => api.put('/pecuaria/procesos/configuracion', datos);
// Los toros, uno por uno.
export const getToros = (campoId, { todos = false } = {}) => api.get(`/pecuaria/campos/${campoId}/toros`, { params: todos ? { todos: 1 } : {} });
export const crearToro = (campoId, datos) => api.post(`/pecuaria/campos/${campoId}/toros`, datos);
export const editarToro = (id, datos) => api.patch(`/pecuaria/toros/${id}`, datos);
export const cerrarProceso = (id, datos = {}) => api.post(`/pecuaria/procesos/${id}/cerrar`, datos);
export const anularProceso = (id, motivo) => api.post(`/pecuaria/procesos/${id}/anular`, { motivo });
export const getSueltos = (id) => api.get(`/pecuaria/procesos/${id}/sueltos`);
export const asociarSueltos = (id, registroIds) => api.post(`/pecuaria/procesos/${id}/asociar`, { registroIds });

// Pasto de los potreros (docs/superpowers/plans/2026-11-26-pasto.md): una
// recorrida ({ fecha?, lecturas: [{ potreroId, altura }], nota? }) y anular
// una lectura. El que se anota al mover va con el movimiento (pastoOrigen, pastoDestino).
export const registrarRecorridaPasto = (datos) => api.post('/pecuaria/pasto', datos);
export const anularPasto = (id, motivo) => api.post(`/pecuaria/pasto/${id}/anular`, { motivo });
// Lluvia de los potreros (docs/superpowers/specs/2026-11-30-lluvia-design.md):
// una lluvia para la estancia ({ campoId, fecha, mmParaTodos?, lecturas: [{ potreroId, mm }], nota? }),
// lo anotado un día (para avisar "ya tiene"), y anular una lectura o la carga entera.
export const registrarLluvia = (datos) => api.post('/pecuaria/lluvia', datos);
export const getLluviaDelDia = (campoId, fecha) => api.get(`/pecuaria/campos/${campoId}/lluvia`, { params: { fecha } });
export const anularLluvia = (id, motivo) => api.post(`/pecuaria/lluvia/${id}/anular`, { motivo });
export const anularCargaLluvia = (grupoId, motivo) => api.post(`/pecuaria/lluvia/grupo/${grupoId}/anular`, { motivo });

// Partidas, fase 2: completar una partida (carga firme), apartes y opciones de las categorías.
export const completarPartida = (loteId, partidaId, datos) => api.patch(`/pecuaria/lotes/${loteId}/partidas/${partidaId}`, datos);
export const anotarAparte = (loteId, datos) => api.post(`/pecuaria/lotes/${loteId}/apartes`, datos);
export const anularAparte = (id, motivo) => api.post(`/pecuaria/apartes/${id}/anular`, { motivo });
export const getOpcionesCategoria = () => api.get('/pecuaria/categorias/opciones');
// Las razas (05/12): salen de los datos; se agregan en Configuración.
export const getRazas = () => api.get('/pecuaria/razas');
export const crearRaza = (nombre) => api.post('/pecuaria/razas', { nombre });
