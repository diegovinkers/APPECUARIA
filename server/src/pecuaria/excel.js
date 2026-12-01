// "Descargar Excel" (ficha del potrero, 01/12): el servidor arma el .xlsx con
// exceljs. Pensado para reusarse después en Potreros y en el Historial general.
import ExcelJS from 'exceljs';

const VER = new Set(['todo', 'movimientos', 'eventos']);
const fechaUY = (iso) => (iso ? iso.split('-').reverse().join('/') : '');
const nada = '—';
const num = (n) => (n == null ? '' : Number(n));

// Una hoja con títulos en negrita, la fila 1 fija y el ancho de cada columna.
function hoja(libro, nombre, columnas) {
  const h = libro.addWorksheet(nombre, { views: [{ state: 'frozen', ySplit: 1 }] });
  h.columns = columnas.map(([header, width]) => ({ header, width }));
  h.getRow(1).font = { bold: true };
  return h;
}

function filaVersion(v) {
  return [fechaUY(v.fecha), v.titulo ?? '', v.detalle ?? '', num(v.cabezas), num(v.cambio?.cabezas), num(v.carga?.pesoPromedio), num(v.carga?.kgPvHa), num(v.carga?.cabHa)];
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
  // Un evento no cambia los números del potrero: van "—".
  return [fechaUY(e.fecha), `${e.tipo?.nombre ?? 'Evento'}${e.anulado ? ' (anulado)' : ''}`, detalle, nada, nada, nada, nada, nada];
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
