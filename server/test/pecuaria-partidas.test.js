// Partidas, fase 1 (plan 2026-12-02-partidas-fase1): cada foto sabe de qué
// partidas son sus animales y deja el detalle de cada cambio (cambio_stock).
// Un test por cada lugar que escribe fotos, más el envío repetido (uid), el
// "corrige a" y la prueba de punta a punta (las invariantes).
import { describe, expect, it } from 'vitest';
import { prisma } from '../src/db.js';
import { superAgent, useTestDatabase } from './helpers.js';
import { hoy, numeroDeLote, prepararCampo, sinErroresDeStock } from './pecuaria-helpers.js';

useTestDatabase();

const API = '/api/pecuaria';

// Campo ficticio: P1 lote A = 40 Terneros; P2 vacío; P3 lote B = 10 Terneros.
async function preparar() {
  const base = await prepararCampo();
  const p1 = await base.potrero('P1', { hectareas: 100, usoNombre: 'Campo natural', lotes: [['Lote A', 'Terneros', 40, 250]] });
  const p2 = await base.potrero('P2', { hectareas: 50, usoNombre: 'Raygras' });
  const p3 = await base.potrero('P3', { hectareas: 40, usoNombre: 'Raygras', lotes: [['Lote B', 'Terneros', 10, 200]] });
  const tipos = Object.fromEntries((await base.agent.get(`${API}/tipos-movimiento`).expect(200)).body.map((t) => [t.clave, t]));
  // Lotes en grupos: nadie se suma a otro lote; para tener un lote con dos
  // partidas, A es el lote de terneros de P1 y recibe un nacimiento.
  const A = await prisma.lote.update({ where: { id: p1.lote['Lote A'].id }, data: { potreroNacimientoId: p1.potrero.id } });
  const B = p3.lote['Lote B'];
  const inicial = async (lote) => (await prisma.partida.findUnique({ where: { loteInicialId: lote.id } })).id;
  return { ...base, tipos, P1: p1.potrero, P2: p2.potrero, P3: p3.potrero, A, B, eiA: await inicial(A), eiB: await inicial(B) };
}

const mover = async (agent, body, esperado = 201) => (await agent.post(`${API}/movimientos`).send(body).expect(esperado)).body;
const entradaSalida = async (agent, body, esperado = 201) => (await agent.post(`${API}/entradas-salidas`).send(body).expect(esperado)).body;
const anotar = async (agent, body, esperado = 201) => (await agent.post(`${API}/eventos-registro`).send(body).expect(esperado)).body;

// La composición de hoy de un lote: [[partidaId, cabezas, estimado]].
async function composicion(loteId) {
  const lote = await prisma.lote.findUnique({ where: { id: loteId } });
  const v = await prisma.versionStock.findFirst({ where: { potreroId: lote.potreroId }, orderBy: [{ fecha: 'desc' }, { id: 'desc' }] });
  const linea = await prisma.versionStockLinea.findFirst({ where: { versionId: v.id, loteId }, include: { composicion: { orderBy: { partidaId: 'asc' } } } });
  return linea ? linea.composicion.map((c) => [c.partidaId, c.cabezas, c.estimado]) : [];
}
const ultimoLote = () => prisma.lote.findFirst({ orderBy: { id: 'desc' } });

// Lotes en grupos: un lote con dos partidas es el de terneros de un potrero,
// con dos nacimientos (nadie se suma a otro lote). Devuelve el lote y las dos.
async function terneros(agent, tipos, cat, potrero) {
  const nace = async (n) => {
    const r = await entradaSalida(agent, { tipoId: tipos.NACIMIENTO.id, potreroId: potrero.id, lineas: [{ cabezas: n, nuevoLote: { categoriaId: cat.Terneros } }] });
    return (await prisma.partida.findFirst({ where: { movimientoId: r.movimientos[0].id } })).id;
  };
  const n1 = await nace(40);
  const T = await prisma.lote.findFirst({ where: { potreroNacimientoId: potrero.id, raizId: null } });
  const n2 = await nace(5);
  return { T, n1, n2 };
}
const detalle = async (versionId) =>
  (await prisma.cambioStock.findMany({ where: { versionId }, orderBy: [{ loteId: 'asc' }, { partidaId: 'asc' }, { categoriaId: 'asc' }] })).map((c) => [
    c.loteId,
    c.partidaId,
    c.categoriaId,
    c.cabezas,
    c.estimado,
  ]);

