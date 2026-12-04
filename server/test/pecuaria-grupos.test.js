// Lotes con número fijo, repartidos en grupos (plan 2026-12-02-lotes-grupos).
// Un grupo es lote + lugar + estado en el proceso + categoría. Mover, la Manga
// o cambiar la categoría nunca crean un lote: crean o juntan grupos del mismo
// lote, que muestran su número.
import { describe, expect, it } from 'vitest';
import { prisma } from '../src/db.js';
import { asegurarMangas } from '../src/pecuaria/manga.js';
import { useTestDatabase } from './helpers.js';
import { prepararCampo, sinErroresDeStock, ultimoLote } from './pecuaria-helpers.js';

useTestDatabase();

const API = '/api/pecuaria';

// Potrero 1 con el lote A (500 terneros, 180 kg); potreros 2 y 3 vacíos.
async function preparar() {
  const base = await prepararCampo();
  const { potrero: P1, lote: l1 } = await base.potrero('1', { hectareas: 50, lotes: [['A', 'Terneros', 500, 180]] });
  const { potrero: P2 } = await base.potrero('2', { hectareas: 40 });
  const { potrero: P3 } = await base.potrero('3', { hectareas: 30 });
  return { ...base, P1, P2, P3, A: l1.A };
}

// Con la fecha de hoy: una reversión queda con la de hoy y lo que sigue no puede ir antes.
const mover = (agent, body) => agent.post(`${API}/movimientos`).send(body);
const lineas = async (agent, potrero) => (await agent.get(`${API}/potreros/${potrero.id}`).expect(200)).body.stock?.lineas ?? [];
const numerosGastados = async () => (await prisma.zafra.findMany({ select: { ultimoNumero: true } })).reduce((s, z) => s + z.ultimoNumero, 0);

describe('una parte es un grupo del mismo lote', () => {
  it('lleva el número del lote y no gasta un número nuevo', async () => {
    const { agent, A, P2 } = await preparar();
    const antes = await numerosGastados();
    const { body } = await mover(agent, { modo: 'NUEVO', mismoLote: true, loteOrigenId: A.id, cabezas: 100, destinoPotreroId: P2.id }).expect(201);
    const g = await ultimoLote({ potreroId: P2.id });
    expect(g).toMatchObject({ raizId: A.id, nombre: A.nombre, zafraId: A.zafraId, numero: A.numero, activo: true });
    expect(body.movimiento).toMatchObject({ loteOrigen: A.nombre, loteDestino: A.nombre, cabezas: 100 });
    expect(await numerosGastados()).toBe(antes);
    expect((await lineas(agent, P2)).map((l) => [l.lote, l.cabezas])).toEqual([[A.nombre, 100]]);
    await sinErroresDeStock();
  });

  it('el apodo es del lote: cambiarlo desde un grupo lo cambia en todos', async () => {
    const { agent, A, P2, P3 } = await preparar();
    await mover(agent, { modo: 'NUEVO', mismoLote: true, loteOrigenId: A.id, cabezas: 100, destinoPotreroId: P2.id }).expect(201);
    await mover(agent, { modo: 'NUEVO', mismoLote: true, loteOrigenId: A.id, cabezas: 50, destinoPotreroId: P3.id }).expect(201);
    const enP3 = await ultimoLote({ potreroId: P3.id });
    await agent.patch(`${API}/lotes/${enP3.id}`).send({ nombre: 'Cabaña' }).expect(200);
    const todos = await prisma.lote.findMany({ where: { OR: [{ id: A.id }, { raizId: A.id }] }, select: { nombre: true } });
    expect(todos.map((l) => l.nombre)).toEqual(['Cabaña', 'Cabaña', 'Cabaña']);
    // Vacío: vuelve al número, en todos.
    await agent.patch(`${API}/lotes/${A.id}`).send({ nombre: '' }).expect(200);
    const auto = await prisma.lote.findMany({ where: { OR: [{ id: A.id }, { raizId: A.id }] }, select: { nombre: true } });
    expect(new Set(auto.map((l) => l.nombre)).size).toBe(1);
    expect(auto[0].nombre).toMatch(/^\d{2}-\d{2,}$/);
  });

  it('un apodo de otro lote sigue sin poder repetirse', async () => {
    const { agent, A, base } = await preparar().then((b) => ({ ...b, base: b }));
    const { lote } = await base.potrero('4', { hectareas: 10, lotes: [['B', 'Terneras', 20, 150]] });
    const r = await agent.patch(`${API}/lotes/${lote.B.id}`).send({ nombre: A.nombre }).expect(409);
    expect(r.body.errors[0]).toMatch(/Ya existe un lote/);
  });
});

