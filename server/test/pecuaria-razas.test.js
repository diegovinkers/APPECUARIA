// La raza de cada categoría (04/12/2026): Wagyu y General por separado en el
// Resumen, en la lista de potreros, en la ficha y en Historial.
import { describe, expect, it } from 'vitest';
import { prisma } from '../src/db.js';
import { coincideRaza, listarRazas, nombreRaza, porRaza, razaPorNombre } from '../src/pecuaria/razas.js';
import { useTestDatabase } from './helpers.js';
import { dia, hoy, numeroDeLote, prepararCampo } from './pecuaria-helpers.js';
import { sumarDias } from '../src/pecuaria/feedlot.service.js';

useTestDatabase();

const API = '/api/pecuaria';

describe('razas.js (puro)', () => {
  it('la raza sale del nombre: lo que dice "Wagyu" es Wagyu, lo demás General', async () => {
    expect(await razaPorNombre('Vacas de cría Wagyu')).toBe('WAGYU');
    expect(await razaPorNombre('TERNEROS/AS WAGYU')).toBe('WAGYU');
    expect(await razaPorNombre('Toros puros Wagyu 1-2')).toBe('WAGYU');
    expect(await razaPorNombre('Vacas de cría')).toBe('GENERAL');
    // Una palabra entera, no un pedazo.
    expect(await razaPorNombre('Wagyuno')).toBe('GENERAL');
  });

  it('las razas salen de la tabla, en orden, con su nombre', async () => {
    expect((await listarRazas()).map((r) => r.clave)).toEqual(['GENERAL', 'WAGYU']);
    expect(nombreRaza('WAGYU')).toBe('Wagyu');
  });

  it('el filtro RAZA es todo lo que no es General', () => {
    expect(coincideRaza('WAGYU', 'RAZA')).toBe(true);
    expect(coincideRaza('RAZA_PRUEBA', 'RAZA')).toBe(true);
    expect(coincideRaza('GENERAL', 'RAZA')).toBe(false);
    expect(coincideRaza('WAGYU', 'GENERAL')).toBe(false);
    expect(coincideRaza('WAGYU', null)).toBe(true);
  });

  it('porRaza suma las cabezas y el valor de cada una, siempre las dos', async () => {
    expect(
      porRaza(
        [
          { raza: 'WAGYU', cabezas: 10, valorUsd: 1000.5, valorCompleto: true },
          { raza: 'WAGYU', cabezas: 5, valorUsd: 0, valorCompleto: false },
        ],
        await listarRazas(),
      ),
    ).toEqual([
      { raza: 'GENERAL', nombre: 'General', cabezas: 0, valorUsd: 0, valorCompleto: true },
      { raza: 'WAGYU', nombre: 'Wagyu', cabezas: 15, valorUsd: 1000.5, valorCompleto: false },
    ]);
  });
});

describe('la raza de las categorías (Configuración)', () => {
  it('una categoría nueva toma la raza de su nombre; se cambia a mano y queda auditado', async () => {
    const { agent } = await prepararCampo();
    const wagyu = (await agent.post(`${API}/categorias`).send({ nombre: 'Vacas de cría Wagyu' }).expect(201)).body;
    expect(wagyu.raza).toBe('WAGYU');
    const general = (await agent.post(`${API}/categorias`).send({ nombre: 'Vacas de descarte' }).expect(201)).body;
    expect(general.raza).toBe('GENERAL');

    // Elegida al crear, manda sobre el nombre.
    const elegida = (await agent.post(`${API}/categorias`).send({ nombre: 'Terneros cruza', raza: 'WAGYU' }).expect(201)).body;
    expect(elegida.raza).toBe('WAGYU');

    const editada = (await agent.patch(`${API}/categorias/${general.id}`).send({ raza: 'WAGYU' }).expect(200)).body;
    expect(editada.raza).toBe('WAGYU');
    const audit = await prisma.auditoria.findFirst({ where: { accion: 'CATEGORIA_EDITADA' }, orderBy: { id: 'desc' } });
    expect(JSON.stringify(audit.detalle)).toContain('WAGYU');
  });

  it('nunca vacía: una raza que no existe o null da error', async () => {
    const { agent, cat } = await prepararCampo();
    const { body } = await agent.patch(`${API}/categorias/${cat.Vacas}`).send({ raza: 'ANGUS' }).expect(400);
    expect(body.errors[0]).toBe('Esa raza no existe');
    await agent.patch(`${API}/categorias/${cat.Vacas}`).send({ raza: null }).expect(400);
  });

  it('las categorías del seed arrancan en General, y la lista de razas viene con las opciones', async () => {
    const { agent } = await prepararCampo();
    const categorias = (await agent.get(`${API}/categorias`).expect(200)).body;
    expect(new Set(categorias.map((c) => c.raza))).toEqual(new Set(['GENERAL']));
    const opciones = (await agent.get(`${API}/categorias/opciones`).expect(200)).body;
    expect(opciones.razas.map((r) => [r.clave, r.nombre])).toEqual([
      ['GENERAL', 'General'],
      ['WAGYU', 'Wagyu'],
    ]);
  });
});

