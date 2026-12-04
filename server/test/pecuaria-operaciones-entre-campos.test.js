// Operaciones, fase 2, tarea 7: entre campos, siempre por las dos Mangas
// (diseño 2026-11-30-operaciones §6.4).
import { describe, expect, it } from 'vitest';
import { prisma } from '../src/db.js';
import { useTestDatabase } from './helpers.js';
import { sinErroresDeStock } from './pecuaria-helpers.js';
import { prepararOperaciones, stock } from './operaciones-helpers.js';

useTestDatabase();

const API = '/api/pecuaria';
const entreCampos = (agent, body, esperado = 201) => agent.post(`${API}/movimientos/entre-campos`).send(body).expect(esperado);
const op = (id) => prisma.eventoMovimiento.findUnique({ where: { id } });
const pasosDe = async (id) => (await prisma.movimiento.findMany({ where: { eventoId: id }, orderBy: { id: 'asc' } })).map((m) => m.paso);

describe('entre campos por las Mangas', () => {
  it('el ejemplo #47: EJ 8.1 → Manga EJ → Manga OT → P4, todo de una vez', async () => {
    const { agent, campo, otro, A, P81, P4, mangaEJ, mangaOT } = await prepararOperaciones();
    const { body } = await entreCampos(agent, { loteOrigenId: A.id, cabezas: 120, modo: 'ENTERO', destinoPotreroId: P4.id, guia: '12345' });
    expect(body.operacion).toMatchObject({ estado: 'CERRADA', titulo: 'Entre campos · EJ → OT' });
    expect(body.evento.id).toBe(body.operacion.id);
    expect(body.pasos.map((p) => [p.paso, p.desde, p.hasta, p.cabezas])).toEqual([
      [1, '8.1', 'Manga', 120],
      [2, 'Manga', 'Manga', 120],
      [3, 'Manga', 'P4', 120],
    ]);
    expect(body.movimiento).toMatchObject({ cabezas: 120, potreroOrigen: '8.1', campoDestino: 'Estancia Otra', potreroDestino: 'P4' });
    expect(await pasosDe(body.operacion.id)).toEqual([1, 2, 3]);
    expect((await op(body.operacion.id)).campoDestinoId).toBe(otro.id);
    expect(await stock(P4.id)).toEqual([['Terneros 8.1', 'Terneros', 120]]);
    expect(await stock(P81.id)).toEqual([]);
    expect(await stock(mangaEJ.id)).toEqual([]);
    expect(await stock(mangaOT.id)).toEqual([]);
    for (const c of [campo, otro]) {
      const lista = (await agent.get(`${API}/campos/${c.id}/movimientos`).expect(200)).body;
      expect(lista.movimientos.some((m) => m.operacion?.id === body.operacion.id)).toBe(true);
    }
    await sinErroresDeStock();
  });

  it('sin potrero de destino quedan esperando en la Manga de destino', async () => {
    const { agent, otro, A, P4, mangaOT } = await prepararOperaciones();
    const { body } = await entreCampos(agent, { loteOrigenId: A.id, cabezas: 120, modo: 'ENTERO', campoDestinoId: otro.id });
    expect(body.operacion.estado).toBe('ABIERTA');
    expect(body.pasos).toHaveLength(2);
    expect(body.movimiento.potreroDestino).toBe('Manga');
    expect(await stock(mangaOT.id)).toEqual([['Terneros 8.1', 'Terneros', 120]]);
    const { body: s } = await agent
      .post(`${API}/operaciones/${body.operacion.id}/sacar`)
      .send({ partes: [{ loteId: A.id, cabezas: 120, destinoPotreroId: P4.id }] })
      .expect(201);
    expect(s.operacion.estado).toBe('CERRADA');
    expect(await stock(P4.id)).toEqual([['Terneros 8.1', 'Terneros', 120]]);
  });

  it('se cuentan 79 de 80: el que queda deja la operación abierta en la Manga de origen', async () => {
    const { agent, A, P4, mangaEJ } = await prepararOperaciones();
    const { body: uno } = await agent.post(`${API}/movimientos`).send({ loteOrigenId: A.id, cabezas: 80, porManga: true }).expect(201);
    const parte = await prisma.lote.findFirst({ where: { operacionId: uno.operacion.id } });
    const { body } = await entreCampos(agent, { loteOrigenId: parte.id, cabezas: 79, modo: 'ENTERO', destinoPotreroId: P4.id, guia: '12345' });
    expect(body.operacion).toMatchObject({ id: uno.operacion.id, estado: 'ABIERTA' });
    expect(await pasosDe(uno.operacion.id)).toEqual([1, 2, 3]);
    const viaje = (await prisma.movimiento.findMany({ where: { eventoId: uno.operacion.id }, orderBy: { id: 'asc' } }))[1];
    expect(viaje.modo).toBe('NUEVO');
    expect(await stock(mangaEJ.id)).toEqual([['Terneros 8.1', 'Terneros', 1]]);
    expect((await stock(P4.id)).map((l) => l[2])).toEqual([79]);
  });

  it('a un feedlot no hay Manga de destino', async () => {
    const { agent, A } = await prepararOperaciones();
    const fe = await prisma.campo.create({ data: { sigla: 'FE', nombre: 'Feedlot Ejemplo', tipo: 'CONFINAMIENTO' } });
    const corral = await prisma.potrero.create({ data: { campoId: fe.id, nombre: 'Corral 1', tipo: 'CORRAL' } });
    const { body } = await entreCampos(agent, { loteOrigenId: A.id, cabezas: 120, modo: 'ENTERO', destinoPotreroId: corral.id });
    expect(body.pasos.map((p) => p.hasta)).toEqual(['Manga', 'Corral 1']);
    expect(body.operacion.estado).toBe('CERRADA');
    expect(await stock(corral.id)).toEqual([['Terneros 8.1', 'Terneros', 120]]);
    expect((await prisma.lote.findUnique({ where: { id: A.id } })).fechaEntrada).not.toBeNull();
  });

  it('la vista previa muestra los pasos y la forma de siempre, sin guardar nada', async () => {
    const { agent, A, P4 } = await prepararOperaciones();
    const operaciones = await prisma.eventoMovimiento.count();
    const { body } = await agent.post(`${API}/movimientos/entre-campos/vista-previa`).send({ loteOrigenId: A.id, cabezas: 120, modo: 'ENTERO', destinoPotreroId: P4.id }).expect(200);
    expect(body.origen).toMatchObject({ potrero: '8.1', campo: { sigla: 'EJ' } });
    expect(body.origen.despues.cabezas).toBe(0);
    expect(body.destino).toMatchObject({ campo: { sigla: 'OT' }, potrero: 'P4', cabezas: 120, loteEntero: true, lote: 'Terneros 8.1' });
    expect(body.pasos).toHaveLength(3);
    expect(await prisma.eventoMovimiento.count()).toBe(operaciones);
  });

  it('sin destino da error', async () => {
    const { agent, A } = await prepararOperaciones();
    const { body } = await entreCampos(agent, { loteOrigenId: A.id, cabezas: 120, modo: 'ENTERO' }, 400);
    expect(body.errors[0]).toBe('Elegí la estancia de destino');
  });
});