// --- T2: mover y la Manga (los casos del encargo) ---

// Cabezas por potrero y por categoría, de las fotos de hoy.
async function totales() {
  const filas = await prisma.$queryRaw`
    WITH u AS (SELECT DISTINCT ON (potrero_id) id, potrero_id FROM version_stock ORDER BY potrero_id, fecha DESC, id DESC)
    SELECT u.potrero_id AS potrero, l.categoria_id AS categoria, SUM(l.cabezas)::int AS cabezas
    FROM version_stock_linea l JOIN u ON u.id = l.version_id GROUP BY 1, 2`;
  const sumar = (clave) => filas.reduce((m, f) => ({ ...m, [f[clave]]: (m[f[clave]] ?? 0) + f.cabezas }), {});
  return { total: filas.reduce((s, f) => s + f.cabezas, 0), porCategoria: sumar('categoria') };
}
const revertir = (agent, movimientoId) => agent.post(`${API}/movimientos/${movimientoId}/revertir`).send({ motivo: 'Prueba' });
const enPotrero = async (agent, potrero) => (await lineas(agent, potrero)).map((l) => [l.lote, l.categoria, l.cabezas]);

describe('mover nunca crea lotes', () => {
  it('llevar 100 de 500 a la Manga y volver: un solo grupo otra vez, sin números nuevos', async () => {
    const { agent, A, P1 } = await preparar();
    await asegurarMangas(prisma, () => {});
    const antes = await totales();
    const gastados = await numerosGastados();
    const { body } = await mover(agent, { loteOrigenId: A.id, cabezas: 100, porManga: true }).expect(201);
    const enManga = await ultimoLote({ raizId: A.id });
    expect(enManga).toMatchObject({ nombre: A.nombre, numero: A.numero, operacionId: body.operacion.id });
    expect(await totales()).toEqual(antes);
    await agent.post(`${API}/operaciones/${body.operacion.id}/salidas-rapidas`).send({ loteId: enManga.id, cabezas: 100, como: 'VOLVER' }).expect(201);
    expect(await enPotrero(agent, P1)).toEqual([[A.nombre, 'Terneros', 500]]);
    expect(await totales()).toEqual(antes);
    expect(await numerosGastados()).toBe(gastados);
    await sinErroresDeStock();
  });

  it('llevar 100 a otro potrero, y juntar: con la misma categoría se suman; con otra, quedan dos grupos', async () => {
    const { agent, cat, A, P1, P2 } = await preparar();
    const antes = await totales();
    // Cada paso se hace, se revierte (vuelve exacto) y se vuelve a hacer.
    const paso = async (cuerpo, esperado) => {
      const previo = [await enPotrero(agent, P1), await enPotrero(agent, P2)];
      const { body } = await mover(agent, cuerpo).expect(201);
      const ahora = [await enPotrero(agent, P1), (await enPotrero(agent, P2)).sort()];
      expect(ahora[1]).toEqual(esperado.sort());
      expect((await totales()).total).toBe(antes.total);
      await revertir(agent, body.movimiento.id).expect(201);
      expect([await enPotrero(agent, P1), await enPotrero(agent, P2)]).toEqual(previo);
      const otra = await mover(agent, cuerpo).expect(201);
      expect([await enPotrero(agent, P1), (await enPotrero(agent, P2)).sort()]).toEqual(ahora);
      return otra.body;
    };
    const uno = await paso({ modo: 'NUEVO', mismoLote: true, loteOrigenId: A.id, cabezas: 100, destinoPotreroId: P2.id }, [[A.nombre, 'Terneros', 100]]);
    expect(uno.movimiento.loteDestino).toBe(A.nombre);
    const dos = await paso({ modo: 'NUEVO', mismoLote: true, loteOrigenId: A.id, cabezas: 50, destinoPotreroId: P2.id }, [[A.nombre, 'Terneros', 150]]);
    expect(dos.movimiento.modo).toBe('SUMAR');
    // El grupo de P2 pasa a Novillos; lo que llega después como Terneros queda aparte.
    const g2 = await ultimoLote({ potreroId: P2.id, activo: true });
    await paso({ modo: 'CATEGORIA', loteOrigenId: g2.id, cabezas: 150, destinoPotreroId: P2.id, categoriaId: cat.Novillos }, [[A.nombre, 'Novillos', 150]]);
    await paso({ modo: 'NUEVO', mismoLote: true, loteOrigenId: A.id, cabezas: 20, destinoPotreroId: P2.id }, [
      [A.nombre, 'Novillos', 150],
      [A.nombre, 'Terneros', 20],
    ]);
    expect(await enPotrero(agent, P1)).toEqual([[A.nombre, 'Terneros', 330]]);
    expect((await totales()).total).toBe(antes.total);
    await sinErroresDeStock();
  });

  it('cambio de categoría de todo el grupo y de una parte: el mismo lote, sin números nuevos', async () => {
    const { agent, cat, A, P1 } = await preparar();
    const gastados = await numerosGastados();
    const antes = await totales();
    const parte = { modo: 'NUEVO', mismoLote: true, categoriaId: cat.Novillos, loteOrigenId: A.id, cabezas: 100, destinoPotreroId: P1.id };
    const uno = await mover(agent, parte).expect(201);
    expect((await enPotrero(agent, P1)).sort()).toEqual([[A.nombre, 'Novillos', 100], [A.nombre, 'Terneros', 400]].sort());
    expect(await ultimoLote({ potreroId: P1.id })).toMatchObject({ raizId: A.id, categoriaId: cat.Novillos });
    expect((await totales()).total).toBe(antes.total);
    await revertir(agent, uno.body.movimiento.id).expect(201);
    expect(await enPotrero(agent, P1)).toEqual([[A.nombre, 'Terneros', 500]]);
    await mover(agent, parte).expect(201);
    // El resto también pasa a Novillos: se junta con la parte (mismo lote, lugar, estado y categoría).
    const todo = await mover(agent, { modo: 'CATEGORIA', loteOrigenId: A.id, cabezas: 400, destinoPotreroId: P1.id, categoriaId: cat.Novillos }).expect(201);
    expect(await enPotrero(agent, P1)).toEqual([[A.nombre, 'Novillos', 500]]);
    expect(await numerosGastados()).toBe(gastados);
    await revertir(agent, todo.body.movimiento.id).expect(201);
    expect((await enPotrero(agent, P1)).sort()).toEqual([[A.nombre, 'Novillos', 100], [A.nombre, 'Terneros', 400]].sort());
    await sinErroresDeStock();
  });

  it('dos lotes distintos nunca se juntan, ni con "lote nuevo" se crea un lote', async () => {
    const { agent, cat, A, P2, base } = await preparar().then((b) => ({ ...b, base: b }));
    const { lote } = await base.potrero('4', { hectareas: 10, lotes: [['B', 'Terneros', 20, 150]] });
    const r = await mover(agent, { modo: 'SUMAR', loteOrigenId: A.id, cabezas: 10, destinoPotreroId: lote.B.potreroId, loteDestinoId: lote.B.id }).expect(400);
    expect(r.body.errors[0]).toMatch(/lotes distintos/);
    // "Lote nuevo" con otra categoría: es un grupo del mismo lote.
    await mover(agent, { modo: 'NUEVO', loteOrigenId: A.id, cabezas: 10, destinoPotreroId: P2.id, nuevoLote: { categoriaId: cat.Novillos } }).expect(201);
    expect(await enPotrero(agent, P2)).toEqual([[A.nombre, 'Novillos', 10]]);
  });

  it('sacar un lote de un potrero donde hay otro de la misma categoría: solo por la Manga', async () => {
    const { agent, cat, P2, base } = await preparar().then((b) => ({ ...b, base: b }));
    const { potrero: P5, lote } = await base.potrero('5', { hectareas: 60, lotes: [['C', 'Terneros', 500, 180], ['D', 'Terneros', 30, 150]] });
    const r = await mover(agent, { modo: 'NUEVO', mismoLote: true, loteOrigenId: lote.C.id, cabezas: 100, destinoPotreroId: P2.id }).expect(400);
    expect(r.body.errors[0]).toMatch(/Manga/);
    await mover(agent, { modo: 'ENTERO', loteOrigenId: lote.C.id, cabezas: 500, destinoPotreroId: P2.id }).expect(400);
    // A la Manga sí (ahí se separan).
    await asegurarMangas(prisma, () => {});
    await mover(agent, { loteOrigenId: lote.C.id, cabezas: 10, porManga: true }).expect(201);
    // Con otra categoría, no hace falta (se separan a ojo).
    await mover(agent, { modo: 'CATEGORIA', loteOrigenId: lote.D.id, cabezas: 30, destinoPotreroId: P5.id, categoriaId: cat.Vacas }).expect(201);
    await mover(agent, { modo: 'NUEVO', mismoLote: true, loteOrigenId: lote.C.id, cabezas: 100, destinoPotreroId: P2.id }).expect(201);
  });

  it('en un movimiento múltiple, llevar los dos lotes juntos sí; separarlos, no', async () => {
    const { agent, P2, P3, base } = await preparar().then((b) => ({ ...b, base: b }));
    const { lote } = await base.potrero('5', { hectareas: 60, lotes: [['C', 'Terneros', 500, 180], ['D', 'Terneros', 30, 150]] });
    const multiple = (pasos) => agent.post(`${API}/movimientos/multiple`).send({ pasos });
    const uno = await multiple([
      { loteOrigenId: lote.C.id, cabezas: 500, destinoPotreroId: P2.id, modo: 'ENTERO' },
      { loteOrigenId: lote.D.id, cabezas: 10, destinoPotreroId: P3.id, modo: 'NUEVO', mismoLote: true },
    ]).expect(400);
    expect(uno.body.errors[0]).toMatch(/estaban juntos.*Manga/);
    await multiple([
      { loteOrigenId: lote.C.id, cabezas: 500, destinoPotreroId: P2.id, modo: 'ENTERO' },
      { loteOrigenId: lote.D.id, cabezas: 30, destinoPotreroId: P2.id, modo: 'ENTERO' },
    ]).expect(201);
    expect((await enPotrero(agent, P2)).map((l) => l[2]).sort((a, b) => a - b)).toEqual([30, 500]);
    await sinErroresDeStock();
  });
});

