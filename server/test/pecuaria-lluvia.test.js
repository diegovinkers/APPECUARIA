// Lluvia de los potreros (docs/superpowers/specs/2026-11-30-lluvia-design.md):
// anotar una lluvia para toda la estancia (corrigiendo los potreros que se
// quiera), anular una lectura o la carga entera, y el resumen de la ficha.
import { describe, expect, it } from 'vitest';
import { prisma } from '../src/db.js';
import { BOB, loggedAgent, useTestDatabase, usuarioCon } from './helpers.js';
import { auditoria, prepararCampo } from './pecuaria-helpers.js';
import { resumenLluvia } from '../src/pecuaria/lluvia.service.js';

useTestDatabase();

// EJ: potreros 1 (100 ha), 2 (50 ha), 3 (sin hectáreas) y un corral.
async function preparar() {
  const base = await prepararCampo();
  const { potrero: P1 } = await base.potrero('1', { hectareas: 100 });
  const { potrero: P2 } = await base.potrero('2', { hectareas: 50 });
  const { potrero: P3 } = await base.potrero('3');
  const { potrero: C1 } = await base.potrero('Corral 1', { tipo: 'CORRAL' });
  return { ...base, P1, P2, P3, C1 };
}

const lecturas = (where = {}) => prisma.lecturaLluvia.findMany({ where, orderBy: { id: 'asc' } });
const anotar = (agent, body) => agent.post('/api/pecuaria/lluvia').send(body);

describe('anotar', () => {
  it('anota la estancia de una vez, con correcciones, y audita', async () => {
    const { agent, campo, P1, P2 } = await preparar();
    const { body } = await anotar(agent, {
      campoId: campo.id,
      fecha: '2026-11-20',
      mmParaTodos: 20,
      lecturas: [
        { potreroId: P1.id, mm: 20 },
        { potreroId: P2.id, mm: 12 },
      ],
      nota: 'Tormenta de la tarde',
    }).expect(201);
    expect(body.fecha).toBe('2026-11-20');
    expect(body.lecturas.map((l) => l.mm)).toEqual([20, 12]);
    const ls = await lecturas();
    expect(ls).toHaveLength(2);
    expect(new Set(ls.map((l) => l.grupoId))).toEqual(new Set([body.grupoId]));
    expect(ls.map((l) => Number(l.mm))).toEqual([20, 12]);
    expect(ls.every((l) => l.campoId === campo.id && l.nota === 'Tormenta de la tarde')).toBe(true);
    const [audit] = await auditoria('LLUVIA_REGISTRADA');
    expect(audit.entidadId).toBe(body.grupoId);
    expect(audit.detalle).toMatchObject({ grupoId: body.grupoId, fecha: '2026-11-20', campoId: campo.id, mmParaTodos: 20, corregidos: 1 });
    expect(audit.detalle.lecturas).toEqual([
      { potrero: '1', mm: 20 },
      { potrero: '2', mm: 12 },
    ]);
  });

  it('dos lecturas el mismo día y el 0 se guardan', async () => {
    const { agent, campo, P1, P2 } = await preparar();
    await anotar(agent, { campoId: campo.id, fecha: '2026-11-20', lecturas: [{ potreroId: P1.id, mm: 50 }] }).expect(201);
    await anotar(agent, { campoId: campo.id, fecha: '2026-11-20', lecturas: [{ potreroId: P1.id, mm: 20 }] }).expect(201);
    await anotar(agent, { campoId: campo.id, fecha: '2026-11-20', lecturas: [{ potreroId: P2.id, mm: 0 }] }).expect(201);
    expect((await lecturas()).map((l) => Number(l.mm))).toEqual([50, 20, 0]);
    const [audit] = await auditoria('LLUVIA_REGISTRADA');
    expect(audit.detalle.corregidos).toBe(0);
  });

  it('decimales: se redondea a un decimal', async () => {
    const { agent, campo, P1 } = await preparar();
    await anotar(agent, { campoId: campo.id, fecha: '2026-11-20', lecturas: [{ potreroId: P1.id, mm: 12.46 }] }).expect(201);
    expect(Number((await lecturas())[0].mm)).toBe(12.5);
  });

  it('controles: no guarda nada si algo está mal', async () => {
    const { agent, campo, P1, P2, C1 } = await preparar();
    const mal = async (body) => (await anotar(agent, { campoId: campo.id, ...body }).expect(400)).body.errors[0];
    expect(await mal({ fecha: '2099-01-01', lecturas: [{ potreroId: P1.id, mm: 10 }] })).toMatch(/futura/);
    expect(await mal({ lecturas: [{ potreroId: P1.id, mm: -1 }] })).toMatch(/negativos/);
    expect(await mal({ lecturas: [{ potreroId: P1.id, mm: 501 }] })).toMatch(/máximo 500/);
    expect(await mal({ lecturas: [{ potreroId: P1.id, mm: 10 }, { potreroId: P1.id, mm: 5 }] })).toMatch(/dos veces/);
    expect(await mal({ lecturas: [{ potreroId: P2.id, mm: 10 }, { potreroId: C1.id, mm: 10 }] })).toMatch(/no lleva lluvia/);
    expect(await mal({ lecturas: [] })).toMatch(/al menos un potrero/);
    const otra = await prisma.campo.create({ data: { sigla: 'OT', nombre: 'Otra Estancia' } });
    const O1 = await prisma.potrero.create({ data: { campoId: otra.id, nombre: 'O1', hectareas: 25 } });
    expect(await mal({ lecturas: [{ potreroId: P2.id, mm: 10 }, { potreroId: O1.id, mm: 10 }] })).toMatch(/estancia elegida/);
    await prisma.potrero.update({ where: { id: P2.id }, data: { activo: false } });
    expect(await mal({ lecturas: [{ potreroId: P2.id, mm: 10 }] })).toMatch(/dado de baja/);
    expect(await lecturas()).toEqual([]);
  });

  it('un feedlot no lleva lluvia', async () => {
    const { agent } = await preparar();
    const feedlot = await prisma.campo.create({ data: { sigla: 'FJ', nombre: 'Feedlot Ejemplo', tipo: 'CONFINAMIENTO' } });
    const p = await prisma.potrero.create({ data: { campoId: feedlot.id, nombre: 'C1' } });
    const res = await anotar(agent, { campoId: feedlot.id, lecturas: [{ potreroId: p.id, mm: 10 }] }).expect(400);
    expect(res.body.errors[0]).toMatch(/no lleva lluvia/);
  });

  it('lo del día: sin las anuladas', async () => {
    const { agent, campo, P1, P2 } = await preparar();
    await anotar(agent, { campoId: campo.id, fecha: '2026-11-20', lecturas: [{ potreroId: P1.id, mm: 15 }, { potreroId: P2.id, mm: 9 }] }).expect(201);
    await anotar(agent, { campoId: campo.id, fecha: '2026-11-21', lecturas: [{ potreroId: P1.id, mm: 4 }] }).expect(201);
    const l2 = (await lecturas()).find((l) => l.potreroId === P2.id);
    await agent.post(`/api/pecuaria/lluvia/${l2.id}/anular`).send({ motivo: 'Prueba' }).expect(200);
    const { body } = await agent.get(`/api/pecuaria/campos/${campo.id}/lluvia?fecha=2026-11-20`).expect(200);
    expect(body.fecha).toBe('2026-11-20');
    expect(body.lecturas).toEqual([expect.objectContaining({ potreroId: P1.id, mm: 15 })]);
  });
});

