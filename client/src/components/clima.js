// La pregunta del clima de la página Tareas (vistas por rol, 06/12).
//
// SIMULADA: todavía no hay ninguna fuente del clima conectada. Por ahora se
// pregunta una vez por día y por estancia, sin pronóstico ni milímetros
// (Diego, 30/11: si ven un estimado, lo copian). La respuesta queda en este
// navegador, no en la base. Cuando haya una fuente, `debePreguntar` decide.
export const SIMULADO = true;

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

// Hoy, con datos simulados, siempre se pregunta.
export const debePreguntar = () => true;