// --- T3: entradas, parición y destete ---

const tipo = async (clave) => (await prisma.tipoMovimiento.findUnique({ where: { clave } })).id;
const entrada = (agent, body) => agent.post(`${API}/entradas-salidas`).send(body);

describe('un lote nace con una entrada o un nacimiento', () => {
  it('una compra siempre forma un lote nuevo; no se suma a uno que ya está', async () => {
    const { agent, cat, A, P1, P2 } = await preparar();
    const compra = await tipo('COMPRA');
    const r = await entrada(agent, { tipoId: compra, guia: 'G-1', potreroId: P1.id, lineas: [{ cabezas: 10, loteId: A.id }] }).expect(400);
    expect(r.body.errors[0]).toMatch(/lote nuevo/);
    const antes = await numerosGastados();
    await entrada(agent, { tipoId: compra, guia: 'G-2', potreroId: P2.id, lineas: [{ cabezas: 10, nuevoLote: { categoriaId: cat.Terneros } }] }).expect(201);
    expect(await numerosGastados()).toBe(antes + 1);
    expect(await ultimoLote({ potreroId: P2.id })).toMatchObject({ raizId: null });
  });

  it('nacimientos: un lote de terneros por potrero de parición, con sus madres (exacto o mixto)', async () => {
    const { agent, cat, base } = await preparar().then((b) => ({ ...b, base: b }));
    const nac = await tipo('NACIMIENTO');
    const { potrero: P6, lote } = await base.potrero('6', { hectareas: 80, lotes: [['V', 'Vacas', 100, 420]] });
    const antes = await numerosGastados();
    const nacen = (n) => entrada(agent, { tipoId: nac, potreroId: P6.id, lineas: [{ cabezas: n, nuevoLote: { categoriaId: cat.Terneros } }] }).expect(201);
    await nacen(10);
    const T = await ultimoLote({ potreroId: P6.id });
    expect(T).toMatchObject({ raizId: null, potreroNacimientoId: P6.id });
    // Otro nacimiento en el mismo potrero: al mismo lote (y al mismo grupo), sin otro número.
    await nacen(5);
    expect(await numerosGastados()).toBe(antes + 1);
    expect((await enPotrero(agent, P6)).sort()).toEqual([[T.nombre, 'Terneros', 15], ['V', 'Vacas', 100]].sort());
    expect(await prisma.loteMadres.findMany({ where: { loteId: T.id }, select: { loteMadresId: true } })).toEqual([{ loteMadresId: lote.V.id }]);
    // Con dos lotes de vacas en el potrero: origen mixto (los dos).
    const { potrero: P7, lote: l7 } = await base.potrero('7', { hectareas: 80, lotes: [['W', 'Vacas', 50, 420], ['X', 'Vacas', 40, 420]] });
    await entrada(agent, { tipoId: nac, potreroId: P7.id, lineas: [{ cabezas: 8, nuevoLote: { categoriaId: cat.Terneros } }] }).expect(201);
    const T7 = await ultimoLote({ potreroId: P7.id });
    const madres = await prisma.loteMadres.findMany({ where: { loteId: T7.id }, select: { loteMadresId: true }, orderBy: { loteMadresId: 'asc' } });
    expect(madres.map((m) => m.loteMadresId)).toEqual([l7.W.id, l7.X.id].sort((a, b) => a - b));
    await sinErroresDeStock();
  });
});