// Estancia EJ:
//   A  Campo natural, 100 ha: 100 Vacas (USD 1.000/cab) + 30 Vacas Wagyu (USD 3.000/cab)
//   B  Raygras (Verdeo), 40 ha: 50 Terneros
//   C  Campo natural, 50 ha: 20 Vacas Wagyu
//   D  Campo natural, 10 ha: vacío
async function preparar() {
  const base = await prepararCampo();
  const { agent } = base;
  const wagyu = (await agent.post(`${API}/categorias`).send({ nombre: 'Vacas Wagyu', orden: 1000 }).expect(201)).body;
  base.cat['Vacas Wagyu'] = wagyu.id;
  await prisma.categoria.update({ where: { id: base.cat.Vacas }, data: { precioUsd: 1000, precioPor: 'CABEZA' } });
  await prisma.categoria.update({ where: { id: wagyu.id }, data: { precioUsd: 3000, precioPor: 'CABEZA' } });
  const A = await base.potrero('A', { hectareas: 100, usoNombre: 'Campo natural', lotes: [['A vacas', 'Vacas', 100, 450]] });
  // A tiene Wagyu y General juntos, como algo cargado antes de la regla del
  // 04/12 (hoy la app no lo deja hacer): la línea va directo a la foto.
  A.lote['A wagyu'] = await prisma.lote.create({ data: { ...(await numeroDeLote()), campoId: base.campo.id, potreroId: A.potrero.id, categoriaId: wagyu.id, nombre: 'A wagyu' } });
  const vA = await prisma.versionStock.findFirst({ where: { potreroId: A.potrero.id }, orderBy: { id: 'desc' } });
  await prisma.versionStockLinea.create({ data: { versionId: vA.id, loteId: A.lote['A wagyu'].id, categoriaId: wagyu.id, cabezas: 30, pesoPromedioKg: 500 } });
  const B = await base.potrero('B', { hectareas: 40, usoNombre: 'Raygras', lotes: [['B terneros', 'Terneros', 50, 200]] });
  const C = await base.potrero('C', { hectareas: 50, usoNombre: 'Campo natural', lotes: [['C wagyu', 'Vacas Wagyu', 20, 500]] });
  const D = await base.potrero('D', { hectareas: 10, usoNombre: 'Campo natural' });
  return { ...base, A, B, C, D };
}

const resumen = async (agent, campo, raza) => (await agent.get(`${API}/campos/${campo.id}/resumen`).query(raza ? { raza } : {}).expect(200)).body;

