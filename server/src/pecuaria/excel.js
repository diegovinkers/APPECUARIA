// "Descargar Excel" (ficha del potrero, 01/12): el servidor arma el .xlsx con
// exceljs. Pensado para reusarse después en Potreros y en el Historial general.
import ExcelJS from 'exceljs';

const VER = new Set(['todo', 'movimientos', 'eventos', 'campo']);
// Fechas como fecha de Excel (se ordenan y se filtran), con formato dd/mm/aaaa.
const fecha = (iso) => {
  if (!iso) return null;
  const [a, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, d));
};
// Sin dato: celda vacía (no texto), así las columnas se pueden sumar.
const num = (n) => (n == null ? null : Number(n));

// Una hoja con títulos en negrita, la fila 1 fija y el ancho de cada columna.
function hoja(libro, nombre, columnas) {
  const h = libro.addWorksheet(nombre, { views: [{ state: 'frozen', ySplit: 1 }] });
  h.columns = columnas.map(([header, width]) => ({ header, width }));
  h.getRow(1).font = { bold: true };
  return h;
}

function filaVersion(v) {
  return [fecha(v.fecha), v.titulo ?? '', v.detalle ?? '', num(v.cabezas), num(v.cambio?.cabezas), num(v.carga?.pesoPromedio), num(v.carga?.kgPvHa), num(v.carga?.cabHa)];
}

function filaEvento(e) {
  const detalle = [
    `${e.cabezas} ${e.categoria ?? 'cab'}`,
    e.lote?.nombre ? `lote ${e.lote.nombre}` : null,
    e.texto || null,
    e.enLaManga ? `en la Manga${e.operacionId ? ` (Op. #${e.operacionId})` : ''}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
  // Un evento no cambia los números del potrero: celdas vacías.
  return [fecha(e.fecha), `${e.tipo?.nombre ?? 'Evento'}${e.anulado ? ' (anulado)' : ''}`, detalle, null, null, null, null, null];
}

const ALTURA = { BAJO: 'Bajo', MEDIO: 'Medio', ALTO: 'Alto' };
const fechaTexto = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');
const conNota = (...partes) => partes.filter(Boolean).join(' · ');

// La lluvia, el pasto de las recorridas y los usos de suelo (08/12): como en
// la tabla de la ficha, cada uno es una fila, sin los números del potrero.
const DE_CAMPO = new Set(['LLUVIA', 'PASTO', 'USO']);
const FILA = {
  EVENTO: filaEvento,
  LLUVIA: (l) => [fecha(l.fecha), `Lluvia ${String(l.mm).replace('.', ',')} mm${l.anulada ? ' (anulada)' : ''}`, conNota(l.usuario, l.nota), null, null, null, null, null],
  PASTO: (l) => [fecha(l.fecha), `Pasto ${ALTURA[l.altura] ?? l.altura}${l.anulada ? ' (anulado)' : ''}`, conNota('recorrida', l.usuario, l.nota), null, null, null, null, null],
  USO: (u) => [fecha(u.desde), `Uso de suelo: ${u.uso?.nombre ?? 'sin uso'}`, u.hasta ? `hasta el ${fechaTexto(u.hasta)}` : 'el de hoy', null, null, null, null, null],
};

// Las filas de la ficha con la lluvia, el pasto (solo las recorridas: el de un
// movimiento va con él) y los usos, de la más nueva a la más vieja.
export function filasDelHistorial(historial) {
  const tiempo = (f) => (f.creadoEn ? new Date(f.creadoEn).getTime() : 0);
  const antes = (a, b) => (a.fecha !== b.fecha ? (a.fecha < b.fecha ? 1 : -1) : tiempo(b) - tiempo(a));
  const extra = [
    ...(historial.lluvia ?? []).map((l) => ({ ...l, clase: 'LLUVIA' })),
    ...(historial.pasto ?? []).filter((l) => l.momento === 'RECORRIDA').map((l) => ({ ...l, clase: 'PASTO' })),
    ...(historial.usos ?? []).map((u) => ({ ...u, clase: 'USO', fecha: u.desde })),
  ].sort(antes);
  // Intercaladas sin tocar el orden de las filas (igual que en la pantalla).
  const filas = [];
  let i = 0;
  for (const f of historial.filas ?? []) {
    while (i < extra.length && antes(extra[i], f) < 0) filas.push(extra[i++]);
    filas.push(f);
  }
  return [...filas, ...extra.slice(i)];
}

// potrero: el de detallePotrero (con stock.lineas y sus días); historial: el de
// historialPotrero (con filas); ver: todo | movimientos | eventos | campo.
export async function libroFichaPotrero({ potrero, historial, ver }) {
  const filtro = VER.has(ver) ? ver : 'todo';
  const libro = new ExcelJS.Workbook();
  libro.creator = 'SAPSA Pecuaria';

  const h = hoja(libro, 'Historial', [
    ['Fecha', 12],
    ['Qué pasó', 24],
    ['Detalle', 48],
    ['Cabezas', 10],
    ['Variación', 10],
    ['Peso prom.', 11],
    ['kg/ha', 9],
    ['cab/ha', 9],
  ]);
  h.getColumn(1).numFmt = 'dd/mm/yyyy';
  for (const f of filasDelHistorial(historial)) {
    if (filtro === 'movimientos' && f.clase !== 'VERSION') continue;
    if (filtro === 'eventos' && f.clase !== 'EVENTO') continue;
    if (filtro === 'campo' && !DE_CAMPO.has(f.clase)) continue;
    h.addRow(FILA[f.clase]?.(f) ?? filaVersion(f));
  }

  const l = hoja(libro, 'Lotes hoy', [
    ['Lote', 24],
    ['Categoría', 20],
    ['Cabezas', 10],
    ['Peso prom.', 11],
    ['Días', 8],
  ]);
  for (const x of potrero.stock?.lineas ?? []) {
    l.addRow([x.lote, x.categoria, num(x.cabezas), num(x.pesoPromedioKg), num(x.dias)]);
  }

  return Buffer.from(await libro.xlsx.writeBuffer());
}

// El nombre del archivo: sin caracteres raros.
export const nombreArchivo = (nombre, fecha) => `potrero-${String(nombre).replace(/[^\w.-]+/g, '-')}-${fecha}.xlsx`;
