// Historial: "Lo mío" y "Todo" (11/12, cambios del sábado §6). Con ?mio=1, la
// lista trae solo los movimientos y los eventos que cargó quien pregunta.
import { describe, expect, it } from 'vitest';
import { BOB, PECUARIA_TODO, loggedAgent, useTestDatabase, usuarioCon } from './helpers.js';
import { prepararCampo } from './pecuaria-helpers.js';

useTestDatabase();

const API = '/api/pecuaria';
const hoy = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Montevideo' });

describe('Historial: lo mío y todo', () => {
  it('?mio=1 trae solo lo que cargó el usuario; sin él, lo de todos', async () => {
    const base = await prepararCampo();
    const { potrero: P1, lote } = await base.potrero('8.1', { hectareas: 50, lotes: [['Lote A', 'Novillos', 40, 300]] });
    const { potrero: P2 } = await base.potrero('8.2', { hectareas: 40 });
    const { potrero: P3 } = await base.potrero('8.3', { hectareas: 30 });
    await usuarioCon(BOB, { permisos: PECUARIA_TODO, campoIds: [base.campo.id] });
    const bob = await loggedAgent(BOB);
    const tipos = Object.fromEntries((await base.agent.get(`${API}/tipos-movimiento`).expect(200)).body.map((t) => [t.clave, t]));

    // Alice mueve 10 al 8.2; Bob mueve 5 al 8.3 y anota una vacuna.
    await base.agent.post(`${API}/movimientos`).send({ loteOrigenId: lote['Lote A'].id, cabezas: 10, destinoPotreroId: P2.id, modo: 'NUEVO' }).expect(201);
    await bob.post(`${API}/movimientos`).send({ loteOrigenId: lote['Lote A'].id, cabezas: 5, destinoPotreroId: P3.id, modo: 'NUEVO' }).expect(201);
    await bob
      .post(`${API}/eventos-registro`)
      .send({ tipoId: tipos.VACUNA_AFTOSA.id, nivel: 'POTRERO', potreroIds: [P1.id], fecha: hoy(), datos: { producto: 'Bivalente' } })
      .expect(201);

    const todo = (await bob.get(`${API}/campos/${base.campo.id}/movimientos`).query({ ver: 'todo' }).expect(200)).body;
    expect(todo.movimientos).toHaveLength(2);
    expect(todo.eventos).toHaveLength(1);

    const mio = (await bob.get(`${API}/campos/${base.campo.id}/movimientos`).query({ ver: 'todo', mio: '1' }).expect(200)).body;
    expect(mio.movimientos.map((m) => m.cabezas)).toEqual([5]);
    expect(mio.eventos).toHaveLength(1);
    expect(mio.resumen).toMatchObject({ movimientos: 1, cabezas: 5 });

    const deAlice = (await base.agent.get(`${API}/movimientos`).query({ ver: 'todo', mio: '1' }).expect(200)).body;
    expect(deAlice.movimientos.map((m) => m.cabezas)).toEqual([10]);
    expect(deAlice.eventos).toEqual([]);

    await bob.get(`${API}/movimientos`).query({ mio: 'si' }).expect(400);
  });
});
