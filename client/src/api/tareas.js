import api from './axios';

// Objetivos y tareas (vistas por rol, 06/12).
export const getTareas = (campoId) => api.get('/tareas', { params: campoId ? { campoId } : {} });
export const crearTarea = (datos) => api.post('/tareas', datos);
export const editarTarea = (id, datos) => api.patch(`/tareas/${id}`, datos);
export const estadoTarea = (id, estado) => api.put(`/tareas/${id}/estado`, { estado });
export const borrarTarea = (id) => api.delete(`/tareas/${id}`);
