// Al feedlot y Sacar a campo (docs/superpowers/specs/2026-12-07-feedlot-y-campo-design.md).
// Escenario ficticio: Estancia Ejemplo (EJ) con 8.1 (120 Terneros de 180 kg),
// 12 y P 55, y su Manga; su feedlot FE (Feedlot Ejemplo) con los corrales C1 y
// C2; Estancia Otra (OT) con P4 y su feedlot FO con el corral K1.
import { describe, expect, it } from 'vitest';
import { prisma } from '../src/db.js';
import { DIRECCION, direccionEntre, mismaFamilia } from '../src/pecuaria/feedlot.pareja.js';
import { resultadoEncierre, textoEncierre } from '../src/pecuaria/feedlot.movimientos.js';
import { diasEntre } from '../src/pecuaria/feedlot.service.js';
import { PECUARIA_TODO, loggedAgent, useTestDatabase, usuarioCon } from './helpers.js';
import { auditoria, hoy, sinErroresDeStock } from './pecuaria-helpers.js';
import { prepararOperaciones, stock } from './operaciones-helpers.js';

useTestDatabase();

const API = '/api/pecuaria';
const ENTRADA = '2026-11-20';

async function preparar() {
  const base = await prepararOperaciones();
  const fe = await prisma.campo.create({ data: { sigla: 'FE', nombre: 'Feedlot Ejemplo', tipo: 'CONFINAMIENTO', estanciaId: base.campo.id, orden: 10 } });
  const C1 = await prisma.potrero.create({ data: { campoId: fe.id, nombre: 'C1', tipo: 'CORRAL', metrosComedero: 40 } });
  const C2 = await prisma.potrero.create({ data: { campoId: fe.id, nombre: 'C2', tipo: 'CORRAL' } });
  const fo = await prisma.campo.create({ data: { sigla: 'FO', nombre: 'Feedlot Otra', tipo: 'CONFINAMIENTO', estanciaId: base.otro.id, orden: 11 } });
  const K1 = await prisma.potrero.create({ data: { campoId: fo.id, nombre: 'K1', tipo: 'CORRAL' } });
  const causa = Object.fromEntries((await prisma.causaMovimiento.findMany()).map((c) => [c.codigo, c.id]));
  return { ...base, fe, fo, C1, C2, K1, causa };
}

const alFeedlot = (agent, body, esperado = 201) => agent.post(`${API}/movimientos/feedlot`).send({ direccion: 'ENTRADA', ...body }).expect(esperado);
const aCampo = (agent, body, esperado = 201) => agent.post(`${API}/movimientos/feedlot`).send({ direccion: 'SALIDA', ...body }).expect(esperado);
const pasosDe = async (id) => (await prisma.movimiento.findMany({ where: { eventoId: id }, orderBy: { id: 'asc' }, include: { potreroDestino: true, tipo: true } })).map((m) => [m.paso, m.potreroDestino.nombre, m.tipo.clave]);

// Los 120 Terneros de 8.1 al corral C1 el 20/11, para engorde, con 185 kg.
async function entrarTodos(s, extra = {}) {
  const { body } = await alFeedlot(s.agent, { loteOrigenId: s.A.id, cabezas: 120, destinoPotreroId: s.C1.id, causaId: s.causa['FE-001'], pesoPromedioKg: 185, fecha: ENTRADA, ...extra });
  return body;
}

