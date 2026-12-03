// Lotes en grupos, fase 3: lo ya cargado pasa a la regla nueva
// (src/pecuaria/grupos.migracion.js). Lo viejo se arma moviendo con la app de
// hoy y "envejeciendo" el resultado: una parte con su propio número, o un lote
// creado al mover "como lote nuevo" (sin raiz_id).
import { describe, expect, it } from 'vitest';
import { prisma } from '../src/db.js';
import { nombreAuto } from '../src/pecuaria/lotes.js';
import { conteo, diferencias, pasarAGrupos, ACCION_GRUPOS, NOTA_JUNTAR } from '../src/pecuaria/grupos.migracion.js';
import { useTestDatabase } from './helpers.js';
import { auditoria, hoy, numeroDeLote, prepararCampo, sinErroresDeStock, ultimoLote } from './pecuaria-helpers.js';

useTestDatabase();

const API = '/api/pecuaria';
const mover = (agent, body) => agent.post(`${API}/movimientos`).send(body).expect(201);
const pasar = () => prisma.$transaction((tx) => pasarAGrupos(tx, { hoy: hoy() }), { timeout: 120_000 });
const enPotrero = async (agent, potrero) =>
  ((await agent.get(`${API}/potreros/${potrero.id}`).expect(200)).body.stock?.lineas ?? []).map((l) => [l.lote, l.categoria, l.cabezas]);
const fotos = (potrero) => prisma.versionStock.count({ where: { potreroId: potrero.id } });

// Como quedaba antes: la parte con su propio número ("26-90").
async function conNumeroPropio(grupo, { comoLoteNuevo = false } = {}) {
  const { zafraId, numero } = await numeroDeLote();
  const z = await prisma.zafra.findUnique({ where: { id: zafraId } });
  return prisma.lote.update({
    where: { id: grupo.id },
    data: { zafraId, numero, nombre: nombreAuto(z.nombre, numero), ...(comoLoteNuevo && { raizId: null }) },
  });
}

// Potrero 1 con el lote A (500 terneros, 180 kg); potreros 2 y 3 vacíos; potrero 4 con el lote B.
async function preparar() {
  const base = await prepararCampo();
  const { potrero: P1, lote: l1 } = await base.potrero('1', { hectareas: 50, lotes: [['A', 'Terneros', 500, 180]] });
  const { potrero: P2 } = await base.potrero('2', { hectareas: 40 });
  const { potrero: P3 } = await base.potrero('3', { hectareas: 30 });
  const { potrero: P4, lote: l4 } = await base.potrero('4', { hectareas: 20, lotes: [['B', 'Vacas', 80, 400]] });
  return { ...base, P1, P2, P3, P4, A: l1.A, B: l4.B };
}

