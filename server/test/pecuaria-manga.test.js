// La Manga (docs/superpowers/specs/2026-11-30-operaciones-design.md §5.1): el
// área común de cada estancia y granja, por donde pasan los animales. Es un
// potrero de tipo MANGA, uno por campo, que se crea solo. Los feedlots no tienen.
import { describe, expect, it } from 'vitest';
import { prisma } from '../src/db.js';
import { BOB, loggedAgent, superAgent, useTestDatabase, usuarioCon } from './helpers.js';
import { dia, prepararCampo, numeroDeLote } from './pecuaria-helpers.js';
import { asegurarMangas, crearManga, esManga, llevaManga, mangaDe } from '../src/pecuaria/manga.js';
import { llevaPasto } from '../src/pecuaria/pasto.js';
import { runSeed } from '../src/seed/seed.js';
import { ENCABEZADO, crearPlanilla, fila } from './planilla-fixture.js';

useTestDatabase();

const ENV = {
  NODE_ENV: 'development',
  SUPERADMIN_USUARIO: 'Super.Seed',
  SUPERADMIN_NOMBRE: 'Super Seed',
  SUPERADMIN_PASSWORD: 'clave-del-super',
  SEED_PASSWORD_EJEMPLO: 'clave-de-ejemplo',
};
const quiet = () => {};
const SIN_OPERACION = 'A la Manga se llega con una operación: elegí "Por la Manga"';

const mangaDel = (campoId) => prisma.potrero.findFirst({ where: { campoId, tipo: 'MANGA' } });

// Pone `cabezas` de una categoría en la Manga, con una versión de stock (como la carga a mano de los tests).
export async function animalesEnLaManga(manga, categoriaId, cabezas, { nombre = 'Terneros Manga', fecha = '2026-11-28', operacionId = null } = {}) {
  const lote = await prisma.lote.create({ data: { ...(await numeroDeLote()), campoId: manga.campoId, potreroId: manga.id, categoriaId, nombre, operacionId } });
  await prisma.versionStock.create({
    data: { potreroId: manga.id, fecha: dia(fecha), origen: 'MANUAL', lineas: { create: [{ loteId: lote.id, categoriaId, cabezas }] } },
  });
  return lote;
}

