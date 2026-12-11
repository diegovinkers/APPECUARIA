// Operaciones, fase 5: cargas de procesos por la Manga (diseño 2026-11-30 §6.7).
//   La ecografía por la Manga: los lotes van enteros a la Manga (paso 1) y la
//   carga se hace ahí (paso 2): cada estado en su parte, sin potrero.
//   Al salir, preñadas y vacías no se mezclan (R1/R4).
//   La carga se anula desde el proceso, nunca desde la operación.
// Datos ficticios (Estancia Ejemplo). Las fechas van en el pasado.
import { describe, expect, it } from 'vitest';
import { prisma } from '../src/db.js';
import { asegurarMangas } from '../src/pecuaria/manga.js';
import { useTestDatabase } from './helpers.js';
import { auditoria, prepararCampo } from './pecuaria-helpers.js';
import { quiet, stock } from './operaciones-helpers.js';

useTestDatabase();

const API = '/api/pecuaria';

// P1: Vacas = 103 Vacas de cría, en una IATF (todas inseminadas el 01/08).
// P8, P9 vacíos. La Manga de la estancia.
async function preparar() {
  const base = await prepararCampo();
  if (!base.cat['Vacas de cría']) base.cat['Vacas de cría'] = (await prisma.categoria.create({ data: { nombre: 'Vacas de cría', sexo: 'HEMBRA' } })).id;
  const f = '2025-07-01';
  const p1 = await base.potrero('P1', { hectareas: 120, usoNombre: 'Campo natural', fecha: f, lotes: [['Vacas', 'Vacas de cría', 103, 430]] });
  const p2 = await base.potrero('P2', { hectareas: 80, usoNombre: 'Campo natural', fecha: f, lotes: [['Rodeo', 'Vacas de cría', 50, 430]] });
  const vacio = async (nombre) => (await base.potrero(nombre, { hectareas: 50, usoNombre: 'Campo natural', fecha: f })).potrero;
  await asegurarMangas(prisma, quiet);
  const manga = await prisma.potrero.findFirst({ where: { campoId: base.campo.id, tipo: 'MANGA' } });
  const P8 = await vacio('P8');
  const P9 = await vacio('P9');
  const Vacas = p1.lote.Vacas;
  const Rodeo = p2.lote.Rodeo;
  const p = (
    await base.agent
      .post(`${API}/procesos`)
      .send({ fecha: '2025-08-01', modalidad: 'IATF', nombre: 'IATF EJ', lineas: [{ loteId: Vacas.id }, { loteId: Rodeo.id }] })
      .expect(201)
  ).body.proceso;
  return { ...base, p, Vacas, Rodeo, P1: p1.potrero, P2: p2.potrero, P8, P9, manga };
}

// La ecografía de las Vacas: 80 preñadas y 23 vacías a engorde (sin potrero: en la Manga).
const ecografia = (loteId, extra = {}) => ({
  fecha: '2025-09-15',
  lineas: [{ loteId, prenadas: { sin: 80 }, vacias: 23 }],
  decision: [{ loteId, grupos: [{ clave: 'vacias', destino: { invernada: true } }] }],
  ...extra,
});
// Con el código esperado; si no, el error dice lo que contestó el servidor.
async function pedido(req, esperado) {
  const r = await req;
  if (r.status !== esperado) throw new Error(`Esperaba ${esperado} y vino ${r.status}: ${JSON.stringify(r.body)}`);
  return r;
}
const etapa = (agent, id, clave, body, esperado = 201) => pedido(agent.post(`${API}/procesos/${id}/etapas/${clave}`).send(body), esperado);
const previa = (agent, id, clave, body, esperado = 200) => pedido(agent.post(`${API}/procesos/${id}/etapas/${clave}/vista-previa`).send(body), esperado);
const sacar = (agent, id, partes, esperado = 201) => pedido(agent.post(`${API}/operaciones/${id}/sacar`).send({ fecha: '2025-09-15', partes }), esperado);
const loteEn = (potreroId, nombre) => prisma.lote.findFirst({ where: { potreroId, activo: true, ...(nombre && { nombre }) }, orderBy: { id: 'asc' } });
const rol = (procesoId, loteId) => prisma.procesoLote.findUnique({ where: { procesoId_loteId: { procesoId, loteId } } });
async function cargaDe(agent, procesoId) {
  const f = (await agent.get(`${API}/procesos/${procesoId}`).expect(200)).body;
  return f.etapas.find((e) => e.clave === 'DIAGNOSTICO').cargas.filter((c) => !c.anulada).at(-1);
}