describe('cuentas puras', () => {
  it('la dirección entre una estancia y su feedlot', () => {
    const ej = { id: 1, tipo: 'ESTANCIA', estanciaId: null };
    const fe = { id: 2, tipo: 'CONFINAMIENTO', estanciaId: 1 };
    const ot = { id: 3, tipo: 'ESTANCIA', estanciaId: null };
    const fo = { id: 4, tipo: 'CONFINAMIENTO', estanciaId: 3 };
    expect(direccionEntre(ej, fe)).toBe(DIRECCION.ENTRADA);
    expect(direccionEntre(fe, ej)).toBe(DIRECCION.SALIDA);
    expect(direccionEntre(ej, fo)).toBeNull();
    expect(direccionEntre(fe, ot)).toBeNull();
    expect(direccionEntre(ej, ot)).toBeNull();
    expect(direccionEntre(fe, fo)).toBeNull();
    expect(mismaFamilia([ej, fe])).toBe(true);
    expect(mismaFamilia([ej, fo])).toBe(false);
    expect(mismaFamilia([ej, ot])).toBe(false);
  });

  it('el resultado del encierre: con peso, estimado y desde la última pesada', () => {
    const real = resultadoEncierre({ fechaEntrada: '2026-09-01', pesoEntradaKg: 180, fecha: '2026-11-25', pesoSalidaKg: 290, gmdKg: 1.5 });
    expect(real).toMatchObject({ dias: 85, pesoEntradaKg: 180, pesoSalidaKg: 290, estimado: false, kgGanados: 110, gmdKg: 1.29, gmdEsperadaKg: 1.5 });
    expect(textoEncierre(real)).toBe('85 días en el corral · entraron con 180 kg, salen con 290 kg · +110 kg por cabeza · GMD 1,29 kg/día');

    const estimado = resultadoEncierre({ fechaEntrada: '2026-09-01', pesoEntradaKg: 180, fecha: '2026-11-25', gmdKg: 1.5 });
    expect(estimado).toMatchObject({ estimado: true, pesoSalidaKg: 307.5, kgGanados: 127.5, gmdKg: 1.5 });
    expect(textoEncierre(estimado)).toContain('salen con ≈307,5 kg');

    const conPesada = resultadoEncierre({ fechaEntrada: '2026-09-01', pesoEntradaKg: 180, fecha: '2026-11-25', pesadas: [{ fecha: '2026-11-15', pesoKg: 280 }], gmdKg: 1.5 });
    expect(conPesada.pesoSalidaKg).toBe(295);

    const sinEntrada = resultadoEncierre({ fecha: '2026-11-25', pesoSalidaKg: 290, gmdKg: 1.5 });
    expect(sinEntrada).toMatchObject({ dias: null, kgGanados: null, gmdKg: null, pesoSalidaKg: 290 });
  });
});

