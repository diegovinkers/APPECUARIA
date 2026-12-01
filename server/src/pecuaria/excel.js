// "Descargar Excel" (ficha del potrero, 01/12): el servidor arma el .xlsx con
// exceljs. Pensado para reusarse después en Potreros y en el Historial general.
import ExcelJS from 'exceljs';

const VER = new Set(['todo', 'movimientos', 'eventos']);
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

// potrero: el de detallePotrero (con stock.lineas y sus días); historial: el de
// historialPotrero (con filas); ver: todo | movimientos | eventos.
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
  for (const f of historial.filas ?? []) {
    if (filtro === 'movimientos' && f.clase !== 'VERSION') continue;
    if (filtro === 'eventos' && f.clase !== 'EVENTO') continue;
    h.addRow(f.clase === 'EVENTO' ? filaEvento(f) : filaVersion(f));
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