describe('la ecografía por la Manga', () => {
  it('lleva el lote entero a la Manga y aparta ahí: una operación MANGA del proceso, abierta', async () => {
    const { agent, p, Vacas, P1, manga } = await preparar();

    // Vista previa: no deja nada guardado.
    const antes = await prisma.eventoMovimiento.count();
    const { body: vp } = await previa(agent, p.id, 'DIAGNOSTICO', ecografia(Vacas.id, { porManga: true }));
    expect(vp.oracion).toMatch(/en la Manga$/);
    expect(vp.pasos[0].texto).toMatch(/^A la Manga: 103 cabezas del lote Vacas/);
    expect(await prisma.eventoMovimiento.count()).toBe(antes);
    expect(await stock(P1.id)).toEqual([['Vacas', 'Vacas de cría', 103]]);

    const { body } = await etapa(agent, p.id, 'DIAGNOSTICO', ecografia(Vacas.id, { porManga: true }));
    expect(body.operacion).toMatchObject({ tipo: 'MANGA', estado: 'ABIERTA', titulo: 'Ecografía · IATF EJ' });
    expect(await stock(P1.id)).toEqual([]);
    const enManga = await stock(manga.id);
    expect(enManga.reduce((s, [, , n]) => s + n, 0)).toBe(103);
    expect(enManga).toContainEqual(['Vacas', 'Vacas de cría', 80]);
    expect(enManga).toHaveLength(2); // preñadas y vacías, cada una en su lote

    const op = await prisma.eventoMovimiento.findUnique({ where: { id: body.operacion.id } });
    expect(op).toMatchObject({ tipo: 'MANGA', porManga: true, procesoId: p.id, estado: 'ABIERTA' });
    // Paso 1: la llegada. Paso 2: la carga (el aparte).
    const movs = await prisma.movimiento.findMany({ where: { eventoId: op.id }, orderBy: { id: 'asc' } });
    expect(movs[0]).toMatchObject({ paso: 1, potreroOrigenId: P1.id, potreroDestinoId: manga.id, cabezas: 103 });
    expect(movs.slice(1).every((m) => m.paso === 2 && m.potreroDestinoId === manga.id)).toBe(true);
    // Los lotes de la Manga son de esta operación.
    const lotes = await prisma.lote.findMany({ where: { potreroId: manga.id, activo: true } });
    expect(lotes.every((l) => l.operacionId === op.id)).toBe(true);
    expect(await rol(p.id, Vacas.id)).toMatchObject({ rol: 'PRENADAS' });

    const [a] = await auditoria('PROCESO_ETAPA');
    expect(a.detalle).toMatchObject({ etapa: 'DIAGNOSTICO', operacionId: op.id, porManga: true });

    // En la ficha de la operación, el paso 2 se llama por su evento y no se
    // ofrece deshacerlo (se anula desde el proceso).
    const { body: ficha } = await agent.get(`${API}/operaciones/${op.id}`).expect(200);
    expect(ficha.pasos.map((x) => x.clase)).toEqual(['A_MANGA', 'PROCESO']);
    expect(ficha.acciones).toMatchObject({ puedeRevertir: false, puedeAnularUltimo: false, procesoId: p.id });
  });

  it('al salir, preñadas y vacías no se mezclan; con las dos afuera, la operación se cierra', async () => {
    const { agent, p, Vacas, P8, P9, manga } = await preparar();
    const { body } = await etapa(agent, p.id, 'DIAGNOSTICO', ecografia(Vacas.id, { porManga: true }));
    const id = body.operacion.id;
    const vacias = await prisma.lote.findFirst({ where: { potreroId: manga.id, activo: true, id: { not: Vacas.id } } });

    // Las dos al mismo potrero: error (en el mismo paso o en pasos distintos).
    const { body: e1 } = await sacar(agent, id, [
      { loteId: Vacas.id, cabezas: 80, destinoPotreroId: P8.id },
      { loteId: vacias.id, cabezas: 23, destinoPotreroId: P8.id },
    ], 400);
    expect(e1.errors[0]).toMatch(/^Parte 2: Las vacías para engorde del proceso IATF EJ no pueden quedar con las preñadas/);
    await sacar(agent, id, [{ loteId: Vacas.id, cabezas: 80, destinoPotreroId: P8.id }]);
    const { body: e2 } = await sacar(agent, id, [{ loteId: vacias.id, cabezas: 23, destinoPotreroId: P8.id }], 400);
    expect(e2.errors[0]).toMatch(/no pueden quedar con las preñadas/);
    // También con el "+" (mover desde la Manga).
    await agent.post(`${API}/movimientos/vista-previa`).send({ loteOrigenId: vacias.id, cabezas: 23, destinoPotreroId: P8.id, modo: 'ENTERO' }).expect(400);

    await sacar(agent, id, [{ loteId: vacias.id, cabezas: 23, destinoPotreroId: P9.id }]);
    expect(await stock(manga.id)).toEqual([]);
    expect(await stock(P8.id)).toEqual([['Vacas', 'Vacas de cría', 80]]);
    expect((await prisma.eventoMovimiento.findUnique({ where: { id } })).estado).toBe('CERRADA');
  });

  it('si los lotes ya están en la Manga, la ecografía va en esa operación', async () => {
    const { agent, p, Vacas, manga } = await preparar();
    const { body: m } = await agent.post(`${API}/movimientos`).send({ loteOrigenId: Vacas.id, cabezas: 103, porManga: true, fecha: '2025-09-15' }).expect(201);
    expect(m.operacion.titulo).toBe('En la Manga');

    const { body } = await etapa(agent, p.id, 'DIAGNOSTICO', ecografia(Vacas.id));
    expect(body.operacion).toMatchObject({ id: m.operacion.id, titulo: 'Ecografía · IATF EJ' });
    const pasos = await prisma.movimiento.findMany({ where: { eventoId: m.operacion.id }, select: { paso: true } });
    expect([...new Set(pasos.map((x) => x.paso))]).toEqual([1, 2]);
    expect((await stock(manga.id)).length).toBe(2);
  });

  it('controles: unos lotes en la Manga y otros no, y etapas que todavía no pasan por la Manga', async () => {
    const { agent, p, Vacas, Rodeo } = await preparar();
    await agent.post(`${API}/movimientos`).send({ loteOrigenId: Vacas.id, cabezas: 103, porManga: true, fecha: '2025-09-15' }).expect(201);
    const dos = {
      fecha: '2025-09-15',
      lineas: [
        { loteId: Vacas.id, prenadas: { sin: 80 }, vacias: 23 },
        { loteId: Rodeo.id, prenadas: { sin: 50 }, vacias: 0 },
      ],
      decision: [{ loteId: Vacas.id, grupos: [{ clave: 'vacias', destino: { invernada: true } }] }],
    };
    const { body: e1 } = await previa(agent, p.id, 'DIAGNOSTICO', dos, 400);
    expect(e1.errors[0]).toMatch(/Algunos lotes están en la Manga y otros no/);
    // Con porManga, el Rodeo también va a la Manga: anda.
    await previa(agent, p.id, 'DIAGNOSTICO', { ...dos, porManga: true });

    const { body: e2 } = await previa(agent, p.id, 'FIN_INSEMINACION', { fecha: '2025-09-15', porManga: true, lineas: [{ loteId: Rodeo.id, destino: 'SALEN' }] }, 400);
    expect(e2.errors[0]).toMatch(/todavía no pasa por la Manga: cargala derecho/);
  });
});

