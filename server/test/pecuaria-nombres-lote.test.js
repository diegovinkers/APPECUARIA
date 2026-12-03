// Nombres de lote por zafra (02/12, plan 2026-12-02-lotes-por-zafra): "26-07",
// la zafra en que se creó (1/7 al 30/6, por la fecha del hecho) y un número que
// vuelve a 1 en cada zafra. Nunca se repite ni cambia. Una parte que se separa
// es un grupo del mismo lote, con su número (plan 2026-12-02-lotes-grupos). Lo ya cargado pasa a "26-NN".
// Datos ficticios (Estancia Ejemplo).
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { prisma } from '../src/db.js';
import { crearLote, nombreAuto, pareceAutomatico, zafraDe } from '../src/pecuaria/lotes.js';
import { asegurarMangas } from '../src/pecuaria/manga.js';
import { useTestDatabase } from './helpers.js';
import { prepararCampo } from './pecuaria-helpers.js';

useTestDatabase();

const API = '/api/pecuaria';
// La zafra de hoy: los movimientos sin fecha son de hoy.
const Z = zafraDe().nombre;
const nombreDe = async (id) => (await prisma.lote.findUnique({ where: { id } })).nombre;
const ultimo = () => prisma.lote.findFirst({ orderBy: { id: 'desc' } });

// P1: Lote A = 100 Terneros (es el lote Z-01) · P2 y P3 vacíos.
async function preparar() {
  const base = await prepararCampo();
  const { potrero: P1, lote } = await base.potrero('P1', { hectareas: 100, usoNombre: 'Campo natural', lotes: [['Lote A', 'Terneros', 100, 200]] });
  const { potrero: P2 } = await base.potrero('P2', { hectareas: 50, usoNombre: 'Campo natural' });
  const { potrero: P3 } = await base.potrero('P3', { hectareas: 50, usoNombre: 'Campo natural' });
  // Con el nombre automático, como queda en la base después de la migración.
  const A = await prisma.lote.update({ where: { id: lote['Lote A'].id }, data: { nombre: nombreAuto(Z, lote['Lote A'].numero) } });
  return { ...base, P1, P2, P3, A };
}

describe('la zafra y el nombre', () => {
  it('zafraDe: del 1/7 al 30/6, con dos cifras', () => {
    expect(zafraDe('2026-07-01')).toEqual({ nombre: '26', inicio: '2026-07-01', fin: '2027-06-30' });
    expect(zafraDe('2026-06-30').nombre).toBe('25');
    expect(zafraDe('2027-06-30').nombre).toBe('26');
    expect(zafraDe('2027-07-01').nombre).toBe('27');
    expect(zafraDe('2030-01-15').nombre).toBe('29');
    expect(zafraDe(new Date('2026-12-02T00:00:00Z')).nombre).toBe('26');
  });

  it('nombreAuto: el número con dos cifras como mínimo, sin cortarlo', () => {
    expect(nombreAuto('26', 7)).toBe('26-07');
    expect(nombreAuto('26', 42)).toBe('26-42');
    expect(nombreAuto('27', 123)).toBe('27-123');
  });

  it('pareceAutomatico: solo la forma "26-07"', () => {
    expect(['26-07', '26 - 7', '27-123'].every(pareceAutomatico)).toBe(true);
    expect(['Lote 7', 'Vacas del bajo', '26', 'P1 · Terneros', '2026-07'].some(pareceAutomatico)).toBe(false);
  });
});

