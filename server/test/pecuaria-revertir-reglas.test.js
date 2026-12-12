// Revertir: una prueba por regla (fase 4 de las mejoras de diseño, 02/12/2026;
// docs/superpowers/specs/2026-12-02-revertir-hoy-y-despues.md).
//   a) Se revierte la operación entera, nunca un paso.
//   b) Solo la última operación de esos animales; si no, dice cuál va primero.
//   c) No se borra nada: queda revertida, con quién, cuándo y por qué.
//   d) Los errores chicos se corrigen sin revertir, y la corrección queda.
import { describe, expect, it } from 'vitest';
import { prisma } from '../src/db.js';
import { auditoria } from './pecuaria-helpers.js';
import { prepararOperaciones, stock, tipoPorClave } from './operaciones-helpers.js';
import { useTestDatabase } from './helpers.js';

useTestDatabase();

const API = '/api/pecuaria';
const MOTIVO = { motivo: 'Se cargó en el potrero equivocado' };
const mover = (agent, body) => agent.post(`${API}/movimientos`).send(body).expect(201);
const pesoDe = async (loteId) => {
  const l = await prisma.versionStockLinea.findFirst({ where: { loteId }, orderBy: { id: 'desc' }, select: { pesoPromedioKg: true } });
  return l?.pesoPromedioKg == null ? null : Number(l.pesoPromedioKg);
};

describe('a) la operación entera, nunca un paso', () => {
  it('una operación de 3 pasos (a la Manga, vacuna, vuelta) se deshace entera; un paso suelto, no', async () => {
    const { agent, A, P81, mangaEJ } = await prepararOperaciones();
    const vacuna = await tipoPorClave('VACUNA_AFTOSA');
    const { body } = await agent.post(`${API}/eventos-registro`).send({ tipoId: vacuna.id, porManga: true, lineas: [{ loteId: A.id }] }).expect(201);
    const opId = body.operacion.id;
    await agent.post(`${API}/operaciones/${opId}/sacar`).send({ partes: [{ loteId: A.id, cabezas: 120, destinoPotreroId: P81.id }] }).expect(201);
    const movs = await prisma.movimiento.findMany({ where: { eventoId: opId }, orderBy: { id: 'asc' } });
    const [registro] = await prisma.eventoRegistro.findMany({ where: { eventoId: opId } });

    // Un paso solo: ni el movimiento ni el evento.
    const unPaso = await agent.post(`${API}/movimientos/${movs[0].id}/revertir`).send(MOTIVO).expect(400);
    expect(unPaso.body.errors[0]).toMatch(/se revierten todos juntos/);
    const unEvento = await agent.post(`${API}/eventos-registro/${registro.id}/anular`).send(MOTIVO).expect(400);
    expect(unEvento.body.errors[0]).toMatch(/se anula desde la Manga/);

    // La operación entera: los 3 pasos.
    await agent.post(`${API}/operaciones/${opId}/revertir`).send(MOTIVO).expect(201);
    expect(await stock(P81.id)).toEqual([['Terneros 8.1', 'Terneros', 120]]);
    expect(await stock(mangaEJ.id)).toEqual([]);
    const despues = await prisma.movimiento.findMany({ where: { eventoId: opId }, include: { revertidoPor: true } });
    expect(despues.every((m) => m.revertidoPor)).toBe(true);
    expect((await prisma.eventoRegistro.findUnique({ where: { id: registro.id } })).anulado).toBe(true);
  });
});

describe('b) solo la última: si no, dice cuál va primero', () => {
  it('con una operación después sobre los mismos animales, el error trae esa operación (id y fecha)', async () => {
    const { agent, A, P12, P55 } = await prepararOperaciones();
    const { body: uno } = await mover(agent, { loteOrigenId: A.id, cabezas: 120, destinoPotreroId: P12.id, modo: 'ENTERO' });
    const { body: dos } = await mover(agent, { loteOrigenId: A.id, cabezas: 120, destinoPotreroId: P55.id, modo: 'ENTERO' });

    const { body } = await agent.post(`${API}/eventos/${uno.operacion.id}/revertir`).send(MOTIVO).expect(409);
    expect(body.code).toBe('HAY_UNA_POSTERIOR');
    expect(body.primero).toMatchObject({ id: dos.operacion.id, fecha: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) });
    expect(body.errors[0]).toMatch(/Primero hay que revertir .+ del \d{2}\/\d{2}\/\d{4}/);
    expect(body.errors[0]).not.toMatch(/#\d/);

    // En orden, se puede: primero la de después, después la primera.
    await agent.post(`${API}/eventos/${dos.operacion.id}/revertir`).send(MOTIVO).expect(201);
    // La reversión de la segunda no es "otra operación para revertir": dice qué pasó, sin enlace.
    const { body: tras } = await agent.post(`${API}/eventos/${uno.operacion.id}/revertir`).send(MOTIVO).expect(409);
    expect(tras.code).toBe('HAY_CAMBIOS_DESPUES');
    expect(tras.primero).toBeUndefined();
  });
});

