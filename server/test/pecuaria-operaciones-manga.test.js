// Operaciones, fase 2: por la Manga (tareas 4, 5, 6 y 10).
import { describe, expect, it } from 'vitest';
import { prisma } from '../src/db.js';
import { BOB, PECUARIA_TODO, loggedAgent, useTestDatabase, usuarioCon } from './helpers.js';
import { auditoria, sinErroresDeStock, ultimoLote } from './pecuaria-helpers.js';
import { prepararOperaciones, stock, tipoPorClave } from './operaciones-helpers.js';

useTestDatabase();

const API = '/api/pecuaria';
const mover = (agent, body, esperado = 201) => agent.post(`${API}/movimientos`).send(body).expect(esperado);
const op = (id) => prisma.eventoMovimiento.findUnique({ where: { id } });

describe('entrar', () => {
  it('mover por la Manga lleva el lote entero y abre la operación', async () => {
    const { agent, A, P81, mangaEJ } = await prepararOperaciones();
    const { body } = await mover(agent, { loteOrigenId: A.id, cabezas: 120, porManga: true });
    expect(await stock(P81.id)).toEqual([]);
    expect(await stock(mangaEJ.id)).toEqual([['Terneros 8.1', 'Terneros', 120]]);
    expect(body.operacion).toMatchObject({ tipo: 'MANGA', estado: 'ABIERTA', titulo: 'En la Manga' });
    const o = await op(body.operacion.id);
    expect(o).toMatchObject({ porManga: true, estado: 'ABIERTA' });
    expect((await prisma.lote.findUnique({ where: { id: A.id } })).operacionId).toBe(o.id);
    expect((await prisma.movimiento.findUnique({ where: { id: body.movimiento.id } })).paso).toBe(1);
    const [abierta] = await auditoria('OPERACION_ABIERTA');
    expect(abierta.detalle).toMatchObject({ operacionId: o.id, titulo: 'En la Manga' });
  });

  it('una parte va como el mismo lote', async () => {
    const { agent, A, P81, mangaEJ } = await prepararOperaciones();
    const { body } = await mover(agent, { loteOrigenId: A.id, cabezas: 40, porManga: true });
    expect(await stock(P81.id)).toEqual([['Terneros 8.1', 'Terneros', 80]]);
    // Lotes en grupos: la parte es un grupo del mismo lote (mismo nombre).
    expect(await stock(mangaEJ.id)).toEqual([['Terneros 8.1', 'Terneros', 40]]);
    const parte = await ultimoLote({ potreroId: mangaEJ.id });
    expect(parte).toMatchObject({ raizId: A.id, operacionId: body.operacion.id });
    expect((await prisma.lote.findUnique({ where: { id: A.id } })).operacionId).toBeNull();
  });

  it('sumar más animales a la operación abierta', async () => {
    const { agent, potrero, A, mangaEJ } = await prepararOperaciones();
    const { lote } = await potrero('9', { hectareas: 20, usoNombre: 'Campo natural', lotes: [['Terneros 9', 'Terneros', 12, 170]] });
    const { body: uno } = await mover(agent, { loteOrigenId: A.id, cabezas: 120, porManga: true });
    const { body: dos } = await mover(agent, { loteOrigenId: lote['Terneros 9'].id, cabezas: 12, porManga: true, operacionId: uno.operacion.id });
    expect(dos.operacion.id).toBe(uno.operacion.id);
    expect((await prisma.movimiento.findUnique({ where: { id: dos.movimiento.id } })).paso).toBe(2);
    expect(await stock(mangaEJ.id)).toEqual([
      ['Terneros 8.1', 'Terneros', 120],
      ['Terneros 9', 'Terneros', 12],
    ]);
  });

  it('una compra por la Manga', async () => {
    const { agent, campo, cat, mangaEJ } = await prepararOperaciones();
    const compra = await tipoPorClave('COMPRA');
    const { body } = await agent
      .post(`${API}/entradas-salidas`)
      .send({ tipoId: compra.id, guia: 'G-1', campoId: campo.id, porManga: true, lineas: [{ cabezas: 80, nuevoLote: { categoriaId: cat.Terneros } }] })
      .expect(201);
    expect(body.operacion).toMatchObject({ tipo: 'MANGA', estado: 'ABIERTA', titulo: 'Llegada (compra)' });
    const lotes = await prisma.lote.findMany({ where: { potreroId: mangaEJ.id, activo: true } });
    expect(lotes.map((l) => l.operacionId)).toEqual([body.operacion.id]);
    expect((await stock(mangaEJ.id)).map((l) => l[2])).toEqual([80]);
  });

  it('sin operación, la Manga no es destino', async () => {
    const { agent, cat, A, mangaEJ } = await prepararOperaciones();
    const msg = 'A la Manga se llega con una operación: elegí "Por la Manga"';
    expect((await mover(agent, { loteOrigenId: A.id, cabezas: 120, destinoPotreroId: mangaEJ.id, modo: 'ENTERO' }, 400)).body.errors[0]).toBe(msg);
    const { body } = await agent
      .post(`${API}/movimientos/multiple`)
      .send({ pasos: [{ loteOrigenId: A.id, cabezas: 120, destinoPotreroId: mangaEJ.id, modo: 'ENTERO' }] })
      .expect(400);
    expect(body.errors[0]).toBe(`Paso 1: ${msg}`);
    const compra = await tipoPorClave('COMPRA');
    const e = await agent.post(`${API}/entradas-salidas`).send({ tipoId: compra.id, guia: 'G', potreroId: mangaEJ.id, lineas: [{ cabezas: 5, nuevoLote: { categoriaId: cat.Terneros } }] }).expect(400);
    expect(e.body.errors[0]).toBe(msg);
    expect(await stock(mangaEJ.id)).toEqual([]);
  });

  it('no se suma a un lote de la Manga de otra operación', async () => {
    const { agent, potrero, A, mangaEJ } = await prepararOperaciones();
    // Lotes en grupos: dos grupos del mismo lote en operaciones distintas no se juntan.
    const { body: a } = await mover(agent, { loteOrigenId: A.id, cabezas: 40, porManga: true });
    const { body: b } = await mover(agent, { loteOrigenId: A.id, cabezas: 40, porManga: true });
    expect(b.operacion.id).not.toBe(a.operacion.id);
    const enA = await prisma.lote.findFirst({ where: { operacionId: a.operacion.id } });
    expect(await stock(mangaEJ.id)).toEqual([['Terneros 8.1', 'Terneros', 40], ['Terneros 8.1', 'Terneros', 40]]);
    const { body } = await mover(
      agent,
      { loteOrigenId: A.id, cabezas: 40, destinoPotreroId: mangaEJ.id, modo: 'SUMAR', loteDestinoId: enA.id, operacionId: b.operacion.id },
      400,
    );
    expect(body.errors[0]).toBe(`Ese lote de la Manga es de otra operación (#${a.operacion.id})`);
  });

  it('la vista previa avisa si la Manga tiene animales de otra operación', async () => {
    const { agent, potrero, A } = await prepararOperaciones();
    const { body: a } = await mover(agent, { loteOrigenId: A.id, cabezas: 120, porManga: true });
    const { lote } = await potrero('9', { hectareas: 20, usoNombre: 'Campo natural', lotes: [['Terneros 9', 'Terneros', 12, 170]] });
    const { body } = await agent.post(`${API}/movimientos/vista-previa`).send({ loteOrigenId: lote['Terneros 9'].id, cabezas: 12, porManga: true }).expect(200);
    expect(body.avisos).toContain(`En la Manga hay 120 Terneros (Operación #${a.operacion.id})`);
  });
});