describe('anular', () => {
  it('una lectura y la carga entera; después se puede volver a anotar', async () => {
    const { agent, campo, P1, P2 } = await preparar();
    const { body } = await anotar(agent, {
      campoId: campo.id,
      fecha: '2026-11-20',
      lecturas: [
        { potreroId: P1.id, mm: 30 },
        { potreroId: P2.id, mm: 15 },
      ],
    }).expect(201);
    const [l1] = await lecturas({ potreroId: P1.id });
    await agent.post(`/api/pecuaria/lluvia/${l1.id}/anular`).send({ motivo: 'Prueba' }).expect(200);
    expect((await prisma.lecturaLluvia.findUnique({ where: { id: l1.id } })).anulada).toBe(true);
    await agent.post(`/api/pecuaria/lluvia/${l1.id}/anular`).send({ motivo: 'Prueba' }).expect(409);
    await agent.post('/api/pecuaria/lluvia/999999/anular').send({ motivo: 'Prueba' }).expect(404);

    const res = await agent.post(`/api/pecuaria/lluvia/grupo/${body.grupoId}/anular`).send({ motivo: 'Prueba' }).expect(200);
    expect(res.body.anuladas).toBe(1);
    expect((await lecturas()).every((l) => l.anulada)).toBe(true);
    await agent.post(`/api/pecuaria/lluvia/grupo/${body.grupoId}/anular`).send({ motivo: 'Prueba' }).expect(409);
    await agent.post('/api/pecuaria/lluvia/grupo/00000000-0000-0000-0000-000000000000/anular').send({ motivo: 'Prueba' }).expect(404);

    const audits = await auditoria('LLUVIA_ANULADA');
    expect(audits).toHaveLength(2);
    expect(audits[0].detalle).toMatchObject({ id: l1.id, grupoId: body.grupoId, potreros: [{ potrero: '1', fecha: '2026-11-20', mm: 30 }] });
    expect(audits[1].detalle).toMatchObject({ grupoId: body.grupoId, potreros: [{ potrero: '2', fecha: '2026-11-20', mm: 15 }] });

    await anotar(agent, { campoId: campo.id, fecha: '2026-11-20', lecturas: [{ potreroId: P1.id, mm: 28 }] }).expect(201);
  });
});