describe('c) no se borra: queda revertida, con quién, cuándo y por qué', () => {
  it('sin motivo da error; con motivo, el detalle trae la reversión y la auditoría el motivo', async () => {
    const { agent, A, P12 } = await prepararOperaciones();
    const { body: mov } = await mover(agent, { loteOrigenId: A.id, cabezas: 120, destinoPotreroId: P12.id, modo: 'ENTERO' });
    const opId = mov.operacion.id;

    const sin = await agent.post(`${API}/eventos/${opId}/revertir`).send({}).expect(400);
    expect(sin.body.errors[0]).toMatch(/Escribí por qué/);
    await agent.post(`${API}/eventos/${opId}/revertir`).send({ motivo: ' ' }).expect(400);

    await agent.post(`${API}/eventos/${opId}/revertir`).send(MOTIVO).expect(201);
    const { body: detalle } = await agent.get(`${API}/historial/operaciones/${opId}`).expect(200);
    expect(detalle.reversion).toMatchObject({ motivo: MOTIVO.motivo, usuario: expect.any(String), creadoEn: expect.any(String) });
    // El original sigue ahí, revertido (no se borró).
    expect(detalle.movimientos).toEqual([expect.objectContaining({ id: mov.movimiento.id, revertido: true })]);
    const [audit] = await auditoria('EVENTO_REVERTIDO');
    expect(audit.detalle).toMatchObject({ motivo: MOTIVO.motivo });
    // La reversión no tiene detalle propio (no es una fila de Historial).
    const rev = await prisma.eventoMovimiento.findFirst({ where: { revierteAId: opId } });
    expect(rev.motivo).toBe(MOTIVO.motivo);
    await agent.get(`${API}/historial/operaciones/${rev.id}`).expect(404);
  });

  it('anular un evento también pide el motivo y lo guarda', async () => {
    const { agent, A } = await prepararOperaciones();
    const vacuna = await tipoPorClave('VACUNA_AFTOSA');
    const { body } = await agent.post(`${API}/eventos-registro`).send({ tipoId: vacuna.id, lineas: [{ loteId: A.id }] }).expect(201);
    await agent.post(`${API}/eventos-registro/grupo/${body.grupoId}/anular`).send({}).expect(400);
    await agent.post(`${API}/eventos-registro/grupo/${body.grupoId}/anular`).send(MOTIVO).expect(200);
    const { body: detalle } = await agent.get(`${API}/historial/cargas/${body.grupoId}`).expect(200);
    expect(detalle.eventos[0]).toMatchObject({ anulado: true, motivoAnulacion: MOTIVO.motivo, anuladoPor: expect.any(String) });
  });
});

describe('d) corregir sin revertir', () => {
  it('corregir el peso de una pesada: una corrección vinculada, el stock con el peso nuevo, la original visible y el motivo en la auditoría', async () => {
    const { agent, A } = await prepararOperaciones();
    const pesada = await tipoPorClave('PESADA');
    const { body } = await agent.post(`${API}/eventos-registro`).send({ tipoId: pesada.id, lineas: [{ loteId: A.id, pesoPromedioKg: 250 }] }).expect(201);
    const original = body.eventos[0];
    expect(await pesoDe(A.id)).toBe(250);

    const motivo = { motivo: 'La balanza estaba mal calibrada' };
    const { body: c } = await agent.post(`${API}/eventos-registro/${original.id}/corregir`).send({ ...motivo, pesoPromedioKg: 262 }).expect(201);
    const [nueva] = c.eventos;
    expect(nueva).toMatchObject({ corrigeA: { id: original.id }, nota: motivo.motivo });
    expect(await pesoDe(A.id)).toBe(262);

    // La original se sigue viendo (no se anuló), con su corrección al lado.
    const { body: detalle } = await agent.get(`${API}/historial/cargas/${original.grupoId}`).expect(200);
    expect(detalle.eventos[0]).toMatchObject({ id: original.id, anulado: false, texto: '250 kg (antes 180)', corregidoPor: { id: nueva.id, motivo: motivo.motivo } });
    const [audit] = await auditoria('REGISTRO_CORREGIDO');
    expect(audit.detalle).toMatchObject({ corrige: { que: 'registro', id: original.id }, antes: '250 kg', despues: '262 kg', motivo: motivo.motivo });

    // Una sola corrección por registro: la siguiente corrige a la corrección.
    await agent.post(`${API}/eventos-registro/${original.id}/corregir`).send({ ...motivo, pesoPromedioKg: 265 }).expect(409);
    // Sin motivo, no.
    await agent.post(`${API}/eventos-registro/${nueva.id}/corregir`).send({ pesoPromedioKg: 265 }).expect(400);
  });

  it('corregir el conteo de un recuento: la diferencia se suma a las cabezas de hoy', async () => {
    const { agent, A, P81 } = await prepararOperaciones();
    const recuento = await tipoPorClave('RECUENTO');
    const { body } = await agent.post(`${API}/eventos-registro`).send({ tipoId: recuento.id, lineas: [{ loteId: A.id, contadas: 116, motivo: 'Faltan' }] }).expect(201);
    expect(await stock(P81.id)).toEqual([['Terneros 8.1', 'Terneros', 116]]);
    // Eran 118, no 116.
    await agent.post(`${API}/eventos-registro/${body.eventos[0].id}/corregir`).send({ motivo: 'Se contó mal', contadas: 118 }).expect(201);
    expect(await stock(P81.id)).toEqual([['Terneros 8.1', 'Terneros', 118]]);
  });

  it('corregir el peso de un movimiento: una pesada del lote que llegó, que dice qué movimiento corrige', async () => {
    const { agent, A, P12 } = await prepararOperaciones();
    const { body: mov } = await mover(agent, { loteOrigenId: A.id, cabezas: 120, destinoPotreroId: P12.id, modo: 'ENTERO', pesoPromedioKg: 200 });
    const id = mov.movimiento.id;
    await agent.post(`${API}/movimientos/${id}/corregir-peso`).send({ motivo: 'Era el peso de otro lote', pesoPromedioKg: 210 }).expect(201);
    expect(await pesoDe(A.id)).toBe(210);
    const { body: detalle } = await agent.get(`${API}/historial/operaciones/${mov.operacion.id}`).expect(200);
    expect(detalle.correcciones[id]).toMatchObject({ pesoPromedioKg: 210, motivo: 'Era el peso de otro lote' });
  });
});
