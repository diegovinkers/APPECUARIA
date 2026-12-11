// Anular con motivo y aviso (11/12, cambios del sábado §8): toda anulación o
// reversión pide el motivo, y al superadmin le llega un aviso con qué fue,
// quién, cuándo y el motivo, con "Visto". Nada se borra.
import { describe, expect, it } from 'vitest';
import { prisma } from '../src/db.js';
import { ACCIONES_CON_AVISO, avisosEntre, textoAviso } from '../src/avisos/avisos.js';
import { CAPATAZ_PERMISOS, PECUARIA_TODO, loggedAgent, superAgent, useTestDatabase, usuarioCon } from './helpers.js';
import { prepararCampo } from './pecuaria-helpers.js';

useTestDatabase();

const JEFE = { usuario: 'jefe.test', nombre: 'Jefe Test', password: 'jefe-password' };
const CAPATAZ = { usuario: 'capataz.test', nombre: 'Capataz Test', password: 'capataz-password' };
const API = '/api/pecuaria';
const MOTIVO = { motivo: 'Se cargó en el potrero equivocado' };

async function escenario() {
  const base = await prepararCampo();
  const { potrero: P1, lote } = await base.potrero('8.1', { hectareas: 50, lotes: [['A', 'Terneros', 100, 180]] });
  const { potrero: P2 } = await base.potrero('8.2', { hectareas: 40 });
  await usuarioCon(JEFE, { permisos: PECUARIA_TODO, campoIds: [base.campo.id] });
  await usuarioCon(CAPATAZ, { permisos: CAPATAZ_PERMISOS, campoIds: [base.campo.id] });
  const superadmin = await superAgent();
  return { ...base, P1, P2, A: lote.A, jefe: await loggedAgent(JEFE), capataz: await loggedAgent(CAPATAZ), superadmin };
}

describe('el motivo, en toda anulación', () => {
  it('pasto, lluvia, apartes y procesos: sin motivo no se anula; con motivo, queda guardado', async () => {
    const e = await escenario();
    const { body: pasto } = await e.jefe.post(`${API}/pasto`).send({ lecturas: [{ potreroId: e.P1.id, altura: 'MEDIO' }] }).expect(201);
    const lectura = await prisma.lecturaPasto.findFirst({ where: { grupoId: pasto.grupoId } });
    expect((await e.jefe.post(`${API}/pasto/${lectura.id}/anular`).send({}).expect(400)).body.errors[0]).toMatch(/por qué/);
    await e.jefe.post(`${API}/pasto/${lectura.id}/anular`).send(MOTIVO).expect(200);
    expect(await prisma.lecturaPasto.findUnique({ where: { id: lectura.id } })).toMatchObject({ anulada: true, motivoAnulacion: MOTIVO.motivo });

    const { body: lluvia } = await e.jefe.post(`${API}/lluvia`).send({ campoId: e.campo.id, lecturas: [{ potreroId: e.P1.id, mm: 20 }, { potreroId: e.P2.id, mm: 20 }] }).expect(201);
    const ll = await prisma.lecturaLluvia.findFirst({ where: { grupoId: lluvia.grupoId } });
    await e.jefe.post(`${API}/lluvia/${ll.id}/anular`).send({ motivo: 'no' }).expect(400);
    await e.jefe.post(`${API}/lluvia/grupo/${lluvia.grupoId}/anular`).send({}).expect(400);
    await e.jefe.post(`${API}/lluvia/grupo/${lluvia.grupoId}/anular`).send(MOTIVO).expect(200);
    expect(await prisma.lecturaLluvia.findUnique({ where: { id: ll.id } })).toMatchObject({ anulada: true, motivoAnulacion: MOTIVO.motivo });

    const { body: aparte } = await e.jefe.post(`${API}/lotes/${e.A.id}/apartes`).send({ tamano: 'PUNTA', fecha: '2026-12-01' }).expect(201);
    await e.jefe.post(`${API}/apartes/${aparte.id}/anular`).send({}).expect(400);
    await e.jefe.post(`${API}/apartes/${aparte.id}/anular`).send(MOTIVO).expect(200);
    expect((await prisma.aparte.findUnique({ where: { id: aparte.id } })).motivoAnulacion).toBe(MOTIVO.motivo);

    // Nada se borró.
    expect(await prisma.lecturaPasto.count()).toBe(1);
    expect(await prisma.lecturaLluvia.count()).toBeGreaterThan(0);
  });

  it('procesos: anular una carga o el proceso pide el motivo', async () => {
    const e = await escenario();
    await e.jefe.post(`${API}/procesos/1/anular`).send({}).expect(400);
    await e.jefe.post(`${API}/procesos/1/cargas/x/anular`).send({}).expect(400);
  });
});

