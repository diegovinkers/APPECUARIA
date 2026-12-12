// Datos al día (bloque 8 de la noche del 12/12): pasto, lluvia y recuentos de
// cada estancia, contados por estancia (no por persona), para el jefe
// pecuario. El capataz no lo ve (pide pecuaria:EDITAR).
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { prisma } from '../src/db.js';
import { DIAS_SIN_DATO, datosAlDia, estadoDato } from '../src/pecuaria/datos-al-dia.service.js';
import { loggedAgent, useTestDatabase, usuarioCon } from './helpers.js';
import { prepararCampo } from './pecuaria-helpers.js';

useTestDatabase();

const JEFE = { usuario: 'jefe.datos', nombre: 'Jefe Datos', password: 'jefe-datos-password' };
const CAPATAZ = { usuario: 'capataz.datos', nombre: 'Capataz Datos', password: 'capataz-datos-password' };
const dia = (iso) => new Date(`${iso}T00:00:00Z`);
const HOY = '2026-12-12'; // sábado: la semana va del 07 al 13; el mes, del 01 al 12.

async function escenario() {
  const base = await prepararCampo();
  const { potrero: P1, lote: L1 } = await base.potrero('8.1', { hectareas: 50, lotes: [['A', 'Vacas', 100], ['B', 'Terneros', 50]] });
  const { potrero: P2, lote: L2 } = await base.potrero('8.2', { hectareas: 40, lotes: [['C', 'Novillos', 30]] });
  const { potrero: P3 } = await base.potrero('8.3', { hectareas: 30 });
  const { lote: L4 } = await base.potrero('Corral 1', { tipo: 'CORRAL', lotes: [['D', 'Terneros', 20]] });
  const otra = await prisma.campo.create({ data: { sigla: 'OT', nombre: 'Otra Estancia' } });
  await prisma.potrero.create({ data: { campoId: otra.id, nombre: 'O1', hectareas: 30 } });
  return { ...base, P1, P2, P3, A: L1.A, B: L1.B, C: L2.C, D: L4.D, otra };
}

const pasto = (potrero, fecha, extra = {}) =>
  prisma.lecturaPasto.create({ data: { potreroId: potrero.id, campoId: potrero.campoId, fecha: dia(fecha), altura: 'MEDIO', momento: 'RECORRIDA', ...extra } });
const lluvia = (potrero, fecha) =>
  prisma.lecturaLluvia.create({ data: { potreroId: potrero.id, campoId: potrero.campoId, fecha: dia(fecha), mm: 12, grupoId: randomUUID() } });
async function recuento(lote, fecha, extra = {}) {
  const tipo = await prisma.tipoMovimiento.findUnique({ where: { clave: 'RECUENTO' } });
  return prisma.eventoRegistro.create({
    data: { tipoId: tipo.id, fecha: dia(fecha), campoId: lote.campoId, potreroId: lote.potreroId, loteId: lote.id, cabezas: 10, datos: { contadas: 10 }, grupoId: randomUUID(), ...extra },
  });
}

describe('estadoDato', () => {
  it('hace cuántos días; sin dato o hace tres semanas o más, atrasado', () => {
    expect(estadoDato('2026-12-10', HOY)).toEqual({ ultima: '2026-12-10', dias: 2, atrasado: false });
    expect(estadoDato('2026-11-22', HOY)).toEqual({ ultima: '2026-11-22', dias: 20, atrasado: false });
    expect(estadoDato('2026-11-21', HOY)).toEqual({ ultima: '2026-11-21', dias: DIAS_SIN_DATO, atrasado: true });
    expect(estadoDato(null, HOY)).toEqual({ ultima: null, dias: null, atrasado: true });
  });
});

