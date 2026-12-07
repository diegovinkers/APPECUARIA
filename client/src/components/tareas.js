// Objetivos y tareas (vistas por rol, 06/12): lo puro de la página Tareas.
import { formatFecha } from './pecuaria';

const DIA = 24 * 60 * 60 * 1000;
export const diasEntre = (desde, hasta) => Math.round((Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / DIA);

// Cómo se dice la fecha de una pendiente, y su tono: 'atrasada' (ya pasó),
// 'hoy', 'pronto' (mañana) o 'normal'. Un objetivo es un plazo.
export function cuando(tarea, hoy) {
  const d = diasEntre(hoy, tarea.fecha);
  const objetivo = tarea.tipo === 'OBJETIVO';
  if (d < 0) return { texto: `${objetivo ? 'vencido' : 'atrasada'} ${-d} d · ${formatFecha(tarea.fecha)}`, tono: 'atrasada' };
  if (d === 0) return { texto: objetivo ? 'vence hoy' : 'hoy', tono: 'hoy' };
  if (d === 1) return { texto: objetivo ? 'vence mañana' : 'mañana', tono: 'pronto' };
  return { texto: `${objetivo ? 'plazo ' : ''}${formatFecha(tarea.fecha)} · faltan ${d} d`, tono: 'normal' };
}

export const TONO_CUANDO = {
  atrasada: 'text-red-700 font-semibold',
  hoy: 'text-amber-800 font-semibold',
  pronto: 'text-amber-800',
  normal: 'text-suelo-500',
};

// "EG · 8.1": dónde. Con una sola estancia a la vista, sin la sigla.
export function donde(tarea, { conSigla = true } = {}) {
  const partes = [];
  if (conSigla) partes.push(tarea.campo.sigla);
  if (tarea.potrero) partes.push(tarea.potrero.nombre);
  return partes.join(' · ');
}

// Pendientes por fecha (lo atrasado primero); hechas, la última hecha primero.
// Cada una separada en objetivos y tareas.
export function separar(tareas, estado) {
  const de = tareas.filter((t) => t.estado === estado);
  const orden =
    estado === 'HECHA'
      ? (a, b) => String(b.hechaEn).localeCompare(String(a.hechaEn)) || b.id - a.id
      : (a, b) => a.fecha.localeCompare(b.fecha) || a.id - b.id;
  de.sort(orden);
  return { objetivos: de.filter((t) => t.tipo === 'OBJETIVO'), tareas: de.filter((t) => t.tipo !== 'OBJETIVO') };
}

export const cuantas = (tareas, estado) => tareas.filter((t) => t.estado === estado).length;

// "Hecha el 06/12 por Capataz".
export function textoHecha(tarea) {
  if (!tarea.hechaEn) return 'Hecha';
  const fecha = new Date(tarea.hechaEn).toLocaleDateString('sv-SE', { timeZone: 'America/Montevideo' });
  return `Hecha el ${formatFecha(fecha)}${tarea.hechaPor ? ` por ${tarea.hechaPor}` : ''}`;
}