describe('Al feedlot', () => {
  it('derecho: el lote entero al corral, con el motivo y la entrada de hoy', async () => {
    const s = await preparar();
    await prisma.lote.update({ where: { id: s.A.id }, data: { fechaEntrada: new Date('2026-01-01T00:00:00Z'), pesoEntradaKg: 99 } });
    const body = await entrarTodos(s);
    expect(body.operacion).toMatchObject({ tipo: 'FEEDLOT', estado: 'CERRADA', titulo: 'Al feedlot · Engorde / terminación' });
    expect(body.direccion).toBe('ENTRADA');
    expect(body.causa.nombre).toBe('Engorde / terminación');
    expect(body.movimiento).toMatchObject({ cabezas: 120, potreroOrigen: '8.1', potreroDestino: 'C1', enLaManga: false });
    expect(body.entrada).toMatchObject({ fechaEntrada: ENTRADA, pesoEntradaKg: 185, cicloDias: 120, salidaProbable: '2027-03-20' });
    expect(await stock(s.C1.id)).toEqual([['Terneros 8.1', 'Terneros', 120]]);
    expect(await stock(s.P81.id)).toEqual([]);

    // La entrada es la de hoy (antes tenía una vieja).
    const lote = await prisma.lote.findUnique({ where: { id: s.A.id } });
    expect(lote).toMatchObject({ campoId: s.fe.id, potreroId: s.C1.id });
    expect(lote.fechaEntrada.toISOString().slice(0, 10)).toBe(ENTRADA);
    expect(Number(lote.pesoEntradaKg)).toBe(185);

    const m = await prisma.movimiento.findFirst({ where: { eventoId: body.operacion.id }, include: { tipo: true } });
    expect(m).toMatchObject({ causaId: s.causa['FE-001'], campoOtroId: s.fe.id, guia: null });
    expect(m.tipo.clave).toBe('ENTRADA_FEEDLOT');
    expect(m.encierre).toMatchObject({ fechaEntrada: ENTRADA, pesoEntradaKg: 185, antes: { fechaEntrada: '2026-01-01', pesoEntradaKg: 99 } });

    // Se ve en las dos listas, con su nombre.
    for (const c of [s.campo, s.fe]) {
      const lista = (await s.agent.get(`${API}/campos/${c.id}/movimientos`).expect(200)).body;
      const fila = lista.movimientos.find((x) => x.operacion?.id === body.operacion.id);
      expect(fila).toMatchObject({ tipo: { clave: 'ENTRADA_FEEDLOT', nombre: 'Al feedlot' }, causa: { nombre: 'Engorde / terminación' } });
      expect(lista.operaciones[body.operacion.id]).toMatchObject({ tipo: 'FEEDLOT', movimientos: ['Al feedlot'], cabezas: 120 });
    }
    // Y en Operaciones, entre las cerradas.
    const ops = (await s.agent.get(`${API}/operaciones`).expect(200)).body;
    expect(ops.cerradas.map((o) => o.id)).toContain(body.operacion.id);
    expect((await auditoria('MOVIMIENTO_FEEDLOT'))[0].detalle).toMatchObject({ direccion: 'ENTRADA', motivo: 'Engorde / terminación', estancia: 'EJ', feedlot: 'FE' });
    await sinErroresDeStock();
  });

  it('una parte: un grupo del mismo lote en el corral, con su entrada; el resto queda', async () => {
    const s = await preparar();
    await alFeedlot(s.agent, { loteOrigenId: s.A.id, cabezas: 100, destinoPotreroId: s.C1.id, causaId: s.causa['FE-002'], fecha: ENTRADA });
    expect(await stock(s.P81.id)).toEqual([['Terneros 8.1', 'Terneros', 20]]);
    const grupo = await prisma.lote.findFirst({ where: { potreroId: s.C1.id, activo: true } });
    expect(grupo.raizId).toBe(s.A.id);
    expect(grupo.fechaEntrada.toISOString().slice(0, 10)).toBe(ENTRADA);
    // Sin peso de los que entran, el del lote.
    expect(Number(grupo.pesoEntradaKg)).toBe(180);
    expect((await prisma.lote.findUnique({ where: { id: s.A.id } })).fechaEntrada).toBeNull();
    await sinErroresDeStock();
  });

  it('controles: motivo, peso para engorde, nota con "Otro" y el destino', async () => {
    const s = await preparar();
    const base = { loteOrigenId: s.A.id, cabezas: 120, destinoPotreroId: s.C1.id, fecha: ENTRADA };
    const error = async (body, mensaje) => expect((await alFeedlot(s.agent, body, 400)).body.errors[0]).toContain(mensaje);
    await error({ ...base, causaId: s.causa['FE-001'] }, 'cargá el peso de entrada');
    await error({ ...base, causaId: s.causa['FS-001'] }, 'Elegí para qué entran');
    await error({ ...base, causaId: s.causa['FE-009'] }, 'escribí el motivo');
    await error({ ...base, causaId: s.causa['FE-002'], destinoPotreroId: s.P12.id }, 'corral del feedlot de esta estancia');
    await error({ ...base, causaId: s.causa['FE-002'], destinoPotreroId: s.K1.id }, 'corral del feedlot de esta estancia');
    await error({ ...base, causaId: s.causa['FE-002'], destinoPotreroId: undefined }, 'Elegí el corral');
    await alFeedlot(s.agent, { ...base, causaId: s.causa['FE-009'], nota: 'Prueba de dieta' });
    // Ya en el feedlot: para cambiar de corral, "Mover de corral".
    await error({ ...base, causaId: s.causa['FE-002'], destinoPotreroId: s.C2.id }, 'ya están en el feedlot');
    expect(await stock(s.C1.id)).toEqual([['Terneros 8.1', 'Terneros', 120]]);
  });

  it('por la Manga: sin corral quedan en la Manga; desde ahí, al corral en la misma operación', async () => {
    const s = await preparar();
    const { body: uno } = await alFeedlot(s.agent, { loteOrigenId: s.A.id, cabezas: 120, porManga: true, causaId: s.causa['FE-001'], pesoPromedioKg: 185, fecha: ENTRADA });
    expect(uno.operacion).toMatchObject({ tipo: 'FEEDLOT', estado: 'ABIERTA' });
    expect(uno.movimiento.enLaManga).toBe(true);
    expect(await stock(s.mangaEJ.id)).toEqual([['Terneros 8.1', 'Terneros', 120]]);

    const { body: dos } = await alFeedlot(s.agent, { loteOrigenId: s.A.id, cabezas: 120, destinoPotreroId: s.C1.id, causaId: s.causa['FE-001'], pesoPromedioKg: 186, fecha: ENTRADA });
    expect(dos.operacion).toMatchObject({ id: uno.operacion.id, estado: 'CERRADA' });
    expect(await pasosDe(uno.operacion.id)).toEqual([
      [1, 'Manga', 'LOTE_ENTERO'],
      [2, 'C1', 'ENTRADA_FEEDLOT'],
    ]);
    expect(await stock(s.C1.id)).toEqual([['Terneros 8.1', 'Terneros', 120]]);
    expect(Number((await prisma.lote.findUnique({ where: { id: s.A.id } })).pesoEntradaKg)).toBe(186);
    expect((await prisma.eventoMovimiento.findUnique({ where: { id: uno.operacion.id } })).camposDestino).toEqual([s.fe.id]);
    await sinErroresDeStock();
  });

  it('por la Manga con el corral elegido: los dos pasos de una vez', async () => {
    const s = await preparar();
    const { body } = await alFeedlot(s.agent, { loteOrigenId: s.A.id, cabezas: 120, porManga: true, destinoPotreroId: s.C1.id, causaId: s.causa['FE-004'], fecha: ENTRADA, pastoOrigen: 'BAJO' });
    expect(body.operacion.estado).toBe('CERRADA');
    expect(body.pasos.map((p) => [p.paso, p.desde, p.hasta])).toEqual([
      [1, '8.1', 'Manga'],
      [2, 'Manga', 'C1'],
    ]);
    expect(await prisma.lecturaPasto.count({ where: { potreroId: s.P81.id, altura: 'BAJO' } })).toBe(1);
  });

  it('una operación de la Manga (vacunación) puede seguir al feedlot', async () => {
    const s = await preparar();
    const { body: uno } = await s.agent.post(`${API}/movimientos`).send({ loteOrigenId: s.A.id, cabezas: 120, porManga: true, fecha: ENTRADA }).expect(201);
    const { body } = await alFeedlot(s.agent, { loteOrigenId: s.A.id, cabezas: 120, destinoPotreroId: s.C2.id, causaId: s.causa['FE-002'], fecha: ENTRADA });
    expect(body.operacion).toMatchObject({ id: uno.operacion.id, estado: 'CERRADA' });
    expect(await stock(s.C2.id)).toEqual([['Terneros 8.1', 'Terneros', 120]]);
  });
});

