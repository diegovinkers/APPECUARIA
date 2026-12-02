// Nombres de lote sin potrero (01/12, diseño 2026-12-01-nombres-de-lote-y-ficha):
// "Lote N" con un número fijo y global; las partes "Lote N-a"; los agregados
// que no son lugares se mantienen; lo ya cargado se renombra (y guarda el viejo).
// Datos ficticios (Estancia Ejemplo).
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { prisma } from '../src/db.js';
import { letraDeParte, nombreDeParte } from '../src/pecuaria/lotes.js';
import { asegurarMangas } from '../src/pecuaria/manga.js';
import { useTestDatabase } from './helpers.js';
import { prepararCampo } from './pecuaria-helpers.js';

useTestDatabase();

const API = '/api/pecuaria';
const nombreDe = async (id) => (await prisma.lote.findUnique({ where: { id } })).nombre;
const ultimo = () => prisma.lote.findFirst({ orderBy: { id: 'desc' } });

// P1: Lote A = 100 Terneros (es el lote número 1) · P2 y P3 vacíos.
async function preparar() {
  const base = await prepararCampo();
  const { potrero: P1, lote } = await base.potrero('P1', { hectareas: 100, usoNombre: 'Campo natural', lotes: [['Lote A', 'Terneros', 100, 200]] });
  const { potrero: P2 } = await base.potrero('P2', { hectareas: 50, usoNombre: 'Campo natural' });
  const { potrero: P3 } = await base.potrero('P3', { hectareas: 50, usoNombre: 'Campo natural' });
  return { ...base, P1, P2, P3, A: lote['Lote A'] };
}