describe('anular la carga', () => {
  it('se anula desde el proceso; si ya salieron de la Manga, primero esos pasos', async () => {
    const { agent, p, Vacas, P1, P8, P9, manga } = await preparar();
    const { body } = await etapa(agent, p.id, 'DIAGNOSTICO', ecografia(Vacas.id, { porManga: true }));
    const id = body.operacion.id;
    const vacias = await prisma.lote.findFirst({ where: { potreroId: manga.id, activo: true, id: { not: Vacas.id } } });

    // Desde la operación, la carga no se deshace.
    const { body: r1 } = await agent.post(`${API}/operaciones/${id}/anular-ultimo`).send({ motivo: 'Prueba' }).expect(409);
    expect(r1.errors[0]).toMatch(/El paso 2 es la carga del proceso "IATF EJ": anulala desde el proceso/);
    await agent.post(`${API}/operaciones/${id}/revertir`).send({ motivo: 'Prueba' }).expect(409);

    // Salen las preñadas: anular la carga pide primero anular esa salida.
    await sacar(agent, id, [{ loteId: Vacas.id, cabezas: 80, destinoPotreroId: P8.id }]);
    const carga = await cargaDe(agent, p.id);
    const { body: r2 } = await agent.post(`${API}/procesos/${p.id}/cargas/${carga.grupoId}/anular`).send({ motivo: 'Prueba' }).expect(409);
    expect(r2.errors[0]).toMatch(/Después de esta carga hubo otros pasos en la operación/);
    await agent.post(`${API}/operaciones/${id}/anular-ultimo`).send({ motivo: 'Prueba' }).expect(201);

    // Ahora sí: todo vuelve a P1, como antes de la ecografía.
    await pedido(agent.post(`${API}/procesos/${p.id}/cargas/${carga.grupoId}/anular`).send({ motivo: 'Prueba' }), 200);
    expect(await stock(P1.id)).toEqual([['Vacas', 'Vacas de cría', 103]]);
    expect(await stock(manga.id)).toEqual([]);
    expect(await stock(P8.id)).toEqual([]);
    expect(await stock(P9.id)).toEqual([]);
    expect(await rol(p.id, Vacas.id)).toMatchObject({ rol: 'VIENTRES' });
    expect((await prisma.lote.findUnique({ where: { id: vacias.id } })).activo).toBe(false);
    expect((await prisma.eventoMovimiento.findUnique({ where: { id } })).estado).toBe('CERRADA');
    expect(await loteEn(P1.id)).toMatchObject({ id: Vacas.id, operacionId: null });
  });
});

