// La raza (04/12/2026, pedido del jefe): ver el ganado Wagyu y el General por
// separado o junto. La raza es de la categoría (Configuración → Categorías);
// por ahora solo Wagyu se separa y todo lo demás es General. Mismo orden y
// nombres que el servidor (server/src/pecuaria/razas.js).
//
// Nada de tildes que escondan datos: la raza elegida va en la dirección
// (?raza=WAGYU) y se ve siempre (cartel "Solo Wagyu · Ver todo" en el
// Resumen, filtro en el panel de Potreros e Historial). Al volver a entrar,
// todo.

export const RAZAS = [
  { clave: 'GENERAL', nombre: 'General' },
  { clave: 'WAGYU', nombre: 'Wagyu' },
];
export const nombreRaza = (clave) => RAZAS.find((r) => r.clave === clave)?.nombre ?? clave;
// Lo que se lee de la dirección: una raza que existe, o null (todo).
export const razaDeParams = (params) => {
  const r = params.get('raza');
  return RAZAS.some((x) => x.clave === r) ? r : null;
};
// Para el selector de los filtros: [valor, texto].
export const OPCIONES_RAZA = [['', 'Todas'], ...RAZAS.map((r) => [r.clave, r.nombre])];

// ¿Se parte la tarjeta del Resumen? Solo si hay alguna cabeza de una raza que
// no sea General (decisión de Diego: en una estancia sin Wagyu, como hoy).
// razas: lo que manda el servidor ([{ raza, cabezas, ... }]).
export const hayDeRaza = (razas) => (razas ?? []).some((r) => r.raza !== 'GENERAL' && r.cabezas > 0);

// ¿Algún potrero de la lista tiene animales de raza (no General)?
export const potrerosConRaza = (potreros) =>
  (potreros ?? []).some((p) => (p.stock?.lotes ?? []).some((l) => l.raza && l.raza !== 'GENERAL' && l.cabezas > 0));

// Las cabezas Wagyu de un potrero (por sus lotes).
export const cabezasDeRaza = (lotes, raza = 'WAGYU') => (lotes ?? []).filter((l) => l.raza === raza).reduce((s, l) => s + l.cabezas, 0);

// La marca de la fila de Potreros en el celular: null (sin Wagyu: sin marca),
// "W" (todo Wagyu) o "W 40" (mezclado: las cabezas Wagyu).
export function marcaRaza(lotes) {
  const total = (lotes ?? []).reduce((s, l) => s + l.cabezas, 0);
  const wagyu = cabezasDeRaza(lotes);
  if (!wagyu) return null;
  return wagyu === total ? 'W' : `W ${wagyu.toLocaleString('es-UY')}`;
}

// La columna Raza de la compu: "Wagyu", "General" o "Mixto · 40 Wagyu"; vacío, "".
export function textoRaza(lotes) {
  const total = (lotes ?? []).reduce((s, l) => s + l.cabezas, 0);
  if (!total) return '';
  const wagyu = cabezasDeRaza(lotes);
  if (!wagyu) return 'General';
  if (wagyu === total) return 'Wagyu';
  return `Mixto · ${wagyu.toLocaleString('es-UY')} Wagyu`;
}

// Un potrero visto con una raza elegida: solo sus lotes, y las cabezas, el
// peso y la carga de esa raza (stock.porRaza, del servidor). Un potrero sin
// esa raza queda vacío. Sin raza, el mismo potrero.
export function conRaza(p, raza) {
  if (!raza || !p.stock) return p;
  const lotes = (p.stock.lotes ?? []).filter((l) => l.raza === raza);
  const cuentas = p.stock.porRaza?.[raza];
  const vacio = { cabezas: 0, kilos: 0, kilosCompletos: true, kilosEstimados: false, cabHa: null, kgPvHa: null, ugHa: null };
  return { ...p, stock: { ...p.stock, ...(cuentas ?? vacio), lotes } };
}
