// Operaciones, fase 3 (docs/superpowers/plans/2026-12-01-operaciones-fase3-mas.md):
// lo que el "+" necesita del servidor.
import { describe, expect, it } from 'vitest';
import { prisma } from '../src/db.js';
import { auditoria, numeroDeLote } from './pecuaria-helpers.js';
import { prepararOperaciones, stock, tipoPorClave } from './operaciones-helpers.js';
import { useTestDatabase } from './helpers.js';

useTestDatabase();

const API = '/api/pecuaria';
const mover = (agent, body, esperado = 201) => agent.post(`${API}/movimientos`).send(body).expect(esperado);
const evento = (agent, body, esperado = 201) => agent.post(`${API}/eventos-registro`).send(body).expect(esperado);
const previa = (agent, body, esperado = 200) => agent.post(`${API}/eventos-registro/vista-previa`).send(body).expect(esperado);

describe('la lista de potreros con la Manga', () => {
  it('sin animales no aparece; con animales va primera, con la operación de cada lote', async () => {
    const { agent, campo, A, mangaEJ } = await prepararOperaciones();
    const nombres = async (url) => (await agent.get(url).expect(200)).body.map((p) => p.nombre);
    expect(await nombres(`${API}/campos/${campo.id}/potreros?conManga=1`)).not.toContain('Manga');

    const { body } = await mover(agent, { loteOrigenId: A.id, cabezas: 30, porManga: true });
    const lista = (await agent.get(`${API}/campos/${campo.id}/potreros?conManga=1`).expect(200)).body;
    expect(lista[0]).toMatchObject({ id: mangaEJ.id, nombre: 'Manga', tipo: 'MANGA', llevaPasto: false });
    expect(lista[0].stock.lotes).toEqual([expect.objectContaining({ lote: 'Terneros 8.1', cabezas: 30, operacionId: body.operacion.id })]);
    // Los potreros comunes traen operacionId null.
    expect(lista.find((p) => p.nombre === '8.1').stock.lotes[0].operacionId).toBeNull();
    // Sin conManga, como siempre.
    expect(await nombres(`${API}/campos/${campo.id}/potreros`)).not.toContain('Manga');
    // "Todas las estancias", también.
    expect(await nombres(`${API}/potreros?conManga=1`)).toContain('Manga');
    expect(await nombres(`${API}/potreros`)).not.toContain('Manga');
  });
});

describe('la respuesta de mover', () => {
  it('trae los ids para seguir y lo que queda en la Manga', async () => {
    const { agent, A, P12, P55, mangaEJ } = await prepararOperaciones();
    const { body: ida } = await mover(agent, { loteOrigenId: A.id, cabezas: 120, porManga: true });
    expect(ida.movimiento).toMatchObject({ loteOrigenId: A.id, loteDestinoId: A.id, potreroDestinoId: mangaEJ.id, aLaManga: true });
    expect(ida.operacion).toMatchObject({ estado: 'ABIERTA', cabezasEnManga: 120 });

    const { body: parte } = await mover(agent, { loteOrigenId: A.id, cabezas: 20, destinoPotreroId: P12.id, modo: 'NUEVO', mismoLote: true });
    expect(parte.movimiento).toMatchObject({ potreroDestinoId: P12.id, aLaManga: false });
    expect(parte.operacion).toMatchObject({ id: ida.operacion.id, estado: 'ABIERTA', cabezasEnManga: 100 });

    // Derecho: una operación de un paso, sin nada en la Manga.
    const { body: derecho } = await mover(agent, { loteOrigenId: parte.movimiento.loteDestinoId, cabezas: 20, destinoPotreroId: P55.id, modo: 'ENTERO' });
    expect(derecho.operacion).toMatchObject({ tipo: 'SIMPLE', estado: 'CERRADA', cabezasEnManga: 0 });
  });
});

