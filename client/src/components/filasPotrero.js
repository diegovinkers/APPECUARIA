// La tabla única de la ficha del potrero (08/12, pedido de Diego: "todo en el
// Excel del historial"): a las filas de stock y de eventos que manda el
// servidor se suman la lluvia, el pasto de las recorridas y los usos de suelo,
// todas en una sola lista de la más nueva a la más vieja. Lo puro está acá.
//
// El pasto anotado con un movimiento (al salir o al entrar) no va como fila
// propia: ya está en la fila de ese movimiento (al desplegarla).

// Los filtros de arriba de la tabla (?h=): valor, texto, texto corto (celular).
export const FILTROS = [
  ['', 'Todo', 'Todo'],
  ['movimientos', 'Movimientos', 'Movim.'],
  ['eventos', 'Eventos', 'Eventos'],
  ['campo', 'Lluvia y pasto', 'Lluvia y pasto'],
];
const CLASES_DE = {
  movimientos: new Set(['VERSION']),
  eventos: new Set(['EVENTO']),
  campo: new Set(['LLUVIA', 'PASTO', 'USO']),
};
export const filtroValido = (h) => (h in CLASES_DE ? h : '');

// Las filas de stock llevan los números del potrero; las demás, no.
export const esVersion = (f) => f.clase === 'VERSION';

const tiempo = (f) => (f.creadoEn ? new Date(f.creadoEn).getTime() : 0);

// historial: lo de GET /potreros/:id/historial. Sin `filas` (servidor viejo), las versiones.
export function filasDelPotrero(historial) {
  if (!historial) return [];
  const base = historial.filas ?? (historial.versiones ?? []).map((v) => ({ clase: 'VERSION', ...v }));
  const lluvia = (historial.lluvia ?? []).map((l) => ({ ...l, clase: 'LLUVIA' }));
  const pasto = (historial.pasto ?? []).filter((l) => l.momento === 'RECORRIDA').map((l) => ({ ...l, clase: 'PASTO' }));
  // Un uso se ve el día que empezó. No tiene hora: el mismo día va debajo de lo demás.
  const usos = (historial.usos ?? []).map((u) => ({ ...u, clase: 'USO', id: u.desde, fecha: u.desde }));
  const antes = (a, b) => (a.fecha !== b.fecha ? (a.fecha < b.fecha ? 1 : -1) : tiempo(b) - tiempo(a));
  const extra = [...lluvia, ...pasto, ...usos].sort(antes);
  // Se intercalan sin tocar el orden que ya mandó el servidor: a igual fecha
  // y hora, primero la del servidor.
  const filas = [];
  let i = 0;
  for (const f of base) {
    while (i < extra.length && antes(extra[i], f) < 0) filas.push(extra[i++]);
    filas.push(f);
  }
  return [...filas, ...extra.slice(i)];
}

export function filtrarFilas(filas, filtro) {
  const clases = CLASES_DE[filtro];
  return clases ? filas.filter((f) => clases.has(f.clase)) : filas;
}

export const claveDe = (f) => `${f.clase}-${f.id}`;
