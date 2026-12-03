// Los eventos de la Manga en la ficha de cada potrero (Diego, 01/12): lo que
// se les hizo en la Manga a los animales figura en el potrero del que salieron
// y en el que llegaron (aunque en la Manga se hayan apartado), en la sección
// Eventos y en la fila del movimiento (ida o vuelta).
// Datos ficticios (Estancia Ejemplo).
import { describe, expect, it } from 'vitest';
import { prisma } from '../src/db.js';
import { useTestDatabase } from './helpers.js';
import { prepararOperaciones, tipoPorClave } from './operaciones-helpers.js';

useTestDatabase();

const API = '/api/pecuaria';
const historial = async (agent, potreroId) => (await agent.get(`${API}/potreros/${potreroId}/historial`).expect(200)).body;

// 8.1 → Manga (120), vacuna en la Manga, se apartan 5 (cambio de lote) y se pesan,
// 115 van a 12 y los 5 vuelven a 8.1.
async function ejemplo() {
  const ctx = await prepararOperaciones();
  const { agent, A, P81, P12, mangaEJ } = ctx;
  const { body } = await agent.post(`${API}/movimientos`).send({ loteOrigenId: A.id, cabezas: 120, porManga: true }).expect(201);
  const id = body.operacion.id;
  const vacuna = await tipoPorClave('VACUNA_AFTOSA');
  await agent.post(`${API}/eventos-registro`).send({ tipoId: vacuna.id, lineas: [{ loteId: A.id }] }).expect(201);
  // Un aparte dentro de la Manga: 5 a otro grupo del mismo lote (lotes en
  // grupos: en la Manga se aparta cambiando la categoría).
  const { body: aparte } = await agent
    .post(`${API}/movimientos`)
    .send({ loteOrigenId: A.id, cabezas: 5, destinoPotreroId: mangaEJ.id, modo: 'NUEVO', mismoLote: true, categoriaId: ctx.cat.Novillos })
    .expect(201);
  const apartados = await prisma.lote.findUnique({ where: { id: aparte.movimiento.loteDestinoId } });
  const pesada = await tipoPorClave('PESADA');
  await agent.post(`${API}/eventos-registro`).send({ tipoId: pesada.id, lineas: [{ loteId: apartados.id, pesoPromedioKg: 190 }] }).expect(201);
  await agent
    .post(`${API}/operaciones/${id}/sacar`)
    .send({
      partes: [
        { loteId: A.id, cabezas: 115, destinoPotreroId: P12.id },
        { loteId: apartados.id, cabezas: 5, destinoPotreroId: P81.id },
      ],
    })
    .expect(201);
  return { ...ctx, id };
}

describe('los eventos de la Manga en la ficha del potrero', () => {
  it('el de origen y el de destino los muestran, con la operación; uno ajeno no', async () => {
    const { agent, id, P81, P12, P55 } = await ejemplo();

    const h81 = await historial(agent, P81.id);
    const eventos81 = h81.eventos.filter((e) => e.enLaManga);
    expect(eventos81.map((e) => e.tipo.nombre).sort()).toEqual(['Pesada', 'Vacuna aftosa']);
    expect(eventos81.every((e) => e.operacionId === id)).toBe(true);
    // La salida a la Manga (los 120) dice las dos; la vuelta de los 5, la vacuna y su pesada.
    const conManga81 = h81.versiones.filter((v) => v.enLaManga);
    expect(conManga81).toHaveLength(2);
    for (const v of conManga81) expect(v.enLaManga.sort()).toEqual(['Pesada', 'Vacuna aftosa']);

    // A 12 llegaron 115 del lote vacunado: la vacuna sí; la pesada (de los 5 apartados) no.
    const h12 = await historial(agent, P12.id);
    expect(h12.eventos.filter((e) => e.enLaManga).map((e) => e.tipo.nombre)).toEqual(['Vacuna aftosa']);
    expect(h12.versiones.find((v) => v.enLaManga).enLaManga).toEqual(['Vacuna aftosa']);

    // P 55 no tuvo nada que ver.
    const h55 = await historial(agent, P55.id);
    expect(h55.eventos).toEqual([]);
    expect(h55.versiones.every((v) => !v.enLaManga)).toBe(true);
  });

  it('un evento anulado en la Manga ya no figura', async () => {
    const ctx = await prepararOperaciones();
    const { agent, A, P81 } = ctx;
    await agent.post(`${API}/movimientos`).send({ loteOrigenId: A.id, cabezas: 120, porManga: true }).expect(201);
    const vacuna = await tipoPorClave('VACUNA_AFTOSA');
    const { body: ev } = await agent.post(`${API}/eventos-registro`).send({ tipoId: vacuna.id, lineas: [{ loteId: A.id }] }).expect(201);
    expect((await historial(agent, P81.id)).eventos.filter((e) => e.enLaManga)).toHaveLength(1);
    await prisma.eventoRegistro.updateMany({ where: { grupoId: ev.grupoId }, data: { anulado: true } });
    const h = await historial(agent, P81.id);
    expect(h.eventos.filter((e) => e.enLaManga)).toEqual([]);
    expect(h.versiones.every((v) => !v.enLaManga)).toBe(true);
  });
});