describe('Sacar a campo', () => {
  it('derecho: del corral al potrero, con el resultado del encierre; revertir lo deja como estaba', async () => {
    const s = await preparar();
    await entrarTodos(s);
    const { body } = await aCampo(s.agent, { loteOrigenId: s.A.id, cabezas: 120, destinoPotreroId: s.P12.id, causaId: s.causa['FS-001'], pesoPromedioKg: 230, pastoDestino: 'ALTO' });
    const dias = diasEntre(ENTRADA, hoy());
    expect(body.operacion).toMatchObject({ tipo: 'FEEDLOT', estado: 'CERRADA', titulo: 'Sacar a campo · Terminó la recría' });
    expect(body.encierre).toMatchObject({ fechaEntrada: ENTRADA, dias, pesoEntradaKg: 185, pesoSalidaKg: 230, estimado: false, kgGanados: 45 });
    expect(body.encierre.texto).toContain('entraron con 185 kg, salen con 230 kg');
    expect(await stock(s.P12.id)).toEqual([['Terneros 8.1', 'Terneros', 120]]);
    expect(await stock(s.C1.id)).toEqual([]);
    const lote = await prisma.lote.findUnique({ where: { id: s.A.id } });
    expect(lote).toMatchObject({ campoId: s.campo.id, potreroId: s.P12.id, fechaEntrada: null, pesoEntradaKg: null });
    const m = await prisma.movimiento.findFirst({ where: { eventoId: body.operacion.id }, include: { tipo: true } });
    expect(m.tipo.clave).toBe('SALIDA_FEEDLOT');
    expect(m.encierre).toMatchObject({ dias, kgGanados: 45, loteEntero: true });
    await sinErroresDeStock();

    // El análisis del feedlot muestra la salida, con el motivo y el resultado.
    const { body: analisis } = await s.agent.get(`${API}/campos/${s.fe.id}/feedlot`).expect(200);
    expect(analisis.salidasACampo[0]).toMatchObject({ cabezas: 120, corral: 'C1', destino: { nombre: '12' }, motivo: 'Terminó la recría', encierre: { kgGanados: 45 } });

    // Revertir: vuelve al corral con su entrada.
    await s.agent.post(`${API}/operaciones/${body.operacion.id}/revertir`).send({ motivo: 'Se cargó mal' }).expect(201);
    expect(await stock(s.C1.id)).toEqual([['Terneros 8.1', 'Terneros', 120]]);
    const vuelto = await prisma.lote.findUnique({ where: { id: s.A.id } });
    expect(vuelto).toMatchObject({ campoId: s.fe.id, potreroId: s.C1.id });
    expect(vuelto.fechaEntrada.toISOString().slice(0, 10)).toBe(ENTRADA);
    expect(Number(vuelto.pesoEntradaKg)).toBe(185);
    expect((await s.agent.get(`${API}/campos/${s.fe.id}/feedlot`).expect(200)).body.salidasACampo).toEqual([]);
    await sinErroresDeStock();
  });

  it('una parte, con otra categoría al llegar; sin peso, el resultado es estimado', async () => {
    const s = await preparar();
    await entrarTodos(s);
    const novillos = (await prisma.categoria.findFirst({ where: { nombre: 'Novillos' } })).id;
    const { body } = await aCampo(s.agent, { loteOrigenId: s.A.id, cabezas: 50, destinoPotreroId: s.P55.id, causaId: s.causa['FS-002'], categoriaId: novillos });
    expect(body.encierre).toMatchObject({ estimado: true, pesoEntradaKg: 185 });
    expect(await stock(s.P55.id)).toEqual([['Terneros 8.1', 'Novillos', 50]]);
    expect(await stock(s.C1.id)).toEqual([['Terneros 8.1', 'Terneros', 70]]);
    // El que queda en el corral conserva su entrada.
    expect((await prisma.lote.findUnique({ where: { id: s.A.id } })).fechaEntrada.toISOString().slice(0, 10)).toBe(ENTRADA);
    await sinErroresDeStock();
  });

  it('por la Manga: corral → Manga de la estancia → potrero; sin potrero, quedan en la Manga', async () => {
    const s = await preparar();
    await entrarTodos(s);
    const { body } = await aCampo(s.agent, { loteOrigenId: s.A.id, cabezas: 60, porManga: true, destinoPotreroId: s.P12.id, causaId: s.causa['FS-003'], pesoPromedioKg: 220 });
    expect(body.pasos.map((p) => [p.paso, p.desde, p.hasta])).toEqual([
      [1, 'C1', 'Manga'],
      [2, 'Manga', '12'],
    ]);
    expect(body.operacion.estado).toBe('CERRADA');
    expect(await stock(s.P12.id)).toEqual([['Terneros 8.1', 'Terneros', 60]]);

    const { body: otra } = await aCampo(s.agent, { loteOrigenId: s.A.id, cabezas: 60, porManga: true, causaId: s.causa['FS-004'] });
    expect(otra.operacion.estado).toBe('ABIERTA');
    expect(await stock(s.mangaEJ.id)).toEqual([['Terneros 8.1', 'Terneros', 60]]);
    // De la Manga a un potrero: el "sacar" de siempre (ya están en la estancia).
    const enManga = await prisma.lote.findFirst({ where: { potreroId: s.mangaEJ.id, activo: true } });
    expect((await aCampo(s.agent, { loteOrigenId: enManga.id, cabezas: 60, destinoPotreroId: s.P55.id, causaId: s.causa['FS-004'] }, 400)).body.errors[0]).toContain(
      'ya salieron del feedlot',
    );
    await s.agent
      .post(`${API}/operaciones/${otra.operacion.id}/sacar`)
      .send({ partes: [{ loteId: enManga.id, cabezas: 60, destinoPotreroId: s.P55.id }] })
      .expect(201);
    expect(await stock(s.P55.id)).toEqual([['Terneros 8.1', 'Terneros', 60]]);
    await sinErroresDeStock();
  });

  it('controles: el destino es un potrero de su estancia', async () => {
    const s = await preparar();
    await entrarTodos(s);
    const base = { loteOrigenId: s.A.id, cabezas: 120, causaId: s.causa['FS-001'] };
    expect((await aCampo(s.agent, { ...base, destinoPotreroId: s.P4.id }, 400)).body.errors[0]).toContain('potrero de Estancia Ejemplo');
    expect((await aCampo(s.agent, { ...base, destinoPotreroId: s.C2.id }, 400)).body.errors[0]).toContain('potrero de Estancia Ejemplo');
    expect((await aCampo(s.agent, { ...base, destinoPotreroId: s.P12.id, causaId: s.causa['FE-001'] }, 400)).body.errors[0]).toContain('Elegí por qué salen');
  });
});