describe('los nombres automáticos', () => {
  it('letraDeParte: a…z y después aa, ab…', () => {
    expect([1, 2, 26, 27, 28, 52, 53].map(letraDeParte)).toEqual(['a', 'b', 'z', 'aa', 'ab', 'az', 'ba']);
  });

  it('un lote nuevo se llama "Lote N" y una parte "Lote N-a", sin el potrero', async () => {
    const { agent, cat, P2, P3, A } = await preparar();
    expect((await prisma.lote.findUnique({ where: { id: A.id } })).numero).toBe(1);
    await agent.post(`${API}/movimientos`).send({ loteOrigenId: A.id, cabezas: 5, destinoPotreroId: P2.id, modo: 'NUEVO', nuevoLote: { categoriaId: cat.Terneros } }).expect(201);
    expect(await ultimo()).toMatchObject({ nombre: 'Lote 2', numero: 2 });
    await agent.post(`${API}/movimientos`).send({ loteOrigenId: A.id, cabezas: 10, destinoPotreroId: P2.id, modo: 'NUEVO', mismoLote: true }).expect(201);
    expect(await ultimo()).toMatchObject({ nombre: 'Lote 1-a', numero: 1, raizId: A.id });
    await agent.post(`${API}/movimientos`).send({ loteOrigenId: A.id, cabezas: 3, destinoPotreroId: P3.id, modo: 'NUEVO', mismoLote: true }).expect(201);
    expect((await ultimo()).nombre).toBe('Lote 1-b');
    // Por la Manga, la parte que va: letra, sin "· Manga".
    await asegurarMangas(prisma, () => {});
    await agent.post(`${API}/movimientos`).send({ loteOrigenId: A.id, cabezas: 20, porManga: true }).expect(201);
    expect((await ultimo()).nombre).toBe('Lote 1-c');
  });

  it('los agregados que no son lugares se mantienen', async () => {
    const { A } = await preparar();
    const raiz = await prisma.lote.findUnique({ where: { id: A.id } });
    expect(await nombreDeParte(prisma, raiz, 'vacías')).toBe('Lote 1-a · vacías');
    expect(await nombreDeParte(prisma, raiz)).toBe('Lote 1-a');
  });

  it('entre campos el lote no cambia de nombre', async () => {
    const { agent, cat, P2, A } = await preparar();
    const otro = await prisma.campo.create({ data: { sigla: 'OT', nombre: 'Estancia Otra' } });
    const P4 = await prisma.potrero.create({ data: { campoId: otro.id, nombre: 'P4', hectareas: 60 } });
    await agent.post(`${API}/movimientos`).send({ loteOrigenId: A.id, cabezas: 5, destinoPotreroId: P2.id, modo: 'NUEVO', nuevoLote: { categoriaId: cat.Terneros } }).expect(201);
    const L2 = await ultimo();
    await agent.post(`${API}/movimientos/entre-campos`).send({ loteOrigenId: L2.id, cabezas: 5, destinoPotreroId: P4.id, modo: 'ENTERO' }).expect(201);
    expect(await nombreDe(L2.id)).toBe('Lote 2');
  });

  it('una entrada con lote nuevo sin nombre es "Lote N"', async () => {
    const { agent, cat, campo, P2 } = await preparar();
    const compra = await prisma.tipoMovimiento.findFirst({ where: { clave: 'COMPRA' } });
    await agent
      .post(`${API}/entradas-salidas`)
      .send({ tipoId: compra.id, guia: 'G-1', potreroId: P2.id, lineas: [{ cabezas: 10, nuevoLote: { categoriaId: cat.Terneros } }] })
      .expect(201);
    expect((await ultimo()).nombre).toBe('Lote 2');
  });

  it('si "Lote N" ya está ocupado (un apodo), el automático no choca', async () => {
    const { agent, cat, campo, P1, P2, A } = await preparar();
    // Un lote con el nombre "Lote 3" puesto a mano (es el número 2).
    await prisma.lote.create({ data: { campoId: campo.id, potreroId: P1.id, categoriaId: cat.Terneros, nombre: 'Lote 3', activo: false } });
    await agent.post(`${API}/movimientos`).send({ loteOrigenId: A.id, cabezas: 5, destinoPotreroId: P2.id, modo: 'NUEVO', nuevoLote: { categoriaId: cat.Terneros } }).expect(201);
    const nuevo = await ultimo();
    expect(nuevo.numero).toBe(3);
    expect(nuevo.nombre).not.toBe('Lote 3');
    expect(nuevo.nombre).toMatch(/^Lote 3/);
  });

  it('las vistas previas que simulan (entre campos, múltiple) dicen "Lote nuevo" y no gastan números', async () => {
    const { agent, cat, P2, P3, A } = await preparar();
    const otro = await prisma.campo.create({ data: { sigla: 'OT', nombre: 'Estancia Otra' } });
    const P4 = await prisma.potrero.create({ data: { campoId: otro.id, nombre: 'P4', hectareas: 60 } });
    const viaje = { loteOrigenId: A.id, cabezas: 5, destinoPotreroId: P4.id, modo: 'NUEVO', nuevoLote: { categoriaId: cat.Terneros } };
    const { body } = await agent.post(`${API}/movimientos/entre-campos/vista-previa`).send(viaje).expect(200);
    expect(body.destino.lote).toBe('Lote nuevo');
    const cadena = { pasos: [{ loteOrigenId: A.id, cabezas: 5, destinoPotreroId: P2.id, modo: 'NUEVO', nuevoLote: { categoriaId: cat.Terneros } }, { loteOrigenId: A.id, cabezas: 5, destinoPotreroId: P3.id, modo: 'NUEVO', nuevoLote: { categoriaId: cat.Terneros } }] };
    const multiple = await agent.post(`${API}/movimientos/multiple/vista-previa`).send(cadena).expect(200);
    expect(JSON.stringify(multiple.body)).toContain('Lote nuevo');
    await agent.post(`${API}/movimientos`).send({ loteOrigenId: A.id, cabezas: 5, destinoPotreroId: P2.id, modo: 'NUEVO', nuevoLote: { categoriaId: cat.Terneros } }).expect(201);
    expect((await ultimo()).nombre).toBe('Lote 2');
  });

  it('la vista previa dice "Lote nuevo" y no gasta números', async () => {
    const { agent, cat, P2, A } = await preparar();
    const cuerpo = { loteOrigenId: A.id, cabezas: 5, destinoPotreroId: P2.id, modo: 'NUEVO', nuevoLote: { categoriaId: cat.Terneros } };
    const { body } = await agent.post(`${API}/movimientos/vista-previa`).send(cuerpo).expect(200);
    expect(JSON.stringify(body)).toContain('Lote nuevo');
    await agent.post(`${API}/movimientos/vista-previa`).send(cuerpo).expect(200);
    await agent.post(`${API}/movimientos`).send(cuerpo).expect(201);
    expect((await ultimo()).nombre).toBe('Lote 2');
  });
});

// La migración de datos (lo ya cargado): se corre a mano acá, dos veces.
const MIGRACION = readdirSync(new URL('../prisma/migrations/', import.meta.url)).find((d) => d.endsWith('_lote_nombres'));
async function correrMigracion() {
  const sql = readFileSync(new URL(`../prisma/migrations/${MIGRACION}/migration.sql`, import.meta.url), 'utf8');
  // Es un solo bloque (DO): una sola sentencia.
  await prisma.$executeRawUnsafe(sql);
}