describe('el Resumen por raza', () => {
  it('sin raza: todo, y la división Wagyu | General con cabezas y valor', async () => {
    const { agent, campo } = await preparar();
    const body = await resumen(agent, campo);
    expect(body.raza).toBeNull();
    expect(body.totales.total).toBe(200);
    expect(body.razas).toEqual([
      { raza: 'GENERAL', nombre: 'General', cabezas: 150, valorUsd: 100000, valorCompleto: false },
      { raza: 'WAGYU', nombre: 'Wagyu', cabezas: 50, valorUsd: 150000, valorCompleto: true },
    ]);
    expect(body.valor.usd).toBe(250000);
  });

  it('?raza=WAGYU: la tabla, el valor y la carga solo con Wagyu; un potrero sin Wagyu no cuenta', async () => {
    const { agent, campo } = await preparar();
    const body = await resumen(agent, campo, 'WAGYU');
    expect(body.raza).toBe('WAGYU');
    expect(body.filas.map((f) => [f.categoria, f.CN, f.total])).toEqual([['Vacas Wagyu', 50, 50]]);
    expect(body.totales).toMatchObject({ CN: 50, VERDEO: 0, total: 50 });
    expect(body.valor).toEqual({ usd: 150000, completo: true });
    const g = Object.fromEntries(body.porGrupo.map((x) => [x.grupo, x]));
    // A y C (150 ha): 50 cabezas → 0,33 cab/ha. B y D no tienen Wagyu.
    expect(g.CN).toMatchObject({ potreros: 2, hectareas: 150, cabezas: 50, cabHa: 0.33 });
    expect(g.VERDEO).toMatchObject({ potreros: 0, hectareas: 0, cabezas: 0 });
    // La división sigue trayendo las dos.
    expect(body.razas.map((r) => r.cabezas)).toEqual([150, 50]);
  });

  it('?raza=GENERAL: lo demás', async () => {
    const { agent, campo } = await preparar();
    const body = await resumen(agent, campo, 'GENERAL');
    expect(body.filas.map((f) => f.categoria)).toEqual(['Terneros', 'Vacas']);
    expect(body.totales).toMatchObject({ CN: 100, VERDEO: 50, total: 150 });
    const g = Object.fromEntries(body.porGrupo.map((x) => [x.grupo, x]));
    expect(g.CN).toMatchObject({ potreros: 1, hectareas: 100, cabezas: 100 });
    expect(g.VERDEO).toMatchObject({ potreros: 1, hectareas: 40, cabezas: 50 });
  });

  it('una raza que no existe da 400', async () => {
    const { agent, campo } = await preparar();
    const { body } = await agent.get(`${API}/campos/${campo.id}/resumen`).query({ raza: 'ANGUS' }).expect(400);
    expect(body.errors[0]).toBe('Esa raza no existe');
    // Vacía es lo mismo que sin raza.
    expect((await agent.get(`${API}/campos/${campo.id}/resumen?raza=`).expect(200)).body.totales.total).toBe(200);
  });

  it('"Todas las estancias": la fila de cada estancia cuenta solo esa raza', async () => {
    const { agent } = await preparar();
    const otra = await prisma.campo.create({ data: { sigla: 'OT', nombre: 'Otra', orden: 2 } });
    const p = await prisma.potrero.create({ data: { campoId: otra.id, nombre: 'O1', hectareas: 20, hectareasAConfirmar: false } });
    const cat = await prisma.categoria.findUnique({ where: { nombre: 'Terneros' } });
    const l = await prisma.lote.create({ data: { ...(await numeroDeLote()), campoId: otra.id, potreroId: p.id, categoriaId: cat.id, nombre: 'O terneros' } });
    await prisma.versionStock.create({ data: { potreroId: p.id, fecha: dia('2026-11-13'), origen: 'PLANILLA', lineas: { create: [{ loteId: l.id, categoriaId: cat.id, cabezas: 40 }] } } });

    const todo = (await agent.get(`${API}/resumen`).expect(200)).body;
    expect(todo.razas.map((r) => r.cabezas)).toEqual([190, 50]);
    const wagyu = (await agent.get(`${API}/resumen`).query({ raza: 'WAGYU' }).expect(200)).body;
    expect(wagyu.estancias.map((e) => [e.sigla, e.cabezas, e.potreros])).toEqual([
      ['EJ', 50, 2],
      ['OT', 0, 0],
    ]);
    expect(wagyu.totales.total).toBe(50);
  });
});

