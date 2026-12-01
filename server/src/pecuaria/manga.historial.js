// Lo que se les hizo en la Manga a los animales de un potrero (Diego, 01/12):
// un evento anotado en la Manga (una vacuna, una pesada) tiene que figurar en
// la ficha del potrero del que salieron los animales y en la del potrero al
// que llegaron, aunque en la Manga se hayan apartado en otros lotes.
//
// Se sigue a los animales con el tiempo:
//   - los que SALIERON del potrero a la Manga: hacia adelante, el lote al que
//     llegaron y los apartes que se hicieron después, con los eventos de
//     después de su llegada;
//   - los que LLEGARON al potrero desde la Manga: hacia atrás, el lote del que
//     salieron y los lotes de los que se apartaron antes, con los eventos de
//     antes de su salida.
// Así, a un potrero no le toca la pesada de unos apartados que nunca fueron ahí.
import { prisma } from '../db.js';
import { esManga } from './manga.js';

const VACIO = { porMovimiento: new Map(), eventoIds: [], operacionDe: new Map() };
const t = (fecha) => new Date(fecha).getTime();

// movimientos: los del potrero que se ven (sin reversiones ni revertidos), con
// potreroOrigen / potreroDestino { tipo }, eventoId (la operación) y creadoEn.
// Devuelve:
//   porMovimiento: Map(movimientoId → ['Vacuna aftosa', ...]) lo que se les
//     hizo en la Manga a los animales de ese movimiento (ida o vuelta);
//   eventoIds: todos esos eventos, para la sección Eventos del potrero;
//   operacionDe: Map(eventoId → operación), para el enlace.
export async function eventosEnLaManga(potreroId, movimientos) {
  const viaManga = movimientos.filter(
    (m) =>
      m.eventoId != null &&
      ((m.potreroOrigenId === potreroId && esManga(m.potreroDestino)) || (m.potreroDestinoId === potreroId && esManga(m.potreroOrigen))),
  );
  if (!viaManga.length) return VACIO;
  const ops = [...new Set(viaManga.map((m) => m.eventoId))];
  const [internos, eventos] = await Promise.all([
    // Lo que se movió dentro de la Manga (apartes) o de una Manga a otra (viaje).
    prisma.movimiento.findMany({
      where: { eventoId: { in: ops }, modo: { not: 'REVERSION' }, revertidoPor: null, potreroOrigen: { tipo: 'MANGA' }, potreroDestino: { tipo: 'MANGA' } },
      select: { eventoId: true, loteOrigenId: true, loteDestinoId: true, creadoEn: true },
      orderBy: { id: 'asc' },
    }),
    prisma.eventoRegistro.findMany({
      where: { eventoId: { in: ops }, anulado: false, potrero: { tipo: 'MANGA' } },
      select: { id: true, eventoId: true, loteId: true, creadoEn: true, tipo: { select: { nombre: true } } },
      orderBy: [{ fecha: 'asc' }, { id: 'asc' }],
    }),
  ]);

  const porMovimiento = new Map();
  const ids = new Set();
  const operacionDe = new Map();
  for (const m of viaManga) {
    const ida = m.potreroOrigenId === potreroId;
    const deLaOp = internos.filter((x) => x.eventoId === m.eventoId);
    // lote → desde cuándo (ida) o hasta cuándo (vuelta) cuentan sus eventos.
    const limite = new Map();
    const semilla = ida ? m.loteDestinoId : m.loteOrigenId;
    if (semilla == null) continue;
    limite.set(semilla, t(m.creadoEn));
    for (let cambio = true; cambio; ) {
      cambio = false;
      for (const x of deLaOp) {
        const cuando = t(x.creadoEn);
        if (ida) {
          // Un aparte después de que llegaron: los apartados también son suyos.
          const d = limite.get(x.loteOrigenId);
          if (d != null && cuando >= d && x.loteDestinoId != null && !(limite.get(x.loteDestinoId) <= cuando)) {
            limite.set(x.loteDestinoId, cuando);
            cambio = true;
          }
        } else {
          // De dónde se apartaron antes de salir: lo que les hicieron ahí antes del aparte.
          const h = limite.get(x.loteDestinoId);
          if (h != null && cuando <= h && x.loteOrigenId != null && !(limite.get(x.loteOrigenId) >= cuando)) {
            limite.set(x.loteOrigenId, cuando);
            cambio = true;
          }
        }
      }
    }
    const suyos = eventos.filter((e) => {
      if (e.eventoId !== m.eventoId || !limite.has(e.loteId)) return false;
      const cuando = t(e.creadoEn);
      return ida ? cuando >= limite.get(e.loteId) : cuando <= limite.get(e.loteId);
    });
    if (!suyos.length) continue;
    porMovimiento.set(m.id, [...new Set(suyos.map((e) => e.tipo.nombre))]);
    for (const e of suyos) {
      ids.add(e.id);
      operacionDe.set(e.id, e.eventoId);
    }
  }
  return { porMovimiento, eventoIds: [...ids], operacionDe };
}