describe('lo ya cargado pasa a la regla de grupos', () => {
  it('una parte con su propio número pasa a llevar el del lote (el de antes queda en la auditoría)', async () => {
    const { agent, A, B, P1, P2 } = await preparar();
    await mover(agent, { modo: 'NUEVO', mismoLote: true, loteOrigenId: A.id, cabezas: 100, destinoPotreroId: P2.id });
    const viejo = await conNumeroPropio(await ultimoLote({ potreroId: P2.id }));
    expect(viejo.nombre).not.toBe(A.nombre);

    const r = await pasar();
    const g = await prisma.lote.findUnique({ where: { id: viejo.id } });
    expect(g).toMatchObject({ raizId: A.id, nombre: A.nombre, zafraId: A.zafraId, numero: A.numero });
    expect(r.lotes).toEqual([expect.objectContaining({ loteId: viejo.id, antes: viejo.nombre, ahora: A.nombre, raiz: A.id })]);
    expect(r.juntados).toEqual([]);
    expect(await enPotrero(agent, P1)).toEqual([[A.nombre, 'Terneros', 400]]);
    expect(await enPotrero(agent, P2)).toEqual([[A.nombre, 'Terneros', 100]]);
    // El lote B (de la planilla) no cambia.
    expect(await prisma.lote.findUnique({ where: { id: B.id } })).toMatchObject({ raizId: null, nombre: B.nombre, numero: B.numero });
    const [a] = await auditoria(ACCION_GRUPOS);
    expect(a.detalle.lotes[0]).toMatchObject({ loteId: viejo.id, antes: viejo.nombre });
    expect(a.detalle.antes.cabezas).toBe(580);
    expect(a.detalle.despues.cabezas).toBe(580);
    await sinErroresDeStock();
  });

  it('P4: un lote creado al mover "como lote nuevo" es un grupo del lote del que salió, también en cadena', async () => {
    const { agent, A, P2, P3 } = await preparar();
    await mover(agent, { modo: 'NUEVO', mismoLote: true, loteOrigenId: A.id, cabezas: 100, destinoPotreroId: P2.id });
    const nuevo = await conNumeroPropio(await ultimoLote({ potreroId: P2.id }), { comoLoteNuevo: true });
    // De ese "lote nuevo" sale otra parte (cuelga de él).
    await mover(agent, { modo: 'NUEVO', mismoLote: true, loteOrigenId: nuevo.id, cabezas: 30, destinoPotreroId: P3.id });
    const parte = await ultimoLote({ potreroId: P3.id });
    expect(parte.raizId).toBe(nuevo.id);

    const r = await pasar();
    for (const id of [nuevo.id, parte.id]) {
      expect(await prisma.lote.findUnique({ where: { id } })).toMatchObject({ raizId: A.id, nombre: A.nombre, numero: A.numero });
    }
    expect(r.lotes.find((l) => l.loteId === nuevo.id)).toMatchObject({ comoLoteNuevo: true, salioDe: A.id });
    expect(r.antes.lotes - r.despues.lotes).toBe(1);
    expect(await enPotrero(agent, P2)).toEqual([[A.nombre, 'Terneros', 70]]);
    expect(await enPotrero(agent, P3)).toEqual([[A.nombre, 'Terneros', 30]]);
    // La ficha del lote muestra los tres lugares.
    const ficha = (await agent.get(`${API}/lotes/${A.id}`).expect(200)).body;
    expect(ficha.familia.partes.map((p) => p.cabezas).sort((x, y) => x - y)).toEqual([30, 70, 400]);
    await sinErroresDeStock();
  });

  it('los grupos iguales que quedan juntos se suman en una foto de hoy; otra categoría no', async () => {
    const { agent, A, P2, cat } = await preparar();
    await mover(agent, { modo: 'NUEVO', mismoLote: true, loteOrigenId: A.id, cabezas: 100, destinoPotreroId: P2.id });
    const nuevo = await conNumeroPropio(await ultimoLote({ potreroId: P2.id }), { comoLoteNuevo: true });
    // Llegan 50 más de A: como "nuevo" no era de A, quedaron en otro grupo.
    await mover(agent, { modo: 'NUEVO', mismoLote: true, loteOrigenId: A.id, cabezas: 50, destinoPotreroId: P2.id });
    const otro = await ultimoLote({ potreroId: P2.id });
    expect(otro.id).not.toBe(nuevo.id);
    // Y 20 con otra categoría.
    await mover(agent, { modo: 'NUEVO', mismoLote: true, loteOrigenId: A.id, cabezas: 20, destinoPotreroId: P2.id, categoriaId: cat.Terneras });
    expect(await enPotrero(agent, P2)).toHaveLength(3);
    const fotosAntes = await fotos(P2);
    const viejas = await prisma.versionStock.findMany({ where: { potreroId: P2.id }, include: { lineas: true }, orderBy: { id: 'asc' } });
    const antes = await conteo(prisma);

    const r = await pasar();
    expect(r.juntados).toEqual([expect.objectContaining({ potreroId: P2.id, raiz: A.id, queda: nuevo.id, juntados: [otro.id], cabezas: 150 })]);
    expect((await enPotrero(agent, P2)).sort()).toEqual([
      [A.nombre, 'Terneras', 20],
      [A.nombre, 'Terneros', 150],
    ]);
    // Una foto nueva, con su nota; las de antes quedan iguales.
    expect(await fotos(P2)).toBe(fotosAntes + 1);
    const ultima = await prisma.versionStock.findFirst({ where: { potreroId: P2.id }, orderBy: { id: 'desc' }, include: { lineas: true } });
    expect(ultima).toMatchObject({ origen: 'MANUAL', nota: NOTA_JUNTAR, usuarioId: null });
    expect(ultima.lineas.find((l) => l.loteId === nuevo.id)).toMatchObject({ cabezas: 150 });
    expect(Number(ultima.lineas.find((l) => l.loteId === nuevo.id).pesoPromedioKg)).toBe(180);
    const mismas = await prisma.versionStock.findMany({ where: { id: { in: viejas.map((v) => v.id) } }, include: { lineas: true }, orderBy: { id: 'asc' } });
    expect(mismas).toEqual(viejas);
    // El grupo que se sumó queda cerrado.
    expect(await prisma.lote.findUnique({ where: { id: otro.id } })).toMatchObject({ activo: false });
    // Las cabezas por potrero y por categoría, iguales.
    expect(diferencias(antes, await conteo(prisma))).toEqual([]);
    await sinErroresDeStock();
  });

  it('con otro estado en un proceso no se juntan', async () => {
    const { agent, A, P2, campo } = await preparar();
    await mover(agent, { modo: 'NUEVO', mismoLote: true, loteOrigenId: A.id, cabezas: 100, destinoPotreroId: P2.id });
    await conNumeroPropio(await ultimoLote({ potreroId: P2.id }), { comoLoteNuevo: true });
    await mover(agent, { modo: 'NUEVO', mismoLote: true, loteOrigenId: A.id, cabezas: 50, destinoPotreroId: P2.id });
    const otro = await ultimoLote({ potreroId: P2.id });
    const proceso = await prisma.proceso.create({ data: { nombre: 'Entore de prueba', campoId: campo.id, campania: '2026-27', fechaInicio: new Date() } });
    await prisma.procesoLote.create({ data: { procesoId: proceso.id, loteId: otro.id, rol: 'VIENTRES', desde: new Date() } });

    const r = await pasar();
    expect(r.juntados).toEqual([]);
    expect((await enPotrero(agent, P2)).map((l) => l[2]).sort((x, y) => x - y)).toEqual([50, 100]);
    await sinErroresDeStock();
  });

  it('se puede repetir: la segunda vez no cambia nada', async () => {
    const { agent, A, P2 } = await preparar();
    await mover(agent, { modo: 'NUEVO', mismoLote: true, loteOrigenId: A.id, cabezas: 100, destinoPotreroId: P2.id });
    await conNumeroPropio(await ultimoLote({ potreroId: P2.id }), { comoLoteNuevo: true });
    await mover(agent, { modo: 'NUEVO', mismoLote: true, loteOrigenId: A.id, cabezas: 50, destinoPotreroId: P2.id });
    await pasar();
    const fotosAntes = await prisma.versionStock.count();
    const lotesAntes = await prisma.lote.findMany({ orderBy: { id: 'asc' } });

    const r = await pasar();
    expect(r.lotes).toEqual([]);
    expect(r.juntados).toEqual([]);
    expect(await prisma.versionStock.count()).toBe(fotosAntes);
    expect(await prisma.lote.findMany({ orderBy: { id: 'asc' } })).toEqual(lotesAntes);
    expect(await auditoria(ACCION_GRUPOS)).toHaveLength(1);
  });

  it('sin nada viejo no hace nada ni deja auditoría', async () => {
    await preparar();
    const r = await pasar();
    expect(r.lotes).toEqual([]);
    expect(r.juntados).toEqual([]);
    expect(await auditoria(ACCION_GRUPOS)).toHaveLength(0);
  });
});