describe('la carga inicial', () => {
  it('cada lote nace con su partida "existencia inicial" y su foto deja el detalle', async () => {
    const { A, P1, eiA, cat } = await preparar();
    expect(await composicion(A.id)).toEqual([[eiA, 40, false]]);
    const p = await prisma.partida.findUnique({ where: { id: eiA } });
    expect(p).toMatchObject({ origen: 'EXISTENCIA_INICIAL', loteInicialId: A.id, zafraId: null, fuente: 'SIN_DATO' });
    const v = await prisma.versionStock.findFirst({ where: { potreroId: P1.id } });
    expect(await detalle(v.id)).toEqual([[A.id, eiA, cat.Terneros, 40, false]]);
    await sinErroresDeStock();
  });

  it('lo cargado sin composición (antes de las partidas) se completa con la existencia inicial del lote', async () => {
    const { agent, campo, cat, P2 } = await preparar();
    const viejo = await prisma.lote.create({ data: { ...(await numeroDeLote()), campoId: campo.id, potreroId: P2.id, categoriaId: cat.Vacas, nombre: 'Viejo' } });
    await prisma.versionStock.create({
      data: { potreroId: P2.id, fecha: new Date('2026-11-14T00:00:00Z'), origen: 'PLANILLA', lineas: { create: [{ loteId: viejo.id, categoriaId: cat.Vacas, cabezas: 20 }] } },
    });
    await mover(agent, { loteOrigenId: viejo.id, cabezas: 5, destinoPotreroId: P2.id, modo: 'NUEVO', mismoLote: true }, 400); // misma parte al mismo potrero: no
    await mover(agent, { loteOrigenId: viejo.id, cabezas: 5, destinoPotreroId: P2.id, modo: 'NUEVO', nuevoLote: { categoriaId: cat['Vacas CUT'] } });
    const ei = (await prisma.partida.findUnique({ where: { loteInicialId: viejo.id } })).id;
    expect(await composicion(viejo.id)).toEqual([[ei, 15, false]]);
    expect(await composicion((await ultimoLote()).id)).toEqual([[ei, 5, false]]);
  });
});

