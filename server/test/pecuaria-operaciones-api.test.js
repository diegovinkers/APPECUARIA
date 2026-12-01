// Operaciones, fase 2, tarea 9: la lista y la ficha (diseño 2026-11-30-operaciones §6.10 y §7.2).
import { describe, expect, it } from 'vitest';
import { prisma } from '../src/db.js';
import { BOB, PECUARIA_TODO, loggedAgent, useTestDatabase, usuarioCon } from './helpers.js';
import { dia } from './pecuaria-helpers.js';
import { prepararOperaciones, tipoPorClave } from './operaciones-helpers.js';

useTestDatabase();

const API = '/api/pecuaria';

describe('lista', () => {
  it('abiertas arriba; cerradas solo las de varios pasos', async () => {
    const { agent, potrero, A, P12, P55 } = await prepararOperaciones();
    const { body: simple } = await agent.post(`${API}/movimientos`).send({ loteOrigenId: A.id, cabezas: 10, destinoPotreroId: P12.id, modo: 'NUEVO', mismoLote: true }).expect(201);
    const { body: abierta } = await agent.post(`${API}/movimientos`).send({ loteOrigenId: A.id, cabezas: 20, porManga: true }).expect(201);
    const { lote } = await potrero('9', { hectareas: 20, usoNombre: 'Campo natural', lotes: [['Terneros 9', 'Terneros', 5, 170]] });
    const { body: cerrada } = await agent.post(`${API}/movimientos`).send({ loteOrigenId: lote['Terneros 9'].id, cabezas: 5, porManga: true }).expect(201);
    await agent.post(`${API}/operaciones/${cerrada.operacion.id}/sacar`).send({ partes: [{ loteId: lote['Terneros 9'].id, cabezas: 5, destinoPotreroId: P55.id }] }).expect(201);
    const { body: multiple } = await agent
      .post(`${API}/movimientos/multiple`)
      .send({ pasos: [{ loteOrigenId: A.id, cabezas: 3, destinoPotreroId: P55.id, modo: 'NUEVO', mismoLote: true }] })
      .expect(201);

    const { body } = await agent.get(`${API}/operaciones`).expect(200);
    expect(body.abiertas.map((o) => o.id)).toEqual([abierta.operacion.id]);
    expect(body.abiertas[0]).toMatchObject({ tipo: 'MANGA', estado: 'ABIERTA', titulo: 'En la Manga', cabezasEnManga: 20, pasos: 1, campo: { sigla: 'EJ' } });
    expect(body.abiertas[0].desde).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(body.cerradas.map((o) => o.id).sort()).toEqual([cerrada.operacion.id, multiple.evento.id].sort());
    expect(body.cerradas.map((o) => o.id)).not.toContain(simple.operacion.id);
    expect(body).toMatchObject({ pagina: 1, paginas: 1, total: 2 });
    const soloAbiertas = (await agent.get(`${API}/operaciones?estado=ABIERTA`).expect(200)).body;
    expect(soloAbiertas.cerradas).toEqual([]);
  });

  it('paginado de a 50', async () => {
    const { agent, campo } = await prepararOperaciones();
    await prisma.eventoMovimiento.createMany({
      data: Array.from({ length: 55 }, (_, i) => ({ tipo: 'MULTIPLE', campoId: campo.id, fecha: dia('2026-11-01'), titulo: `Múltiple ${i}` })),
    });
    const uno = (await agent.get(`${API}/operaciones`).expect(200)).body;
    expect(uno).toMatchObject({ pagina: 1, paginas: 2, total: 55 });
    expect(uno.cerradas).toHaveLength(50);
    const dos = (await agent.get(`${API}/operaciones?pagina=2`).expect(200)).body;
    expect(dos.cerradas).toHaveLength(5);
  });

  it('entre campos se ve desde las dos estancias, y nada de una estancia que no se ve', async () => {
    const { agent, otro, A, P4 } = await prepararOperaciones();
    const { body: e } = await agent.post(`${API}/movimientos/entre-campos`).send({ loteOrigenId: A.id, cabezas: 120, modo: 'ENTERO', destinoPotreroId: P4.id }).expect(201);
    await usuarioCon(BOB, { permisos: PECUARIA_TODO, campoIds: [otro.id] });
    const bob = await loggedAgent(BOB);
    expect((await bob.get(`${API}/operaciones`).expect(200)).body.cerradas.map((o) => o.id)).toEqual([e.operacion.id]);
    await bob.get(`${API}/operaciones/${e.operacion.id}`).expect(200);
    const tercera = await prisma.campo.create({ data: { sigla: 'TR', nombre: 'Estancia Tercera' } });
    const carla = { usuario: 'carla', nombre: 'Carla Test', password: 'password789' };
    await usuarioCon(carla, { permisos: PECUARIA_TODO, campoIds: [tercera.id] });
    const c = await loggedAgent(carla);
    expect((await c.get(`${API}/operaciones`).expect(200)).body.cerradas).toEqual([]);
    await c.get(`${API}/operaciones/${e.operacion.id}`).expect(404);
  });
});

describe('ficha', () => {
  it('la ficha del #45 abierto: pasos, la Manga y las acciones', async () => {
    const { agent, A } = await prepararOperaciones();
    const { body: uno } = await agent.post(`${API}/movimientos`).send({ loteOrigenId: A.id, cabezas: 120, porManga: true }).expect(201);
    const vacuna = await tipoPorClave('VACUNA_AFTOSA');
    await agent.post(`${API}/eventos-registro`).send({ tipoId: vacuna.id, lineas: [{ loteId: A.id }] }).expect(201);
    const { body } = await agent.get(`${API}/operaciones/${uno.operacion.id}`).expect(200);
    expect(body).toMatchObject({ id: uno.operacion.id, estado: 'ABIERTA', titulo: 'Vacuna aftosa', cabezasEnManga: 120 });
    expect(body.pasos.map((p) => [p.paso, p.clase, p.cabezas, p.anulado])).toEqual([
      [1, 'A_MANGA', 120, false],
      [2, 'EVENTO', 120, false],
    ]);
    expect(body.pasos[0].renglones[0]).toMatchObject({ desde: '8.1', hasta: 'Manga', lote: 'Terneros 8.1', categoria: 'Terneros', cabezas: 120 });
    expect(body.enManga[0]).toMatchObject({ cabezas: 120, campo: { sigla: 'EJ' } });
    expect(body.acciones).toMatchObject({ puedeRevertir: true, puedeAnularUltimo: true });
    expect(body.acciones.salidas).toEqual([{ loteId: A.id, volverA: { potreroId: expect.any(Number), nombre: '8.1' } }]);
    await agent.get(`${API}/operaciones/999999`).expect(404);
  });
});