describe('los otros caminos', () => {
  it('Mover de potrero y entre campos no llevan al feedlot de la estancia', async () => {
    const s = await preparar();
    const mover = await s.agent.post(`${API}/movimientos`).send({ loteOrigenId: s.A.id, cabezas: 120, modo: 'ENTERO', destinoPotreroId: s.C1.id }).expect(400);
    expect(mover.body.errors[0]).toBe('Feedlot Ejemplo es el feedlot de esta estancia: para llevarlos a un corral, usá "Al feedlot"');
    const entre = await s.agent.post(`${API}/movimientos/entre-campos`).send({ loteOrigenId: s.A.id, cabezas: 120, modo: 'ENTERO', destinoPotreroId: s.C1.id }).expect(400);
    expect(entre.body.errors[0]).toContain('usá "Al feedlot"');
    const { body: destinos } = await s.agent.get(`${API}/movimientos/entre-campos/destinos?origen=${s.campo.id}`).expect(200);
    expect(destinos.map((c) => c.sigla)).toEqual(['OT', 'FO']);
    // Al feedlot de otra estancia, sí por entre campos.
    await s.agent.post(`${API}/movimientos/entre-campos`).send({ loteOrigenId: s.A.id, cabezas: 120, modo: 'ENTERO', destinoPotreroId: s.K1.id }).expect(201);

    // Y desde el feedlot, la estancia propia tampoco.
    const { body: d2 } = await s.agent.get(`${API}/movimientos/entre-campos/destinos?origen=${s.fe.id}`).expect(200);
    expect(d2.map((c) => c.sigla)).toEqual(['OT', 'FO']);
  });

  it('los destinos para la pantalla: el otro lado y los motivos', async () => {
    const s = await preparar();
    const { body } = await s.agent.get(`${API}/movimientos/feedlot/destinos?lote=${s.A.id}`).expect(200);
    expect(body).toMatchObject({ direccion: 'ENTRADA', nombre: 'Al feedlot', desde: { sigla: 'EJ' }, enLaManga: false, manga: true, sinAcceso: false });
    expect(body.campos.map((c) => [c.sigla, c.potreros.map((p) => p.nombre)])).toEqual([['FE', ['C1', 'C2']]]);
    expect(body.causas.map((c) => c.nombre)).toEqual(['Engorde / terminación', 'Recría', 'Suplementación (falta de pasto)', 'Cuarentena / sanidad', 'Otro']);
    expect(body.causas.find((c) => c.codigo === 'FE-001')).toMatchObject({ pidePeso: true, pideNota: false });
    expect(body.causas.find((c) => c.codigo === 'FE-009')).toMatchObject({ pideNota: true });

    await entrarTodos(s);
    const { body: salida } = await s.agent.get(`${API}/movimientos/feedlot/destinos?lote=${s.A.id}`).expect(200);
    expect(salida).toMatchObject({ direccion: 'SALIDA', nombre: 'Sacar a campo', desde: { sigla: 'FE' } });
    expect(salida.campos.map((c) => [c.sigla, c.potreros.map((p) => p.nombre)])).toEqual([['EJ', ['12', '8.1', 'P 55']]]);
    expect(salida.causas).toHaveLength(6);
  });

  it('la vista previa no guarda nada y dice lo que cambia', async () => {
    const s = await preparar();
    const ops = await prisma.eventoMovimiento.count();
    const { body } = await s.agent
      .post(`${API}/movimientos/feedlot/vista-previa`)
      .send({ direccion: 'ENTRADA', loteOrigenId: s.A.id, cabezas: 120, destinoPotreroId: s.C1.id, causaId: s.causa['FE-002'], fecha: ENTRADA })
      .expect(200);
    expect(body).toMatchObject({ direccion: 'ENTRADA', causa: { nombre: 'Recría' }, estancia: { sigla: 'EJ' }, feedlot: { sigla: 'FE' } });
    expect(body.origen).toMatchObject({ potrero: '8.1', campo: { sigla: 'EJ' } });
    expect(body.origen.despues.cabezas).toBe(0);
    expect(body.destino).toMatchObject({ potrero: 'C1', campo: { sigla: 'FE' }, cabezas: 120, loteEntero: true });
    expect(body.entrada).toMatchObject({ fechaEntrada: ENTRADA, pesoEntradaKg: 180, salidaProbable: '2027-03-20' });
    expect(body.avisos).toContain('Sin peso de entrada, el corral no puede calcular cuánto ganan');
    expect(await prisma.eventoMovimiento.count()).toBe(ops);
    expect(await stock(s.P81.id)).toEqual([['Terneros 8.1', 'Terneros', 120]]);

    await entrarTodos(s);
    const { body: salida } = await s.agent
      .post(`${API}/movimientos/feedlot/vista-previa`)
      .send({ direccion: 'SALIDA', loteOrigenId: s.A.id, cabezas: 120, destinoPotreroId: s.P12.id, causaId: s.causa['FS-001'] })
      .expect(200);
    expect(salida.encierre).toMatchObject({ estimado: true, pesoEntradaKg: 185 });
    expect(salida.encierre.texto).toContain('≈');
    expect(salida.avisos).toContain('Sin peso de salida, el resultado del encierre es estimado');
    expect(salida.destino.despues.cabezas).toBe(120);
    expect(await stock(s.C1.id)).toEqual([['Terneros 8.1', 'Terneros', 120]]);
  });
});