describe('creación', () => {
  it('asegurarMangas crea una Manga por estancia y granja, no en los feedlots', async () => {
    const { campo } = await prepararCampo();
    const granja = await prisma.campo.create({ data: { sigla: 'GR', nombre: 'Granja Ejemplo', tipo: 'GRANJA' } });
    const feedlot = await prisma.campo.create({ data: { sigla: 'FE', nombre: 'Feedlot Ejemplo', tipo: 'CONFINAMIENTO' } });

    expect(await asegurarMangas(prisma, quiet)).toEqual({ creadas: 2, conflictos: [] });
    const m = await mangaDel(campo.id);
    expect(m).toMatchObject({ nombre: 'Manga', tipo: 'MANGA', orden: -1, hectareas: null, hectareasAConfirmar: false });
    expect(await mangaDel(granja.id)).not.toBeNull();
    expect(await mangaDel(feedlot.id)).toBeNull();
    expect(await asegurarMangas(prisma, quiet)).toEqual({ creadas: 0, conflictos: [] });
  });

  it('asegurarMangas no rompe si ya hay un potrero llamado Manga', async () => {
    const { campo, potrero } = await prepararCampo();
    const { potrero: viejo } = await potrero('Manga');
    const avisos = [];
    expect(await asegurarMangas(prisma, (m) => avisos.push(m))).toEqual({ creadas: 0, conflictos: ['EJ'] });
    expect(avisos.join(' ')).toContain('EJ ya tiene un potrero llamado "Manga"');
    expect((await prisma.potrero.findUnique({ where: { id: viejo.id } })).tipo).toBe('POTRERO');
    expect(await mangaDel(campo.id)).toBeNull();
  });

  it('crear un campo por la API crea su Manga (salvo un feedlot)', async () => {
    const agent = await superAgent();
    const { body: nueva } = await agent.post('/api/pecuaria/campos').send({ sigla: 'NU', nombre: 'Estancia Nueva' }).expect(201);
    expect(await mangaDel(nueva.id)).toMatchObject({ nombre: 'Manga', tipo: 'MANGA' });
    const { body: fe } = await agent.post('/api/pecuaria/campos').send({ sigla: 'FN', nombre: 'Feedlot Nuevo', tipo: 'CONFINAMIENTO' }).expect(201);
    expect(await mangaDel(fe.id)).toBeNull();
  });

  it('pasar un feedlot a estancia le crea la Manga; al revés, con animales en la Manga, da error', async () => {
    const { cat } = await prepararCampo();
    const agent = await superAgent();
    const fe = await prisma.campo.create({ data: { sigla: 'FE', nombre: 'Feedlot Ejemplo', tipo: 'CONFINAMIENTO' } });
    await agent.patch(`/api/pecuaria/campos/${fe.id}`).send({ tipo: 'ESTANCIA' }).expect(200);
    const manga = await mangaDel(fe.id);
    expect(manga).not.toBeNull();

    await animalesEnLaManga(manga, cat.Terneros, 5);
    const { body } = await agent.patch(`/api/pecuaria/campos/${fe.id}`).send({ tipo: 'CONFINAMIENTO' }).expect(400);
    expect(body.errors[0]).toBe('La Manga de FE tiene 5 cabezas: sacalas antes de pasarlo a feedlot');
    expect((await prisma.campo.findUnique({ where: { id: fe.id } })).tipo).toBe('ESTANCIA');
  });

  it('pasar a feedlot con la Manga vacía se puede', async () => {
    const { campo } = await prepararCampo();
    const agent = await superAgent();
    await asegurarMangas(prisma, quiet);
    await agent.patch(`/api/pecuaria/campos/${campo.id}`).send({ tipo: 'CONFINAMIENTO' }).expect(200);
  });

  it('mangaDe la busca o la crea, y en un feedlot da error', async () => {
    const { campo } = await prepararCampo();
    const creada = await mangaDe(prisma, campo.id);
    expect(esManga(creada)).toBe(true);
    expect((await mangaDe(prisma, campo.id)).id).toBe(creada.id);
    const fe = await prisma.campo.create({ data: { sigla: 'FE', nombre: 'Feedlot Ejemplo', tipo: 'CONFINAMIENTO' } });
    await expect(mangaDe(prisma, fe.id)).rejects.toMatchObject({ status: 400, message: 'Feedlot Ejemplo es un feedlot: no tiene Manga' });
    await expect(mangaDe(prisma, 999999)).rejects.toMatchObject({ status: 404 });
  });

  it('crearManga: null si no corresponde o ya existe; conflicto con un potrero llamado Manga', async () => {
    const { campo, potrero } = await prepararCampo();
    expect(llevaManga({ tipo: 'ESTANCIA' })).toBe(true);
    expect(llevaManga({ tipo: 'GRANJA' })).toBe(true);
    expect(llevaManga({ tipo: 'CONFINAMIENTO' })).toBe(false);
    expect(await crearManga(prisma, { id: campo.id, sigla: 'EJ', tipo: 'CONFINAMIENTO' })).toBeNull();
    await potrero('Manga');
    await expect(crearManga(prisma, campo)).rejects.toMatchObject({ status: 409 });
  });

  it('runSeed asegura las Mangas', async () => {
    const campo = await prisma.campo.create({ data: { sigla: 'EJ', nombre: 'Estancia Ejemplo' } });
    await runSeed(prisma, ENV, quiet);
    expect(await mangaDel(campo.id)).not.toBeNull();
  });
});