describe('desde la Manga', () => {
  const sacar = (agent, id, body, esperado = 201) => agent.post(`${API}/operaciones/${id}/sacar`).send(body).expect(esperado);

  it('el ejemplo #45: 8.1 → Manga, vacuna, 115 a 12 y 5 a 8.1 cierra la operación', async () => {
    const { agent, A, P81, P12, mangaEJ } = await prepararOperaciones();
    const { body: uno } = await mover(agent, { loteOrigenId: A.id, cabezas: 120, porManga: true });
    const id = uno.operacion.id;
    const vacuna = await tipoPorClave('VACUNA_AFTOSA');
    const { body: ev } = await agent.post(`${API}/eventos-registro`).send({ tipoId: vacuna.id, lineas: [{ loteId: A.id }] }).expect(201);
    const [reg] = await prisma.eventoRegistro.findMany({ where: { grupoId: ev.grupoId } });
    expect([reg.eventoId, reg.paso]).toEqual([id, 2]);
    expect((await op(id)).titulo).toBe('Vacuna aftosa');

    const { body: tres } = await sacar(agent, id, {
      partes: [
        { loteId: A.id, cabezas: 115, destinoPotreroId: P12.id },
        { loteId: A.id, cabezas: 5, destinoPotreroId: P81.id },
      ],
    });
    expect(tres.operacion).toMatchObject({ id, estado: 'CERRADA', titulo: 'Vacuna aftosa' });
    expect(await stock(P12.id)).toEqual([['Terneros 8.1', 'Terneros', 115]]);
    expect(await stock(P81.id)).toEqual([['Terneros 8.1', 'Terneros', 5]]);
    expect(await stock(mangaEJ.id)).toEqual([]);
    const pasos = await prisma.movimiento.findMany({ where: { eventoId: id }, orderBy: { id: 'asc' } });
    expect(pasos.map((m) => m.paso)).toEqual([1, 3, 3]);
    const [cerrada] = await auditoria('OPERACION_CERRADA');
    expect(cerrada.detalle).toMatchObject({ operacionId: id, sola: true });
    await sinErroresDeStock();
  });

  it('dos operaciones en la Manga no se mezclan', async () => {
    const { agent, campo, cat, A, P55, mangaEJ } = await prepararOperaciones();
    const { body: a } = await mover(agent, { loteOrigenId: A.id, cabezas: 120, porManga: true });
    const compra = await tipoPorClave('COMPRA');
    const { body: b } = await agent
      .post(`${API}/entradas-salidas`)
      .send({ tipoId: compra.id, guia: 'G-2', campoId: campo.id, porManga: true, lineas: [{ cabezas: 30, nuevoLote: { categoriaId: cat.Terneros } }] })
      .expect(201);
    const loteB = await prisma.lote.findFirst({ where: { operacionId: b.operacion.id } });
    await sacar(agent, b.operacion.id, { partes: [{ loteId: loteB.id, cabezas: 30, destinoPotreroId: P55.id }] });
    expect((await op(b.operacion.id)).estado).toBe('CERRADA');
    expect((await op(a.operacion.id)).estado).toBe('ABIERTA');
    expect(await stock(mangaEJ.id)).toEqual([['Terneros 8.1', 'Terneros', 120]]);
    const { body } = await sacar(agent, b.operacion.id, { partes: [{ loteId: A.id, cabezas: 1, destinoPotreroId: P55.id }] }, 409);
    expect(body.errors[0]).toBe(`La operación #${b.operacion.id} ya está cerrada`);
  });

  // Lotes en grupos: en la Manga se aparta cambiando la categoría (con la
  // misma categoría sería el mismo grupo).
  it('apartar en la Manga deja las dos partes en la operación', async () => {
    const { agent, cat, A, mangaEJ } = await prepararOperaciones();
    const { body: a } = await mover(agent, { loteOrigenId: A.id, cabezas: 120, porManga: true });
    const igual = await mover(agent, { loteOrigenId: A.id, cabezas: 1, destinoPotreroId: mangaEJ.id, modo: 'NUEVO', mismoLote: true }, 400);
    expect(igual.body.errors[0]).toMatch(/Ya están juntos/);
    await mover(agent, { loteOrigenId: A.id, cabezas: 1, destinoPotreroId: mangaEJ.id, modo: 'NUEVO', mismoLote: true, categoriaId: cat.Novillos });
    const lotes = await prisma.lote.findMany({ where: { potreroId: mangaEJ.id, activo: true }, orderBy: { id: 'asc' } });
    expect(lotes.map((l) => l.operacionId)).toEqual([a.operacion.id, a.operacion.id]);
    expect((await stock(mangaEJ.id)).map((l) => l[2]).sort((x, y) => x - y)).toEqual([1, 119]);
    expect((await op(a.operacion.id)).estado).toBe('ABIERTA');
  });

  it('una venta desde la Manga y un recuento a 0 cierran la operación', async () => {
    const { agent, potrero, A } = await prepararOperaciones();
    const { body: a } = await mover(agent, { loteOrigenId: A.id, cabezas: 10, porManga: true });
    const parte = await prisma.lote.findFirst({ where: { operacionId: a.operacion.id } });
    const venta = await tipoPorClave('VENTA');
    const { body: v } = await agent.post(`${API}/entradas-salidas`).send({ tipoId: venta.id, guia: 'V-1', loteId: parte.id, cabezas: 10 }).expect(201);
    expect(v.operacion).toMatchObject({ id: a.operacion.id, estado: 'CERRADA' });

    const { lote } = await potrero('9', { hectareas: 20, usoNombre: 'Campo natural', lotes: [['Terneros 9', 'Terneros', 5, 170]] });
    const { body: b } = await mover(agent, { loteOrigenId: lote['Terneros 9'].id, cabezas: 5, porManga: true });
    const recuento = await tipoPorClave('RECUENTO');
    const { body: r } = await agent
      .post(`${API}/eventos-registro`)
      .send({ tipoId: recuento.id, lineas: [{ loteId: lote['Terneros 9'].id, contadas: 0, motivo: 'No estaban' }] })
      .expect(201);
    expect(r.operacion).toMatchObject({ id: b.operacion.id, estado: 'CERRADA' });
  });

  it('un movimiento múltiple no saca un lote de la Manga por fuera de su operación', async () => {
    const { agent, A, P12 } = await prepararOperaciones();
    const { body: a } = await mover(agent, { loteOrigenId: A.id, cabezas: 120, porManga: true });
    const { body } = await agent
      .post(`${API}/movimientos/multiple`)
      .send({ pasos: [{ loteOrigenId: A.id, cabezas: 20, destinoPotreroId: P12.id, modo: 'NUEVO', mismoLote: true }] })
      .expect(400);
    expect(body.errors[0]).toBe(`Paso 1: Ese lote está en la Manga, en la operación #${a.operacion.id}: sacalo desde la operación`);
    expect((await op(a.operacion.id)).estado).toBe('ABIERTA');
  });

  it('una salida con otra operación no saca un lote de la Manga', async () => {
    const { agent, A } = await prepararOperaciones();
    const usuario = await prisma.usuario.findFirst();
    const { body: a } = await mover(agent, { loteOrigenId: A.id, cabezas: 120, porManga: true });
    const venta = await tipoPorClave('VENTA');
    const otra = await prisma.eventoMovimiento.create({ data: { tipo: 'PROCESO', campoId: A.campoId, fecha: new Date('2026-11-28T00:00:00Z') } });
    const { aplicarEntradaSalida } = await import('../src/pecuaria/entradas-salidas.service.js');
    await expect(
      prisma.$transaction((tx) => aplicarEntradaSalida(tx, { tipoId: venta.id, guia: 'V-9', loteId: A.id, cabezas: 5 }, usuario.id, { eventoId: otra.id })),
    ).rejects.toThrow(`Ese lote está en la Manga, en la operación #${a.operacion.id}: sacalo desde la operación`);
  });

  it('pasar otra operacionId para un lote de la Manga da error', async () => {
    const { agent, potrero, A, P12 } = await prepararOperaciones();
    const { body: a } = await mover(agent, { loteOrigenId: A.id, cabezas: 120, porManga: true });
    const { lote } = await potrero('9', { hectareas: 20, usoNombre: 'Campo natural', lotes: [['Terneros 9', 'Terneros', 5, 170]] });
    const { body: b } = await mover(agent, { loteOrigenId: lote['Terneros 9'].id, cabezas: 5, porManga: true });
    const { body } = await mover(agent, { loteOrigenId: A.id, cabezas: 120, destinoPotreroId: P12.id, modo: 'ENTERO', operacionId: b.operacion.id }, 400);
    expect(body.errors[0]).toBe(`Ese lote es de la operación #${a.operacion.id}`);
  });

  it('sacar sin ver la estancia da 404', async () => {
    const { agent, otro, A, P12 } = await prepararOperaciones();
    const { body: a } = await mover(agent, { loteOrigenId: A.id, cabezas: 120, porManga: true });
    await usuarioCon(BOB, { permisos: PECUARIA_TODO, campoIds: [otro.id] });
    const bob = await loggedAgent(BOB);
    await sacar(bob, a.operacion.id, { partes: [{ loteId: A.id, cabezas: 120, destinoPotreroId: P12.id }] }, 404);
  });
});

