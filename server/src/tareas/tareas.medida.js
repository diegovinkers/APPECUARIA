// Objetivos que se miden solos (11/12, cambios del sábado §5).
//
// PASTO_SEMANAL: "Pasto en N potreros por semana". Cuenta los potreros
// distintos de la estancia con pasto anotado (por quien sea, en una recorrida
// o al mover) de lunes a domingo, por la fecha de la lectura (día de
// Montevideo). Se renueva solo cada lunes. Se muestra como avance ("3 de 5"):
// sin rojo, sin "vencido", sin castigo.
import { prisma } from '../db.js';
import { aFecha } from '../pecuaria/importaciones.service.js';
import { lunesDe } from '../pecuaria/lluvia.js';

export const MEDIDAS = ['PASTO_SEMANAL'];
export const META_MAXIMA = 500;

const sumarDias = (iso, dias) => new Date(Date.parse(`${iso}T00:00:00Z`) + dias * 86_400_000).toISOString().slice(0, 10);

// La semana (lunes a domingo) de un día "AAAA-MM-DD".
export function semanaDe(hoy) {
  const desde = lunesDe(hoy);
  return { desde, hasta: sumarDias(desde, 6) };
}

export const tituloDe = (medida, meta) => (medida === 'PASTO_SEMANAL' ? `Pasto en ${meta} ${meta === 1 ? 'potrero' : 'potreros'} por semana` : null);

// { [campoId]: potreros distintos con pasto esa semana }, para las estancias pedidas.
export async function potrerosConPasto(campoIds, { desde, hasta }) {
  if (!campoIds.length) return {};
  const filas = await prisma.lecturaPasto.groupBy({
    by: ['campoId', 'potreroId'],
    where: { campoId: { in: campoIds }, anulada: false, fecha: { gte: aFecha(desde), lte: aFecha(hasta) } },
  });
  const cuenta = {};
  for (const f of filas) cuenta[f.campoId] = (cuenta[f.campoId] ?? 0) + 1;
  return cuenta;
}

// El avance de cada objetivo que se mide solo: { hechos, meta, desde, hasta, cumplido }.
export async function conAvance(tareas, hoy) {
  const medidas = tareas.filter((t) => t.medida === 'PASTO_SEMANAL');
  if (!medidas.length) return tareas;
  const semana = semanaDe(hoy);
  const cuenta = await potrerosConPasto([...new Set(medidas.map((t) => t.campo.id))], semana);
  return tareas.map((t) => {
    if (t.medida !== 'PASTO_SEMANAL') return t;
    const hechos = cuenta[t.campo.id] ?? 0;
    return { ...t, avance: { hechos, meta: t.meta, ...semana, cumplido: hechos >= t.meta } };
  });
}