describe('el aviso al superadmin', () => {
  it('cada anulación o reversión deja un aviso: qué, quién, cuándo y el motivo; "Visto" lo saca de los nuevos', async () => {
    const e = await escenario();
    const { body: pasto } = await e.jefe.post(`${API}/pasto`).send({ lecturas: [{ potreroId: e.P1.id, altura: 'BAJO' }] }).expect(201);
    const lectura = await prisma.lecturaPasto.findFirst({ where: { grupoId: pasto.grupoId } });
    await e.jefe.post(`${API}/pasto/${lectura.id}/anular`).send(MOTIVO).expect(200);

    const { body: mov } = await e.jefe.post(`${API}/movimientos`).send({ loteOrigenId: e.A.id, cabezas: 100, destinoPotreroId: e.P2.id, modo: 'ENTERO' }).expect(201);
    await e.jefe.post(`${API}/movimientos/${mov.movimiento.id}/revertir`).send({ motivo: 'Iban a otro potrero' }).expect(201);

    expect((await e.superadmin.get('/api/avisos/cuantos').expect(200)).body).toEqual({ nuevos: 2 });
    const { body: nuevos } = await e.superadmin.get('/api/avisos').expect(200);
    expect(nuevos).toHaveLength(2);
    // El más nuevo primero.
    expect(nuevos[0]).toMatchObject({ accion: 'MOVIMIENTO_REVERTIDO', quien: 'Jefe Test', motivo: 'Iban a otro potrero', visto: false });
    expect(nuevos[0].que).toMatch(/^Se revirtió un movimiento/);
    expect(nuevos[0].que).toMatch(/100 cabezas/);
    expect(nuevos[1]).toMatchObject({ accion: 'PASTO_ANULADO', quien: 'Jefe Test', motivo: MOTIVO.motivo });
    expect(nuevos[1].que).toBe(`Se anuló el pasto bajo de 8.1 del ${new Date().toLocaleDateString('es-UY', { timeZone: 'America/Montevideo', day: '2-digit', month: '2-digit', year: 'numeric' })}`);
    expect(Date.parse(nuevos[1].cuando)).not.toBeNaN();

    const { body: visto } = await e.superadmin.post(`/api/avisos/${nuevos[1].id}/visto`).expect(200);
    expect(visto).toMatchObject({ visto: true, vistoPor: 'Super Test' });
    expect((await e.superadmin.get('/api/avisos/cuantos')).body).toEqual({ nuevos: 1 });
    expect((await e.superadmin.get('/api/avisos?ver=vistos')).body.map((a) => a.id)).toEqual([nuevos[1].id]);
    // Marcarlo otra vez no cambia nada.
    await e.superadmin.post(`/api/avisos/${nuevos[1].id}/visto`).expect(200);
    await e.superadmin.post('/api/avisos/9999/visto').expect(404);
    // Nada se borra: los dos siguen en la tabla.
    expect(await prisma.aviso.count()).toBe(2);
  });

  it('solo el superadmin ve los avisos', async () => {
    const e = await escenario();
    await e.jefe.get('/api/avisos').expect(403);
    await e.jefe.get('/api/avisos/cuantos').expect(403);
    await e.capataz.get('/api/avisos').expect(403);
    await e.capataz.post('/api/avisos/1/visto').expect(403);
  });

  it('registrar algo que no es una anulación no avisa', async () => {
    const e = await escenario();
    await e.jefe.post(`${API}/pasto`).send({ lecturas: [{ potreroId: e.P1.id, altura: 'MEDIO' }] }).expect(201);
    expect(await prisma.aviso.count()).toBe(0);
  });

  it('para el resumen semanal: los de un período, vistos o no', async () => {
    const e = await escenario();
    const { body: pasto } = await e.jefe.post(`${API}/pasto`).send({ lecturas: [{ potreroId: e.P1.id, altura: 'MEDIO' }] }).expect(201);
    const lectura = await prisma.lecturaPasto.findFirst({ where: { grupoId: pasto.grupoId } });
    await e.jefe.post(`${API}/pasto/${lectura.id}/anular`).send(MOTIVO).expect(200);
    const ahora = Date.now();
    expect(await avisosEntre(new Date(ahora - 3600_000), new Date(ahora + 3600_000))).toHaveLength(1);
    expect(await avisosEntre(new Date(ahora - 7 * 86_400_000), new Date(ahora - 86_400_000))).toHaveLength(0);
  });
});

describe('qué fue (texto del aviso)', () => {
  it('una oración por cada clase de anulación', () => {
    expect(ACCIONES_CON_AVISO.has('MOVIMIENTO_REVERTIDO')).toBe(true);
    expect(ACCIONES_CON_AVISO.has('MOVIMIENTO_REGISTRADO')).toBe(false);
    expect(textoAviso('MOVIMIENTO_REVERTIDO', 'movimiento', { fecha: '2026-12-10', cabezas: 20, origen: { potrero: '8.1' }, destino: { potrero: '12' } })).toBe(
      'Se revirtió un movimiento del 10/12/2026: 20 cabezas de 8.1 a 12',
    );
    expect(textoAviso('EVENTO_ANULADO', 'evento_registro', { tipo: 'Pesada', fecha: '2026-12-10', lotes: [{ lote: '26-07', potrero: '8.1', cabezas: 40 }] })).toBe(
      'Se anuló Pesada del 10/12/2026: lote 26-07 en 8.1 (40 cabezas)',
    );
    expect(textoAviso('EVENTO_ANULADO', 'proceso', { proceso: 'Entore 2026-27', etapa: 'DIAGNOSTICO', fecha: '2026-12-10' })).toBe(
      'Se anuló una carga del proceso Entore 2026-27 (diagnostico) del 10/12/2026',
    );
    expect(textoAviso('PROCESO_ANULADO', 'proceso', { nombre: 'Entore 2026-27' })).toBe('Se anuló el proceso Entore 2026-27');
    expect(textoAviso('LLUVIA_ANULADA', 'lectura_lluvia', { potreros: [{ potrero: '8.1', fecha: '2026-12-10', mm: 20 }] })).toBe('Se anuló la lluvia del 10/12/2026 de 8.1 (20 mm)');
    expect(textoAviso('LLUVIA_ANULADA', 'lectura_lluvia', { potreros: [{ potrero: '8.1', fecha: '2026-12-10', mm: 20 }, { potrero: '8.2', fecha: '2026-12-10', mm: 20 }] })).toBe(
      'Se anuló la lluvia del 10/12/2026 en 2 potreros',
    );
    expect(textoAviso('OPERACION_REVERTIDA', 'evento_movimiento', { operacionId: 45, titulo: 'Vacunación' })).toBe('Se revirtió la operación #45 · Vacunación');
  });
});
