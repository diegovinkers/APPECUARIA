import api from './axios';

// El asistente (docs/superpowers/specs/2026-11-27-asistente-design.md).

export const estadoAsistente = () => api.get('/asistente/estado').then((r) => r.data);

/**
 * Manda una pregunta y va pasando la respuesta a `alEvento` a medida que llega:
 *   { tipo: 'conversacion', id } · { tipo: 'buscando', texto } · { tipo: 'texto', texto }
 *   { tipo: 'fin' } · { tipo: 'error', mensaje }
 * La respuesta viene de a renglones (NDJSON), por eso no va con axios.
 * Si la API contesta con un error común (sesión vencida, sin clave…), lanza
 * un Error con el mensaje de la API y su `status`.
 */
export async function preguntarAlAsistente({ conversacionId, pregunta, alEvento, signal }) {
  const res = await fetch('/api/asistente', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...(conversacionId && { conversacionId }), pregunta }),
    signal,
  });
  if (!res.ok) {
    let datos = null;
    try {
      datos = await res.json();
    } catch {
      // Sin JSON.
    }
    const error = new Error(datos?.errors?.[0] ?? 'No se pudo hablar con el asistente. Probá de nuevo.');
    error.status = res.status;
    error.code = datos?.code;
    throw error;
  }
  const lector = res.body.getReader();
  const decodificador = new TextDecoder();
  let resto = '';
  for (;;) {
    const { value, done } = await lector.read();
    resto += decodificador.decode(value ?? new Uint8Array(), { stream: !done });
    const renglones = resto.split('\n');
    resto = renglones.pop();
    for (const renglon of renglones) if (renglon.trim()) alEvento(JSON.parse(renglon));
    if (done) break;
  }
  if (resto.trim()) alEvento(JSON.parse(resto));
}

// Las conversaciones de la persona (30/11, como Claude). Nadie ve las de otro.
// La lista: [{ id, titulo, creadaEn, actualizadaEn, preguntas }], la más nueva primero.
export const listarConversaciones = () => api.get('/asistente/conversaciones').then((r) => r.data.conversaciones);
// Una conversación: { id, titulo, consultas, sePuedeSeguir, motivo } (motivo: null, 'VIEJA' o 'LARGA').
export const verConversacion = (id) => api.get(`/asistente/conversaciones/${id}`).then((r) => r.data);
export const renombrarConversacion = (id, titulo) => api.patch(`/asistente/conversaciones/${id}`, { titulo }).then((r) => r.data);
export const borrarConversacion = (id) => api.delete(`/asistente/conversaciones/${id}`);

// La voz (30/11): el audio (mp3) de un texto, con la voz uruguaya de Azure.
// Falla (503) si no hay clave o Azure no anda: entonces se usa la voz del celular.
export const vozDeAzure = (texto) => api.post('/asistente/voz', { texto }, { responseType: 'blob' }).then((r) => r.data);

// Fase 2: la persona confirma o cancela una propuesta del asistente.
// Devuelven la propuesta con su estado nuevo; un 409 trae el motivo en el mensaje.
export const confirmarPropuesta = (id) => api.post(`/asistente/propuestas/${id}/confirmar`).then((r) => r.data.propuesta);
export const cancelarPropuesta = (id) => api.post(`/asistente/propuestas/${id}/cancelar`).then((r) => r.data.propuesta);