describe('la raza en Potreros, en la ficha y en Historial', () => {
  it('cada lote de la lista de potreros y de la ficha trae su raza', async () => {
    const { agent, campo, A } = await preparar();
    const lista = (await agent.get(`${API}/campos/${campo.id}/potreros`).expect(200)).body;
    const a = lista.find((p) => p.nombre === 'A');
    expect(a.stock.lotes.map((l) => [l.categoria, l.raza])).toEqual([
      ['Vacas', 'GENERAL'],
      ['Vacas Wagyu', 'WAGYU'],
    ]);
    // Las cuentas de cada raza que hay, para la fila con el filtro Raza.
    expect(a.stock.cabezas).toBe(130);
    // RAZA: todo lo de raza junto (el filtro Raza con más de una raza).
    expect(Object.keys(a.stock.porRaza).sort()).toEqual(['GENERAL', 'RAZA', 'WAGYU']);
    expect(a.stock.porRaza.WAGYU).toMatchObject({ cabezas: 30, kilos: 15000, kilosCompletos: true, cabHa: 0.3, kgPvHa: 150 });
    expect(a.stock.porRaza.GENERAL).toMatchObject({ cabezas: 100, cabHa: 1 });
    expect(Object.keys(lista.find((p) => p.nombre === 'B').stock.porRaza)).toEqual(['GENERAL']);
    const ficha = (await agent.get(`${API}/potreros/${A.potrero.id}`).expect(200)).body;
    expect(ficha.stock.lineas.map((l) => [l.categoria, l.raza])).toEqual([
      ['Vacas', 'GENERAL'],
      ['Vacas Wagyu', 'WAGYU'],
    ]);
    // La ficha también trae las cuentas de cada raza (filtro de toda la app).
    expect(ficha.stock.porRaza.WAGYU).toMatchObject({ cabezas: 30, kilos: 15000, cabHa: 0.3 });
    expect(ficha.stock.porRaza.GENERAL).toMatchObject({ cabezas: 100, cabHa: 1 });
  });

  it('Historial con ?raza= trae los movimientos de esa raza', async () => {
    const { agent, campo, B, C, D } = await preparar();
    await agent.post(`${API}/movimientos`).send({ loteOrigenId: C.lote['C wagyu'].id, cabezas: 20, destinoPotreroId: D.potrero.id, modo: 'ENTERO', fecha: '2026-11-15' }).expect(201);
    await agent.post(`${API}/movimientos`).send({ loteOrigenId: B.lote['B terneros'].id, cabezas: 50, destinoPotreroId: C.potrero.id, modo: 'ENTERO', fecha: '2026-11-16' }).expect(201);

    const wagyu = (await agent.get(`${API}/campos/${campo.id}/movimientos`).query({ raza: 'WAGYU' }).expect(200)).body;
    expect(wagyu.movimientos.map((m) => [m.categoriaOrigen, m.cabezas])).toEqual([['Vacas Wagyu', 20]]);

    const general = (await agent.get(`${API}/movimientos`).query({ raza: 'GENERAL' }).expect(200)).body;
    expect(general.movimientos.map((m) => m.categoriaOrigen)).toEqual(['Terneros']);
    const todos = (await agent.get(`${API}/campos/${campo.id}/movimientos`).expect(200)).body;
    expect(todos.movimientos).toHaveLength(2);
    await agent.get(`${API}/movimientos`).query({ raza: 'X' }).expect(400);
  });
});