describe('destete desde las paridas de un proceso', () => {
  it('los terneros ya tienen su lote: se separan por categoría sin lotes nuevos; las vacas siguen con su número', async () => {
    const base = await prepararCampo();
    const { agent, cat } = base;
    base.cat['Vaquillonas preñadas'] = (await prisma.categoria.create({ data: { nombre: 'Vaquillonas preñadas', sexo: 'HEMBRA' } })).id;
    const p12 = await base.potrero('P12', { hectareas: 40, fecha: '2026-09-01', lotes: [['Lote Q', 'Vaquillonas preñadas', 20, 380]] });
    const { potrero: P9 } = await base.potrero('P9', { hectareas: 50, fecha: '2026-09-01' });
    const Q = p12.lote['Lote Q'];
    const { proceso } = (
      await agent
        .post(`${API}/procesos`)
        .send({ modalidad: 'TOROS', enCurso: { etapa: 'PARIENDO', inicio: '2025-12-15', fin: '2026-03-15', servidas: 22, prenadas: 20, vacias: 2, lotes: [{ loteId: Q.id, rol: 'PRENADAS' }] } })
        .expect(201)
    ).body;
    const antes = await numerosGastados();
    await agent.post(`${API}/procesos/${proceso.id}/etapas/PARICION`).send({ fecha: '2026-10-12', lineas: [{ loteId: Q.id, madres: 20, machos: 10, hembras: 10 }] }).expect(201);
    // Los terneros y las terneras son grupos de un solo lote (el del potrero de parición).
    const crias = await prisma.lote.findMany({ where: { potreroId: p12.potrero.id, activo: true, NOT: { id: Q.id } } });
    expect(new Set(crias.map((c) => c.raizId ?? c.id)).size).toBe(1);
    expect(await numerosGastados()).toBe(antes + 1);
    const T = crias.find((c) => c.raizId == null);
    expect(await prisma.loteMadres.findMany({ where: { loteId: T.id }, select: { loteMadresId: true } })).toEqual([{ loteMadresId: Q.id }]);
    // La ficha del lote (fase 2): cada grupo con su estado en el proceso; las madres, exactas.
    const ficha = (await agent.get(`${API}/lotes/${T.id}`).expect(200)).body;
    expect(ficha.familia.partes.map((p) => p.estados.map((e) => [e.nombre, e.proceso.id]))).toEqual([
      [['Ternero al pie', proceso.id]],
      [['Ternero al pie', proceso.id]],
    ]);
    expect(ficha.madres).toEqual({ mixto: false, lotes: [{ id: Q.id, nombre: 'Lote Q' }] });
    // La ficha del potrero: cada grupo con su estado (las madres y sus terneros).
    const enP12 = (await agent.get(`${API}/potreros/${p12.potrero.id}`).expect(200)).body.stock.lineas;
    expect(enP12.map((l) => [l.lote, l.estados.map((e) => e.nombre)]).sort()).toEqual(
      [['Lote Q', ['Parida con ternero al pie']], [T.nombre, ['Ternero al pie']], [T.nombre, ['Ternero al pie']]].sort(),
    );
    // Destete: los dos grupos a P9, con su categoría; ningún número nuevo.
    for (const c of crias) {
      const categoriaId = c.categoriaId === cat['Terneros chicos'] ? cat.Terneros : cat.Terneras;
      await agent.post(`${API}/procesos/${proceso.id}/etapas/DESTETE`).send({ fecha: '2026-11-15', lineas: [{ loteId: c.id, destinoPotreroId: P9.id, categoriaId, pesoPromedioKg: 180 }] }).expect(201);
    }
    expect(await numerosGastados()).toBe(antes + 1);
    expect((await enPotrero(agent, P9)).sort()).toEqual([[T.nombre, 'Terneras', 10], [T.nombre, 'Terneros', 10]]);
    expect((await prisma.lote.findUnique({ where: { id: Q.id } })).nombre).toBe('Lote Q');
    await sinErroresDeStock();
  });
});

