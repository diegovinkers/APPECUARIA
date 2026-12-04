// El filtro de raza de arriba en las listas (04/12, fase 3 del plan
// docs/superpowers/plans/2026-12-04-raza-sin-mezcla.md): Operaciones,
// Procesos y la Manga. Lo que no se ve no se toca.
import { describe, expect, it } from 'vitest';
import { prepararOperaciones } from './operaciones-helpers.js';

const API = '/api/pecuaria';

import { useTestDatabase } from './helpers.js';
useTestDatabase();

// EJ: 8.1 (120 Terneros, General) y W (20 Vacas Wagyu), con su Manga.
async function preparar() {
  const base = await prepararOperaciones();
  base.cat['Vacas Wagyu'] = (await base.agent.post(`${API}/categorias`).send({ nombre: 'Vacas Wagyu' }).expect(201)).body.id;
  const W = await base.potrero('W', { hectareas: 50, usoNombre: 'Campo natural', lotes: [['W wagyu', 'Vacas Wagyu', 20, 500]] });
  return { ...base, W: W.potrero, loteW: W.lote['W wagyu'] };
}

describe('operaciones con ?raza=', () => {
  it('cada raza ve solo las operaciones de sus animales; la Manga dice la raza de cada lote', async () => {
    const { agent, campo, P12, A, W, loteW } = await preparar();
    // Wagyu por la Manga y de vuelta (cerrada); después General a la Manga (abierta).
    const { body: wagyu } = await agent.post(`${API}/movimientos`).send({ loteOrigenId: loteW.id, cabezas: 20, porManga: true }).expect(201);
    await agent.post(`${API}/operaciones/${wagyu.operacion.id}/sacar`).send({ partes: [{ loteId: loteW.id, cabezas: 20, destinoPotreroId: W.id }] }).expect(201);
    const { body: general } = await agent.post(`${API}/movimientos`).send({ loteOrigenId: A.id, cabezas: 30, porManga: true }).expect(201);

    const todo = (await agent.get(`${API}/operaciones?campoId=${campo.id}`).expect(200)).body;
    expect(todo.abiertas.map((o) => o.id)).toEqual([general.operacion.id]);
    expect(todo.cerradas.map((o) => o.id)).toEqual([wagyu.operacion.id]);

    const soloW = (await agent.get(`${API}/operaciones?campoId=${campo.id}&raza=WAGYU`).expect(200)).body;
    expect(soloW.abiertas).toEqual([]);
    expect(soloW.cerradas.map((o) => o.id)).toEqual([wagyu.operacion.id]);

    const soloG = (await agent.get(`${API}/operaciones?campoId=${campo.id}&raza=GENERAL`).expect(200)).body;
    expect(soloG.abiertas.map((o) => o.id)).toEqual([general.operacion.id]);
    expect(soloG.cerradas).toEqual([]);

    const manga = (await agent.get(`${API}/campos/${campo.id}/manga`).expect(200)).body;
    expect(manga.operaciones.flatMap((g) => g.lotes.map((l) => l.raza))).toEqual(['GENERAL']);
    // P12 no se usó: sigue vacío.
    expect(P12.id).toBeTruthy();
  });

  it('una raza que no existe: 400', async () => {
    const { agent } = await preparar();
    await agent.get(`${API}/operaciones?raza=ANGUS`).expect(400);
  });
});

describe('procesos con ?raza=', () => {
  it('cada raza ve solo los procesos con lotes de esa raza', async () => {
    const { agent, potrero, loteW } = await preparar();
    const { lote } = await potrero('P8', { hectareas: 80, usoNombre: 'Campo natural', lotes: [['Vacas P8', 'Vacas', 100, 420]] });
    const { body: pg } = await agent.post(`${API}/procesos`).send({ fecha: '2026-11-15', modalidad: 'TOROS', toros: 2, lineas: [{ loteId: lote['Vacas P8'].id }] }).expect(201);
    const { body: pw } = await agent.post(`${API}/procesos`).send({ fecha: '2026-11-15', modalidad: 'TOROS', toros: 1, lineas: [{ loteId: loteW.id }] }).expect(201);
    const ids = (b) => (b.procesos ?? b).map((p) => p.id).sort();
    const idDe = (b) => b.proceso?.id ?? b.id;

    const todo = (await agent.get(`${API}/procesos`).expect(200)).body;
    expect(ids(todo)).toEqual([idDe(pg), idDe(pw)].sort());
    expect(ids((await agent.get(`${API}/procesos?raza=WAGYU`).expect(200)).body)).toEqual([idDe(pw)]);
    expect(ids((await agent.get(`${API}/procesos?raza=GENERAL`).expect(200)).body)).toEqual([idDe(pg)]);
  });
});