describe('salidas rápidas', () => {
  const rapida = (agent, id, body, esperado = 201) => agent.post(`${API}/operaciones/${id}/salidas-rapidas`).send(body).expect(esperado);

  it('VOLVER suma al lote que quedó en su potrero', async () => {
    const { agent, A, P81, mangaEJ } = await prepararOperaciones();
    const { body: a } = await mover(agent, { loteOrigenId: A.id, cabezas: 40, porManga: true });
    const parte = await prisma.lote.findFirst({ where: { operacionId: a.operacion.id } });
    const { body } = await rapida(agent, a.operacion.id, { loteId: parte.id, como: 'VOLVER', cabezas: 40 });
    expect(body.operacion).toMatchObject({ id: a.operacion.id, estado: 'CERRADA' });
    expect(await stock(P81.id)).toEqual([['Terneros 8.1', 'Terneros', 120]]);
    expect(await stock(mangaEJ.id)).toEqual([]);
  });

  it('VOLVER lleva el lote entero si el potrero quedó vacío', async () => {
    const { agent, A, P81 } = await prepararOperaciones();
    const { body: a } = await mover(agent, { loteOrigenId: A.id, cabezas: 120, porManga: true });
    await rapida(agent, a.operacion.id, { loteId: A.id, como: 'VOLVER', cabezas: 120 });
    expect(await stock(P81.id)).toEqual([['Terneros 8.1', 'Terneros', 120]]);
    expect((await prisma.lote.findUnique({ where: { id: A.id } })).operacionId).toBeNull();
  });

  it('una compra no tiene a dónde volver', async () => {
    const { agent, campo, cat } = await prepararOperaciones();
    const compra = await tipoPorClave('COMPRA');
    const { body: c } = await agent
      .post(`${API}/entradas-salidas`)
      .send({ tipoId: compra.id, guia: 'G-1', campoId: campo.id, porManga: true, lineas: [{ cabezas: 10, nuevoLote: { categoriaId: cat.Terneros } }] })
      .expect(201);
    const lote = await prisma.lote.findFirst({ where: { operacionId: c.operacion.id } });
    const { body } = await rapida(agent, c.operacion.id, { loteId: lote.id, como: 'VOLVER', cabezas: 10 }, 400);
    expect(body.errors[0]).toBe('Este lote no tiene a dónde volver: sacalo a un potrero, o usá "No está" o "Murió"');
  });

  it('NO_ESTA pide motivo y baja las cabezas con un recuento', async () => {
    const { agent, A, mangaEJ } = await prepararOperaciones();
    const { body: a } = await mover(agent, { loteOrigenId: A.id, cabezas: 80, porManga: true });
    const parte = await prisma.lote.findFirst({ where: { operacionId: a.operacion.id } });
    const sin = await rapida(agent, a.operacion.id, { loteId: parte.id, como: 'NO_ESTA', cabezas: 1 }, 400);
    expect(sin.body.errors[0]).toBe('Escribí por qué no están');
    const { body } = await rapida(agent, a.operacion.id, { loteId: parte.id, como: 'NO_ESTA', cabezas: 1, motivo: 'No apareció' });
    expect(body.operacion).toMatchObject({ id: a.operacion.id, estado: 'ABIERTA' });
    expect(await stock(mangaEJ.id)).toEqual([['Terneros 8.1', 'Terneros', 79]]);
    const reg = await prisma.eventoRegistro.findFirst({ where: { loteId: parte.id }, include: { tipo: true } });
    expect(reg).toMatchObject({ eventoId: a.operacion.id, datos: { contadas: 79, motivo: 'No apareció' } });
    expect(reg.tipo.clave).toBe('RECUENTO');
  });

  it('MURIO pide la causa y es una salida MUERTE', async () => {
    const { agent, A, mangaEJ } = await prepararOperaciones();
    const { body: a } = await mover(agent, { loteOrigenId: A.id, cabezas: 120, porManga: true });
    await rapida(agent, a.operacion.id, { loteId: A.id, como: 'MURIO', cabezas: 1 }, 400);
    const causa = await prisma.causaMovimiento.findFirst({ where: { tipos: { some: { tipo: { clave: 'MUERTE' } } } } });
    const { body } = await rapida(agent, a.operacion.id, { loteId: A.id, como: 'MURIO', cabezas: 1, causaId: causa.id });
    expect(body.operacion.estado).toBe('ABIERTA');
    expect(await stock(mangaEJ.id)).toEqual([['Terneros 8.1', 'Terneros', 119]]);
    const muerte = await prisma.movimiento.findFirst({ where: { modo: 'SALIDA', loteOrigenId: A.id }, include: { tipo: true } });
    expect(muerte).toMatchObject({ eventoId: a.operacion.id, causaId: causa.id });
    expect(muerte.tipo.clave).toBe('MUERTE');
  });
});

describe('descanso', () => {
  it('el #45 deja 8.1 con ganado desde antes de la operación', async () => {
    const { agent, campo, A, P81, P12 } = await prepararOperaciones();
    const { body: uno } = await mover(agent, { loteOrigenId: A.id, cabezas: 120, porManga: true });
    await agent
      .post(`${API}/operaciones/${uno.operacion.id}/sacar`)
      .send({
        partes: [
          { loteId: A.id, cabezas: 115, destinoPotreroId: P12.id },
          { loteId: A.id, cabezas: 5, destinoPotreroId: P81.id },
        ],
      })
      .expect(201);
    const lista = (await agent.get(`${API}/campos/${campo.id}/potreros`).expect(200)).body;
    const p81 = lista.find((p) => p.id === P81.id);
    // La versión de la planilla (13/11 en prepararCampo), no la de la vuelta.
    expect(p81.descanso).toMatchObject({ conGanado: true, desde: '2026-11-13', masDe: true });
  });
});