// --- Fase 2: lo que muestra la ficha del lote ---

describe('la ficha del lote muestra sus grupos', () => {
  it('cada grupo con su lugar, categoría, cabezas y días; la ficha de un grupo es la del lote', async () => {
    const { agent, A, P2 } = await preparar();
    await mover(agent, { modo: 'NUEVO', mismoLote: true, loteOrigenId: A.id, cabezas: 100, destinoPotreroId: P2.id }).expect(201);
    const g = await ultimoLote({ potreroId: P2.id });
    const ficha = (await agent.get(`${API}/lotes/${A.id}`).expect(200)).body;
    expect(ficha.familia).toMatchObject({ raiz: { id: A.id, nombre: A.nombre }, cabezas: 500 });
    expect(ficha.familia.partes.map((p) => [p.id, p.potrero.nombre, p.potrero.tipo, p.categoria, p.cabezas, p.estados, typeof p.dias])).toEqual([
      [A.id, '1', 'POTRERO', 'Terneros', 400, [], 'number'],
      [g.id, '2', 'POTRERO', 'Terneros', 100, [], 'number'],
    ]);
    // Un lote que no es de terneros no tiene madres.
    expect(ficha.madres).toBeNull();
    // Desde el grupo se ve lo mismo.
    expect((await agent.get(`${API}/lotes/${g.id}`).expect(200)).body.familia.raiz.id).toBe(A.id);
  });

  it('un lote de terneros nacido donde había dos lotes de vacas: origen mixto', async () => {
    const { agent, cat, base } = await preparar().then((b) => ({ ...b, base: b }));
    const nac = await tipo('NACIMIENTO');
    const { potrero: P7, lote } = await base.potrero('7', { hectareas: 80, lotes: [['W', 'Vacas', 50, 420], ['X', 'Vacas', 40, 420]] });
    await entrada(agent, { tipoId: nac, potreroId: P7.id, lineas: [{ cabezas: 8, nuevoLote: { categoriaId: cat.Terneros } }] }).expect(201);
    const T = await ultimoLote({ potreroId: P7.id });
    const ficha = (await agent.get(`${API}/lotes/${T.id}`).expect(200)).body;
    expect(ficha.madres).toEqual({ mixto: true, lotes: [{ id: lote.W.id, nombre: 'W' }, { id: lote.X.id, nombre: 'X' }] });
  });
});
