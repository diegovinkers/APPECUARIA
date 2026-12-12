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
const revertir = (agent, id, esperado = 201) => agent.post(`${API}/operaciones/${id}/revertir`).send({ motivo: 'Prueba' }).expect(esperado);
const anularUltimo = (agent, id, esperado = 201) => agent.post(`${API}/operaciones/${id}/anular-ultimo`).send({ motivo: 'Prueba' }).expect(esperado);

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
    expect(body.errors[0]).toMatch(/Primero hay que revertir la operación #[0-9]+ del/);
    expect(await stock(ctx.P12.id)).toEqual([['Terneros 8.1', 'Terneros', 105]]);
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

// Revisión de la fase 6: entre dos pasos de una operación por la Manga, otro
// movimiento cambió un potrero común que la operación también toca.
describe('cambios de afuera entre los pasos (revisión de la fase 6)', () => {
  it('revertir la operación entera no pisa lo que entró al potrero entre medio', async () => {
    const ctx = await prepararOperaciones();
    const { agent, A, P81, mangaEJ } = ctx;
    const { lote } = await ctx.potrero('9', { hectareas: 20, usoNombre: 'Campo natural', lotes: [['Terneros 9', 'Terneros', 30, 170]] });
    const N = lote['Terneros 9'];
    // Paso 1: los 120 de 8.1 a la Manga.
    const { body } = await agent.post(`${API}/movimientos`).send({ loteOrigenId: A.id, cabezas: 120, porManga: true }).expect(201);
    const id = body.operacion.id;
    // Afuera de la operación: 30 de 9 a 8.1.
    await agent.post(`${API}/movimientos`).send({ loteOrigenId: N.id, cabezas: 30, destinoPotreroId: P81.id, modo: 'ENTERO' }).expect(201);
    // Paso 2: los 120 vuelven a 8.1.
    await agent.post(`${API}/operaciones/${id}/sacar`).send({ partes: [{ loteId: A.id, cabezas: 120, destinoPotreroId: P81.id }] }).expect(201);
    expect(await stock(P81.id)).toEqual([['Terneros 8.1', 'Terneros', 120], ['Terneros 9', 'Terneros', 30]]);

    // Revertir entera borraría los 30 de 9 (el paso 1 volvería a la foto de 8.1 de antes): no se deja.
    const { body: r } = await revertir(agent, id, 409);
    expect(r.errors[0]).toMatch(/Primero hay que revertir la operación #\d+ del/);
    const ficha = (await agent.get(`${API}/operaciones/${id}`).expect(200)).body;
    expect(ficha.acciones.puedeRevertir).toBe(false);
    expect(await stock(P81.id)).toEqual([['Terneros 8.1', 'Terneros', 120], ['Terneros 9', 'Terneros', 30]]);
    // El último paso sí se anula (vuelve a la foto de 8.1 justo antes de él, con los 30).
    await anularUltimo(agent, id);
    expect(await stock(P81.id)).toEqual([['Terneros 9', 'Terneros', 30]]);
    expect(await stock(mangaEJ.id)).toEqual([['Terneros 8.1', 'Terneros', 120]]);
  });
});

describe('anular el último paso dos veces (revisión de la fase 6)', () => {
  it('con el paso que se ve: el segundo toque no anula el anterior', async () => {
    const ctx = await prepararOperaciones();
    const { agent, A, P12, mangaEJ } = ctx;
    const { body } = await agent.post(`${API}/movimientos`).send({ loteOrigenId: A.id, cabezas: 120, porManga: true }).expect(201);
    const id = body.operacion.id;
    await agent.post(`${API}/operaciones/${id}/sacar`).send({ partes: [{ loteId: A.id, cabezas: 120, destinoPotreroId: P12.id }] }).expect(201);
    await agent.post(`${API}/operaciones/${id}/anular-ultimo`).send({ motivo: 'Prueba', paso: 2 }).expect(201);
    const { body: r } = await agent.post(`${API}/operaciones/${id}/anular-ultimo`).send({ motivo: 'Prueba', paso: 2 }).expect(409);
    expect(r.errors[0]).toMatch(/El paso 2 ya no es el último/);
    expect(await stock(mangaEJ.id)).toEqual([['Terneros 8.1', 'Terneros', 120]]);
  });

  it('la ficha no junta el paso anulado con el que se cargó después con el mismo número (revisión del 11/12)', async () => {
    const ctx = await prepararOperaciones();
    const { agent, A, P12, P81 } = ctx;
    const { body } = await agent.post(`${API}/movimientos`).send({ loteOrigenId: A.id, cabezas: 120, porManga: true }).expect(201);
    const id = body.operacion.id;
    await agent.post(`${API}/operaciones/${id}/sacar`).send({ partes: [{ loteId: A.id, cabezas: 120, destinoPotreroId: P12.id }] }).expect(201);
    await agent.post(`${API}/operaciones/${id}/anular-ultimo`).send({ motivo: 'Prueba', paso: 2 }).expect(201);
    await agent.post(`${API}/operaciones/${id}/sacar`).send({ partes: [{ loteId: A.id, cabezas: 120, destinoPotreroId: P81.id }] }).expect(201);
    const { body: ficha } = await agent.get(`${API}/operaciones/${id}`).expect(200);
    const dos = ficha.pasos.filter((p) => p.paso === 2);
    expect(dos.map((p) => [p.anulado, p.cabezas, p.renglones.length])).toEqual([
      [true, 120, 1],
      [false, 120, 1],
    ]);
    expect(new Set(ficha.pasos.map((p) => p.clave)).size).toBe(ficha.pasos.length);
  });
});

describe('dos operaciones llegan a la Manga a la vez (revisión de la fase 6)', () => {
  it('ninguna pisa a la otra: la Manga queda con los dos lotes', async () => {
    const ctx = await prepararOperaciones();
    const { agent, A, mangaEJ } = ctx;
    const { lote } = await ctx.potrero('9', { hectareas: 20, usoNombre: 'Campo natural', lotes: [['Terneros 9', 'Terneros', 30, 170]] });
    const N = lote['Terneros 9'];
    const [uno, dos] = await Promise.all([
      agent.post(`${API}/movimientos`).send({ loteOrigenId: A.id, cabezas: 120, porManga: true }),
      agent.post(`${API}/movimientos`).send({ loteOrigenId: N.id, cabezas: 30, porManga: true }),
    ]);
    expect([uno.status, dos.status]).toEqual([201, 201]);
    expect(await stock(mangaEJ.id)).toEqual([['Terneros 8.1', 'Terneros', 120], ['Terneros 9', 'Terneros', 30]]);
  });
});