describe('protegida', () => {
  // EJ con un potrero 8.1 (40 Terneros), un 12 vacío y su Manga.
  async function preparar() {
    const base = await prepararCampo();
    const { potrero: P81, lote } = await base.potrero('8.1', { hectareas: 50, usoNombre: 'Campo natural', lotes: [['Terneros 8.1', 'Terneros', 40, 180]] });
    const { potrero: P12 } = await base.potrero('12', { hectareas: 30, usoNombre: 'Campo natural' });
    await asegurarMangas(prisma, quiet);
    const manga = await mangaDel(base.campo.id);
    return { ...base, P81, P12, A: lote['Terneros 8.1'], manga };
  }
  const versiones = (potreroId) => prisma.versionStock.count({ where: { potreroId } });

  it('la lista de potreros y los destinos entre campos no traen la Manga', async () => {
    const { agent, campo } = await preparar();
    const otro = await prisma.campo.create({ data: { sigla: 'OT', nombre: 'Estancia Otra' } });
    await asegurarMangas(prisma, quiet);
    const nombres = (ps) => ps.map((p) => p.nombre);
    expect(nombres((await agent.get(`/api/pecuaria/campos/${campo.id}/potreros`).expect(200)).body).sort()).toEqual(['12', '8.1']);
    expect(nombres((await agent.get('/api/pecuaria/potreros').expect(200)).body)).not.toContain('Manga');
    const { body: destinos } = await agent.get(`/api/pecuaria/movimientos/entre-campos/destinos?origen=${campo.id}`).expect(200);
    const ot = destinos.find((c) => c.id === otro.id);
    expect(ot.potreros).toEqual([]);
  });

  it('la Manga no se edita', async () => {
    const { manga } = await preparar();
    const admin = await superAgent();
    for (const cambio of [{ nombre: 'Corral' }, { activo: false }, { hectareas: 3 }]) {
      const { body } = await admin.patch(`/api/pecuaria/potreros/${manga.id}`).send(cambio).expect(400);
      expect(body.errors[0]).toBe('La Manga no se edita');
    }
    expect((await prisma.potrero.findUnique({ where: { id: manga.id } })).nombre).toBe('Manga');
  });

  it('no se le cambia el uso ni se le corrige el stock a mano', async () => {
    const { agent, manga, cat, uso } = await preparar();
    const r1 = await agent.put(`/api/pecuaria/potreros/${manga.id}/uso`).send({ usoSueloId: uso['Campo natural'] }).expect(400);
    expect(r1.body.errors[0]).toBe('La Manga no tiene uso de suelo');
    const r2 = await (await superAgent())
      .put(`/api/pecuaria/potreros/${manga.id}/stock`)
      .send({ nota: 'Conteo', lineas: [{ categoriaId: cat.Terneros, cabezas: 5 }] })
      .expect(400);
    expect(r2.body.errors[0]).toBe('El stock de la Manga no se corrige a mano');
    expect(await versiones(manga.id)).toBe(0);
  });

  it('no se crea un potrero de tipo MANGA por la API', async () => {
    const { campo } = await preparar();
    const admin = await superAgent();
    await admin.post(`/api/pecuaria/campos/${campo.id}/potreros`).send({ nombre: 'Otra', tipo: 'MANGA' }).expect(400);
  });

  it('mover o entrar a la Manga sin operación da error y no cambia el stock', async () => {
    const { agent, manga, A, cat, P81 } = await preparar();
    const mover = { loteOrigenId: A.id, cabezas: 40, destinoPotreroId: manga.id, modo: 'ENTERO' };
    for (const ruta of ['/api/pecuaria/movimientos/vista-previa', '/api/pecuaria/movimientos']) {
      const { body } = await agent.post(ruta).send(mover).expect(400);
      expect(body.errors[0]).toBe(SIN_OPERACION);
    }
    const compra = await prisma.tipoMovimiento.findFirst({ where: { clave: 'COMPRA' } });
    const { body } = await agent
      .post('/api/pecuaria/entradas-salidas')
      .send({ tipoId: compra.id, potreroId: manga.id, lineas: [{ cabezas: 10, nuevoLote: { categoriaId: cat.Terneros } }] })
      .expect(400);
    expect(body.errors[0]).toBe(SIN_OPERACION);
    expect(await versiones(manga.id)).toBe(0);
    expect(await versiones(P81.id)).toBe(1);
  });

  it('la Manga no lleva pasto ni lluvia', async () => {
    const { agent, campo, manga } = await preparar();
    expect(llevaPasto({ tipo: 'MANGA', campo: { tipo: 'ESTANCIA' } })).toBe(false);
    const ll = await agent.post('/api/pecuaria/lluvia').send({ campoId: campo.id, lecturas: [{ potreroId: manga.id, mm: 10 }] }).expect(400);
    expect(ll.body.errors[0]).toBe('La Manga no lleva lluvia');
    const pa = await agent.post('/api/pecuaria/pasto').send({ lecturas: [{ potreroId: manga.id, altura: 'MEDIO' }] }).expect(400);
    expect(pa.body.errors[0]).toBe('La Manga no lleva pasto');
  });

  it('una planilla con una fila "Manga" no se confirma', async () => {
    const { agent, manga } = await preparar();
    const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    const planilla = await crearPlanilla({ '13.11.2026': [ENCABEZADO, fila('EJ', 'Campo natural', 'Manga', 10, 'Novillos', 5, 300)] });
    const { body: previa } = await agent
      .post('/api/pecuaria/importaciones/planilla?archivo=cargas.xlsx&campo=EJ')
      .set('Content-Type', XLSX)
      .send(planilla)
      .expect(201);
    const { body } = await agent.post(`/api/pecuaria/importaciones/${previa.id}/confirmar`).send({}).expect(400);
    expect(body.errors[0]).toBe(
      'La planilla trae un potrero llamado "Manga" en EJ: en la app, la Manga es el área común y no se carga desde la planilla. Cambiale el nombre en la planilla',
    );
    expect(await versiones(manga.id)).toBe(0);
  });
});