describe('datos al día', () => {
  it('cuenta por estancia: pasto de la semana y del mes, la última lluvia y los lotes contados este mes', async () => {
    const e = await escenario();
    // Pasto: 8.1 esta semana; 8.2 este mes (no esta semana); 8.3 el mes pasado y una anulada esta semana.
    await pasto(e.P1, '2026-12-08');
    await pasto(e.P1, '2026-12-09', { momento: 'ENTRADA' });
    await pasto(e.P2, '2026-12-02');
    await pasto(e.P3, '2026-11-30');
    await pasto(e.P3, '2026-12-09', { anulada: true });
    // Lluvia: la última, hace 27 días.
    await lluvia(e.P1, '2026-11-10');
    await lluvia(e.P2, '2026-11-15');
    // Recuentos: A este mes; B anulado; C el mes pasado.
    await recuento(e.A, '2026-12-05');
    await recuento(e.B, '2026-12-06', { anulado: true });
    await recuento(e.C, '2026-11-28');

    const datos = await datosAlDia({ campoIds: [e.campo.id, e.otra.id] }, { hoy: HOY });
    expect(datos.semana).toEqual({ desde: '2026-12-07', hasta: '2026-12-13' });
    expect(datos.mes).toEqual({ desde: '2026-12-01', hasta: HOY });
    expect(datos.estancias.map((x) => x.campo.sigla)).toEqual([e.campo.sigla, 'OT']);
    const [aca, otra] = datos.estancias;
    // Los corrales no cuentan para el pasto; sus lotes sí para el recuento.
    expect(aca.pasto).toEqual({ potreros: 3, semana: 1, mes: 2, ultima: '2026-12-09', dias: 3, atrasado: false });
    expect(aca.lluvia).toEqual({ ultima: '2026-11-15', dias: 27, atrasado: true });
    expect(aca.recuento).toEqual({ lotes: 4, contados: 1, ultima: '2026-12-05', dias: 7, atrasado: false });
    // La otra estancia, sin nada anotado: todo atrasado (en gris, no en rojo).
    expect(otra.pasto).toEqual({ potreros: 1, semana: 0, mes: 0, ultima: null, dias: null, atrasado: true });
    expect(otra.lluvia.atrasado).toBe(true);
    expect(otra.recuento).toEqual({ lotes: 0, contados: 0, ultima: null, dias: null, atrasado: true });

    // Solo las estancias del usuario; los feedlots no entran.
    await prisma.campo.create({ data: { sigla: 'FL', nombre: 'Feedlot', tipo: 'CONFINAMIENTO' } });
    expect((await datosAlDia({ esSuperadmin: true }, { hoy: HOY })).estancias.map((x) => x.campo.sigla)).toEqual([e.campo.sigla, 'OT']);
    expect((await datosAlDia({ campoIds: [e.otra.id] }, { hoy: HOY })).estancias.map((x) => x.campo.sigla)).toEqual(['OT']);
  });

  it('la API: el jefe (EDITAR) lo ve, de sus estancias o de una; el capataz no', async () => {
    const e = await escenario();
    await usuarioCon(JEFE, { permisos: ['pecuaria:VER', 'pecuaria:CREAR', 'pecuaria:EDITAR'], campoIds: [e.campo.id] });
    await usuarioCon(CAPATAZ, { permisos: ['pecuaria:VER', 'pecuaria:CREAR'], campoIds: [e.campo.id] });
    const jefe = await loggedAgent(JEFE);
    const capataz = await loggedAgent(CAPATAZ);

    const { body } = await jefe.get('/api/pecuaria/datos-al-dia').expect(200);
    expect(body.estancias.map((x) => x.campo.sigla)).toEqual([e.campo.sigla]);
    expect(body.estancias[0].recuento).toMatchObject({ lotes: 4, contados: 0 });
    expect((await jefe.get(`/api/pecuaria/datos-al-dia?campoId=${e.campo.id}`).expect(200)).body.estancias).toHaveLength(1);
    await jefe.get(`/api/pecuaria/datos-al-dia?campoId=${e.otra.id}`).expect(404);
    await jefe.get('/api/pecuaria/datos-al-dia?campoId=abc').expect(400);
    await capataz.get('/api/pecuaria/datos-al-dia').expect(403);
  });
});