describe('los lotes nuevos', () => {
  it('un lote nuevo (una compra) es el que sigue en la zafra; un movimiento no gasta número', async () => {
    const { agent, cat, P2, P3, A } = await preparar();
    expect(A).toMatchObject({ nombre: `${Z}-01`, numero: 1 });
    // Lotes en grupos: "lote nuevo" en un movimiento es un grupo del mismo lote.
    await agent.post(`${API}/movimientos`).send({ loteOrigenId: A.id, cabezas: 5, destinoPotreroId: P2.id, modo: 'NUEVO', nuevoLote: { categoriaId: cat.Terneros } }).expect(201);
    expect(await ultimo()).toMatchObject({ nombre: `${Z}-01`, numero: 1, raizId: A.id });
    const compra = await prisma.tipoMovimiento.findFirst({ where: { clave: 'COMPRA' } });
    await agent.post(`${API}/entradas-salidas`).send({ tipoId: compra.id, guia: 'G-1', potreroId: P3.id, lineas: [{ cabezas: 4, nuevoLote: { categoriaId: cat.Terneros } }] }).expect(201);
    const nuevo = await prisma.lote.findFirst({ orderBy: { id: 'desc' }, include: { zafra: true } });
    expect(nuevo).toMatchObject({ nombre: `${Z}-02`, numero: 2, raizId: null });
    expect(nuevo.zafra.nombre).toBe(Z);
  });

  it('una parte que se separa es un grupo del mismo lote: lleva su número y no gasta uno nuevo (02/12)', async () => {
    const { agent, P2, P3, A } = await preparar();
    await agent.post(`${API}/movimientos`).send({ loteOrigenId: A.id, cabezas: 10, destinoPotreroId: P2.id, modo: 'NUEVO', mismoLote: true }).expect(201);
    expect(await ultimo()).toMatchObject({ nombre: `${Z}-01`, numero: 1, raizId: A.id });
    await agent.post(`${API}/movimientos`).send({ loteOrigenId: A.id, cabezas: 3, destinoPotreroId: P3.id, modo: 'NUEVO', mismoLote: true }).expect(201);
    expect(await ultimo()).toMatchObject({ nombre: `${Z}-01`, raizId: A.id });
    // Por la Manga, lo que va también es un grupo del mismo lote.
    await asegurarMangas(prisma, () => {});
    await agent.post(`${API}/movimientos`).send({ loteOrigenId: A.id, cabezas: 20, porManga: true }).expect(201);
    expect((await ultimo()).nombre).toBe(`${Z}-01`);
    expect(await nombreDe(A.id)).toBe(`${Z}-01`);
    expect(await prisma.zafra.findUnique({ where: { nombre: Z } })).toMatchObject({ ultimoNumero: 1 });
  });

  it('la zafra sale de la fecha del hecho y el número vuelve a 1 en cada zafra', async () => {
    const { campo, cat, P1 } = await preparar();
    const nuevo = (fecha) => crearLote(prisma, { campoId: campo.id, potrero: P1, categoria: { id: cat.Terneros }, fecha });
    expect((await nuevo('2027-07-02')).nombre).toBe('27-01');
    expect((await nuevo('2027-07-03')).nombre).toBe('27-02');
    expect((await nuevo('2026-06-30')).nombre).toBe('25-01');
    // La zafra de hoy sigue con su cuenta.
    expect((await nuevo(null)).nombre).toBe(`${Z}-02`);
    expect(await prisma.zafra.findUnique({ where: { nombre: '27' } })).toMatchObject({ ultimoNumero: 2 });
  });

  it('dos que crean lotes a la vez no repiten número', async () => {
    const { campo, cat, P1 } = await preparar();
    const lotes = await Promise.all(
      [1, 2, 3, 4, 5].map(() => prisma.$transaction((tx) => crearLote(tx, { campoId: campo.id, potrero: P1, categoria: { id: cat.Terneros } }))),
    );
    expect(new Set(lotes.map((l) => l.numero)).size).toBe(5);
    expect(lotes.map((l) => l.numero).sort((a, b) => a - b)).toEqual([2, 3, 4, 5, 6]);
  });

  it('la base no deja repetir la zafra y el número', async () => {
    const { campo, cat, P1, A } = await preparar();
    await expect(
      prisma.lote.create({ data: { campoId: campo.id, potreroId: P1.id, categoriaId: cat.Terneros, nombre: 'Otro', zafraId: A.zafraId, numero: A.numero } }),
    ).rejects.toThrow();
  });

  it('entre campos el lote no cambia de nombre', async () => {
    const { agent, cat, P2, A } = await preparar();
    const otro = await prisma.campo.create({ data: { sigla: 'OT', nombre: 'Estancia Otra' } });
    const P4 = await prisma.potrero.create({ data: { campoId: otro.id, nombre: 'P4', hectareas: 60 } });
    await agent.post(`${API}/movimientos`).send({ loteOrigenId: A.id, cabezas: 5, destinoPotreroId: P2.id, modo: 'NUEVO', nuevoLote: { categoriaId: cat.Terneros } }).expect(201);
    const L2 = await ultimo();
    await agent.post(`${API}/movimientos/entre-campos`).send({ loteOrigenId: L2.id, cabezas: 5, destinoPotreroId: P4.id, modo: 'ENTERO' }).expect(201);
    expect(await nombreDe(L2.id)).toBe(`${Z}-01`);
    expect(await nombreDe(A.id)).toBe(`${Z}-01`);
  });

  it('una entrada con lote nuevo sin nombre lleva el número que sigue', async () => {
    const { agent, cat, P2 } = await preparar();
    const compra = await prisma.tipoMovimiento.findFirst({ where: { clave: 'COMPRA' } });
    await agent
      .post(`${API}/entradas-salidas`)
      .send({ tipoId: compra.id, guia: 'G-1', potreroId: P2.id, lineas: [{ cabezas: 10, nuevoLote: { categoriaId: cat.Terneros } }, { cabezas: 4, nuevoLote: { categoriaId: cat.Terneros } }] })
      .expect(201);
    const lotes = await prisma.lote.findMany({ where: { potreroId: P2.id }, orderBy: { id: 'asc' } });
    expect(lotes.map((l) => l.nombre)).toEqual([`${Z}-02`, `${Z}-03`]);
  });

  it('un lote nuevo con nombre a mano no puede tener forma de "26-07"', async () => {
    const { agent, cat, P2, A } = await preparar();
    const res = await agent
      .post(`${API}/movimientos`)
      .send({ loteOrigenId: A.id, cabezas: 5, destinoPotreroId: P2.id, modo: 'NUEVO', nuevoLote: { categoriaId: cat.Terneros, nombre: '26-50' } })
      .expect(400);
    expect(res.body.errors[0]).toContain('Un movimiento no crea lotes');
    const compra = await prisma.tipoMovimiento.findFirst({ where: { clave: 'COMPRA' } });
    await agent
      .post(`${API}/entradas-salidas`)
      .send({ tipoId: compra.id, guia: 'G-1', potreroId: P2.id, lineas: [{ cabezas: 10, nuevoLote: { categoriaId: cat.Terneros, nombre: '27-01' } }] })
      .expect(400);
  });

  // Lotes en grupos: un movimiento lleva el nombre del lote; solo una entrada
  // forma un lote nuevo, y su vista previa no gasta el número.
  it('las vistas previas: el movimiento dice el lote, la compra "Lote nuevo"; ninguna gasta números', async () => {
    const { agent, cat, P2, P3, A } = await preparar();
    const cuerpo = { loteOrigenId: A.id, cabezas: 5, destinoPotreroId: P2.id, modo: 'NUEVO', nuevoLote: { categoriaId: cat.Terneros } };
    const vp = (await agent.post(`${API}/movimientos/vista-previa`).send(cuerpo).expect(200)).body;
    expect(vp.loteDestino).toBe(`${Z}-01`);
    expect(JSON.stringify(vp)).not.toContain('Lote nuevo');
    const otro = await prisma.campo.create({ data: { sigla: 'OT', nombre: 'Estancia Otra' } });
    const P4 = await prisma.potrero.create({ data: { campoId: otro.id, nombre: 'P4', hectareas: 60 } });
    const viaje = await agent.post(`${API}/movimientos/entre-campos/vista-previa`).send({ ...cuerpo, destinoPotreroId: P4.id }).expect(200);
    expect(viaje.body.destino.lote).toBe(`${Z}-01`);
    const cadena = { pasos: [cuerpo, { ...cuerpo, destinoPotreroId: P3.id }] };
    expect(JSON.stringify((await agent.post(`${API}/movimientos/multiple/vista-previa`).send(cadena).expect(200)).body)).not.toContain('Lote nuevo');
    const compra = await prisma.tipoMovimiento.findFirst({ where: { clave: 'COMPRA' } });
    const vc = await agent.post(`${API}/entradas-salidas/vista-previa`).send({ tipoId: compra.id, guia: 'G-1', potreroId: P3.id, lineas: [{ cabezas: 4, nuevoLote: { categoriaId: cat.Terneros } }] }).expect(200);
    expect(JSON.stringify(vc.body)).toContain('Lote nuevo');
    await agent.post(`${API}/movimientos`).send(cuerpo).expect(201);
    expect((await ultimo()).nombre).toBe(`${Z}-01`);
    expect(await prisma.zafra.findUnique({ where: { nombre: Z } })).toMatchObject({ ultimoNumero: 1 });
  });
});

