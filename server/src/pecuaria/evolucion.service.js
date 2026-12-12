// La evolución de las cabezas y del valor en el tiempo (05/12, Resumen del
// dueño). Sale del historial: cada potrero tiene sus fotos de stock con la
// fecha del hecho (planilla, movimientos, eventos, correcciones); en cada
// fecha de la serie vale la última foto de cada potrero hasta ese día.
// El valor va siempre a los precios de hoy (Configuración → Categorías): así
// la línea muestra cómo cambió el ganado, no cómo cambiaron los precios.
// Nada se guarda calculado.
import { prisma } from '../db.js';
import { calcularPotrero } from './calculos.js';
import { parametrosCarga } from './stock.service.js';
import { fechaISO, hoyISO } from './importaciones.service.js';
import { coincideRaza } from './razas.js';
import { findCampo } from './lugares.repository.js';
import { notFound } from '../errors.js';

const DIA = 24 * 60 * 60 * 1000;
const r2 = (n) => Math.round(n * 100) / 100;

// El día (UTC, sin hora), como guarda la base las fechas.
const soloDia = (d) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));

// Hoy en Montevideo, como la base guarda las fechas (medianoche UTC). Con
// `new Date()`, de las 21 h en adelante la serie terminaba en mañana
// (revisión del 11/12).
export const hoyUY = () => new Date(`${hoyISO()}T00:00:00Z`);

// Cada cuánto un punto: de a un día hasta 2 meses, de a una semana hasta
// algo más de un año y, si no, de a un mes.
export function pasoDe(desde, hasta) {
  const dias = Math.round((hasta - desde) / DIA);
  if (dias <= 62) return 'dia';
  if (dias <= 400) return 'semana';
  return 'mes';
}

// Las fechas de la serie, de la primera foto a hoy (las dos siempre entran).
export function fechasDeLaSerie(desde, hasta, paso) {
  const fechas = [];
  if (paso === 'mes') {
    // El último día de cada mes, y hoy.
    let d = new Date(Date.UTC(desde.getUTCFullYear(), desde.getUTCMonth() + 1, 0));
    while (d < hasta) {
      fechas.push(d);
      d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 2, 0));
    }
  } else {
    const salto = paso === 'semana' ? 7 : 1;
    for (let d = hasta; d > desde; d = new Date(d.getTime() - salto * DIA)) fechas.unshift(d);
    fechas.unshift(desde);
    // De a una semana, desde hoy para atrás: el primero va igual.
    return [...new Map(fechas.map((f) => [f.getTime(), f])).values()];
  }
  if (!fechas.length || fechas[0].getTime() !== desde.getTime()) fechas.unshift(desde);
  fechas.push(hasta);
  return [...new Map(fechas.map((f) => [f.getTime(), f])).values()].sort((a, b) => a - b);
}

// La serie, pura: las versiones ordenadas por fecha (y por id), con sus líneas.
//   versiones: [{ potreroId, fecha: Date, lineas: [{ categoriaId, cabezas, pesoPromedioKg, raza }] }]
export function armarSerie(versiones, { kg, raza = null, hoy = hoyUY() }) {
  const hasta = soloDia(hoy);
  const validas = versiones.filter((v) => v.fecha <= hasta);
  if (!validas.length) return { desde: null, paso: null, suficiente: false, puntos: [] };
  const desde = soloDia(validas[0].fecha);
  const fechasConCambios = new Set(validas.map((v) => soloDia(v.fecha).getTime()));
  const paso = pasoDe(desde, hasta);

  // Lo de cada potrero en su última foto: cabezas y valor.
  const porPotrero = new Map();
  let i = 0;
  const puntos = [];
  for (const fecha of fechasDeLaSerie(desde, hasta, paso)) {
    for (; i < validas.length && soloDia(validas[i].fecha) <= fecha; i++) {
      const v = validas[i];
      const lineas = raza ? v.lineas.filter((l) => coincideRaza(l.raza, raza)) : v.lineas;
      const c = calcularPotrero({ hectareas: null, hectareasAConfirmar: true, lineas }, kg);
      porPotrero.set(v.potreroId, c);
    }
    let cabezas = 0;
    let valorUsd = 0;
    let valorCompleto = true;
    for (const c of porPotrero.values()) {
      cabezas += c.cabezas;
      valorUsd += c.valorUsd ?? 0;
      if (c.cabezas) valorCompleto &&= c.valorCompleto;
    }
    puntos.push({ fecha: fechaISO(fecha), cabezas, valorUsd: r2(valorUsd), valorCompleto });
  }
  // Con fotos de un solo día (la planilla y nada más), no hay evolución.
  return { desde: fechaISO(desde), paso, suficiente: fechasConCambios.size >= 2, puntos };
}

// La serie de los potreros que cumplen `where` (todos, también los dados de
// baja: un potrero que ya no está pudo tener ganado antes).
export async function evolucion(wherePotreros, { raza = null, hoy = hoyUY() } = {}) {
  const kg = await parametrosCarga();
  const potreros = await prisma.potrero.findMany({ where: wherePotreros, select: { id: true } });
  const versiones = await prisma.versionStock.findMany({
    where: { potreroId: { in: potreros.map((p) => p.id) } },
    orderBy: [{ fecha: 'asc' }, { id: 'asc' }],
    select: {
      potreroId: true,
      fecha: true,
      lineas: { select: { categoriaId: true, cabezas: true, pesoPromedioKg: true, categoria: { select: { raza: true } } } },
    },
  });
  const limpias = versiones.map((v) => ({
    potreroId: v.potreroId,
    fecha: v.fecha,
    lineas: v.lineas.map((l) => ({
      categoriaId: l.categoriaId,
      cabezas: l.cabezas,
      pesoPromedioKg: l.pesoPromedioKg == null ? null : Number(l.pesoPromedioKg),
      raza: l.categoria.raza,
    })),
  }));
  return { raza, precios: 'hoy', ...armarSerie(limpias, { kg, raza, hoy }) };
}

// De un campo (estancia o feedlot).
export async function evolucionCampo(campoId, opts) {
  const campo = await findCampo(campoId);
  if (!campo) throw notFound('Campo no encontrado');
  return evolucion({ campoId: campo.id }, opts);
}

// De todas las estancias (o feedlots) que el usuario ve.
export const evolucionTodas = (filtroCampos, opts) => evolucion({ campo: { activo: true, ...filtroCampos } }, opts);