describe('resumen', () => {
  it('las cabezas de la Manga suman al Total y al valor, no a la carga ni a los potreros', async () => {
    const { agent, campo, potrero, cat } = await prepararCampo();
    await potrero('8.1', { hectareas: 100, usoNombre: 'Campo natural', lotes: [['Novillos 8.1', 'Novillos', 50, 380]] });
    await prisma.categoria.updateMany({ data: { precioUsd: 2, precioPor: 'KG', pesoPromedioKg: 200 } });
    await asegurarMangas(prisma, quiet);
    const sinManga = (await agent.get(`/api/pecuaria/campos/${campo.id}/resumen`).expect(200)).body;

    await animalesEnLaManga(await mangaDel(campo.id), cat.Terneros, 20);
    const { body } = await agent.get(`/api/pecuaria/campos/${campo.id}/resumen`).expect(200);
    expect(body.totales).toMatchObject({ MANGA: 20, CN: 50, total: 70 });
    expect(body.filas.find((f) => f.categoria === 'Terneros')).toMatchObject({ MANGA: 20, total: 20 });
    expect(body.columnas.map((c) => c.clave)).toContain('MANGA');
    expect(body.columnas.find((c) => c.clave === 'MANGA')).toMatchObject({ nombre: 'Manga', soloSiHay: true, grupo: false });
    expect(body.porGrupo.map((g) => g.grupo)).not.toContain('MANGA');
    expect(body.porGrupo.find((g) => g.grupo === 'CN').cabHa).toBe(0.5);
    // 20 terneros × 200 kg × USD 2 = 8.000 más que sin la Manga.
    expect(body.valor.usd).toBe(sinManga.valor.usd + 8000);

    const { body: todas } = await agent.get('/api/pecuaria/resumen').expect(200);
    expect(todas.estancias.find((e) => e.sigla === 'EJ')).toMatchObject({ potreros: 1, cabezas: 70, hectareas: 100 });
  });
});

