// Operaciones, fase 2, tarea 8: revertir la operación entera y anular el
// último paso (diseño 2026-11-30-operaciones §6.6). En la Manga solo se
// tocan los lotes de la operación.
import { describe, expect, it } from 'vitest';
import { prisma } from '../src/db.js';
import { useTestDatabase } from './helpers.js';
import { auditoria } from './pecuaria-helpers.js';
import { prepararOperaciones, stock, tipoPorClave } from './operaciones-helpers.js';

useTestDatabase();

const API = '/api/pecuaria';
const op = (id) => prisma.eventoMovimiento.findUnique({ where: { id } });
const revertir = (agent, id, esperado = 201) => agent.post(`${API}/operaciones/${id}/revertir`).expect(esperado);
const anularUltimo = (agent, id, esperado = 201) => agent.post(`${API}/operaciones/${id}/anular-ultimo`).expect(esperado);

// El ejemplo #45: 8.1 → Manga, vacuna, 115 a 12 y 5 de vuelta a 8.1.
async function ejemplo45(ctx) {
  const { agent, A, P81, P12 } = ctx;
  const { body } = await agent.post(`${API}/movimientos`).send({ loteOrigenId: A.id, cabezas: 120, porManga: true }).expect(201);
  const vacuna = await tipoPorClave('VACUNA_AFTOSA');
  const { body: ev } = await agent.post(`${API}/eventos-registro`).send({ tipoId: vacuna.id, lineas: [{ loteId: A.id }] }).expect(201);
  await agent
    .post(`${API}/operaciones/${body.operacion.id}/sacar`)
    .send({
      partes: [
        { loteId: A.id, cabezas: 115, destinoPotreroId: P12.id },
        { loteId: A.id, cabezas: 5, destinoPotreroId: P81.id },
      ],
    })
    .expect(201);
  return { id: body.operacion.id, grupoVacuna: ev.grupoId };
}

async function compraPorLaManga(ctx, cabezas = 30) {
  const compra = await tipoPorClave('COMPRA');
  const { body } = await ctx.agent
    .post(`${API}/entradas-salidas`)
    .send({ tipoId: compra.id, guia: 'G-B', campoId: ctx.campo.id, porManga: true, lineas: [{ cabezas, nuevoLote: { categoriaId: ctx.cat.Vacas } }] })
    .expect(201);
  return body.operacion.id;
}

describe('revertir la operación entera', () => {
  it('revertir el #45 entero deja todo como antes', async () => {
    const ctx = await prepararOperaciones();
    const { id, grupoVacuna } = await ejemplo45(ctx);
    expect((await op(id)).estado).toBe('CERRADA');
    await revertir(ctx.agent, id);
    expect(await stock(ctx.P81.id)).toEqual([['Terneros 8.1', 'Terneros', 120]]);
    expect(await stock(ctx.P12.id)).toEqual([]);
    expect(await stock(ctx.mangaEJ.id)).toEqual([]);
    const regs = await prisma.eventoRegistro.findMany({ where: { grupoId: grupoVacuna } });
    expect(regs.every((r) => r.anulado)).toBe(true);
    expect((await op(id)).estado).toBe('CERRADA');
    const rev = await prisma.eventoMovimiento.findFirst({ where: { revierteAId: id } });
    expect(rev.tipo).toBe('REVERSION');
    const [a] = await auditoria('OPERACION_REVERTIDA');
    expect(a.detalle).toMatchObject({ operacionId: id, pasos: 3 });
    const { body } = await revertir(ctx.agent, id, 409);
    expect(body.errors[0]).toBe('Esta operación ya fue revertida');
  });

  it('revertir la #A no toca lo que la #B tiene en la Manga', async () => {
    const ctx = await prepararOperaciones();
    const { body: a } = await ctx.agent.post(`${API}/movimientos`).send({ loteOrigenId: ctx.A.id, cabezas: 120, porManga: true }).expect(201);
    const b = await compraPorLaManga(ctx);
    await revertir(ctx.agent, a.operacion.id);
    expect(await stock(ctx.P81.id)).toEqual([['Terneros 8.1', 'Terneros', 120]]);
    expect((await stock(ctx.mangaEJ.id)).map((l) => [l[1], l[2]])).toEqual([['Vacas', 30]]);
    expect((await op(b)).estado).toBe('ABIERTA');
    expect((await op(a.operacion.id)).estado).toBe('CERRADA');
  });

  it('no se revierte si después hubo cambios en un potrero común', async () => {
    const ctx = await prepararOperaciones();
    const { id } = await ejemplo45(ctx);
    const parte = await prisma.lote.findFirst({ where: { potreroId: ctx.P12.id, activo: true } });
    await ctx.agent.post(`${API}/movimientos`).send({ loteOrigenId: parte.id, cabezas: 10, destinoPotreroId: ctx.P55.id, modo: 'NUEVO', mismoLote: true }).expect(201);
    const { body } = await revertir(ctx.agent, id, 409);
    expect(body.errors[0]).toMatch(/hubo otros cambios en 12/);
    expect(await stock(ctx.P12.id)).toEqual([['Terneros 8.1 · 12', 'Terneros', 105]]);
  });

  it('las de un proceso no se revierten desde acá', async () => {
    const ctx = await prepararOperaciones();
    const proceso = await prisma.eventoMovimiento.create({ data: { tipo: 'PROCESO', campoId: ctx.campo.id, fecha: new Date('2026-11-28T00:00:00Z') } });
    const { body } = await revertir(ctx.agent, proceso.id, 400);
    expect(body.errors[0]).toMatch(/anulalos desde el proceso/);
  });
});

