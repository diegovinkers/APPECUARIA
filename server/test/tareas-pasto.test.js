// Objetivo de pasto que se mide solo (11/12, cambios del sábado §5): "Pasto en
// N potreros por semana", por estancia. Cuenta los potreros distintos con pasto
// anotado de lunes a domingo (por quien sea), se renueva cada semana y no se
// marca a mano.
import { describe, expect, it } from 'vitest';
import { prisma } from '../src/db.js';
import { hoyISO } from '../src/pecuaria/importaciones.service.js';
import { semanaDe, tituloDe } from '../src/tareas/tareas.medida.js';
import { loggedAgent, useTestDatabase, usuarioCon } from './helpers.js';
import { prepararCampo } from './pecuaria-helpers.js';

useTestDatabase();

const ENCARGADO = { usuario: 'encargado.test', nombre: 'Encargado Test', password: 'encargado-password' };
const CAPATAZ = { usuario: 'capataz.test', nombre: 'Capataz Test', password: 'capataz-password' };
const dia = (iso) => new Date(`${iso}T00:00:00Z`);
const sumar = (iso, n) => new Date(dia(iso).getTime() + n * 86_400_000).toISOString().slice(0, 10);

async function escenario() {
  const base = await prepararCampo();
  const { potrero: P1 } = await base.potrero('8.1', { hectareas: 50 });
  const { potrero: P2 } = await base.potrero('8.2', { hectareas: 40 });
  const { potrero: P3 } = await base.potrero('8.3', { hectareas: 30 });
  const otra = await prisma.campo.create({ data: { sigla: 'OT', nombre: 'Otra Estancia' } });
  const PO = await prisma.potrero.create({ data: { campoId: otra.id, nombre: 'O1', hectareas: 30 } });
  await usuarioCon(ENCARGADO, { permisos: ['pecuaria:VER', 'tareas:VER', 'tareas:CREAR', 'tareas:EDITAR', 'tareas:ANULAR'], campoIds: [base.campo.id, otra.id] });
  await usuarioCon(CAPATAZ, { permisos: ['pecuaria:VER', 'tareas:VER', 'tareas:EDITAR'], campoIds: [base.campo.id] });
  return { ...base, P1, P2, P3, otra, PO, encargado: await loggedAgent(ENCARGADO), capataz: await loggedAgent(CAPATAZ) };
}
const lectura = (potrero, fecha, extra = {}) =>
  prisma.lecturaPasto.create({ data: { potreroId: potrero.id, campoId: potrero.campoId, fecha: dia(fecha), altura: 'MEDIO', momento: 'RECORRIDA', ...extra } });

describe('la semana y el título', () => {
  it('de lunes a domingo', () => {
    expect(semanaDe('2026-12-11')).toEqual({ desde: '2026-12-07', hasta: '2026-12-13' });
    expect(semanaDe('2026-12-07')).toEqual({ desde: '2026-12-07', hasta: '2026-12-13' });
    expect(semanaDe('2026-12-13')).toEqual({ desde: '2026-12-07', hasta: '2026-12-13' });
    expect(semanaDe('2026-12-14')).toEqual({ desde: '2026-12-14', hasta: '2026-12-20' });
    expect(tituloDe('PASTO_SEMANAL', 5)).toBe('Pasto en 5 potreros por semana');
    expect(tituloDe('PASTO_SEMANAL', 1)).toBe('Pasto en 1 potrero por semana');
  });
});