describe('mover', () => {
  it('lo que sale del lote es justo lo que llega al destino', async () => {
    const { agent, cat, A, P2, eiA } = await preparar();
    await mover(agent, { loteOrigenId: A.id, cabezas: 10, destinoPotreroId: P2.id, modo: 'NUEVO', nuevoLote: { categoriaId: cat.Terneros } });
    const nuevo = await ultimoLote();
    expect(await composicion(A.id)).toEqual([[eiA, 30, false]]);
    expect(await composicion(nuevo.id)).toEqual([[eiA, 10, false]]);
    await sinErroresDeStock();
  });

  it('una compra es su partida, con la fecha de compra', async () => {
    const { agent, tipos, cat, P2 } = await preparar();
    const compra = await entradaSalida(agent, { tipoId: tipos.COMPRA.id, potreroId: P2.id, guia: 'G-1', lineas: [{ cabezas: 5, nuevoLote: { categoriaId: cat.Terneros } }] });
    const pc = await prisma.partida.findFirst({ where: { movimientoId: compra.movimientos[0].id } });
    expect(pc).toMatchObject({ origen: 'COMPRADO', fuente: 'SIN_DATO', nacimientoDesde: null });
    expect(pc.fechaCompra.toISOString().slice(0, 10)).toBe(hoy());
    expect(await composicion((await ultimoLote()).id)).toEqual([[pc.id, 5, false]]);
    await sinErroresDeStock();
  });

  it('de un lote con dos partidas: proporcional y marcado estimado (lo que se va y lo que queda)', async () => {
    const { agent, tipos, cat, P2, P3 } = await preparar();
    const { T, n1, n2 } = await terneros(agent, tipos, cat, P2);
    expect(await composicion(T.id)).toEqual([
      [n1, 40, false],
      [n2, 5, false],
    ]);

    // 40 + 5, salen 9 → 8 y 1 (a un grupo del mismo lote en P3).
    await mover(agent, { loteOrigenId: T.id, cabezas: 9, destinoPotreroId: P3.id, modo: 'NUEVO', mismoLote: true, categoriaId: cat.Terneros });
    const G = await ultimoLote();
    expect(await composicion(T.id)).toEqual([
      [n1, 32, true],
      [n2, 4, true],
    ]);
    expect(await composicion(G.id)).toEqual([
      [n1, 8, true],
      [n2, 1, true],
    ]);
    await sinErroresDeStock();
  });

  it('a mano: de qué partidas salen (exacto); si no suma, error', async () => {
    const { agent, tipos, cat, P1, P2 } = await preparar();
    const { T, n1, n2: pc } = await terneros(agent, tipos, cat, P2);
    const body = { loteOrigenId: T.id, cabezas: 5, destinoPotreroId: P1.id, modo: 'NUEVO', nuevoLote: { categoriaId: cat.Terneros } };
    expect((await mover(agent, { ...body, partidas: [{ partidaId: pc, cabezas: 4 }] }, 400)).errors[0]).toBe('El reparto suma 4 y salen 5');
    expect((await mover(agent, { ...body, partidas: [{ partidaId: 999999, cabezas: 5 }] }, 400)).errors[0]).toBe('El lote no tiene animales de esa partida');
    await mover(agent, { ...body, partidas: [{ partidaId: pc, cabezas: 5 }] });
    expect(await composicion((await ultimoLote()).id)).toEqual([[pc, 5, false]]);
    expect(await composicion(T.id)).toEqual([[n1, 40, false]]);
    await sinErroresDeStock();
  });

  it('el lote entero lleva su composición; un cambio de categoría deja dos renglones de la misma partida', async () => {
    const { agent, cat, A, P2, eiA } = await preparar();
    await mover(agent, { loteOrigenId: A.id, cabezas: 40, destinoPotreroId: P2.id, modo: 'ENTERO' });
    expect(await composicion(A.id)).toEqual([[eiA, 40, false]]);
    await mover(agent, { loteOrigenId: A.id, cabezas: 40, destinoPotreroId: P2.id, modo: 'CATEGORIA', categoriaId: cat.Novillos });
    const m = await prisma.movimiento.findFirst({ orderBy: { id: 'desc' } });
    expect(await detalle(m.versionOrigenId)).toEqual([
      [A.id, eiA, cat.Terneros, -40, false],
      [A.id, eiA, cat.Novillos, 40, false],
    ]);
    await sinErroresDeStock();
  });

  it('revertir vuelve la composición de antes, exacta, y no borra ningún detalle', async () => {
    const { agent, tipos, cat, B, P2, P3, eiB } = await preparar();
    const { T, n1, n2 } = await terneros(agent, tipos, cat, P2);
    await mover(agent, { loteOrigenId: T.id, cabezas: 9, destinoPotreroId: P3.id, modo: 'NUEVO', mismoLote: true, categoriaId: cat.Terneros });
    const m = await prisma.movimiento.findFirst({ orderBy: { id: 'desc' } });
    const antes = await prisma.cambioStock.count();
    await agent.post(`${API}/movimientos/${m.id}/revertir`).send({ motivo: 'Prueba' }).expect(201);
    expect(await composicion(T.id)).toEqual([
      [n1, 40, false],
      [n2, 5, false],
    ]);
    expect(await composicion(B.id)).toEqual([[eiB, 10, false]]);
    expect(await prisma.cambioStock.count()).toBeGreaterThan(antes);
    await sinErroresDeStock();
  });
});