describe('una ecografía en la Manga que no movió nada (revisión de la fase 6)', () => {
  it('todas preñadas: anularla no se lleva puesta la salida que vino después', async () => {
    const { agent, p, Vacas, P1, P8, manga } = await preparar();
    const todas = { fecha: '2025-09-15', porManga: true, lineas: [{ loteId: Vacas.id, prenadas: { sin: 103 }, vacias: 0 }] };
    const { body } = await etapa(agent, p.id, 'DIAGNOSTICO', todas);
    const id = body.operacion.id;
    expect(await stock(manga.id)).toEqual([['Vacas', 'Vacas de cría', 103]]);
    // La carga solo guarda el paso que movió algo: la llegada.
    const ancla = await prisma.eventoRegistro.findFirst({ where: { procesoId: p.id, etapa: 'DIAGNOSTICO' }, orderBy: { id: 'asc' } });
    expect(ancla.datos.manga.pasos).toEqual([1]);

    await sacar(agent, id, [{ loteId: Vacas.id, cabezas: 103, destinoPotreroId: P8.id }]);
    const carga = await cargaDe(agent, p.id);
    const { body: r } = await pedido(agent.post(`${API}/procesos/${p.id}/cargas/${carga.grupoId}/anular`).send({ motivo: 'Prueba' }), 409);
    expect(r.errors[0]).toMatch(/Después de esta carga hubo otros pasos/);
    expect(await stock(P8.id)).toEqual([['Vacas', 'Vacas de cría', 103]]);

    // Anulada la salida, la carga sí: vuelven a P1.
    await agent.post(`${API}/operaciones/${id}/anular-ultimo`).send({ motivo: 'Prueba' }).expect(201);
    await pedido(agent.post(`${API}/procesos/${p.id}/cargas/${carga.grupoId}/anular`).send({ motivo: 'Prueba' }), 200);
    expect(await stock(P1.id)).toEqual([['Vacas', 'Vacas de cría', 103]]);
    expect(await rol(p.id, Vacas.id)).toMatchObject({ rol: 'VIENTRES' });
  });
});