describe('el objetivo de pasto', () => {
  it('cuenta los potreros distintos de la estancia con pasto esta semana; no se marca a mano', async () => {
    const e = await escenario();
    const { body: o } = await e.encargado.post('/api/tareas').send({ tipo: 'OBJETIVO', medida: 'PASTO_SEMANAL', meta: 3, campoId: e.campo.id }).expect(201);
    const semana = semanaDe(hoyISO());
    expect(o).toMatchObject({ tipo: 'OBJETIVO', titulo: 'Pasto en 3 potreros por semana', medida: 'PASTO_SEMANAL', meta: 3, potrero: null, estado: 'PENDIENTE' });
    expect(o.avance).toEqual({ hechos: 0, meta: 3, ...semana, cumplido: false });

    // Esta semana: 8.1 (dos veces) y 8.2. No cuentan: una anulada (8.3), la
    // semana pasada (8.3) ni la otra estancia.
    await lectura(e.P1, semana.desde);
    await lectura(e.P1, semana.hasta, { momento: 'ENTRADA' });
    await lectura(e.P2, semana.desde);
    await lectura(e.P3, semana.desde, { anulada: true });
    await lectura(e.P3, sumar(semana.desde, -1));
    await lectura(e.PO, semana.desde);

    const { body } = await e.capataz.get('/api/tareas').expect(200);
    const [visto] = body.tareas;
    expect(visto.avance).toEqual({ hechos: 2, meta: 3, ...semana, cumplido: false });
    await lectura(e.P3, semana.hasta);
    expect((await e.capataz.get('/api/tareas').expect(200)).body.tareas[0].avance).toMatchObject({ hechos: 3, cumplido: true });
    // Sigue pendiente: se renueva cada semana. No se marca.
    expect((await e.capataz.put(`/api/tareas/${o.id}/estado`).send({ estado: 'HECHA' }).expect(400)).body.errors).toEqual(['Este objetivo se cuenta solo: no se marca']);
    expect((await prisma.tarea.findUnique({ where: { id: o.id } })).estado).toBe('PENDIENTE');
  });

  it('la meta se cambia (con el título); lo demás no. La auditoría guarda la meta', async () => {
    const e = await escenario();
    const { body: o } = await e.encargado.post('/api/tareas').send({ tipo: 'OBJETIVO', medida: 'PASTO_SEMANAL', meta: 5, campoId: e.campo.id }).expect(201);
    const { body: editado } = await e.encargado.patch(`/api/tareas/${o.id}`).send({ meta: 4 }).expect(200);
    expect(editado).toMatchObject({ titulo: 'Pasto en 4 potreros por semana', meta: 4 });
    expect((await e.encargado.patch(`/api/tareas/${o.id}`).send({ titulo: 'Otra cosa' }).expect(400)).body.errors).toEqual(['De este objetivo solo se cambia la meta']);
    const [creada] = await prisma.auditoria.findMany({ where: { accion: 'TAREA_CREADA' } });
    expect(creada.detalle).toMatchObject({ medida: 'PASTO_SEMANAL', meta: 5 });
    const [cambio] = await prisma.auditoria.findMany({ where: { accion: 'TAREA_EDITADA' } });
    expect(cambio.detalle).toMatchObject({ antes: { meta: 5 }, despues: { meta: 4 } });
  });

  it('controles: solo un objetivo, con meta, de la estancia entera; una tarea común no lleva meta', async () => {
    const e = await escenario();
    const enviar = (body) => e.encargado.post('/api/tareas').send({ campoId: e.campo.id, ...body }).expect(400);
    expect((await enviar({ tipo: 'TAREA', medida: 'PASTO_SEMANAL', meta: 3 })).body.errors).toEqual(['Solo un objetivo se mide solo']);
    expect((await enviar({ tipo: 'OBJETIVO', medida: 'PASTO_SEMANAL' })).body.errors).toEqual(['Poné en cuántos potreros por semana']);
    expect((await enviar({ tipo: 'OBJETIVO', medida: 'PASTO_SEMANAL', meta: 0 })).body.errors).toEqual(['La meta tiene que ser 1 o más']);
    expect((await enviar({ tipo: 'OBJETIVO', medida: 'PASTO_SEMANAL', meta: 3, potreroId: e.P1.id })).body.errors).toEqual([
      'El objetivo de pasto es de toda la estancia, no de un potrero',
    ]);
    expect((await enviar({ tipo: 'OBJETIVO', titulo: 'Algo', fecha: '2026-12-31', meta: 3 })).body.errors).toEqual(['La meta va con un objetivo que se mide solo']);
    expect((await enviar({ tipo: 'TAREA', fecha: '2026-12-31' })).body.errors).toEqual(['Escribí qué hay que hacer']);
    // El capataz no crea.
    await e.capataz.post('/api/tareas').send({ tipo: 'OBJETIVO', medida: 'PASTO_SEMANAL', meta: 3, campoId: e.campo.id }).expect(403);
  });
});
