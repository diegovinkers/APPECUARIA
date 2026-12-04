// Wagyu y General nunca juntos (plan docs/superpowers/plans/2026-12-04-raza-sin-mezcla.md).
// Un potrero vacío está libre; con ganado, es de esa raza hasta que se vacía.
// Lo controla crearVersion, por donde pasa toda foto de stock; la vista previa
// ya lo dice. Única excepción: las crías al pie de su madre.
import { describe, expect, it } from 'vitest';
import { prisma } from '../src/db.js';
import { potrerosMezclados, razasMezcladas } from '../src/pecuaria/razas.js';
import { useTestDatabase } from './helpers.js';
import { prepararCampo } from './pecuaria-helpers.js';

useTestDatabase();

const API = '/api/pecuaria';

// Estancia EJ:
//   G  50 Vacas (General)
//   W  20 Vacas Wagyu
//   V  vacío
//   N  30 Novillos (General)
async function preparar() {
  const base = await prepararCampo();
  const { agent } = base;
  base.cat['Vacas Wagyu'] = (await agent.post(`${API}/categorias`).send({ nombre: 'Vacas Wagyu' }).expect(201)).body.id;
  base.cat['Terneros Wagyu'] = (await agent.post(`${API}/categorias`).send({ nombre: 'Terneros Wagyu' }).expect(201)).body.id;
  const G = await base.potrero('G', { hectareas: 50, lotes: [['G vacas', 'Vacas', 50, 450]] });
  const W = await base.potrero('W', { hectareas: 50, lotes: [['W wagyu', 'Vacas Wagyu', 20, 500]] });
  const V = await base.potrero('V', { hectareas: 50 });
  const N = await base.potrero('N', { hectareas: 50, lotes: [['N novillos', 'Novillos', 30, 400]] });
  const tipos = Object.fromEntries((await agent.get(`${API}/tipos-movimiento`).expect(200)).body.map((t) => [t.clave, t]));
  return { ...base, tipos, G, W, V, N };
}

const mover = (agent, body, esperado = 201) => agent.post(`${API}/movimientos`).send({ fecha: '2026-11-20', ...body }).expect(esperado);
const previa = (agent, body, esperado = 200) => agent.post(`${API}/movimientos/vista-previa`).send({ fecha: '2026-11-20', ...body }).expect(esperado);
const cabezasEn = async (potreroId) => {
  const v = await prisma.versionStock.findFirst({ where: { potreroId }, orderBy: [{ fecha: 'desc' }, { id: 'desc' }], include: { lineas: true } });
  return (v?.lineas ?? []).reduce((s, l) => s + l.cabezas, 0);
};

