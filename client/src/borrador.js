// Lo que se está cargando, guardado en el celular (11/12,
// docs/superpowers/prompts/2026-12-11-cambios-sabado.md §7). Cada carga del
// "+" (mover, entradas, salidas, eventos, pasto y lluvia) guarda un borrador
// mientras se completa. Si se cierra la app o se sale de la pantalla, al
// volver se pregunta "Tenés una carga sin terminar, ¿seguís?".
//
// Un solo borrador por persona (el último que se tocó), en localStorage:
//   { ruta, tipo, titulo, estado, guardado, token }
//   ruta: la pantalla (con su ?...) a la que se vuelve con "Seguir".
//   token: la pantalla abierta que lo está llenando. Mientras esté abierta, no
//   se pregunta (el cartel es para cuando se volvió a otra parte).
// No se manda nada al servidor: se manda recién al confirmar, como siempre.

export const EVENTO_BORRADOR = 'sapsa:borrador';
const clave = (usuarioId) => `sapsa.borrador.${usuarioId}`;

// La pantalla que tiene el borrador abierto ahora (su token), o null.
let abierto = null;

function avisar() {
  try {
    window.dispatchEvent(new Event(EVENTO_BORRADOR));
  } catch {
    // Sin window (no pasa en el navegador).
  }
}

export function leerBorrador(usuarioId) {
  if (usuarioId == null) return null;
  try {
    const b = JSON.parse(localStorage.getItem(clave(usuarioId)) ?? 'null');
    return b && typeof b.ruta === 'string' && b.estado ? b : null;
  } catch {
    return null;
  }
}

export function guardarBorrador(usuarioId, borrador) {
  if (usuarioId == null) return;
  try {
    localStorage.setItem(clave(usuarioId), JSON.stringify({ ...borrador, guardado: borrador.guardado ?? Date.now() }));
  } catch {
    // Sin lugar o en modo privado: la carga sigue, sin borrador.
  }
  avisar();
}

// Borra el borrador. Con `token`, solo si es de esa pantalla (confirmar una
// carga nueva no borra el borrador de otra que quedó sin terminar).
export function borrarBorrador(usuarioId, token) {
  if (usuarioId == null) return;
  const b = leerBorrador(usuarioId);
  if (!b || (token && b.token !== token)) return;
  try {
    localStorage.removeItem(clave(usuarioId));
  } catch {
    // Nada.
  }
  avisar();
}

export function abrirBorrador(token) {
  abierto = token;
  avisar();
}
export function cerrarBorrador(token) {
  if (abierto !== token) return;
  abierto = null;
  avisar();
}
export const borradorAbierto = () => abierto;

// ¿Se pregunta? Hay un borrador y no lo tiene abierto la pantalla de ahora.
export const hayQuePreguntar = (borrador) => Boolean(borrador && borrador.token !== abierto);

// "hace 5 min", "hace 2 h", "el 09/12" (para el cartel).
export function hace(guardado, ahora = Date.now()) {
  const min = Math.max(0, Math.round((ahora - guardado) / 60000));
  if (min < 1) return 'recién';
  if (min < 60) return `hace ${min} min`;
  const horas = Math.round(min / 60);
  if (horas < 24) return `hace ${horas} h`;
  const d = new Date(guardado);
  return `el ${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
}