describe('entradas y salidas', () => {
  it('un nacimiento es una partida NACIDO, con la fecha real y su zafra; un traslado, TRASLADO', async () => {
    const { agent, tipos, cat, P2 } = await preparar();
    const nac = await entradaSalida(agent, { tipoId: tipos.NACIMIENTO.id, potreroId: P2.id, lineas: [{ cabezas: 12, nuevoLote: { categoriaId: cat.Terneros } }] });
    const pn = await prisma.partida.findFirst({ where: { movimientoId: nac.movimientos[0].id }, include: { zafra: true } });
    expect(pn).toMatchObject({ origen: 'NACIDO', certeza: 'REAL', fuente: 'PARICION' });
    expect(pn.nacimientoDesde.toISOString().slice(0, 10)).toBe(hoy());
    expect(pn.nacimientoHasta).toEqual(pn.nacimientoDesde);
    expect(pn.zafra.nombre).toBe('26');
    expect(await composicion(nac.movimientos[0].loteDestino.id)).toEqual([[pn.id, 12, false]]);

    const tr = await entradaSalida(agent, { tipoId: tipos.TRASLADO_ENTRADA.id, potreroId: P2.id, guia: 'T-1', lineas: [{ cabezas: 3, nuevoLote: { categoriaId: cat.Vacas } }] });
    expect(await prisma.partida.findFirst({ where: { movimientoId: tr.movimientos[0].id } })).toMatchObject({ origen: 'TRASLADO' });
    await sinErroresDeStock();
  });

  it('una salida reparte (a mano o proporcional) y queda en el detalle con signo menos', async () => {
    const { agent, tipos, A, P1, eiA } = await preparar();
    const compra = await entradaSalida(agent, { tipoId: tipos.NACIMIENTO.id, potreroId: P1.id, lineas: [{ loteId: A.id, cabezas: 5 }] });
    const pc = (await prisma.partida.findFirst({ where: { movimientoId: compra.movimientos[0].id } })).id;
    const venta = await entradaSalida(agent, { tipoId: tipos.VENTA.id, loteId: A.id, cabezas: 5, guia: 'V-1', partidas: [{ partidaId: pc, cabezas: 5 }] });
    expect(await composicion(A.id)).toEqual([[eiA, 40, false]]);
    const m = await prisma.movimiento.findUnique({ where: { id: venta.movimientos[0].id } });
    expect((await detalle(m.versionOrigenId)).map((d) => [d[1], d[3]])).toEqual([[pc, -5]]);
    await sinErroresDeStock();
  });
});

describe('eventos', () => {
  it('recuento: con menos o con más cabezas reparte proporcional y estimado; anular vuelve a lo de antes', async () => {
    const { agent, tipos, A, P1, eiA } = await preparar();
    const compra = await entradaSalida(agent, { tipoId: tipos.NACIMIENTO.id, potreroId: P1.id, lineas: [{ loteId: A.id, cabezas: 5 }] });
    const pc = (await prisma.partida.findFirst({ where: { movimientoId: compra.movimientos[0].id } })).id;
    await anotar(agent, { tipoId: tipos.RECUENTO.id, lineas: [{ loteId: A.id, contadas: 36, motivo: 'Faltan' }] });
    expect(await composicion(A.id)).toEqual([
      [eiA, 32, true],
      [pc, 4, true],
    ]);
    const mas = await anotar(agent, { tipoId: tipos.RECUENTO.id, lineas: [{ loteId: A.id, contadas: 54, motivo: 'Aparecieron' }] });
    expect(await composicion(A.id)).toEqual([
      [eiA, 48, true],
      [pc, 6, true],
    ]);
    await agent.post(`${API}/eventos-registro/${mas.eventos[0].id}/anular`).send({ motivo: 'Prueba' }).expect(200);
    expect(await composicion(A.id)).toEqual([
      [eiA, 32, true],
      [pc, 4, true],
    ]);
    // Una pesada no cambia cabezas: no deja detalle.
    const antes = await prisma.cambioStock.count();
    await anotar(agent, { tipoId: tipos.PESADA.id, lineas: [{ loteId: A.id, pesoPromedioKg: 270 }] });
    expect(await prisma.cambioStock.count()).toBe(antes);
    await sinErroresDeStock();
  });
});

