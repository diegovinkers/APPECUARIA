import api from './axios';

// Avisos al superadmin (11/12/2026): las anulaciones y reversiones de todos.
export const getAvisos = (ver = 'nuevos') => api.get('/avisos', { params: ver === 'vistos' ? { ver } : {} });
export const getCuantosAvisos = () => api.get('/avisos/cuantos');
export const marcarAvisoVisto = (id) => api.post(`/avisos/${id}/visto`);

// Cuando se marca uno como visto: el número del menú se vuelve a pedir.
export const EVENTO_AVISOS = 'sapsa:avisos';
export const avisarCambioAvisos = () => window.dispatchEvent(new Event(EVENTO_AVISOS));