describe('el Resumen de un feedlot por raza', () => {
  it('las etapas y el valor solo con esa raza; la división, siempre', async () => {
    const base = await prepararCampo();
    const { agent, cat } = base;
    const wagyu = (await agent.post(`${API}/categorias`).send({ nombre: 'Novillos Wagyu' }).expect(201)).body;
    await prisma.categoria.update({ where: { id: cat.Novillos }, data: { precioUsd: 3, precioPor: 'KG' } });
    await prisma.categoria.update({ where: { id: wagyu.id }, data: { precioUsd: 5, precioPor: 'KG' } });
    const fx = await prisma.campo.create({ data: { sigla: 'FX', nombre: 'Feedlot Ejemplo', tipo: 'CONFINAMIENTO', orden: 10 } });
    for (const [n, categoriaId, cabezas] of [
      [1, cat.Novillos, 80],
      [2, wagyu.id, 20],
    ]) {
      const c = await prisma.potrero.create({ data: { campoId: fx.id, nombre: `C${n}`, tipo: 'CORRAL', orden: n } });
      const l = await prisma.lote.create({
        data: { ...(await numeroDeLote()), campoId: fx.id, potreroId: c.id, categoriaId, nombre: `L${n}`, fechaEntrada: dia(sumarDias(hoy(), -30)), pesoEntradaKg: 300 },
      });
      await prisma.versionStock.create({ data: { potreroId: c.id, fecha: dia(sumarDias(hoy(), -5)), origen: 'PLANILLA', lineas: { create: [{ loteId: l.id, categoriaId, cabezas, pesoPromedioKg: 300 }] } } });
    }

    const todo = (await agent.get(`${API}/campos/${fx.id}/resumen`).expect(200)).body;
    expect(todo.tipo).toBe('FEEDLOT');
    expect(todo.totales.total).toBe(100);
    expect(todo.razas.map((r) => [r.raza, r.cabezas])).toEqual([
      ['GENERAL', 80],
      ['WAGYU', 20],
    ]);
    const [general, wagyuRaza] = todo.razas;

    const solo = (await agent.get(`${API}/campos/${fx.id}/resumen`).query({ raza: 'WAGYU' }).expect(200)).body;
    expect(solo.raza).toBe('WAGYU');
    expect(solo.filas.map((f) => [f.categoria, f.total])).toEqual([['Novillos Wagyu', 20]]);
    expect(solo.totales.total).toBe(20);
    expect(solo.valor.usd).toBe(wagyuRaza.valorUsd);
    expect(solo.razas).toEqual(todo.razas);
    expect(todo.valor.usd).toBeCloseTo(general.valorUsd + wagyuRaza.valorUsd, 2);

    // La tabla por corral: con una raza, solo sus corrales.
    const analisis = (await agent.get(`${API}/campos/${fx.id}/feedlot`).query({ raza: 'WAGYU' }).expect(200)).body;
    expect(analisis.raza).toBe('WAGYU');
    expect(analisis.filas.map((f) => [f.corral, f.cabezas])).toEqual([['C2', 20]]);
    expect(analisis.vacios).toEqual([]);
    const todosLosCorrales = (await agent.get(`${API}/feedlots`).query({ raza: 'GENERAL' }).expect(200)).body;
    expect(todosLosCorrales.filas.map((f) => f.corral)).toEqual(['C1']);
    expect(todosLosCorrales.feedlots.map((f) => [f.sigla, f.cabezas])).toEqual([['FX', 80]]);

    const todos = (await agent.get(`${API}/resumen`).query({ grupo: 'feedlots', raza: 'GENERAL' }).expect(200)).body;
    expect(todos.estancias.map((e) => [e.sigla, e.cabezas])).toEqual([['FX', 80]]);
    expect(todos.totales.total).toBe(80);
  });
});

// Escalable (05/12): las razas salen de los datos. Una segunda raza ficticia
// ("Raza Prueba") se agrega desde la API, sin tocar código.
describe('una segunda raza (ficticia)', () => {
  it('se agrega, las categorías la toman del nombre y el filtro RAZA junta las dos de raza', async () => {
    const { agent, campo, cat: cats, potrero } = await preparar();
    const nueva = (await agent.post(`${API}/razas`).send({ nombre: 'Raza Prueba' }).expect(201)).body;
    expect(nueva).toMatchObject({ clave: 'RAZA_PRUEBA', nombre: 'Raza Prueba' });
    expect((await prisma.auditoria.findFirst({ where: { accion: 'RAZA_CREADA' } }))?.entidadId).toBe('RAZA_PRUEBA');
    // No se repite.
    await agent.post(`${API}/razas`).send({ nombre: 'raza prueba' }).expect(400);
    expect((await agent.get(`${API}/razas`).expect(200)).body.map((r) => r.clave)).toEqual(['GENERAL', 'WAGYU', 'RAZA_PRUEBA']);

    const cat = (await agent.post(`${API}/categorias`).send({ nombre: 'Vacas Raza Prueba' }).expect(201)).body;
    expect(cat.raza).toBe('RAZA_PRUEBA');
    cats['Vacas Raza Prueba'] = cat.id;
    await potrero('E', { hectareas: 20, usoNombre: 'Campo natural', lotes: [['E prueba', 'Vacas Raza Prueba', 10, 400]] });

    const todo = await resumen(agent, campo);
    expect(todo.razas.map((r) => [r.raza, r.cabezas])).toEqual([
      ['GENERAL', 150],
      ['WAGYU', 50],
      ['RAZA_PRUEBA', 10],
    ]);
    // RAZA: todo lo que no es General (Wagyu + Raza Prueba).
    expect((await resumen(agent, campo, 'RAZA')).totales.total).toBe(60);
    expect((await resumen(agent, campo, 'RAZA_PRUEBA')).totales.total).toBe(10);
    expect((await resumen(agent, campo, 'GENERAL')).totales.total).toBe(150);
    // Una que no existe sigue dando 400.
    await agent.get(`${API}/campos/${campo.id}/resumen`).query({ raza: 'ANGUS' }).expect(400);
  });
});
