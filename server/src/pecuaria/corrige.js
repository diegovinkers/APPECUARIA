// G3 (docs/DIAGNOSTICO_LOTES_PARTIDAS.md): lo de antes no se edita; se carga un
// ajuste hoy que dice qué corrige (corrige_a_id). Sin pantalla todavía.
import { badRequest } from '../errors.js';

// El id de lo que se corrige (un movimiento o un registro de evento), si existe.
export async function controlarCorrigeA(db, que, id) {
  if (id == null) return null;
  const ya = que === 'movimiento' ? await db.movimiento.findUnique({ where: { id }, select: { id: true } }) : await db.eventoRegistro.findUnique({ where: { id }, select: { id: true } });
  if (!ya) throw badRequest(que === 'movimiento' ? 'El movimiento que se corrige no existe' : 'El registro que se corrige no existe');
  return id;
}
