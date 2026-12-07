// Objetivos y tareas (vistas por rol, 06/12; docs/superpowers/plans/2026-12-06-vistas-por-rol.md).
import { describe, expect, it } from 'vitest';
import { prisma } from '../src/db.js';
import { loggedAgent, useTestDatabase, usuarioCon } from './helpers.js';
import { prepararCampo } from './pecuaria-helpers.js';

useTestDatabase();

const ENCARGADO = { usuario: 'encargado.test', nombre: 'Encargado Test', password: 'encargado-password' };
const CAPATAZ = { usuario: 'capataz.test', nombre: 'Capataz Test', password: 'capataz-password' };
const DUENO = { usuario: 'dueno.test', nombre: 'Dueno Test', password: 'dueno-password' };

const TODO = ['tareas:VER', 'tareas:CREAR', 'tareas:EDITAR', 'tareas:ANULAR'];

// La estancia EJ con dos potreros (uno con la Manga al lado) y otra, OT.
async function escenario() {
  const base = await prepararCampo();
  const { potrero: P1 } = await base.potrero('8.1', { hectareas: 50 });
  const manga = await prisma.potrero.create({ data: { campoId: base.campo.id, nombre: 'Manga', tipo: 'MANGA' } });
  const otra = await prisma.campo.create({ data: { sigla: 'OT', nombre: 'Otra Estancia' } });
  const PO = await prisma.potrero.create({ data: { campoId: otra.id, nombre: 'O1', hectareas: 30 } });
  await usuarioCon(ENCARGADO, { permisos: ['pecuaria:VER', ...TODO], campoIds: [base.campo.id] });
  await usuarioCon(CAPATAZ, { permisos: ['pecuaria:VER', 'tareas:VER', 'tareas:EDITAR'], campoIds: [base.campo.id] });
  await usuarioCon(DUENO, { permisos: ['pecuaria:VER', 'pecuaria-resumen:VER', 'pecuaria-valor:VER'], todas: true });
  return {
    ...base,
    P1,
    manga,
    otra,
    PO,
    encargado: await loggedAgent(ENCARGADO),
    capataz: await loggedAgent(CAPATAZ),
    dueno: await loggedAgent(DUENO),
  };
}

const auditoria = (accion) => prisma.auditoria.findMany({ where: { accion }, orderBy: { id: 'asc' } });