describe('la migración de los nombres', () => {
  it('renombra lo ya cargado, guarda el nombre viejo y no vuelve a renombrar', async () => {
    const { cat, campo, P1, P2, A } = await preparar();
    // Como estaban: con el potrero en el nombre.
    await prisma.lote.update({ where: { id: A.id }, data: { nombre: 'P1 · Terneros' } });
    const p1 = await prisma.lote.create({ data: { campoId: campo.id, potreroId: P2.id, categoriaId: cat.Terneros, nombre: 'P1 · Terneros · P2', raizId: A.id } });
    const p2 = await prisma.lote.create({ data: { campoId: campo.id, potreroId: P2.id, categoriaId: cat.Terneros, nombre: 'P1 · Terneros · Manga', raizId: A.id } });
    const B = await prisma.lote.create({ data: { campoId: campo.id, potreroId: P1.id, categoriaId: cat.Terneros, nombre: 'P1 · Terneros (2)' } });

    await correrMigracion();
    const lotes = Object.fromEntries((await prisma.lote.findMany()).map((l) => [l.id, l]));
    expect(lotes[A.id]).toMatchObject({ nombre: 'Lote 1', numero: 1, nombreAnterior: 'P1 · Terneros' });
    expect(lotes[p1.id]).toMatchObject({ nombre: 'Lote 1-a', numero: 1, nombreAnterior: 'P1 · Terneros · P2' });
    expect(lotes[p2.id]).toMatchObject({ nombre: 'Lote 1-b', numero: 1 });
    expect(lotes[B.id]).toMatchObject({ nombre: 'Lote 2', numero: 2, nombreAnterior: 'P1 · Terneros (2)' });

    // Otra vez: no cambia nada (ni pisa el nombre viejo guardado).
    await correrMigracion();
    const otraVez = await prisma.lote.findUnique({ where: { id: A.id } });
    expect(otraVez).toMatchObject({ nombre: 'Lote 1', nombreAnterior: 'P1 · Terneros' });
    // El próximo lote nuevo sigue después del más alto.
    const nuevo = await prisma.lote.create({ data: { campoId: campo.id, potreroId: P1.id, categoriaId: cat.Terneros, nombre: 'x' } });
    expect(nuevo.numero).toBe(3);
  });
});

describe('la migración con un "Lote N" puesto a mano', () => {
  it('no choca aunque el nombre final de otro lote sea el que tenía uno a mano', async () => {
    const { cat, campo, P1, A } = await preparar();
    await prisma.lote.update({ where: { id: A.id }, data: { nombre: 'P1 · Terneros' } });
    // Un lote que se llamaba "Lote 1" a mano: A (el número 1) pasa a "Lote 1" y este, a "Lote 2".
    const X = await prisma.lote.create({ data: { campoId: campo.id, potreroId: P1.id, categoriaId: cat.Terneros, nombre: 'Lote 1' } });
    await correrMigracion();
    expect(await nombreDe(A.id)).toBe('Lote 1');
    expect((await prisma.lote.findUnique({ where: { id: X.id } })).nombre).toBe('Lote 2');
  });
});

describe('la migración si algo falla a mitad de camino', () => {
  it('no deja nada a medias: ni nombres provisorios ni nombres viejos perdidos', async () => {
    const { cat, campo, P1, A } = await preparar();
    await prisma.lote.update({ where: { id: A.id }, data: { nombre: 'P1 · Terneros' } });
    await prisma.lote.create({ data: { campoId: campo.id, potreroId: P1.id, categoriaId: cat.Terneros, nombre: 'P1 · Terneros (2)' } });
    // Una regla de mentira hace fallar la última pasada (cuando A pasa a "Lote 1").
    await prisma.$executeRawUnsafe(`ALTER TABLE lote ADD CONSTRAINT prueba_falla CHECK (nombre <> 'Lote 1')`);
    try {
      await expect(correrMigracion()).rejects.toThrow();
    } finally {
      await prisma.$executeRawUnsafe('ALTER TABLE lote DROP CONSTRAINT prueba_falla');
    }
    const lotes = await prisma.lote.findMany({ orderBy: { id: 'asc' } });
    expect(lotes.map((l) => [l.nombre, l.nombreAnterior])).toEqual([
      ['P1 · Terneros', null],
      ['P1 · Terneros (2)', null],
    ]);
  });
});

