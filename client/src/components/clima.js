// La pregunta del clima de la página Tareas (vistas por rol, 06/12).
//
// Una vez por día y por estancia, sin pronóstico ni milímetros (Diego, 30/11:
// si ven un estimado, lo copian). La respuesta queda en este navegador, no en
// la base. Desde el 11/12 la decide el servidor con la lluvia prevista de MET
// Norway (GET /api/tareas trae `clima`: [{ campoId, preguntar, conPronostico }]):
// si lo previsto para ayer llegó al umbral, se pregunta. Sin ese dato (sin
// coordenadas, con el clima apagado o si la consulta falló), todos los días.
export const claveClima = (campoId, hoy) => `clima:${campoId}:${hoy}`;

// Las estancias por las que se pregunta: las de la vista (no los feedlots).
export const estanciasParaClima = (campos) => (campos ?? []).filter((c) => c.tipo !== 'CONFINAMIENTO');

export function leerRespuesta(campoId, hoy) {
  try {
    const v = localStorage.getItem(claveClima(campoId, hoy));
    return v === 'si' || v === 'no' ? v : null;
  } catch {
    return null;
  }
}

export function guardarRespuesta(campoId, hoy, valor) {
  try {
    if (valor) localStorage.setItem(claveClima(campoId, hoy), valor);
    else localStorage.removeItem(claveClima(campoId, hoy));
  } catch {
    /* sin localStorage (modo privado): la pregunta vuelve a aparecer */
  }
}

// Si hoy se pregunta por esa estancia. Sin lo que dice el servidor, sí.
export function debePreguntar(clima, campoId) {
  const c = (clima ?? []).find((x) => x.campoId === campoId);
  return c ? c.preguntar !== false : true;
}

// Si alguna estancia tuvo un dato del clima que decidió (si no, la pregunta es "de prueba").
export const hayPronostico = (clima) => (clima ?? []).some((c) => c.conPronostico);
