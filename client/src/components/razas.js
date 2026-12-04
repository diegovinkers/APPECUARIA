// La raza (04/12/2026, pedido del jefe): ver el ganado Wagyu y el General por
// separado o junto. La raza es de la categoría (Configuración → Categorías);
// por ahora solo Wagyu se separa y todo lo demás es General. Mismo orden y
// nombres que el servidor (server/src/pecuaria/razas.js).
//
// Filtro de toda la app (04/12, pedido de Diego): como el selector de
// estancia, se elige en el botón cuadrado de la barra de arriba (T / G / R) o
// tocando una mitad de la tarjeta del Resumen, y vale en Resumen, Potreros, la
// ficha del potrero e Historial. Se recuerda en este celular (RazaContext).
// La letra del botón siempre dice qué se está viendo: nadie queda filtrado
// sin darse cuenta.

export const RAZAS = [
  { clave: 'GENERAL', nombre: 'General' },
  { clave: 'WAGYU', nombre: 'Wagyu' },
];
export const nombreRaza = (clave) => RAZAS.find((r) => r.clave === clave)?.nombre ?? clave;
// Las tres opciones del filtro: Todo (sin filtro), General y Raza (lo que no
// es General; hoy, solo Wagyu). valor: lo que va a la API (?raza=).
export const FILTROS_RAZA = [
  { valor: null, letra: 'T', texto: 'Todo', ayuda: 'General y de raza, juntos' },
  { valor: 'GENERAL', letra: 'G', texto: 'General', ayuda: 'Sin los animales de raza' },
  { valor: 'WAGYU', letra: 'R', texto: 'Raza', ayuda: 'Solo los animales de raza (Wagyu)' },
];
export const filtroDeRaza = (raza) => FILTROS_RAZA.find((f) => f.valor === (raza || null)) ?? FILTROS_RAZA[0];
// Cómo se llama cada mitad (y el filtro) en pantalla: "General" o "Raza".
export const nombreFiltro = (raza) => filtroDeRaza(raza).texto;
// Lo guardado: una raza que existe, o null (todo).
export const razaValida = (valor) => (RAZAS.some((r) => r.clave === valor) ? valor : null);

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

// Lo de un potrero sin animales de esa raza.
const VACIO = { cabezas: 0, kilos: 0, kilosCompletos: true, kilosEstimados: false, cabHa: null, kgPvHa: null, ugHa: null, valorUsd: 0, valorCompleto: true };

// El stock de un potrero visto con una raza elegida: solo sus lotes (en
// `campo`: lotes en la lista, lineas en la ficha) y las cabezas, el peso, la
// carga y el valor de esa raza (stock.porRaza, del servidor). Sin raza, el
// mismo stock. ocultos: los lotes con animales que no se muestran.
export function stockDeRaza(stock, raza, campo = 'lotes') {
  if (!raza || !stock) return stock;
  const todos = stock[campo] ?? [];
  const suyos = todos.filter((l) => l.raza === raza);
  const ocultos = todos.filter((l) => l.raza !== raza && l.cabezas > 0).length;
  return { ...stock, ...(stock.porRaza?.[raza] ?? VACIO), [campo]: suyos, ocultos };
}

// Un potrero de la lista visto con una raza elegida. Un potrero sin esa raza
// queda vacío. Sin raza, el mismo potrero.
export function conRaza(p, raza) {
  if (!raza || !p.stock) return p;
  return { ...p, stock: stockDeRaza(p.stock, raza) };
}

// --- Wagyu y General nunca juntos (04/12, plan 2026-12-04-raza-sin-mezcla) ---
// Un potrero vacío está libre; con ganado, es de esa raza. Lo controla el
// servidor; acá, para que las listas no ofrezcan lo que no se puede.

// Las razas que hay hoy en un potrero (de sus lotes con cabezas).
export const razasDelPotrero = (p) => [...new Set((p?.stock?.lotes ?? p?.stock?.lineas ?? []).filter((l) => l.cabezas > 0 && l.raza).map((l) => l.raza))];

// Por qué no puede ir ganado de esa raza a ese potrero: "tiene Wagyu" o null.
export function motivoRaza(p, raza) {
  if (!raza) return null;
  const otra = razasDelPotrero(p).find((r) => r !== raza);
  return otra ? `tiene ${nombreRaza(otra)}` : null;
}

// Las listas para elegir (el "+", Mover, Anotar evento, Registrar, Procesos)
// con el filtro de arriba: solo los potreros de esa raza y los vacíos, y en
// cada uno solo sus lotes de esa raza. Lo que no se ve no se toca.
export function paraElegir(potreros, raza) {
  if (!raza || !potreros) return potreros;
  return potreros.filter((p) => !motivoRaza(p, raza)).map((p) => conRaza(p, raza));
}

// Las categorías de una raza: las que se ofrecen con el filtro (Registrar una
// entrada) y a las que puede pasar un lote (un animal no cambia de raza).
export const categoriasDeRaza = (categorias, raza) => (raza ? (categorias ?? []).filter((c) => (c.raza ?? 'GENERAL') === raza) : categorias);

// La Manga de arriba en Operaciones con el filtro (04/12): de cada operación,
// solo los lotes de esa raza; las que quedan sin nada no se muestran.
export function mangaDeRaza(m, raza) {
  if (!raza || !m) return m;
  const operaciones = (m.operaciones ?? [])
    .map((g) => {
      const lotes = (g.lotes ?? []).filter((l) => (l.raza ?? 'GENERAL') === raza);
      return { ...g, lotes, cabezas: lotes.reduce((s, l) => s + l.cabezas, 0) };
    })
    .filter((g) => g.cabezas > 0);
  return { ...m, operaciones, cabezas: operaciones.reduce((s, g) => s + g.cabezas, 0) };
}
