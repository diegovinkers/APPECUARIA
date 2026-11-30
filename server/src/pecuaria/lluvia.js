// Lluvia de los potreros (docs/superpowers/specs/2026-11-30-lluvia-design.md):
// lo puro. Solo se guarda cada lectura (fecha, potrero, mm); los acumulados,
// las medias y el agua caída se calculan acá.
//
// Fechas como 'AAAA-MM-DD', siempre en UTC (nunca la hora local).
// Un período sin lecturas es "sin dato" (mm: null), nunca 0: el 0 es una
// lectura ("se miró y no llovió").
import { llevaPasto } from './pasto.js';

export const MM_MAXIMO = 500;

// Los corrales y los feedlots no llevan lluvia (la misma regla que el pasto).
export const llevaLluvia = (potrero) => llevaPasto(potrero);

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

const aUTC = (iso) => Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));
const aISO = (ms) => new Date(ms).toISOString().slice(0, 10);
const sumarDias = (iso, dias) => aISO(aUTC(iso) + dias * 86_400_000);
const redondear = (x) => Math.round(x * 10) / 10;

// El lunes de la semana (lunes a domingo).
export function lunesDe(fecha) {
  const dia = new Date(aUTC(fecha)).getUTCDay(); // 0 = domingo
  return sumarDias(fecha, -((dia + 6) % 7));
}

// Los períodos que muestra la ficha, hasta hoy.
export function periodos(hoy) {
  const anio = Number(hoy.slice(0, 4));
  const mes = Number(hoy.slice(5, 7));
  // El ejercicio va del 1/7 al 30/6 (el de DICOSE y las campañas).
  const inicioEjercicio = mes >= 7 ? anio : anio - 1;
  return {
    semana: { desde: lunesDe(hoy), hasta: hoy },
    mes: { desde: `${hoy.slice(0, 7)}-01`, hasta: hoy, nombre: MESES[mes - 1] },
    ejercicio: { desde: `${inicioEjercicio}-07-01`, hasta: hoy, nombre: `${inicioEjercicio}-${String(inicioEjercicio + 1).slice(2)}` },
    anio: { desde: `${anio}-01-01`, hasta: hoy, nombre: String(anio) },
  };
}

// Lo que llovió entre dos fechas (las dos incluidas).
// lecturas: [{ fecha, mm, anulada? }]
// semanas: las semanas que tocan el rango; semanasConDato: las que tienen al
// menos una lectura dentro del rango. ultima: el último día con más de 0 mm.
export function lluviaEntre(lecturas, desde, hasta) {
  const porDia = new Map();
  for (const l of lecturas ?? []) {
    if (l.anulada || l.fecha < desde || l.fecha > hasta) continue;
    porDia.set(l.fecha, (porDia.get(l.fecha) ?? 0) + Number(l.mm));
  }
  let semanas = 0;
  for (let lunes = lunesDe(desde); lunes <= hasta; lunes = sumarDias(lunes, 7)) semanas += 1;
  const semanasConDato = new Set([...porDia.keys()].map(lunesDe)).size;
  if (!porDia.size) return { mm: null, conDato: false, semanas, semanasConDato: 0, diasConLluvia: 0, ultima: null };

  let total = 0;
  let diasConLluvia = 0;
  let ultima = null;
  for (const [fecha, mm] of porDia) {
    total += mm;
    if (mm > 0) {
      diasConLluvia += 1;
      if (!ultima || fecha > ultima.fecha) ultima = { fecha, mm: redondear(mm) };
    }
  }
  return { mm: redondear(total), conDato: true, semanas, semanasConDato, diasConLluvia, ultima };
}

// La lámina media de la estancia: el promedio de los potreros con dato,
// ponderado por hectáreas. Un potrero sin hectáreas no pesa (pero cuenta para
// el mínimo y el máximo); si ninguno tiene, el promedio es simple.
// porPotrero: [{ hectareas, mm, conDato }]
export function mediaEstancia(porPotrero) {
  const con = (porPotrero ?? []).filter((p) => p.conDato && p.mm != null);
  if (!con.length) return { mm: null, min: null, max: null, potrerosConDato: 0 };
  const conHa = con.filter((p) => Number(p.hectareas) > 0);
  const mm = conHa.length
    ? conHa.reduce((s, p) => s + p.mm * Number(p.hectareas), 0) / conHa.reduce((s, p) => s + Number(p.hectareas), 0)
    : con.reduce((s, p) => s + p.mm, 0) / con.length;
  const valores = con.map((p) => p.mm);
  return { mm: redondear(mm), min: Math.min(...valores), max: Math.max(...valores), potrerosConDato: con.length };
}

// El agua caída, aproximada: 1 mm sobre 1 ha son 10 m³ (10.000 litros).
export function aguaCaidaM3(mm, hectareas) {
  if (mm == null || hectareas == null) return null;
  return Math.round(mm * Number(hectareas) * 10);
}