describe('quién puede', () => {
  async function capataz(usuario, campoIds) {
    const datos = { usuario, nombre: `Capataz ${usuario}`, password: `${usuario}-clave-1` };
    await usuarioCon(datos, { permisos: PECUARIA_TODO, campoIds });
    return loggedAgent(datos);
  }

  it('quien tiene la estancia y su feedlot lo hace y lo deshace, sin "todas las estancias"', async () => {
    const s = await preparar();
    const cap = await capataz('capataz.ej', [s.campo.id, s.fe.id]);
    const { body } = await alFeedlot(cap, { loteOrigenId: s.A.id, cabezas: 120, destinoPotreroId: s.C1.id, causaId: s.causa['FE-002'], fecha: ENTRADA });
    await cap.get(`${API}/movimientos/feedlot/destinos?lote=${s.A.id}`).expect(200);
    await cap.post(`${API}/operaciones/${body.operacion.id}/revertir`).send({ motivo: 'Prueba' }).expect(201);
    expect(await stock(s.P81.id)).toEqual([['Terneros 8.1', 'Terneros', 120]]);
    // Entre campos sigue siendo de los encargados de todas.
    await cap.get(`${API}/movimientos/entre-campos/destinos?origen=${s.campo.id}`).expect(403);
  });

  it('quien tiene solo la estancia no llega al corral (ni lo ve en los destinos)', async () => {
    const s = await preparar();
    const cap = await capataz('capataz.solo', [s.campo.id]);
    await alFeedlot(cap, { loteOrigenId: s.A.id, cabezas: 120, destinoPotreroId: s.C1.id, causaId: s.causa['FE-002'], fecha: ENTRADA }, 404);
    const { body } = await cap.get(`${API}/movimientos/feedlot/destinos?lote=${s.A.id}`).expect(200);
    expect(body).toMatchObject({ campos: [], sinAcceso: true });
    // Hecho por el encargado: el capataz de la estancia no lo deshace.
    const hecho = await entrarTodos(s);
    await cap.post(`${API}/operaciones/${hecho.operacion.id}/revertir`).send({ motivo: 'Prueba' }).expect(403);
  });
});