describe('el apodo', () => {
  it('un apodo con forma de "26-07" no se acepta, salvo el suyo', async () => {
    const { agent, A } = await preparar();
    await agent.patch(`${API}/lotes/${A.id}`).send({ nombre: `${Z}-09` }).expect(400);
    await agent.patch(`${API}/lotes/${A.id}`).send({ nombre: `${Z} - 1` }).expect(200);
    expect(await nombreDe(A.id)).toBe(`${Z}-01`);
    // Un "Lote 9" ya no confunde a nadie: es un apodo más.
    await agent.patch(`${API}/lotes/${A.id}`).send({ nombre: 'Lote 9' }).expect(200);
  });

  it('el apodo reemplaza al nombre y vacío vuelve al automático; la ficha trae zafra, número y automático', async () => {
    const { agent, A } = await preparar();
    await agent.patch(`${API}/lotes/${A.id}`).send({ nombre: 'Vacas del bajo' }).expect(200);
    const { body } = await agent.get(`${API}/lotes/${A.id}`).expect(200);
    expect(body.lote).toMatchObject({ nombre: 'Vacas del bajo', zafra: Z, numero: 1, automatico: `${Z}-01` });
    const res = await agent.patch(`${API}/lotes/${A.id}`).send({ nombre: `${Z}-07` }).expect(400);
    expect(res.body.errors[0]).toContain(`"${Z}-01"`);
    await agent.patch(`${API}/lotes/${A.id}`).send({ nombre: '  ' }).expect(200);
    expect(await nombreDe(A.id)).toBe(`${Z}-01`);
    expect((await agent.get(`${API}/lotes/${A.id}`).expect(200)).body.lote.automatico).toBeNull();
  });

  it('un lote entero que va a otra estancia donde ya hay uno con su apodo no da error', async () => {
    const { agent, cat, A } = await preparar();
    const otro = await prisma.campo.create({ data: { sigla: 'OT', nombre: 'Estancia Otra' } });
    const P4 = await prisma.potrero.create({ data: { campoId: otro.id, nombre: 'P4', hectareas: 60 } });
    await crearLote(prisma, { campoId: otro.id, potrero: P4, categoria: { id: cat.Terneros }, nombre: 'Del bajo' });
    await agent.patch(`${API}/lotes/${A.id}`).send({ nombre: 'Del bajo' }).expect(200);
    await agent.post(`${API}/movimientos/entre-campos`).send({ loteOrigenId: A.id, cabezas: 100, destinoPotreroId: P4.id, modo: 'ENTERO' }).expect(201);
    expect(await nombreDe(A.id)).toBe('Del bajo (2)');
  });
});