describe('stock', () => {
  it('agrupa los lotes de la Manga por operación, con desde', async () => {
    const { agent, campo, cat } = await prepararCampo();
    await asegurarMangas(prisma, quiet);
    const manga = await mangaDel(campo.id);
    const opA = await prisma.eventoMovimiento.create({ data: { tipo: 'MANGA', campoId: campo.id, fecha: dia('2026-11-27'), estado: 'ABIERTA', titulo: 'Vacunación', porManga: true } });
    const opB = await prisma.eventoMovimiento.create({ data: { tipo: 'MANGA', campoId: campo.id, fecha: dia('2026-11-28'), estado: 'ABIERTA', titulo: 'En la Manga', porManga: true } });
    const lote = async (nombre, categoriaId, operacionId) => prisma.lote.create({ data: { ...(await numeroDeLote()), campoId: campo.id, potreroId: manga.id, categoriaId, nombre, operacionId } });
    const a1 = await lote('Terneros A', cat.Terneros, opA.id);
    const a2 = await lote('Vacas A', cat.Vacas, opA.id);
    const b1 = await lote('Novillos B', cat.Novillos, opB.id);
    // La Manga el 27 (solo a1) y el 28 (todo).
    await prisma.versionStock.create({ data: { potreroId: manga.id, fecha: dia('2026-11-27'), origen: 'MOVIMIENTO', lineas: { create: [{ loteId: a1.id, categoriaId: cat.Terneros, cabezas: 30 }] } } });
    await prisma.versionStock.create({
      data: {
        potreroId: manga.id,
        fecha: dia('2026-11-28'),
        origen: 'MOVIMIENTO',
        lineas: {
          create: [
            { loteId: a1.id, categoriaId: cat.Terneros, cabezas: 30, pesoPromedioKg: 180 },
            { loteId: a2.id, categoriaId: cat.Vacas, cabezas: 10 },
            { loteId: b1.id, categoriaId: cat.Novillos, cabezas: 5 },
          ],
        },
      },
    });
    // a2 llegó a la Manga con un movimiento del 28.
    const tipo = await prisma.tipoMovimiento.findFirst({ where: { clave: 'LOTE_ENTERO' } });
    await prisma.movimiento.create({
      data: { campoId: campo.id, fecha: dia('2026-11-28'), loteOrigenId: a2.id, loteDestinoId: a2.id, potreroDestinoId: manga.id, cabezas: 10, modo: 'ENTERO', tipoId: tipo.id, eventoId: opA.id },
    });

    const { body } = await agent.get(`/api/pecuaria/campos/${campo.id}/manga`).expect(200);
    expect(body).toMatchObject({ campo: { id: campo.id, sigla: 'EJ' }, mangaId: manga.id, cabezas: 45 });
    expect(body.operaciones.map((o) => [o.operacion.id, o.desde, o.cabezas])).toEqual([
      [opA.id, '2026-11-27', 40],
      [opB.id, '2026-11-28', 5],
    ]);
    // Con la hora en que se abrió (el Inicio dice "desde las 09:40", 11/12).
    expect(body.operaciones[0].operacion).toEqual({ id: opA.id, titulo: 'Vacunación', estado: 'ABIERTA', creadoEn: expect.any(String) });
    expect(body.operaciones[0].lotes.map((l) => [l.lote, l.categoria, l.cabezas, l.pesoPromedioKg])).toEqual([
      ['Terneros A', 'Terneros', 30, 180],
      ['Vacas A', 'Vacas', 10, null],
    ]);
  });

  it('una Manga vacía da cabezas 0 y sin operaciones', async () => {
    const { agent, campo } = await prepararCampo();
    await asegurarMangas(prisma, quiet);
    const { body } = await agent.get(`/api/pecuaria/campos/${campo.id}/manga`).expect(200);
    expect(body).toMatchObject({ cabezas: 0, operaciones: [] });
  });

  it('GET /manga trae las Mangas de las estancias que el usuario ve, no las de los feedlots', async () => {
    const { campo } = await prepararCampo();
    const otro = await prisma.campo.create({ data: { sigla: 'OT', nombre: 'Estancia Otra', orden: 2 } });
    await prisma.campo.create({ data: { sigla: 'FE', nombre: 'Feedlot Ejemplo', tipo: 'CONFINAMIENTO' } });
    await asegurarMangas(prisma, quiet);
    await usuarioCon(BOB, { permisos: ['pecuaria:VER'], campoIds: [campo.id] });
    const bob = await loggedAgent(BOB);
    expect((await bob.get('/api/pecuaria/manga').expect(200)).body.map((m) => m.campo.sigla)).toEqual(['EJ']);
    const admin = await superAgent();
    expect((await admin.get('/api/pecuaria/manga').expect(200)).body.map((m) => m.campo.sigla)).toEqual(['EJ', 'OT']);
    expect(otro.id).toBeGreaterThan(0);
  });

  it('GET /campos/:id/manga de una estancia que no ve da 404, y de un feedlot 400', async () => {
    const { campo } = await prepararCampo();
    const otro = await prisma.campo.create({ data: { sigla: 'OT', nombre: 'Estancia Otra' } });
    const fe = await prisma.campo.create({ data: { sigla: 'FE', nombre: 'Feedlot Ejemplo', tipo: 'CONFINAMIENTO' } });
    await asegurarMangas(prisma, quiet);
    await usuarioCon(BOB, { permisos: ['pecuaria:VER'], campoIds: [campo.id] });
    const bob = await loggedAgent(BOB);
    await bob.get(`/api/pecuaria/campos/${otro.id}/manga`).expect(404);
    const admin = await superAgent();
    const { body } = await admin.get(`/api/pecuaria/campos/${fe.id}/manga`).expect(400);
    expect(body.errors[0]).toBe('Feedlot Ejemplo es un feedlot: no tiene Manga');
  });
});

describe('revisión final', () => {
  it('GET /manga no se cae si una estancia tiene un potrero común llamado Manga: la marca con conflicto', async () => {
    const { potrero } = await prepararCampo();
    await prisma.campo.create({ data: { sigla: 'OT', nombre: 'Estancia Otra', orden: 2 } });
    await potrero('Manga');
    await asegurarMangas(prisma, quiet);
    const admin = await superAgent();
    const { body } = await admin.get('/api/pecuaria/manga').expect(200);
    expect(body.map((m) => [m.campo.sigla, m.conflicto ?? false])).toEqual([
      ['EJ', true],
      ['OT', false],
    ]);
    expect(body[0]).toMatchObject({ mangaId: null, cabezas: 0, operaciones: [] });
  });

  it('un campo que pasa a feedlot con la Manga vacía no la muestra como corral', async () => {
    const { agent, campo } = await prepararCampo();
    await asegurarMangas(prisma, quiet);
    const admin = await superAgent();
    await admin.patch(`/api/pecuaria/campos/${campo.id}`).send({ tipo: 'CONFINAMIENTO' }).expect(200);
    const { body } = await agent.get(`/api/pecuaria/campos/${campo.id}/feedlot`).expect(200);
    expect(JSON.stringify(body)).not.toContain('"Manga"');
  });
});