describe('el feedlot es de una estancia (campos)', () => {
  it('se elige al crear o editar; solo un feedlot, de una estancia', async () => {
    const s = await preparar();
    const { body: nuevo } = await s.agent.post(`${API}/campos`).send({ sigla: 'FN', nombre: 'Feedlot Nuevo', tipo: 'CONFINAMIENTO', estanciaId: s.otro.id }).expect(201);
    expect(nuevo.estanciaId).toBe(s.otro.id);
    expect((await s.agent.patch(`${API}/campos/${nuevo.id}`).send({ estanciaId: s.fe.id }).expect(400)).body.errors[0]).toContain('no de otro feedlot');
    expect((await s.agent.patch(`${API}/campos/${s.otro.id}`).send({ estanciaId: s.campo.id }).expect(400)).body.errors[0]).toBe('Solo un feedlot es de una estancia');
    expect((await s.agent.patch(`${API}/campos/${nuevo.id}`).send({ estanciaId: nuevo.id }).expect(400)).body.errors[0]).toContain('de sí mismo');
    const { body: libre } = await s.agent.patch(`${API}/campos/${nuevo.id}`).send({ estanciaId: null }).expect(200);
    expect(libre.estanciaId).toBeNull();
    // Pasa a estancia: deja de ser de otra.
    await s.agent.patch(`${API}/campos/${s.fo.id}`).send({ tipo: 'ESTANCIA' }).expect(200);
    expect((await prisma.campo.findUnique({ where: { id: s.fo.id } })).estanciaId).toBeNull();
    // Una estancia con feedlot no pasa a feedlot.
    expect((await s.agent.patch(`${API}/campos/${s.campo.id}`).send({ tipo: 'CONFINAMIENTO' }).expect(400)).body.errors[0]).toContain('tiene feedlots propios');
    const { body: lista } = await s.agent.get(`${API}/campos`).expect(200);
    expect(lista.find((c) => c.sigla === 'FE').estanciaId).toBe(s.campo.id);
  });
});