// La migración (lo ya cargado): se prueba en una transacción que se deshace.
// Adentro se vuelve la base a como estaba antes (sin zafra, con el número
// global), se cargan lotes como los de producción y se corre el archivo.
const MIGRACION = readdirSync(new URL('../prisma/migrations/', import.meta.url)).find((d) => d.endsWith('_lotes_por_zafra'));
const SQL = readFileSync(new URL(`../prisma/migrations/${MIGRACION}/migration.sql`, import.meta.url), 'utf8');
class Deshacer extends Error {}

async function antesDeLaMigracion(fn) {
  try {
    await prisma.$transaction(
      async (tx) => {
        for (const s of [
          'ALTER TABLE "lote" DROP CONSTRAINT "lote_zafra_id_fkey"',
          'DROP INDEX IF EXISTS "lote_zafra_id_numero_key"', // desde lotes_en_grupos ya no está (los índices nuevos caen con la columna)
          'ALTER TABLE "lote" DROP COLUMN "zafra_id"',
          // La partida (migración `partidas`, posterior) también apunta a la zafra.
          'ALTER TABLE "partida" DROP CONSTRAINT "partida_zafra_id_fkey"',
          'DROP TABLE "zafra"',
          'CREATE SEQUENCE "lote_numero_seq" OWNED BY "lote"."numero"',
          `ALTER TABLE "lote" ALTER COLUMN "numero" SET DEFAULT nextval('"lote_numero_seq"')`,
        ]) {
          await tx.$executeRawUnsafe(s);
        }
        await fn(tx);
        throw new Deshacer();
      },
      { timeout: 120_000 },
    );
  } catch (e) {
    if (!(e instanceof Deshacer)) throw e;
  }
}