describe('corrección del stock', () => {
  it('un lote nuevo nace con su existencia inicial; lo que aparece de más va a la existencia inicial del lote', async () => {
    const { cat, B, P3, eiB } = await preparar();
    const sa = await superAgent();
    await sa
      .put(`${API}/potreros/${P3.id}/stock`)
      .send({ lineas: [{ loteId: B.id, categoriaId: cat.Terneros, cabezas: 12 }, { nombreLote: 'Nuevo', categoriaId: cat.Vacas, cabezas: 7 }], nota: 'Conteo en la manga' })
      .expect(200);
    expect(await composicion(B.id)).toEqual([[eiB, 12, false]]);
    const nuevo = await prisma.lote.findFirst({ where: { nombre: 'Nuevo' } });
    const ei = await prisma.partida.findUnique({ where: { loteInicialId: nuevo.id } });
    expect(ei.origen).toBe('EXISTENCIA_INICIAL');
    expect(await composicion(nuevo.id)).toEqual([[ei.id, 7, false]]);
    await sinErroresDeStock();
  });
});

describe('el mismo envío dos veces (uid)', () => {
  const uid = '3f2b8c1e-5d4a-4c6b-9e7f-0a1b2c3d4e5f';

  it('la segunda vez contesta lo mismo y no lo carga de nuevo', async () => {
    const { agent, cat, A, P2 } = await preparar();
    const body = { uid, loteOrigenId: A.id, cabezas: 10, destinoPotreroId: P2.id, modo: 'NUEVO', nuevoLote: { categoriaId: cat.Terneros } };
    const primera = await agent.post(`${API}/movimientos`).send(body).expect(201);
    const segunda = await agent.post(`${API}/movimientos`).send(body).expect(201);
    expect(segunda.headers['envio-repetido']).toBe('1');
    expect(segunda.body).toEqual(primera.body);
    expect(await prisma.movimiento.count()).toBe(1);
    // El mismo código para otra cosa: error.
    expect((await agent.post(`${API}/eventos-registro`).send({ uid, tipoId: 1 }).expect(409)).body.errors[0]).toMatch(/otra cosa/);
    // Un código que no es un código.
    await agent.post(`${API}/movimientos`).send({ ...body, uid: 'abc' }).expect(400);
  });

  it('si la carga falla, el código queda libre para mandarla otra vez', async () => {
    const { agent, cat, A, P2 } = await preparar();
    const body = { uid, loteOrigenId: A.id, cabezas: 99, destinoPotreroId: P2.id, modo: 'NUEVO', nuevoLote: { categoriaId: cat.Terneros } };
    await agent.post(`${API}/movimientos`).send(body).expect(400);
    await agent.post(`${API}/movimientos`).send({ ...body, cabezas: 10 }).expect(201);
    expect(await prisma.movimiento.count()).toBe(1);
  });
});

describe('corrige a (G3)', () => {
  it('un ajuste de hoy dice qué movimiento o registro corrige; si no existe, error', async () => {
    const { agent, tipos, A, P1 } = await preparar();
    const compra = await entradaSalida(agent, { tipoId: tipos.NACIMIENTO.id, potreroId: P1.id, lineas: [{ loteId: A.id, cabezas: 5 }] });
    const viejo = compra.movimientos[0].id;
    const ajuste = await entradaSalida(agent, { tipoId: tipos.PERDIDA.id, loteId: A.id, cabezas: 1, corrigeAId: viejo });
    expect((await prisma.movimiento.findUnique({ where: { id: ajuste.movimientos[0].id } })).corrigeAId).toBe(viejo);
    expect((await entradaSalida(agent, { tipoId: tipos.PERDIDA.id, loteId: A.id, cabezas: 1, corrigeAId: 999999 }, 400)).errors[0]).toMatch(/no existe/);

    const r = await anotar(agent, { tipoId: tipos.RECUENTO.id, lineas: [{ loteId: A.id, contadas: 40, motivo: 'Mal contado' }] });
    const otro = await anotar(agent, { tipoId: tipos.RECUENTO.id, corrigeAId: r.eventos[0].id, lineas: [{ loteId: A.id, contadas: 41, motivo: 'Corrijo' }] });
    expect((await prisma.eventoRegistro.findUnique({ where: { id: otro.eventos[0].id } })).corrigeAId).toBe(r.eventos[0].id);
  });
});
