// La raza de cada categoría (04/12/2026): aparte del nombre, para ver el
// ganado Wagyu y el General por separado (pedido del jefe). Por ahora solo
// Wagyu se separa; todo lo demás es General. Si mañana suman otra raza, va un
// valor nuevo en el enum Raza (schema.prisma) y acá; cuando haya razas que no
// salgan de la categoría, la raza pasa al lote.
import { prisma } from '../db.js';
import { normalizarTexto } from './normalizar.js';
import { calcularPotrero } from './calculos.js';

export const RAZAS = [
  { clave: 'GENERAL', nombre: 'General' },
  { clave: 'WAGYU', nombre: 'Wagyu' },
];
export const CLAVES_RAZA = RAZAS.map((r) => r.clave);
export const nombreRaza = (clave) => RAZAS.find((r) => r.clave === clave)?.nombre ?? clave;

// La de una categoría nueva, por su nombre: "Vacas de cría Wagyu" → WAGYU.
// La migración raza_de_categoria aplica la misma regla en SQL.
export function razaPorNombre(nombre) {
  return /\bwagyu\b/.test(normalizarTexto(nombre)) ? 'WAGYU' : 'GENERAL';
}

// categoriaId → raza, de todas las categorías.
export async function razasDeCategorias(db = prisma) {
  const filas = await db.categoria.findMany({ select: { id: true, raza: true } });
  return new Map(filas.map((c) => [c.id, c.raza]));
}

// Los ids de las categorías de una raza (para filtrar listas por categoría).
export async function categoriasDeRaza(raza, db = prisma) {
  const filas = await db.categoria.findMany({ where: { raza }, select: { id: true } });
  return filas.map((c) => c.id);
}

// Las cabezas y el valor de cada raza (siempre todas, en el orden de RAZAS),
// para la tarjeta "Wagyu | General" del Resumen.
//   items: [{ raza, cabezas, valorUsd, valorCompleto }] (uno por línea o fila)
export function porRaza(items) {
  return RAZAS.map(({ clave, nombre }) => {
    const suyos = items.filter((i) => i.raza === clave);
    return {
      raza: clave,
      nombre,
      cabezas: suyos.reduce((s, i) => s + i.cabezas, 0),
      valorUsd: Math.round(suyos.reduce((s, i) => s + (i.valorUsd ?? 0), 0) * 100) / 100,
      valorCompleto: suyos.every((i) => i.valorCompleto !== false),
    };
  });
}

// Las cuentas del potrero (cabezas, peso, carga, valor) de cada raza que hay,
// para ver el potrero con el filtro de raza (lista de potreros y ficha).
//   potrero: hectáreas y área (lo que pide calcularPotrero); lineas: con raza.
export function cuentasPorRaza(potrero, lineas, kg) {
  const presentes = [...new Set(lineas.filter((l) => l.cabezas > 0).map((l) => l.raza))];
  return Object.fromEntries(presentes.map((r) => [r, calcularPotrero({ ...potrero, lineas: lineas.filter((l) => l.raza === r) }, kg)]));
}