describe('la migración de lo ya cargado', () => {
  it('numera los originales y después las partes, renombra los automáticos y deja los apodos', async () => {
    const { campo, cat, P1, P2, A } = await preparar();
    await antesDeLaMigracion(async (tx) => {
      // Como está producción hoy: "Lote N", partes con letra y agregados, un apodo.
      const insertar = async (nombre, raizId = null, numero = null) => {
        const [{ id }] = await tx.$queryRawUnsafe(
          `INSERT INTO "lote" ("campo_id", "potrero_id", "categoria_id", "nombre", "raiz_id", "actualizado_en"${numero ? ', "numero"' : ''})
           VALUES ($1, $2, $3, $4, $5, now()${numero ? ', $6' : ''}) RETURNING "id"`,
          ...[campo.id, P2.id, cat.Terneros, nombre, raizId, ...(numero ? [numero] : [])],
        );
        return id;
      };
      await tx.$executeRawUnsafe(`UPDATE "lote" SET "nombre" = 'Lote 1' WHERE "id" = ${A.id}`);
      const R = await insertar('Lote 2');
      const parteA = await insertar('Lote 1-a · vacías', A.id, 1);
      const parteR = await insertar('Lote 2-a', R, 2);
      const mes = await insertar('Lote 4 · sep-2027');
      const apodo = await insertar('Vacas del bajo');
      const repetido = await insertar('Lote 5 (2)');

      await tx.$executeRawUnsafe(SQL);

      const lotes = Object.fromEntries((await tx.$queryRawUnsafe('SELECT l.id, l.nombre, l.numero, z.nombre AS zafra FROM lote l JOIN zafra z ON z.id = l.zafra_id')).map((l) => [l.id, l]));
      // Originales por orden de creación: A, R, mes, apodo, repetido; después las partes.
      expect(lotes[A.id]).toMatchObject({ nombre: '26-01', numero: 1, zafra: '26' });
      expect(lotes[R]).toMatchObject({ nombre: '26-02', numero: 2 });
      expect(lotes[mes]).toMatchObject({ nombre: '26-03', numero: 3 });
      expect(lotes[apodo]).toMatchObject({ nombre: 'Vacas del bajo', numero: 4 });
      expect(lotes[repetido]).toMatchObject({ nombre: '26-05', numero: 5 });
      expect(lotes[parteA]).toMatchObject({ nombre: '26-06', numero: 6 });
      expect(lotes[parteR]).toMatchObject({ nombre: '26-07', numero: 7 });
      // El próximo de la zafra 26 sigue después del más alto.
      const nuevo = await crearLote(tx, { campoId: campo.id, potrero: P1, categoria: { id: cat.Terneros }, fecha: '2026-12-01' });
      expect(nuevo.nombre).toBe('26-08');
    });
    // Afuera, la base quedó como estaba.
    expect(await nombreDe(A.id)).toBe(`${Z}-01`);
  });

  it('si algo falla, no cambia nada', async () => {
    const { campo, cat, P2, A } = await preparar();
    await antesDeLaMigracion(async (tx) => {
      // Un apodo con forma de "26-02" choca con el nombre que le toca a otro.
      await tx.$executeRawUnsafe(`UPDATE "lote" SET "nombre" = 'Lote 1' WHERE "id" = ${A.id}`);
      await tx.$executeRawUnsafe(
        `INSERT INTO "lote" ("campo_id", "potrero_id", "categoria_id", "nombre", "actualizado_en") VALUES (${campo.id}, ${P2.id}, ${cat.Terneros}, 'Lote 2', now()), (${campo.id}, ${P2.id}, ${cat.Terneros}, '26-02', now())`,
      );
      await tx.$executeRawUnsafe('SAVEPOINT antes');
      await expect(tx.$executeRawUnsafe(SQL)).rejects.toThrow();
      await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT antes');
      const [{ zafra }] = await tx.$queryRawUnsafe(`SELECT to_regclass('zafra') IS NOT NULL AS zafra`);
      expect(zafra).toBe(false);
      const nombres = (await tx.$queryRawUnsafe('SELECT nombre FROM lote ORDER BY id')).map((l) => l.nombre);
      expect(nombres).toEqual(['Lote 1', 'Lote 2', '26-02']);
    });
  });
});