describe('objetivos y tareas', () => {
  it('el encargado crea, el capataz las ve y las marca hechas', async () => {
    const e = await escenario();
    const { body: t } = await e.encargado
      .post('/api/tareas')
      .send({ titulo: '  Recorrer el 8.1  ', campoId: e.campo.id, potreroId: e.P1.id, fecha: '2026-12-08' })
      .expect(201);
    expect(t).toMatchObject({
      tipo: 'TAREA',
      titulo: 'Recorrer el 8.1',
      fecha: '2026-12-08',
      estado: 'PENDIENTE',
      campo: { id: e.campo.id, sigla: 'EJ' },
      potrero: { id: e.P1.id, nombre: '8.1' },
      creadoPor: 'Encargado Test',
    });
    await e.encargado
      .post('/api/tareas')
      .send({ tipo: 'OBJETIVO', titulo: 'Destetar antes de fin de mes', campoId: e.campo.id, fecha: '2026-12-31' })
      .expect(201);

    const { body } = await e.capataz.get('/api/tareas').expect(200);
    expect(body.tareas.map((x) => x.titulo)).toEqual(['Recorrer el 8.1', 'Destetar antes de fin de mes']);
    expect(body.hoy).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    const { body: hecha } = await e.capataz.put(`/api/tareas/${t.id}/estado`).send({ estado: 'HECHA' }).expect(200);
    expect(hecha).toMatchObject({ estado: 'HECHA', hechaPor: 'Capataz Test' });
    expect(hecha.hechaEn).toBeTruthy();
    // Marcarla de nuevo no cambia nada ni se audita dos veces.
    await e.capataz.put(`/api/tareas/${t.id}/estado`).send({ estado: 'HECHA' }).expect(200);
    const { body: otraVez } = await e.capataz.put(`/api/tareas/${t.id}/estado`).send({ estado: 'PENDIENTE' }).expect(200);
    expect(otraVez).toMatchObject({ estado: 'PENDIENTE', hechaEn: null, hechaPor: null });

    expect((await auditoria('TAREA_CREADA')).map((a) => a.detalle.titulo)).toEqual(['Recorrer el 8.1', 'Destetar antes de fin de mes']);
    expect((await auditoria('TAREA_ESTADO')).map((a) => a.detalle.estado)).toEqual(['HECHA', 'PENDIENTE']);
  });

  it('el capataz no crea, no edita ni borra; el dueño no las ve', async () => {
    const e = await escenario();
    const { body: t } = await e.encargado.post('/api/tareas').send({ titulo: 'Arreglar el alambrado', campoId: e.campo.id, fecha: '2026-12-08' }).expect(201);
    await e.capataz.post('/api/tareas').send({ titulo: 'Otra', campoId: e.campo.id, fecha: '2026-12-08' }).expect(403);
    await e.capataz.patch(`/api/tareas/${t.id}`).send({ titulo: 'Cambiada' }).expect(403);
    await e.capataz.delete(`/api/tareas/${t.id}`).expect(403);
    await e.dueno.get('/api/tareas').expect(403);
  });

  it('editar y borrar, con la auditoría', async () => {
    const e = await escenario();
    const { body: t } = await e.encargado.post('/api/tareas').send({ titulo: 'Vacunar', campoId: e.campo.id, fecha: '2026-12-08' }).expect(201);
    const { body: ed } = await e.encargado.patch(`/api/tareas/${t.id}`).send({ titulo: 'Vacunar terneros', potreroId: e.P1.id }).expect(200);
    expect(ed).toMatchObject({ titulo: 'Vacunar terneros', potrero: { nombre: '8.1' }, fecha: '2026-12-08' });
    const [editada] = await auditoria('TAREA_EDITADA');
    expect(editada.detalle).toEqual({
      titulo: 'Vacunar terneros',
      antes: { titulo: 'Vacunar', potrero: null },
      despues: { titulo: 'Vacunar terneros', potrero: '8.1' },
    });
    // Sacarle el potrero.
    expect((await e.encargado.patch(`/api/tareas/${t.id}`).send({ potreroId: null }).expect(200)).body.potrero).toBeNull();
    await e.encargado.patch(`/api/tareas/${t.id}`).send({}).expect(400);

    await e.encargado.delete(`/api/tareas/${t.id}`).expect(204);
    expect(await prisma.tarea.count()).toBe(0);
    const [borrada] = await auditoria('TAREA_BORRADA');
    expect(borrada.detalle).toMatchObject({ titulo: 'Vacunar terneros', campo: 'EJ', estado: 'PENDIENTE' });
  });

  it('solo en sus estancias: lo de otra contesta 404', async () => {
    const e = await escenario();
    // Alice (todas las estancias, con todos los permisos de Pecuaria) no tiene tareas:
    // el superadmin sí, y deja una en la otra estancia.
    await usuarioCon({ usuario: 'jefe.test', nombre: 'Jefe Test', password: 'jefe-password' }, { permisos: TODO, todas: true });
    const jefe = await loggedAgent({ usuario: 'jefe.test', password: 'jefe-password' });
    const { body: ajena } = await jefe.post('/api/tareas').send({ titulo: 'En OT', campoId: e.otra.id, fecha: '2026-12-08' }).expect(201);
    await jefe.post('/api/tareas').send({ titulo: 'En EJ', campoId: e.campo.id, fecha: '2026-12-09' }).expect(201);

    expect((await jefe.get('/api/tareas').expect(200)).body.tareas.map((t) => t.titulo)).toEqual(['En OT', 'En EJ']);
    expect((await jefe.get(`/api/tareas?campoId=${e.otra.id}`).expect(200)).body.tareas.map((t) => t.titulo)).toEqual(['En OT']);

    expect((await e.capataz.get('/api/tareas').expect(200)).body.tareas.map((t) => t.titulo)).toEqual(['En EJ']);
    await e.capataz.get(`/api/tareas?campoId=${e.otra.id}`).expect(404);
    await e.capataz.put(`/api/tareas/${ajena.id}/estado`).send({ estado: 'HECHA' }).expect(404);
    await e.encargado.post('/api/tareas').send({ titulo: 'Allá', campoId: e.otra.id, fecha: '2026-12-08' }).expect(404);
    await e.encargado.delete(`/api/tareas/${ajena.id}`).expect(404);
  });

  it('controla el potrero, el título y la fecha', async () => {
    const e = await escenario();
    const crear = (datos) => e.encargado.post('/api/tareas').send({ titulo: 'X', campoId: e.campo.id, fecha: '2026-12-08', ...datos });
    expect((await crear({ potreroId: e.PO.id }).expect(400)).body.errors[0]).toMatch(/de la estancia elegida/);
    expect((await crear({ potreroId: e.manga.id }).expect(400)).body.errors[0]).toMatch(/Manga/);
    expect((await crear({ titulo: '   ' }).expect(400)).body.errors[0]).toMatch(/Escribí qué hay que hacer/);
    expect((await crear({ titulo: 'x'.repeat(121) }).expect(400)).body.errors[0]).toMatch(/120/);
    expect((await crear({ fecha: '2026-02-30' }).expect(400)).body.errors[0]).toMatch(/no es válida/);
    expect((await crear({ fecha: '2099-01-01' }).expect(400)).body.errors[0]).toMatch(/lejana/);
    expect((await crear({ tipo: 'OTRO' }).expect(400)).body.errors[0]).toMatch(/Objetivo o Tarea/);
  });

  it('las hechas hace más de un mes ya no se listan', async () => {
    const e = await escenario();
    const { body: t } = await e.encargado.post('/api/tareas').send({ titulo: 'Vieja', campoId: e.campo.id, fecha: '2026-10-01' }).expect(201);
    await e.encargado.post('/api/tareas').send({ titulo: 'Nueva', campoId: e.campo.id, fecha: '2026-12-01' }).expect(201);
    await prisma.tarea.update({ where: { id: t.id }, data: { estado: 'HECHA', hechaEn: new Date(Date.now() - 40 * 24 * 3600 * 1000) } });
    expect((await e.capataz.get('/api/tareas').expect(200)).body.tareas.map((x) => x.titulo)).toEqual(['Nueva']);
  });
});