describe('mover: nunca se juntan', () => {
  it('Wagyu a un potrero con General: no, ni en la vista previa ni al registrar', async () => {
    const { agent, G, W } = await preparar();
    const pedido = { loteOrigenId: W.lote['W wagyu'].id, cabezas: 20, destinoPotreroId: G.potrero.id, modo: 'ENTERO' };
    const p = (await previa(agent, pedido, 400)).body;
    expect(p).toMatchObject({ errors: ['En G hay General: no se pueden juntar con Wagyu'], code: 'RAZAS_JUNTAS' });
    await mover(agent, pedido, 400);
    expect(await cabezasEn(G.potrero.id)).toBe(50);
    expect(await cabezasEn(W.potrero.id)).toBe(20);
  });

  it('General a un potrero con Wagyu: tampoco (una parte, como lote nuevo)', async () => {
    const { agent, cat, G, W } = await preparar();
    const { body } = await mover(agent, { loteOrigenId: G.lote['G vacas'].id, cabezas: 10, destinoPotreroId: W.potrero.id, modo: 'NUEVO', nuevoLote: { categoriaId: cat.Vacas } }, 400);
    expect(body.errors[0]).toBe('En W hay Wagyu: no se pueden juntar con General');
  });

  it('a un potrero vacío, cualquiera; y desde ahí queda de esa raza', async () => {
    const { agent, G, W, V } = await preparar();
    await mover(agent, { loteOrigenId: W.lote['W wagyu'].id, cabezas: 20, destinoPotreroId: V.potrero.id, modo: 'ENTERO' });
    expect(await cabezasEn(V.potrero.id)).toBe(20);
    // V ya es Wagyu: General no entra. W quedó vacío: ahora entra General.
    await mover(agent, { loteOrigenId: G.lote['G vacas'].id, cabezas: 50, destinoPotreroId: V.potrero.id, modo: 'ENTERO' }, 400);
    await mover(agent, { loteOrigenId: G.lote['G vacas'].id, cabezas: 50, destinoPotreroId: W.potrero.id, modo: 'ENTERO' });
  });

  it('General con General y Wagyu con Wagyu, como siempre', async () => {
    const { agent, G, N } = await preparar();
    await mover(agent, { loteOrigenId: N.lote['N novillos'].id, cabezas: 30, destinoPotreroId: G.potrero.id, modo: 'ENTERO' });
    expect(await cabezasEn(G.potrero.id)).toBe(80);
  });

  it('un animal no cambia de raza: ni al cambiar la categoría ni al llegar', async () => {
    const { agent, cat, G, W, V } = await preparar();
    const c = (await mover(agent, { loteOrigenId: G.lote['G vacas'].id, cabezas: 50, destinoPotreroId: G.potrero.id, modo: 'CATEGORIA', categoriaId: cat['Vacas Wagyu'] }, 400)).body;
    expect(c).toMatchObject({ errors: ['Vacas es General: no puede pasar a Vacas Wagyu (Wagyu)'], code: 'RAZA_DISTINTA' });
    // Al llegar a un vacío con otra categoría.
    await mover(agent, { loteOrigenId: W.lote['W wagyu'].id, cabezas: 20, destinoPotreroId: V.potrero.id, modo: 'ENTERO', categoriaId: cat.Vacas }, 400);
  });

  it('movimiento múltiple: paso por paso, aunque al final quedaría bien', async () => {
    const { agent, G, W, V } = await preparar();
    // Paso 1 juntaría Wagyu con General en G; el paso 2 sacaría a las General.
    const { body } = await agent
      .post(`${API}/movimientos/multiple`)
      .send({
        campoId: G.potrero.campoId,
        fecha: '2026-11-20',
        pasos: [
          { loteOrigenId: W.lote['W wagyu'].id, cabezas: 20, destinoPotreroId: G.potrero.id, modo: 'ENTERO' },
          { loteOrigenId: G.lote['G vacas'].id, cabezas: 50, destinoPotreroId: V.potrero.id, modo: 'ENTERO' },
        ],
      })
      .expect(400);
    expect(body.errors[0]).toMatch(/^Paso 1: En G hay General: no se pueden juntar con Wagyu/);
    expect(await cabezasEn(G.potrero.id)).toBe(50);
  });

  it('la Manga: misma regla (una operación de Wagyu y otra de General no están a la vez)', async () => {
    const { agent, G, W } = await preparar();
    await mover(agent, { loteOrigenId: W.lote['W wagyu'].id, cabezas: 20, porManga: true });
    const { body } = await mover(agent, { loteOrigenId: G.lote['G vacas'].id, cabezas: 50, porManga: true }, 400);
    expect(body.errors[0]).toBe('En Manga hay Wagyu: no se pueden juntar con General');
  });
});

describe('entradas', () => {
  it('una compra de Wagyu a un potrero con General: no, ya en la vista previa', async () => {
    const { agent, cat, tipos, G } = await preparar();
    const pedido = { tipoId: tipos.COMPRA.id, guia: 'E-1', potreroId: G.potrero.id, fecha: '2026-11-20', lineas: [{ cabezas: 10, nuevoLote: { categoriaId: cat['Vacas Wagyu'] } }] };
    const p = (await agent.post(`${API}/entradas-salidas/vista-previa`).send(pedido).expect(400)).body;
    expect(p).toMatchObject({ errors: ['En G hay General: no se pueden juntar con Wagyu'], code: 'RAZAS_JUNTAS' });
    await agent.post(`${API}/entradas-salidas`).send(pedido).expect(400);
    expect(await cabezasEn(G.potrero.id)).toBe(50);
  });

  it('crías al pie: terneros Wagyu nacidos de vacas General quedan con sus madres; solos con otros General, no', async () => {
    const { agent, cat, tipos, G, N } = await preparar();
    const nace = { tipoId: tipos.NACIMIENTO.id, potreroId: G.potrero.id, fecha: '2026-11-20', loteMadresId: G.lote['G vacas'].id, lineas: [{ cabezas: 8, nuevoLote: { categoriaId: cat['Terneros Wagyu'] } }] };
    await agent.post(`${API}/entradas-salidas`).send(nace).expect(201);
    expect(await cabezasEn(G.potrero.id)).toBe(58);
    expect(await potrerosMezclados(prisma)).toEqual([]);
    // Los terneros solos con los novillos: eso sí es juntar.
    const terneros = await prisma.lote.findFirst({ where: { categoriaId: cat['Terneros Wagyu'], activo: true } });
    const { body } = await mover(agent, { loteOrigenId: terneros.id, cabezas: 8, destinoPotreroId: N.potrero.id, modo: 'ENTERO' }, 400);
    expect(body.errors[0]).toBe('En N hay General: no se pueden juntar con Wagyu');
    // Y las madres no se van dejando a los terneros con otros General.
    await mover(agent, { loteOrigenId: N.lote['N novillos'].id, cabezas: 30, destinoPotreroId: G.potrero.id, modo: 'ENTERO' });
    const { body: b2 } = await mover(agent, { loteOrigenId: G.lote['G vacas'].id, cabezas: 50, destinoPotreroId: N.potrero.id, modo: 'ENTERO' }, 400);
    expect(b2.code).toBe('RAZAS_JUNTAS');
  });
});