describe('permisos y alcance', () => {
  it('otra estancia da 404 y anular pide ANULAR', async () => {
    const { campo, P1 } = await preparar();
    const otra = await prisma.campo.create({ data: { sigla: 'OT', nombre: 'Otra Estancia' } });
    const O1 = await prisma.potrero.create({ data: { campoId: otra.id, nombre: 'O1', hectareas: 25 } });
    await usuarioCon(BOB, { permisos: ['pecuaria:VER', 'pecuaria:CREAR'], campoIds: [campo.id] });
    const bob = await loggedAgent(BOB);
    await anotar(bob, { campoId: otra.id, lecturas: [{ potreroId: O1.id, mm: 10 }] }).expect(404);
    await bob.get(`/api/pecuaria/campos/${otra.id}/lluvia`).expect(404);
    const { body } = await anotar(bob, { campoId: campo.id, lecturas: [{ potreroId: P1.id, mm: 10 }] }).expect(201);
    const [l] = await lecturas();
    await bob.post(`/api/pecuaria/lluvia/${l.id}/anular`).send({ motivo: 'Prueba' }).expect(403);
    await bob.post(`/api/pecuaria/lluvia/grupo/${body.grupoId}/anular`).send({ motivo: 'Prueba' }).expect(403);
  });
});

describe('ficha', () => {
  // P1 (100 ha) 30 mm y P2 (50 ha) 15 mm el 20/11; una de 99 mm en P1, anulada; P3 sin lecturas.
  async function conLluvia() {
    const base = await preparar();
    const { agent, campo, P1, P2 } = base;
    await anotar(agent, { campoId: campo.id, fecha: '2026-11-20', lecturas: [{ potreroId: P1.id, mm: 30 }, { potreroId: P2.id, mm: 15 }] }).expect(201);
    await anotar(agent, { campoId: campo.id, fecha: '2026-11-21', lecturas: [{ potreroId: P1.id, mm: 99 }] }).expect(201);
    const mala = (await lecturas()).find((l) => Number(l.mm) === 99);
    await agent.post(`/api/pecuaria/lluvia/${mala.id}/anular`).send({ motivo: 'Prueba' }).expect(200);
    return base;
  }
  const potreroDe = (p) => prisma.potrero.findUnique({ where: { id: p.id }, select: { id: true, campoId: true, hectareas: true, tipo: true, campo: { select: { tipo: true } } } });

  it('la ficha trae el resumen con la media de la estancia', async () => {
    const { P1, P3, C1 } = await conLluvia();
    const r1 = await resumenLluvia(await potreroDe(P1), '2026-11-30');
    expect(Object.keys(r1.periodos).sort()).toEqual(['anio', 'ejercicio', 'mes', 'semana']);
    expect(r1.ultima).toEqual({ fecha: '2026-11-20', mm: 30 });
    expect(r1.periodos.mes).toMatchObject({ mm: 30, conDato: true, aguaM3: 30000, nombre: 'noviembre' });
    expect(r1.periodos.mes.estancia).toEqual({ mm: 25, min: 15, max: 30, potrerosConDato: 2 });
    expect(r1.periodos.ejercicio).toMatchObject({ mm: 30, nombre: '2026-27' });
    expect(r1.periodos.semana).toMatchObject({ mm: null, conDato: false });
    const r3 = await resumenLluvia(await potreroDe(P3), '2026-11-30');
    expect(r3.periodos.mes).toMatchObject({ conDato: false, mm: null, aguaM3: null });
    expect(r3.ultima).toBeNull();
    expect(await resumenLluvia(await potreroDe(C1), '2026-11-30')).toBeNull();
  });

  it('GET /potreros/:id trae lluvia y el historial trae las lecturas', async () => {
    const { agent, P1, C1 } = await conLluvia();
    const { body } = await agent.get(`/api/pecuaria/potreros/${P1.id}`).expect(200);
    expect(Object.keys(body.lluvia.periodos).sort()).toEqual(['anio', 'ejercicio', 'mes', 'semana']);
    const h = (await agent.get(`/api/pecuaria/potreros/${P1.id}/historial`).expect(200)).body;
    expect(h.lluvia.map((l) => [l.fecha, l.mm, l.anulada])).toEqual([
      ['2026-11-21', 99, true],
      ['2026-11-20', 30, false],
    ]);
    expect((await agent.get(`/api/pecuaria/potreros/${C1.id}`).expect(200)).body.lluvia).toBeNull();
  });
});
