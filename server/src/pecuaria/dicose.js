// Líneas de la declaración jurada de DICOSE (vacunos), para que cada categoría
// de manejo diga en cuál cuenta (decisión de Diego, 02/12: la categoría de
// manejo y la de DICOSE van por separado; solo configuración). Sirve para que
// la app arme la declaración del 30/6 más adelante.
//
// [S] La lista sale de las franjas de edad de DICOSE y de su hoja STOCK
// (docs/PECUARIA.md §5): falta confirmarla contra el formulario. [A] Si DICOSE
// pide terneros y terneras por separado ("Terneros/as" queda sin línea).
import { normalizarTexto } from './normalizar.js';

export const LINEAS_DICOSE = [
  ['TOROS', 'Toros'],
  ['VACAS_CRIA', 'Vacas de cría'],
  ['VACAS_INVERNADA', 'Vacas de invernada'],
  ['NOVILLOS_MAS_3', 'Novillos de más de 3 años'],
  ['NOVILLOS_2_3', 'Novillos de 2 a 3 años'],
  ['NOVILLOS_1_2', 'Novillos de 1 a 2 años'],
  ['VAQUILLONAS_MAS_2', 'Vaquillonas de más de 2 años'],
  ['VAQUILLONAS_1_2', 'Vaquillonas de 1 a 2 años'],
  ['TERNEROS', 'Terneros'],
  ['TERNERAS', 'Terneras'],
];
export const CLAVES_DICOSE = LINEAS_DICOSE.map(([clave]) => clave);
export const nombreLineaDicose = (clave) => LINEAS_DICOSE.find(([c]) => c === clave)?.[1] ?? null;

// La línea de arranque de una categoría, por su nombre (sin "Wagyu"). null si
// no se sabe (por ejemplo, "Novillos" sin edad, o "Terneros/as" sin sexo).
export function lineaDicosePorNombre(nombre) {
  const n = normalizarTexto(nombre).replace(/\bwagyu\b/g, ' ').replace(/\s+/g, ' ').trim();
  if (!n) return null;
  if (n.startsWith('toros') || n === 'toro') return 'TOROS';
  if (/^vacas (invernar|de invernada)/.test(n)) return 'VACAS_INVERNADA';
  if (n === 'vacas' || /^vacas (de cria|cut|paridas)/.test(n)) return 'VACAS_CRIA';
  if (n.startsWith('novillos')) {
    if (/\+ ?3/.test(n)) return 'NOVILLOS_MAS_3';
    if (/2-3/.test(n)) return 'NOVILLOS_2_3';
    if (/1-2/.test(n)) return 'NOVILLOS_1_2';
    return null;
  }
  if (n.startsWith('vaquillonas')) {
    if (/\+ ?2/.test(n)) return 'VAQUILLONAS_MAS_2';
    if (/1-2/.test(n)) return 'VAQUILLONAS_1_2';
    return null;
  }
  if (/^terneros( chicos)?$/.test(n)) return 'TERNEROS';
  if (/^terneras( chicas)?$/.test(n)) return 'TERNERAS';
  return null;
}
