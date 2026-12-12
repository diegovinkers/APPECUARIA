// Operaciones, fase 2, tarea 3: lo ya cargado pasa a operaciones cerradas sin
// que cambie el stock (diseño 2026-11-30-operaciones §5.3).
import { describe, expect, it } from 'vitest';
import { prisma } from '../src/db.js';
import { useTestDatabase } from './helpers.js';
import { prepararOperaciones, quiet, tipoPorClave } from './operaciones-helpers.js';
import { envolverLoYaCargado } from '../src/pecuaria/operaciones.migracion.js';

useTestDatabase();

const API = '/api/pecuaria';

// Cada potrero (su última versión) y cada lote, y cuántas versiones hay.
async function foto() {
  const potreros = await prisma.potrero.findMany({ select: { id: true }, orderBy: { id: 'asc' } });
  const ultimas = [];
  for (const p of potreros) {
    const v = await prisma.versionStock.findFirst({
      where: { potreroId: p.id },
      orderBy: [{ fecha: 'desc' }, { id: 'desc' }],
      include: { lineas: { orderBy: { loteId: 'asc' } } },
    });
    ultimas.push([p.id, (v?.lineas ?? []).map((l) => [l.loteId, l.categoriaId, l.cabezas, l.pesoPromedioKg == null ? null : Number(l.pesoPromedioKg)])]);
  }
  const lotes = await prisma.lote.findMany({ select: { id: true, activo: true, potreroId: true, categoriaId: true, campoId: true }, orderBy: { id: 'asc' } });
  return { ultimas, lotes, versiones: await prisma.versionStock.count() };
}

describe('envolverLoYaCargado', () => {
  it('envuelve lo ya cargado sin cambiar el stock y se puede repetir', async () => {
    const { agent, cat, A, P12, P55 } = await prepararOperaciones();
    // Lo cargado: un mover, un mover revertido, un múltiple de 2 pasos, una compra y una pesada a dos lotes.
    await agent.post(`${API}/movimientos`).send({ loteOrigenId: A.id, cabezas: 10, destinoPotreroId: P12.id, modo: 'NUEVO', mismoLote: true }).expect(201);
    const { body: revertido } = await agent.post(`${API}/movimientos`).send({ loteOrigenId: A.id, cabezas: 5, destinoPotreroId: P55.id, modo: 'NUEVO', mismoLote: true }).expect(201);
    await agent.post(`${API}/movimientos/${revertido.movimiento.id}/revertir`).send({ motivo: 'Prueba' }).expect(201);
    const { body: multiple } = await agent
      .post(`${API}/movimientos/multiple`)
      .send({
        pasos: [
          { loteOrigenId: A.id, cabezas: 20, destinoPotreroId: P55.id, modo: 'NUEVO', mismoLote: true },
          { loteOrigenId: A.id, cabezas: 30, destinoPotreroId: P55.id, modo: 'NUEVO', nuevoLote: { categoriaId: cat.Terneros } },
        ],
      })
      .expect(201);
    const compra = await tipoPorClave('COMPRA');
    await agent.post(`${API}/entradas-salidas`).send({ tipoId: compra.id, guia: 'G-1', potreroId: P12.id, lineas: [{ cabezas: 8, nuevoLote: { categoriaId: cat.Vacas } }] }).expect(201);
    const pesada = await tipoPorClave('PESADA');
    const lotes12 = await prisma.lote.findMany({ where: { potreroId: P12.id, activo: true } });
    await agent.post(`${API}/eventos-registro`).send({ tipoId: pesada.id, lineas: lotes12.map((l) => ({ loteId: l.id, pesoPromedioKg: 200 })) }).expect(201);

    // Como antes de la fase 2: sin operaciones sueltas ni pasos.
    const sueltas = (await prisma.eventoMovimiento.findMany({ where: { OR: [{ tipo: 'SIMPLE' }, { tipo: 'REVERSION' }] }, select: { id: true } })).map((e) => e.id);
    await prisma.movimiento.updateMany({ where: { eventoId: { in: sueltas } }, data: { eventoId: null, paso: null } });
    await prisma.eventoRegistro.updateMany({ where: { eventoId: { in: sueltas } }, data: { eventoId: null, paso: null } });
    await prisma.eventoMovimiento.updateMany({ where: { tipo: 'REVERSION' }, data: { revierteAId: null } });
    await prisma.eventoMovimiento.deleteMany({ where: { id: { in: sueltas } } });
    await prisma.movimiento.updateMany({ where: { eventoId: multiple.evento.id }, data: { paso: null } });
    await prisma.eventoMovimiento.update({ where: { id: multiple.evento.id }, data: { titulo: null } });

    const antes = await foto();
    expect(await envolverLoYaCargado(prisma, quiet)).toEqual({ movimientos: 3, reversiones: 1, eventos: 1, pasos: 2 });
    expect(await foto()).toEqual(antes);

    expect(await prisma.movimiento.count({ where: { eventoId: null } })).toBe(0);
    expect(await prisma.eventoRegistro.count({ where: { eventoId: null, procesoId: null } })).toBe(0);
    const delMultiple = await prisma.movimiento.findMany({ where: { eventoId: multiple.evento.id }, orderBy: { id: 'asc' } });
    expect(delMultiple.map((m) => m.paso)).toEqual([1, 2]);
    expect((await prisma.eventoMovimiento.findUnique({ where: { id: multiple.evento.id } })).titulo).toBe('Movimiento múltiple');

    const mov = await prisma.movimiento.findUnique({ where: { id: revertido.movimiento.id }, include: { evento: true } });
    const reversion = await prisma.movimiento.findFirst({ where: { revierteAId: mov.id }, include: { evento: true } });
    expect(mov.evento).toMatchObject({ tipo: 'SIMPLE', estado: 'CERRADA' });
    expect(reversion.evento).toMatchObject({ tipo: 'REVERSION', revierteAId: mov.eventoId });
    expect(reversion.paso).toBe(1);
    const compraOp = await prisma.movimiento.findFirst({ where: { modo: 'ENTRADA' }, include: { evento: true } });
    expect(compraOp.evento.titulo).toBe('Entrada (compra)');

    expect(await envolverLoYaCargado(prisma, quiet)).toEqual({ movimientos: 0, reversiones: 0, eventos: 0, pasos: 0 });
    expect(await foto()).toEqual(antes);
  });
});
