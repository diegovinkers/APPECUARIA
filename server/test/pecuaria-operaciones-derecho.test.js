// Operaciones, fase 2, tarea 2: derecho, todo es una operación de un paso.
import { describe, expect, it } from 'vitest';
import { prisma } from '../src/db.js';
import { useTestDatabase } from './helpers.js';
import { prepararOperaciones, stock, tipoPorClave } from './operaciones-helpers.js';

useTestDatabase();

const API = '/api/pecuaria';
const operacionDe = (eventoId) => prisma.eventoMovimiento.findUnique({ where: { id: eventoId } });

describe('derecho', () => {
  it('mover derecho deja una operación SIMPLE cerrada con un paso', async () => {
    const { agent, campo, A, P12 } = await prepararOperaciones();
    const { body } = await agent.post(`${API}/movimientos`).send({ loteOrigenId: A.id, cabezas: 20, destinoPotreroId: P12.id, modo: 'NUEVO', mismoLote: true }).expect(201);
    expect(body.operacion).toMatchObject({ tipo: 'SIMPLE', estado: 'CERRADA' });
    const m = await prisma.movimiento.findUnique({ where: { id: body.movimiento.id } });
    expect(m.paso).toBe(1);
    expect(m.eventoId).toBe(body.operacion.id);
    const lista = (await agent.get(`${API}/campos/${campo.id}/movimientos`).expect(200)).body;
    expect(lista.movimientos[0]).toMatchObject({ evento: null, operacion: { id: body.operacion.id, tipo: 'SIMPLE', estado: 'CERRADA' } });
  });

  it('el múltiple numera sus pasos', async () => {
    const { agent, A, P12, P55 } = await prepararOperaciones();
    const { body } = await agent
      .post(`${API}/movimientos/multiple`)
      .send({
        pasos: [
          { loteOrigenId: A.id, cabezas: 20, destinoPotreroId: P12.id, modo: 'NUEVO', mismoLote: true },
          { loteOrigenId: A.id, cabezas: 30, destinoPotreroId: P55.id, modo: 'NUEVO', mismoLote: true },
        ],
      })
      .expect(201);
    const movs = await prisma.movimiento.findMany({ where: { eventoId: body.evento.id }, orderBy: { id: 'asc' } });
    expect(movs.map((m) => m.paso)).toEqual([1, 2]);
    expect((await operacionDe(body.evento.id)).titulo).toBe('Movimiento múltiple');
    expect(body.operacion).toMatchObject({ id: body.evento.id, tipo: 'MULTIPLE', estado: 'CERRADA' });
  });

  it('una entrada y un evento derecho también son operaciones', async () => {
    const { agent, cat, A, P55 } = await prepararOperaciones();
    const compra = await tipoPorClave('COMPRA');
    const { body: e } = await agent
      .post(`${API}/entradas-salidas`)
      .send({ tipoId: compra.id, guia: 'G-1', potreroId: P55.id, lineas: [{ cabezas: 30, nuevoLote: { categoriaId: cat.Terneros } }] })
      .expect(201);
    expect(e.operacion).toMatchObject({ tipo: 'SIMPLE', estado: 'CERRADA', titulo: 'Llegada (compra)' });
    expect((await prisma.movimiento.findUnique({ where: { id: e.movimientos[0].id } })).paso).toBe(1);

    const pesada = await tipoPorClave('PESADA');
    const { body: ev } = await agent.post(`${API}/eventos-registro`).send({ tipoId: pesada.id, lineas: [{ loteId: A.id, pesoPromedioKg: 190 }] }).expect(201);
    expect(ev.operacion).toMatchObject({ tipo: 'SIMPLE', estado: 'CERRADA', titulo: 'Pesada' });
    const regs = await prisma.eventoRegistro.findMany({ where: { grupoId: ev.grupoId } });
    expect(regs.map((r) => [r.eventoId, r.paso])).toEqual([[ev.operacion.id, 1]]);
    expect(ev.eventos[0].operacion).toMatchObject({ id: ev.operacion.id, tipo: 'SIMPLE' });
  });

  it('revertir un movimiento suelto crea una operación REVERSION', async () => {
    const { agent, A, P81, P12 } = await prepararOperaciones();
    const { body } = await agent.post(`${API}/movimientos`).send({ loteOrigenId: A.id, cabezas: 120, destinoPotreroId: P12.id, modo: 'ENTERO' }).expect(201);
    await agent.post(`${API}/movimientos/${body.movimiento.id}/revertir`).send({ motivo: 'Prueba' }).expect(201);
    expect(await stock(P81.id)).toEqual([['Terneros 8.1', 'Terneros', 120]]);
    expect(await stock(P12.id)).toEqual([]);
    const rev = await prisma.eventoMovimiento.findFirst({ where: { tipo: 'REVERSION', revierteAId: body.operacion.id } });
    expect(rev).not.toBeNull();
    const m = await prisma.movimiento.findFirst({ where: { revierteAId: body.movimiento.id } });
    expect([m.eventoId, m.paso]).toEqual([rev.id, 1]);
  });

  it('un paso de un múltiple no se revierte suelto', async () => {
    const { agent, A, P12, P55 } = await prepararOperaciones();
    const { body } = await agent
      .post(`${API}/movimientos/multiple`)
      .send({
        pasos: [
          { loteOrigenId: A.id, cabezas: 20, destinoPotreroId: P12.id, modo: 'NUEVO', mismoLote: true },
          { loteOrigenId: A.id, cabezas: 30, destinoPotreroId: P55.id, modo: 'NUEVO', mismoLote: true },
        ],
      })
      .expect(201);
    const m = await prisma.movimiento.findFirst({ where: { eventoId: body.evento.id } });
    const { body: err } = await agent.post(`${API}/movimientos/${m.id}/revertir`).send({ motivo: 'Prueba' }).expect(400);
    expect(err.errors[0]).toBe(`Este movimiento es parte de la operación #${body.evento.id}: revertí la operación entera`);
  });

  it('los anclas de procesos no quedan en una operación', async () => {
    const { agent, potrero } = await prepararOperaciones();
    const { lote } = await potrero('P8', { hectareas: 80, usoNombre: 'Campo natural', lotes: [['Vacas P8', 'Vacas', 100, 420]] });
    await agent
      .post(`${API}/procesos`)
      .send({ fecha: '2026-11-15', modalidad: 'TOROS', toros: 2, lineas: [{ loteId: lote['Vacas P8'].id }] })
      .expect(201);
    const anclas = await prisma.eventoRegistro.findMany({ where: { procesoId: { not: null } } });
    expect(anclas.length).toBeGreaterThan(0);
    expect(anclas.every((r) => r.eventoId === null)).toBe(true);
  });
});