describe('eventos con el filtro de raza', () => {
  it('a todo un potrero: con raza, solo los lotes de esa raza (lo que no se ve no se toca)', async () => {
    const { agent, cat, tipos, G } = await preparar();
    // G: 50 Vacas (General) con 8 Terneros Wagyu al pie.
    await agent
      .post(`${API}/entradas-salidas`)
      .send({ tipoId: tipos.NACIMIENTO.id, potreroId: G.potrero.id, fecha: '2026-11-20', loteMadresId: G.lote['G vacas'].id, lineas: [{ cabezas: 8, nuevoLote: { categoriaId: cat['Terneros Wagyu'] } }] })
      .expect(201);
    const anotar = (body) => agent.post(`${API}/eventos-registro`).send({ tipoId: tipos.IDENTIFICACION.id, nivel: 'POTRERO', potreroIds: [G.potrero.id], fecha: '2026-11-21', ...body }).expect(201);
    const wagyu = (await anotar({ raza: 'WAGYU' })).body;
    expect(wagyu.eventos.map((e) => e.cabezas)).toEqual([8]);
    const todos = (await anotar({})).body;
    expect(todos.eventos.map((e) => e.cabezas).sort((a, b) => a - b)).toEqual([8, 50]);
  });
});

describe('Configuración: cambiar la raza de una categoría', () => {
  it('no, si un potrero quedaría mezclado; sí, si no', async () => {
    const { agent, cat, G, N } = await preparar();
    // Novillos a G: Vacas y Novillos juntos. Pasar Novillos a Wagyu los mezclaría.
    await mover(agent, { loteOrigenId: N.lote['N novillos'].id, cabezas: 30, destinoPotreroId: G.potrero.id, modo: 'ENTERO' });
    const { body } = await agent.patch(`${API}/categorias/${cat.Novillos}`).send({ raza: 'WAGYU' }).expect(400);
    expect(body.errors[0]).toBe('Cambiar la raza de Novillos juntaría Wagyu y General en G: primero separalos');
    // Terneros no tiene animales: se puede.
    await agent.patch(`${API}/categorias/${cat.Terneros}`).send({ raza: 'WAGYU' }).expect(200);
  });
});

describe('razasMezcladas y la revisión de una base', () => {
  it('lo cargado antes de la regla aparece en potrerosMezclados', async () => {
    const { campo, cat, G } = await preparar();
    const l = await prisma.lote.create({ data: { campoId: campo.id, potreroId: G.potrero.id, categoriaId: cat['Vacas Wagyu'], nombre: 'viejo', zafraId: G.lote['G vacas'].zafraId, numero: 999 } });
    const v = await prisma.versionStock.findFirst({ where: { potreroId: G.potrero.id }, orderBy: { id: 'desc' } });
    await prisma.versionStockLinea.create({ data: { versionId: v.id, loteId: l.id, categoriaId: cat['Vacas Wagyu'], cabezas: 3 } });
    expect(await potrerosMezclados(prisma)).toEqual(['EJ G']);
    expect(await razasMezcladas(prisma, [{ loteId: l.id, categoriaId: cat['Vacas Wagyu'], cabezas: 3 }])).toBeNull();
  });
});
