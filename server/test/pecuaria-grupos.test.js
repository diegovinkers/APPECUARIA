// Lotes con número fijo, repartidos en grupos (plan 2026-12-02-lotes-grupos).
// Un grupo es lote + lugar + estado en el proceso + categoría. Mover, la Manga
// o cambiar la categoría nunca crean un lote: crean o juntan grupos del mismo
// lote, que muestran su número.
import { describe, expect, it } from 'vitest';
import { prisma } from '../src/db.js';
import { useTestDatabase } from './helpers.js';
import { prepararCampo, sinErroresDeStock, ultimoLote } from './pecuaria-helpers.js';

useTestDatabase();

const API = '/api/pecuaria';

// Potrero 1 con el lote A (500 terneros, 180 kg); potreros 2 y 3 vacíos.
async function preparar() {
  const base = await prepararCampo();
  const { potrero: P1, lote: l1 } = await base.potrero('1', { hectareas: 50, lotes: [['A', 'Terneros', 500, 180]] });
  const { potrero: P2 } = await base.potrero('2', { hectareas: 40 });
  const { potrero: P3 } = await base.potrero('3', { hectareas: 30 });
  return { ...base, P1, P2, P3, A: l1.A };
}

const mover = (agent, body) => agent.post(`${API}/movimientos`).send({ fecha: '2026-11-14', ...body });
const lineas = async (agent, potrero) => (await agent.get(`${API}/potreros/${potrero.id}`).expect(200)).body.stock?.lineas ?? [];
const numerosGastados = async () => (await prisma.zafra.findMany({ select: { ultimoNumero: true } })).reduce((s, z) => s + z.ultimoNumero, 0);

describe('una parte es un grupo del mismo lote', () => {
  it('lleva el número del lote y no gasta un número nuevo', async () => {
    const { agent, A, P2 } = await preparar();
    const antes = await numerosGastados();
    const { body } = await mover(agent, { modo: 'NUEVO', mismoLote: true, loteOrigenId: A.id, cabezas: 100, destinoPotreroId: P2.id }).expect(201);
    const g = await ultimoLote({ potreroId: P2.id });
    expect(g).toMatchObject({ raizId: A.id, nombre: A.nombre, zafraId: A.zafraId, numero: A.numero, activo: true });
    expect(body.movimiento).toMatchObject({ loteOrigen: A.nombre, loteDestino: A.nombre, cabezas: 100 });
    expect(await numerosGastados()).toBe(antes);
    expect((await lineas(agent, P2)).map((l) => [l.lote, l.cabezas])).toEqual([[A.nombre, 100]]);
    await sinErroresDeStock();
  });

  it('el apodo es del lote: cambiarlo desde un grupo lo cambia en todos', async () => {
    const { agent, A, P2, P3 } = await preparar();
    await mover(agent, { modo: 'NUEVO', mismoLote: true, loteOrigenId: A.id, cabezas: 100, destinoPotreroId: P2.id }).expect(201);
    await mover(agent, { modo: 'NUEVO', mismoLote: true, loteOrigenId: A.id, cabezas: 50, destinoPotreroId: P3.id }).expect(201);
    const enP3 = await ultimoLote({ potreroId: P3.id });
    await agent.patch(`${API}/lotes/${enP3.id}`).send({ nombre: 'Cabaña' }).expect(200);
    const todos = await prisma.lote.findMany({ where: { OR: [{ id: A.id }, { raizId: A.id }] }, select: { nombre: true } });
    expect(todos.map((l) => l.nombre)).toEqual(['Cabaña', 'Cabaña', 'Cabaña']);
    // Vacío: vuelve al número, en todos.
    await agent.patch(`${API}/lotes/${A.id}`).send({ nombre: '' }).expect(200);
    const auto = await prisma.lote.findMany({ where: { OR: [{ id: A.id }, { raizId: A.id }] }, select: { nombre: true } });
    expect(new Set(auto.map((l) => l.nombre)).size).toBe(1);
    expect(auto[0].nombre).toMatch(/^\d{2}-\d{2,}$/);
  });

  it('un apodo de otro lote sigue sin poder repetirse', async () => {
    const { agent, A, base } = await preparar().then((b) => ({ ...b, base: b }));
    const { lote } = await base.potrero('4', { hectareas: 10, lotes: [['B', 'Terneras', 20, 150]] });
    const r = await agent.patch(`${API}/lotes/${lote.B.id}`).send({ nombre: A.nombre }).expect(409);
    expect(r.body.errors[0]).toMatch(/Ya existe un lote/);
  });
});
