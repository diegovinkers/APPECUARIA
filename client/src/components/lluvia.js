// Lluvia de los potreros (docs/superpowers/specs/2026-11-30-lluvia-design.md):
// lo puro del front. Las cuentas (acumulados, medias) las hace el servidor
// (server/src/pecuaria/lluvia.js); acá, la carga y los textos.

export const MM_MAXIMO = 500;

const fmt = (n) => Number(n).toLocaleString('es-UY', { maximumFractionDigits: 1 });

// Lo que escribió la persona → número. '12,5' → 12.5; vacío → null; lo que
// no es un número de 0 a 500 → NaN.
export function numeroMm(texto) {
  const t = String(texto ?? '').trim();
  if (t === '') return null;
  const n = /^\d+([.,]\d+)?$/.test(t) ? Number(t.replace(',', '.')) : NaN;
  return n >= 0 && n <= MM_MAXIMO ? n : NaN;
}

export const textoMm = (mm) => (mm == null ? 'sin dato' : `${fmt(mm)} mm`);

// El texto de un renglón: el corregido si lo tocó, si no el para todos.
export const valorDe = (potreroId, paraTodos, corregidos) => (potreroId in corregidos ? corregidos[potreroId] : paraTodos);

// [{ potreroId, mm }] para mandar: los renglones con un número válido.
export function lecturasParaGuardar(potreros, paraTodos, corregidos) {
  const lecturas = [];
  for (const p of potreros) {
    const mm = numeroMm(valorDe(p.id, paraTodos, corregidos));
    if (mm != null && !Number.isNaN(mm)) lecturas.push({ potreroId: p.id, mm });
  }
  return lecturas;
}

// Lo que se ve abajo: cuántos se anotan, cuántos tienen un número distinto al
// para todos y cuántos quedan sin dato.
export function resumenCarga(potreros, paraTodos, corregidos) {
  const todos = numeroMm(paraTodos);
  let anotan = 0;
  let corregidosN = 0;
  let sinDato = 0;
  for (const p of potreros) {
    const mm = numeroMm(valorDe(p.id, paraTodos, corregidos));
    if (mm == null) sinDato += 1;
    else if (!Number.isNaN(mm)) {
      anotan += 1;
      if (p.id in corregidos && mm !== todos) corregidosN += 1;
    }
  }
  return { anotan, corregidos: corregidosN, sinDato };
}

// Hoy / Ayer → 'AAAA-MM-DD'.
export function fechaDeAtajo(atajo, hoy) {
  if (atajo !== 'ayer') return hoy;
  const d = new Date(`${hoy}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

// "15 % menos que La Gateada (141 mm)". Dentro de ±2 %, "igual que".
export function textoComparacion(mm, media, nombreEstancia) {
  if (mm == null || media == null || media === 0) return null;
  const pct = Math.round(((mm - media) / media) * 100);
  const ref = `${nombreEstancia} (${textoMm(media)})`;
  if (Math.abs(pct) <= 2) return `igual que ${ref}`;
  return `${Math.abs(pct)} % ${pct < 0 ? 'menos' : 'más'} que ${ref}`;
}

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

// Las lecturas de la ficha (ya vienen de la más nueva a la más vieja),
// agrupadas por mes, con el total del mes sin las anuladas.
export function mesesDeLluvia(lecturas) {
  const meses = [];
  for (const l of lecturas ?? []) {
    const clave = l.fecha.slice(0, 7);
    let mes = meses.at(-1);
    if (!mes || mes.clave !== clave) {
      mes = { clave, nombre: `${MESES[Number(clave.slice(5, 7)) - 1]} ${clave.slice(0, 4)}`, mm: 0, lecturas: [] };
      meses.push(mes);
    }
    mes.lecturas.push(l);
    if (!l.anulada) mes.mm = Math.round((mes.mm + Number(l.mm)) * 10) / 10;
  }
  return meses;
}

export function textoSemanasSinDato({ semanas, semanasConDato }) {
  const faltan = semanas - semanasConDato;
  if (faltan <= 0) return '';
  return `(${faltan} ${faltan === 1 ? 'semana' : 'semanas'} sin dato)`;
}