describe('un evento por la Manga', () => {
  it('lleva los lotes enteros a la Manga y anota el evento ahí, en una operación de dos pasos', async () => {
    const { agent, potrero, A, P81, mangaEJ } = await prepararOperaciones();
    const { lote } = await potrero('9', { hectareas: 20, usoNombre: 'Campo natural', lotes: [['Terneros 9', 'Terneros', 12, 170]] });
    const vacuna = await tipoPorClave('VACUNA_AFTOSA');
    const cuerpo = { tipoId: vacuna.id, porManga: true, lineas: [{ loteId: A.id }, { loteId: lote['Terneros 9'].id }] };

    const { body: vista } = await previa(agent, cuerpo);
    expect(vista.oracion).toMatch(/^Primero van a la Manga 132 cabezas \(2 lotes, enteros\)\. Vas a anotar/);
    expect(vista.manga).toEqual({ lotes: 2, cabezas: 132 });
    expect(await stock(mangaEJ.id)).toEqual([]); // la vista previa no mueve nada

    const { body } = await evento(agent, cuerpo);
    expect(await stock(P81.id)).toEqual([]);
    expect(await stock(mangaEJ.id)).toEqual([
      ['Terneros 8.1', 'Terneros', 120],
      ['Terneros 9', 'Terneros', 12],
    ]);
    expect(body.operacion).toMatchObject({ tipo: 'MANGA', estado: 'ABIERTA', titulo: vacuna.nombre, cabezasEnManga: 132 });
    const movs = await prisma.movimiento.findMany({ where: { eventoId: body.operacion.id }, orderBy: { id: 'asc' } });
    expect(movs.map((m) => [m.paso, m.modo, m.potreroDestinoId])).toEqual([
      [1, 'ENTERO', mangaEJ.id],
      [1, 'ENTERO', mangaEJ.id],
    ]);
    const regs = await prisma.eventoRegistro.findMany({ where: { grupoId: body.grupoId } });
    expect(regs.map((r) => [r.eventoId, r.paso, r.potreroId])).toEqual([
      [body.operacion.id, 2, mangaEJ.id],
      [body.operacion.id, 2, mangaEJ.id],
    ]);
    const lotes = await prisma.lote.findMany({ where: { id: { in: [A.id, lote['Terneros 9'].id] } } });
    expect(lotes.every((l) => l.operacionId === body.operacion.id)).toBe(true);

    const [abierta] = await auditoria('OPERACION_ABIERTA');
    expect(abierta.detalle.operacionId).toBe(body.operacion.id);
    const [registrado] = await auditoria('EVENTO_REGISTRADO');
    expect(registrado.detalle.aLaManga).toEqual([
      { lote: 'Terneros 8.1', potrero: '8.1', cabezas: 120 },
      { lote: 'Terneros 9', potrero: '9', cabezas: 12 },
    ]);
  });

  it('un potrero entero, con una pesada (el peso nuevo queda en la Manga)', async () => {
    const { agent, P81, mangaEJ, A } = await prepararOperaciones();
    const pesada = await tipoPorClave('PESADA');
    const { body } = await evento(agent, { tipoId: pesada.id, porManga: true, nivel: 'POTRERO', potreroIds: [P81.id], lineas: [{ loteId: A.id, pesoPromedioKg: 195 }] });
    const v = await prisma.versionStock.findFirst({ where: { potreroId: mangaEJ.id }, orderBy: [{ fecha: 'desc' }, { id: 'desc' }], include: { lineas: true } });
    expect(Number(v.lineas.find((l) => l.loteId === A.id).pesoPromedioKg)).toBe(195);
    expect(body.operacion.estado).toBe('ABIERTA');
  });

  it('suma a una operación abierta', async () => {
    const { agent, potrero, A, mangaEJ } = await prepararOperaciones();
    const { lote } = await potrero('9', { hectareas: 20, usoNombre: 'Campo natural', lotes: [['Terneros 9', 'Terneros', 12, 170]] });
    const { body: ida } = await mover(agent, { loteOrigenId: A.id, cabezas: 120, porManga: true });
    const vacuna = await tipoPorClave('VACUNA_AFTOSA');
    const { body: vista } = await previa(agent, { tipoId: vacuna.id, porManga: true, operacionId: ida.operacion.id, lineas: [{ loteId: lote['Terneros 9'].id }] });
    expect(vista.avisos.join(' ')).not.toMatch(/Operación #/); // la Manga tiene solo animales de esta operación
    const { body } = await evento(agent, { tipoId: vacuna.id, porManga: true, operacionId: ida.operacion.id, lineas: [{ loteId: lote['Terneros 9'].id }] });
    expect(body.operacion.id).toBe(ida.operacion.id);
    const pasos = (await prisma.movimiento.findMany({ where: { eventoId: ida.operacion.id }, orderBy: { id: 'asc' } })).map((m) => m.paso);
    expect(pasos).toEqual([1, 2]);
    expect((await prisma.eventoRegistro.findFirst({ where: { grupoId: body.grupoId } })).paso).toBe(3);
    expect((await stock(mangaEJ.id)).map((l) => l[2])).toEqual([120, 12]);
  });

  it('avisa si la Manga tiene animales de otra operación', async () => {
    const { agent, potrero, A } = await prepararOperaciones();
    const { lote } = await potrero('9', { hectareas: 20, usoNombre: 'Campo natural', lotes: [['Terneros 9', 'Terneros', 12, 170]] });
    const { body: otra } = await mover(agent, { loteOrigenId: A.id, cabezas: 120, porManga: true });
    const vacuna = await tipoPorClave('VACUNA_AFTOSA');
    const { body } = await previa(agent, { tipoId: vacuna.id, porManga: true, lineas: [{ loteId: lote['Terneros 9'].id }] });
    expect(body.avisos[0]).toBe(`En la Manga hay 120 Terneros (Operación #${otra.operacion.id})`);
  });

  it('errores: ya en la Manga, un feedlot', async () => {
    const { agent, A } = await prepararOperaciones();
    const vacuna = await tipoPorClave('VACUNA_AFTOSA');
    await mover(agent, { loteOrigenId: A.id, cabezas: 120, porManga: true });
    const ya = await evento(agent, { tipoId: vacuna.id, porManga: true, lineas: [{ loteId: A.id }] }, 400);
    expect(ya.body.errors[0]).toBe('Hay animales que ya están en la Manga: anotalo derecho');
    // Derecho sí (va al paso de su operación).
    await evento(agent, { tipoId: vacuna.id, lineas: [{ loteId: A.id }] });

    const feedlot = await prisma.campo.create({ data: { sigla: 'FL', nombre: 'Feedlot Ejemplo', tipo: 'CONFINAMIENTO', orden: 5 } });
    const terneros = await prisma.categoria.findFirst({ where: { nombre: 'Terneros' } });
    const corral = await prisma.potrero.create({ data: { campoId: feedlot.id, nombre: 'Corral 1', tipo: 'CORRAL' } });
    const loteFl = await prisma.lote.create({ data: { ...(await numeroDeLote()), nombre: 'Corral 1 · Terneros', campoId: feedlot.id, potreroId: corral.id, categoriaId: terneros.id } });
    await prisma.versionStock.create({
      data: { potreroId: corral.id, fecha: new Date('2026-11-01'), origen: 'PLANILLA', lineas: { create: [{ loteId: loteFl.id, categoriaId: terneros.id, cabezas: 10 }] } },
    });
    const fl = await previa(agent, { tipoId: vacuna.id, porManga: true, lineas: [{ loteId: loteFl.id }] }, 400);
    expect(fl.body.errors[0]).toBe('Feedlot Ejemplo es un feedlot: no tiene Manga');
  });
});

// Operaciones, fase 4: lo que cambió en el servidor para las pantallas.
describe('Historial y entre campos (fase 4)', () => {
  it('las cabezas movidas no cuentan dos veces el paso por la Manga', async () => {
    const { agent, campo, A, P12 } = await prepararOperaciones();
    const { body: ida } = await mover(agent, { loteOrigenId: A.id, cabezas: 120, porManga: true });
    await mover(agent, { loteOrigenId: A.id, cabezas: 120, destinoPotreroId: P12.id, modo: 'ENTERO', operacionId: ida.operacion.id });
    const { body } = await agent.get(`${API}/campos/${campo.id}/movimientos`).expect(200);
    expect(body.movimientos).toHaveLength(2);
    expect(body.resumen.cabezas).toBe(120);
  });

  it('un entre campos cuenta solo el viaje; el evento dice qué revierte una reversión', async () => {
    const { agent, campo, otro, A, P4 } = await prepararOperaciones();
    const { body: viaje } = await agent.post(`${API}/movimientos/entre-campos`).send({ loteOrigenId: A.id, cabezas: 120, destinoPotreroId: P4.id, modo: 'ENTERO' }).expect(201);
    const { body } = await agent.get(`${API}/movimientos?grupo=estancias`).expect(200);
    expect(body.movimientos).toHaveLength(3);
    expect(body.resumen.cabezas).toBe(120);
    await agent.post(`${API}/operaciones/${viaje.operacion.id}/revertir`).send({ motivo: 'Prueba' }).expect(201);
    const { body: despues } = await agent.get(`${API}/campos/${campo.id}/movimientos`).expect(200);
    const reversion = despues.movimientos.find((m) => m.modo === 'REVERSION');
    expect(reversion.evento).toMatchObject({ tipo: 'REVERSION', revierteATipo: 'ENTRE_CAMPOS' });
    void otro;
  });

  it('los destinos de entre campos dicen el tipo de cada campo (con Manga o feedlot)', async () => {
    const { agent, campo } = await prepararOperaciones();
    const { body } = await agent.get(`${API}/movimientos/entre-campos/destinos?origen=${campo.id}`).expect(200);
    expect(body.map((c) => [c.sigla, c.tipo])).toEqual([['OT', 'ESTANCIA']]);
  });

  it('en la lista, la Manga no lleva pasto ni descanso', async () => {
    const { agent, campo, A } = await prepararOperaciones();
    await mover(agent, { loteOrigenId: A.id, cabezas: 30, porManga: true });
    const [manga] = (await agent.get(`${API}/campos/${campo.id}/potreros?conManga=1`).expect(200)).body;
    expect(manga).toMatchObject({ tipo: 'MANGA', pasto: null, descanso: null });
  });
});
