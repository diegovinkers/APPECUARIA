// La raza (04/12/2026, pedido del jefe): ver el ganado Wagyu y el General por
// separado o junto. La raza es de la categoría (Configuración → Categorías);
// por ahora solo Wagyu se separa y todo lo demás es General. Mismo orden y
// nombres que el servidor (server/src/pecuaria/razas.js).
//
// Filtro de toda la app (04/12, pedido de Diego): como el selector de
// estancia, se elige en el botón de la barra de arriba (Todos / General / Raza) o
// tocando una mitad de la tarjeta del Resumen, y vale en Resumen, Potreros, la
// ficha del potrero e Historial. Se recuerda en este celular (RazaContext).
// El botón siempre dice qué se está viendo, con la palabra y su color:
// nadie queda filtrado sin darse cuenta.

// Escalable (05/12): la lista de razas sale del servidor (Configuración →
// Categorías, /categorias/opciones), no de acá. Hasta que llega, la de hoy.
// GENERAL es la general; todas las demás son "de raza".
export const GENERAL = 'GENERAL';
// El filtro "Raza" con más de una raza de raza: todas juntas. Con una sola,
// el filtro manda su clave (hoy WAGYU), como siempre.
export const TODAS_DE_RAZA = 'RAZA';
let conocidas = [
  { clave: GENERAL, nombre: 'General' },
  { clave: 'WAGYU', nombre: 'Wagyu' },
];
export const razasConocidas = () => conocidas;
// Las guarda RazaProvider cuando llega la lista del servidor.
export function setRazasConocidas(lista) {
  if (Array.isArray(lista) && lista.some((r) => r.clave === GENERAL)) conocidas = lista;
}
export const razasDeRaza = (lista = conocidas) => lista.filter((r) => r.clave !== GENERAL);
const capital = (t) => (t ? t.charAt(0) + t.slice(1).toLowerCase() : t);
export const nombreRaza = (clave) => conocidas.find((r) => r.clave === clave)?.nombre ?? capital(clave);
// ¿Un lote de esa raza entra en el filtro? Sin filtro, todos.
export const coincideRaza = (razaLote, filtro) =>
  !filtro || (filtro === TODAS_DE_RAZA ? (razaLote ?? GENERAL) !== GENERAL : (razaLote ?? GENERAL) === filtro);

// Los colores (index.css): verde Todos, ocre General, azul Raza.
export const ESTILO_TONO = {
  todos: 'bg-todos text-todos-texto border-todos-borde',
  general: 'bg-general text-general-texto border-general-borde',
  raza: 'bg-raza text-raza-texto border-raza-borde',
};
export const tonoDeRaza = (filtro) => (!filtro ? 'todos' : filtro === GENERAL ? 'general' : 'raza');
export const estiloRaza = (filtro) => ESTILO_TONO[tonoDeRaza(filtro)];

// Las opciones del filtro: Todos (sin filtro), General y Raza (lo que no es
// General). Con más de una raza, además cada una suelta. valor: lo que va a
// la API (?raza=).
export function filtrosRaza(lista = conocidas) {
  const deRaza = razasDeRaza(lista);
  const una = deRaza.length === 1 ? deRaza[0] : null;
  const opciones = [
    // "Todas" (12/12: el botón dice "Raza: Todas") y la raza por su nombre ("Wagyu").
    { valor: null, texto: 'Todas', ayuda: una ? `General y ${una.nombre}, juntos` : 'General y de raza, juntos' },
    { valor: GENERAL, texto: 'General', ayuda: 'Sin los animales de raza' },
    { valor: una ? una.clave : TODAS_DE_RAZA, texto: una ? una.nombre : 'Raza', ayuda: una ? `Solo ${una.nombre}` : 'Todos los animales de raza' },
  ];
  if (deRaza.length > 1) for (const r of deRaza) opciones.push({ valor: r.clave, texto: r.nombre, ayuda: `Solo ${r.nombre}`, sub: true });
  return opciones.map((o) => ({ ...o, tono: tonoDeRaza(o.valor) }));
}
export const filtroDeRaza = (raza) =>
  filtrosRaza().find((f) => f.valor === (raza || null)) ?? (raza ? { valor: raza, texto: nombreRaza(raza), tono: tonoDeRaza(raza) } : filtrosRaza()[0]);