describe('el apodo y volver al nombre automático', () => {
  it('un apodo con forma de nombre automático no se acepta (salvo el suyo)', async () => {
    const { agent, A } = await preparar();
    await agent.patch(`${API}/lotes/${A.id}`).send({ nombre: 'Lote 9' }).expect(400);
    await agent.patch(`${API}/lotes/${A.id}`).send({ nombre: 'lote 3-b · vacías' }).expect(400);
    await agent.patch(`${API}/lotes/${A.id}`).send({ nombre: 'Lote 1' }).expect(200);
    await agent.patch(`${API}/lotes/${A.id}`).send({ nombre: 'Lote del bajo' }).expect(200);
  });

  it('un lote entero que va a otra estancia donde ya hay uno con su nombre no da error', async () => {
    const { agent, cat, A } = await preparar();
    const otro = await prisma.campo.create({ data: { sigla: 'OT', nombre: 'Estancia Otra' } });
    const P4 = await prisma.potrero.create({ data: { campoId: otro.id, nombre: 'P4', hectareas: 60 } });
    await prisma.lote.create({ data: { campoId: otro.id, potreroId: P4.id, categoriaId: cat.Terneros, nombre: 'Del bajo', activo: false } });
    await agent.patch(`${API}/lotes/${A.id}`).send({ nombre: 'Del bajo' }).expect(200);
    await agent.post(`${API}/movimientos/entre-campos`).send({ loteOrigenId: A.id, cabezas: 100, destinoPotreroId: P4.id, modo: 'ENTERO' }).expect(201);
    expect(await nombreDe(A.id)).toBe('Del bajo (2)');
  });

  it('el apodo reemplaza al nombre y vacío vuelve al automático; el número viene en la ficha', async () => {
    const { agent, A } = await preparar();
    await agent.patch(`${API}/lotes/${A.id}`).send({ nombre: 'Vacas del bajo' }).expect(200);
    expect(await nombreDe(A.id)).toBe('Vacas del bajo');
    const { body } = await agent.get(`${API}/lotes/${A.id}`).expect(200);
    expect(body.lote).toMatchObject({ nombre: 'Vacas del bajo', numero: 1 });
    await agent.patch(`${API}/lotes/${A.id}`).send({ nombre: '  ' }).expect(200);
    expect(await nombreDe(A.id)).toBe('Lote 1');
  });

  it('una parte vuelve a su letra', async () => {
    const { agent, P2, A } = await preparar();
    await agent.post(`${API}/movimientos`).send({ loteOrigenId: A.id, cabezas: 10, destinoPotreroId: P2.id, modo: 'NUEVO', mismoLote: true }).expect(201);
    const parte = await ultimo();
    expect(parte.nombre).toBe('Lote 1-a');
    await agent.patch(`${API}/lotes/${parte.id}`).send({ nombre: 'Del bajo' }).expect(200);
    await agent.patch(`${API}/lotes/${parte.id}`).send({ nombre: '' }).expect(200);
    expect(await nombreDe(parte.id)).toBe('Lote 1-a');
  });

  it('una parte con apodo: la ficha trae su nombre automático ("Lote 1-a") y el error lo nombra', async () => {
    const { agent, P2, A } = await preparar();
    await agent.post(`${API}/movimientos`).send({ loteOrigenId: A.id, cabezas: 10, destinoPotreroId: P2.id, modo: 'NUEVO', mismoLote: true }).expect(201);
    const parte = await ultimo();
    await agent.patch(`${API}/lotes/${parte.id}`).send({ nombre: 'Del bajo' }).expect(200);
    const { body } = await agent.get(`${API}/lotes/${parte.id}`).expect(200);
    expect(body.lote).toMatchObject({ nombre: 'Del bajo', automatico: 'Lote 1-a' });
    const res = await agent.patch(`${API}/lotes/${parte.id}`).send({ nombre: 'Lote 7' }).expect(400);
    expect(res.body.errors[0]).toContain('"Lote 1-a"');
  });

  it('una parte con agregado puede volver a guardar su nombre de hoy', async () => {
    const { agent, campo, cat, P2, A } = await preparar();
    const vacias = await prisma.lote.create({ data: { campoId: campo.id, potreroId: P2.id, categoriaId: cat.Terneros, raizId: A.id, numero: 1, nombre: 'Lote 1-a · vacías' } });
    await agent.patch(`${API}/lotes/${vacias.id}`).send({ nombre: 'Lote 1-a · vacías' }).expect(200);
    expect(await nombreDe(vacias.id)).toBe('Lote 1-a · vacías');
  });
});