describe('anular el último paso', () => {
  it('anular el último paso reabre la operación que había cerrado', async () => {
    const ctx = await prepararOperaciones();
    const { id, grupoVacuna } = await ejemplo45(ctx);
    const { body } = await anularUltimo(ctx.agent, id);
    expect(body.operacion).toMatchObject({ id, estado: 'ABIERTA' });
    expect(await stock(ctx.mangaEJ.id)).toEqual([['Terneros 8.1', 'Terneros', 120]]);
    expect(await stock(ctx.P12.id)).toEqual([]);
    expect(await stock(ctx.P81.id)).toEqual([]);
    const [a] = await auditoria('OPERACION_PASO_ANULADO');
    expect(a.detalle).toMatchObject({ operacionId: id, paso: 3, reabierta: true });

    await anularUltimo(ctx.agent, id);
    const regs = await prisma.eventoRegistro.findMany({ where: { grupoId: grupoVacuna } });
    expect(regs.every((r) => r.anulado)).toBe(true);
    expect((await op(id)).estado).toBe('ABIERTA');
    // Sigue andando: el paso siguiente vuelve a ser el 2.
    const { body: s } = await ctx.agent
      .post(`${API}/operaciones/${id}/sacar`)
      .send({ partes: [{ loteId: ctx.A.id, cabezas: 120, destinoPotreroId: ctx.P81.id }] })
      .expect(201);
    expect(s.operacion.estado).toBe('CERRADA');
    const ultimo = await prisma.movimiento.findFirst({ where: { eventoId: id }, orderBy: { id: 'desc' } });
    expect(ultimo.paso).toBe(2);
  });

  it('anular un recuento en la Manga no pisa a otra operación', async () => {
    const ctx = await prepararOperaciones();
    const { body: a } = await ctx.agent.post(`${API}/movimientos`).send({ loteOrigenId: ctx.A.id, cabezas: 120, porManga: true }).expect(201);
    await ctx.agent.post(`${API}/operaciones/${a.operacion.id}/salidas-rapidas`).send({ loteId: ctx.A.id, como: 'NO_ESTA', cabezas: 1, motivo: 'No apareció' }).expect(201);
    await compraPorLaManga(ctx);
    expect((await stock(ctx.mangaEJ.id)).map((l) => l[2]).sort((x, y) => x - y)).toEqual([30, 119]);
    await anularUltimo(ctx.agent, a.operacion.id);
    expect((await stock(ctx.mangaEJ.id)).map((l) => l[2]).sort((x, y) => x - y)).toEqual([30, 120]);
  });

  it('anular un recuento cargado junto para dos operaciones no toca la otra', async () => {
    const ctx = await prepararOperaciones();
    const { body: a } = await ctx.agent.post(`${API}/movimientos`).send({ loteOrigenId: ctx.A.id, cabezas: 120, porManga: true }).expect(201);
    const b = await compraPorLaManga(ctx);
    const loteB = await prisma.lote.findFirst({ where: { operacionId: b, activo: true } });
    const recuento = await tipoPorClave('RECUENTO');
    await ctx.agent
      .post(`${API}/eventos-registro`)
      .send({
        tipoId: recuento.id,
        lineas: [
          { loteId: ctx.A.id, contadas: 118, motivo: 'Faltan' },
          { loteId: loteB.id, contadas: 28, motivo: 'Faltan' },
        ],
      })
      .expect(201);
    expect((await stock(ctx.mangaEJ.id)).map((l) => l[2]).sort((x, y) => x - y)).toEqual([28, 118]);
    await anularUltimo(ctx.agent, a.operacion.id);
    expect((await stock(ctx.mangaEJ.id)).map((l) => l[2]).sort((x, y) => x - y)).toEqual([28, 120]);
    const regB = await prisma.eventoRegistro.findFirst({ where: { loteId: loteB.id } });
    expect(regB.anulado).toBe(false);
  });

  it('una operación derecha no tiene "último paso": se revierte entera', async () => {
    const ctx = await prepararOperaciones();
    const { body: m } = await ctx.agent
      .post(`${API}/movimientos`)
      .send({ loteOrigenId: ctx.A.id, cabezas: 20, destinoPotreroId: ctx.P12.id, modo: 'NUEVO', mismoLote: true })
      .expect(201);
    const { body } = await anularUltimo(ctx.agent, m.operacion.id, 400);
    expect(body.errors[0]).toBe('Esta operación es de un solo paso: revertila entera');
  });
});
