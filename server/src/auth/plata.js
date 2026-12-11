// La plata (11/12, docs/superpowers/prompts/2026-12-11-cambios-sabado.md §1).
//
// Quien no tiene pecuaria-valor:VER (el capataz) no recibe ningún monto: ni el
// valor del ganado en USD, ni los precios de las categorías o de INAC, ni el
// precio y el monto de una compra o una venta. Antes (06/12) solo lo tapaba la
// pantalla; ahora se saca en el servidor, de toda respuesta JSON de la API, por
// el nombre del campo: así una ruta nueva no se olvida de hacerlo.
//
// Le quedan a la vista las cabezas, los kilos, los potreros, las categorías y
// la lluvia. Los precios de INAC (/precios) además piden el permiso.
import { requirePermission, tienePermiso } from './permisos.js';

export const MODULO_VALOR = 'pecuaria-valor';

// Los campos de plata, en cualquier nivel de la respuesta.
export const CLAVES_PLATA = new Set([
  'valorUsd', // valor del ganado (resumen, potreros, lotes, feedlot, evolución, razas)
  'valorCompleto',
  'valorAprox',
  'precioUsd', // precio de cada categoría (Configuración)
  'precioPor',
  'precioVentaUsd', // precio real de una venta (movimientos, feedlot, procesos)
  'precioVentaPor',
  'valorVentaUsd',
]);

export function veValor(user) {
  return tienePermiso(user, MODULO_VALOR, 'VER');
}

const esObjetoSimple = (x) => {
  if (x === null || typeof x !== 'object') return false;
  const proto = Object.getPrototypeOf(x);
  return proto === Object.prototype || proto === null;
};

// `valor: { usd, completo }` (el total del Resumen y del feedlot). Un `valor`
// que no es eso (un parámetro, una altura de pasto) queda.
const esValorEnUsd = (clave, x) => clave === 'valor' && esObjetoSimple(x) && 'usd' in x;

// Copia sin los campos de plata. Las fechas, los Decimal y lo que no es un
// objeto simple pasan como están (JSON.stringify los convierte después).
export function sacarPlata(x) {
  if (Array.isArray(x)) return x.map(sacarPlata);
  if (!esObjetoSimple(x)) return x;
  const limpio = {};
  for (const [clave, v] of Object.entries(x)) {
    if (CLAVES_PLATA.has(clave) || esValorEnUsd(clave, v)) continue;
    limpio[clave] = sacarPlata(v);
  }
  return limpio;
}

// Middleware para toda la API: envuelve res.json. Mira el permiso recién al
// responder (la sesión la pone authRequired, más adelante, en cada router).
export function sinPlata(req, res, next) {
  const json = res.json.bind(res);
  res.json = (body) => json(req.user && !veValor(req.user) ? sacarPlata(body) : body);
  next();
}

// Para las rutas que son solo plata (los precios de INAC).
export const requireValor = requirePermission(MODULO_VALOR, 'VER');