// Cómo se llama cada mitad (y el filtro) en pantalla: "General" o "Raza".
export const nombreFiltro = (raza) => filtroDeRaza(raza).texto;
// Lo guardado: General, Raza o una raza con forma de clave; si no, null (todos).
export const razaValida = (valor) => (valor === TODAS_DE_RAZA || (typeof valor === 'string' && /^[A-Z][A-Z0-9_]{1,29}$/.test(valor)) ? valor : null);
// Con la lista ya llegada: lo guardado que ya no corresponde se acomoda.
export function razaSegunLista(valor, lista = conocidas) {
  if (!valor) return null;
  const deRaza = razasDeRaza(lista);
  if (valor === TODAS_DE_RAZA) return deRaza.length === 1 ? deRaza[0].clave : deRaza.length ? valor : null;
  return lista.some((r) => r.clave === valor) ? valor : null;
}

// ¿Se parte la tarjeta del Resumen? Solo si hay alguna cabeza de una raza que
// no sea General (decisión de Diego: en una estancia sin Wagyu, como hoy).
// razas: lo que manda el servidor ([{ raza, cabezas, ... }]).
export const hayDeRaza = (razas) => (razas ?? []).some((r) => r.raza !== GENERAL && r.cabezas > 0);

// ¿Algún potrero de la lista tiene animales de raza (no General)?
export const potrerosConRaza = (potreros) =>
  (potreros ?? []).some((p) => (p.stock?.lotes ?? []).some((l) => l.raza && l.raza !== GENERAL && l.cabezas > 0));

// Las cabezas de raza de un potrero (por sus lotes; sin decir cuál, todas las que no son General).
export const cabezasDeRaza = (lotes, raza = TODAS_DE_RAZA) => (lotes ?? []).filter((l) => coincideRaza(l.raza, raza)).reduce((s, l) => s + l.cabezas, 0);
// La raza de raza de esos lotes si es una sola (para la letra de la marca).
const unaRaza = (lotes) => {
  const r = [...new Set((lotes ?? []).filter((l) => l.cabezas > 0 && coincideRaza(l.raza, TODAS_DE_RAZA)).map((l) => l.raza))];
  return r.length === 1 ? r[0] : null;
};

// La marca de la fila de Potreros en el celular: null (sin Wagyu: sin marca),
// "W" (todo Wagyu) o "W 40" (mezclado: las cabezas Wagyu).
export function marcaRaza(lotes) {
  const total = (lotes ?? []).reduce((s, l) => s + l.cabezas, 0);
  const wagyu = cabezasDeRaza(lotes);
  if (!wagyu) return null;
  const una = unaRaza(lotes);
  const letra = una ? nombreRaza(una).charAt(0).toUpperCase() : 'R';
  return wagyu === total ? letra : `${letra} ${wagyu.toLocaleString('es-UY')}`;
}

// La columna Raza de la compu: "Wagyu", "General" o "Mixto · 40 Wagyu"; vacío, "".
export function textoRaza(lotes) {
  const total = (lotes ?? []).reduce((s, l) => s + l.cabezas, 0);
  if (!total) return '';
  const wagyu = cabezasDeRaza(lotes);
  if (!wagyu) return 'General';
  const una = unaRaza(lotes);
  const nombre = una ? nombreRaza(una) : 'de raza';
  if (wagyu === total) return una ? nombre : 'Raza';
  return `Mixto · ${wagyu.toLocaleString('es-UY')} ${nombre}`;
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
  const suyos = todos.filter((l) => coincideRaza(l.raza, raza));
  const ocultos = todos.filter((l) => !coincideRaza(l.raza, raza) && l.cabezas > 0).length;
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
  // Con el filtro "Raza" (varias razas), cualquier raza que no sea General sirve.
  const otra = razasDelPotrero(p).find((r) => (raza === TODAS_DE_RAZA ? r === GENERAL : r !== raza));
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
export const categoriasDeRaza = (categorias, raza) => (raza ? (categorias ?? []).filter((c) => coincideRaza(c.raza, raza)) : categorias);

// La Manga de arriba en Operaciones con el filtro (04/12): de cada operación,
// solo los lotes de esa raza; las que quedan sin nada no se muestran.
export function mangaDeRaza(m, raza) {
  if (!raza || !m) return m;
  const operaciones = (m.operaciones ?? [])
    .map((g) => {
      const lotes = (g.lotes ?? []).filter((l) => coincideRaza(l.raza, raza));
      return { ...g, lotes, cabezas: lotes.reduce((s, l) => s + l.cabezas, 0) };
    })
    .filter((g) => g.cabezas > 0);
  return { ...m, operaciones, cabezas: operaciones.reduce((s, g) => s + g.cabezas, 0) };
}
