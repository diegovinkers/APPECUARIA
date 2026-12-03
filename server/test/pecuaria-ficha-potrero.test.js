// La ficha del potrero (24/11): el historial trae, en cada versión, un título
// corto, el detalle, la carga (cabezas, peso, kg/ha, cab/ha) y cuánto cambió
// contra la versión anterior. Las entradas y salidas (sin potrero de un lado)
// no rompen el historial.
import { describe, expect, it } from 'vitest';
import { useTestDatabase } from './helpers.js';
import { prepararCampo } from './pecuaria-helpers.js';
import { hoyISO } from '../src/pecuaria/importaciones.service.js';
import { prisma } from '../src/db.js';
import { asegurarMangas } from '../src/pecuaria/manga.js';

useTestDatabase();

const API = '/api/pecuaria';

// P1 100 ha: Lote A = 300 Terneros de 250 kg · P2 50 ha: Lote B = 100 Vacas de 400 kg
async function preparar() {
  const base = await prepararCampo();
  const p1 = await base.potrero('P1', { hectareas: 100, usoNombre: 'Campo natural', lotes: [['Lote A', 'Terneros', 300, 250]] });
  const p2 = await base.potrero('P2', { hectareas: 50, usoNombre: 'Raygras', lotes: [['Lote B', 'Vacas', 100, 400]] });
  const tipos = Object.fromEntries((await base.agent.get(`${API}/tipos-movimiento`).expect(200)).body.map((t) => [t.clave, t]));
  const causas = Object.fromEntries((await base.agent.get(`${API}/causas`).expect(200)).body.map((c) => [c.codigo, c]));
  return { ...base, tipos, causas, P1: p1.potrero, P2: p2.potrero, A: p1.lote['Lote A'], B: p2.lote['Lote B'] };
}

const historial = async (agent, potrero) => (await agent.get(`${API}/potreros/${potrero.id}/historial`).expect(200)).body;

describe('historial del potrero con carga y variación', () => {
  it('cada movimiento dice qué pasó y cuánto cambiaron las cabezas, el peso y la carga', async () => {
    const { agent, cat, P1, P2, A } = await preparar();
    // 100 terneros de P1 a P2 (un grupo del mismo lote).
    await agent
      .post(`${API}/movimientos`)
      .send({ loteOrigenId: A.id, cabezas: 100, destinoPotreroId: P2.id, modo: 'NUEVO', mismoLote: true, categoriaId: cat.Terneros })
      .expect(201);

    const h1 = await historial(agent, P1);
    const [ahora, antes] = h1.versiones;
    expect(ahora).toMatchObject({ titulo: 'Salieron 100', detalle: 'Terneros a P2', cabezas: 200 });
    expect(ahora.carga).toMatchObject({ cabezas: 200, pesoPromedio: 250, kgPvHa: 500, cabHa: 2 });
    expect(ahora.cambio).toEqual({ cabezas: -100, pesoPromedio: 0, kgPvHa: -250, cabHa: -1 });
    // La primera (la planilla) no tiene contra qué compararse.
    expect(antes).toMatchObject({ titulo: 'Planilla', cambio: null });
    expect(antes.carga).toMatchObject({ cabezas: 300, kgPvHa: 750, cabHa: 3 });

    const [llego] = (await historial(agent, P2)).versiones;
    expect(llego).toMatchObject({ titulo: 'Entraron 100', detalle: 'Terneros de P1' });
    // 100 vacas de 400 + 100 terneros de 250 = 325 kg promedio en 50 ha.
    expect(llego.carga).toMatchObject({ cabezas: 200, pesoPromedio: 325, kgPvHa: 1300, cabHa: 4 });
    expect(llego.cambio).toMatchObject({ cabezas: 100, pesoPromedio: -75, kgPvHa: 500, cabHa: 2 });
    expect(llego.movimiento).toMatch(/^Llegaron 100 Terneros desde P1/);
  });

  it('una salida (muerte) y una entrada (compra) no rompen el historial y usan el nombre del tipo', async () => {
    const { agent, tipos, causas, cat, P1, A } = await preparar();
    await agent
      .post(`${API}/entradas-salidas`)
      .send({ tipoId: tipos.MUERTE.id, loteId: A.id, cabezas: 3, causaId: causas['CA-001'].id })
      .expect(201);
    await agent
      .post(`${API}/entradas-salidas`)
      .send({ tipoId: tipos.COMPRA.id, potreroId: P1.id, guia: 'D-1', lineas: [{ cabezas: 20, pesoPromedioKg: 180, nuevoLote: { categoriaId: cat.Terneros } }] })
      .expect(201);

    const [compra, muerte] = (await historial(agent, P1)).versiones;
    expect(compra).toMatchObject({ titulo: 'Compra', detalle: '+20 Terneros', cambio: { cabezas: 20 } });
    expect(muerte).toMatchObject({ titulo: 'Muerte', detalle: '−3 Terneros', cambio: { cabezas: -3, cabHa: -0.03 } });
    expect(muerte.movimiento).toMatch(/^Muerte: salieron 3 Terneros/);
  });

  it('lo revertido no aparece en la ficha: ni la reversión ni el movimiento (en la lista de movimientos sí)', async () => {
    const { agent, campo, cat, P1, P2, A } = await preparar();
    const { movimiento } = (
      await agent
        .post(`${API}/movimientos`)
        .send({ loteOrigenId: A.id, cabezas: 5, destinoPotreroId: P2.id, modo: 'NUEVO', mismoLote: true, categoriaId: cat.Terneros })
        .expect(201)
    ).body;
    await agent.post(`${API}/movimientos/${movimiento.id}/revertir`).send({ motivo: 'Prueba' }).expect(201);
    // Después, uno que queda.
    await agent
      .post(`${API}/movimientos`)
      .send({ loteOrigenId: A.id, cabezas: 10, destinoPotreroId: P2.id, modo: 'NUEVO', mismoLote: true, categoriaId: cat.Terneros })
      .expect(201);

    const v1 = (await historial(agent, P1)).versiones;
    expect(v1.map((v) => v.titulo)).toEqual(['Salieron 10', 'Planilla']);
    // La variación es contra la fila que se ve (la planilla: 300 → 290).
    expect(v1[0].cambio).toMatchObject({ cabezas: -10 });
    const v2 = (await historial(agent, P2)).versiones;
    expect(v2.map((v) => v.titulo)).toEqual(['Entraron 10', 'Planilla']);

    // La lista de movimientos sigue mostrando todo.
    const { movimientos } = (await agent.get(`${API}/campos/${campo.id}/movimientos`).expect(200)).body;
    expect(movimientos.map((m) => m.modo)).toContain('REVERSION');
    expect(movimientos.find((m) => m.id === movimiento.id)).toMatchObject({ revertido: true });
  });

  it('una pesada aparece con su título y cambia el peso, no las cabezas', async () => {
    const { agent, tipos, P1, A } = await preparar();
    await agent
      .post(`${API}/eventos-registro`)
      .send({ tipoId: tipos.PESADA.id, lineas: [{ loteId: A.id, pesoPromedioKg: 262 }] })
      .expect(201);
    const [pesada] = (await historial(agent, P1)).versiones;
    expect(pesada).toMatchObject({ titulo: 'Pesada', cambio: { cabezas: 0, pesoPromedio: 12, kgPvHa: 36, cabHa: 0 } });
    expect(pesada.detalle).toMatch(/de 250 a 262 kg/);
  });
});

// Ficha con una sola tabla (01/12), task 1: cuántos días lleva cada lote en el potrero.
describe('los días de cada lote en el potrero', () => {
  const hace = (n) => {
    const d = new Date(`${hoyISO()}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() - n);
    return d.toISOString().slice(0, 10);
  };
  const lineas = async (agent, potrero) =>
    Object.fromEntries((await agent.get(`${API}/potreros/${potrero.id}`).expect(200)).body.stock.lineas.map((l) => [l.lote, l]));

  it('cada lote de hoy dice desde cuándo está en el potrero y cuántos días lleva', async () => {
    const base = await prepararCampo();
    const { agent } = base;
    const { potrero: P1 } = await base.potrero('P1', { hectareas: 100, usoNombre: 'Campo natural', fecha: hace(10), lotes: [['Lote A', 'Terneros', 300, 250]] });
    const { potrero: P2, lote } = await base.potrero('P2', { hectareas: 50, usoNombre: 'Raygras', fecha: hace(20), lotes: [['Lote B', 'Vacas', 100, 400]] });
    const B = lote['Lote B'];

    // A llegó con la planilla; B llega hoy hace 3 días.
    await agent.post(`${API}/movimientos`).send({ loteOrigenId: B.id, cabezas: 100, destinoPotreroId: P1.id, modo: 'ENTERO', fecha: hace(3) }).expect(201);
    let l = await lineas(agent, P1);
    expect(l['Lote A']).toMatchObject({ desde: hace(10), dias: 10 });
    expect(l['Lote B']).toMatchObject({ desde: hace(3), dias: 3 });

    // B se va y vuelve: cuenta desde la última llegada.
    await agent.post(`${API}/movimientos`).send({ loteOrigenId: B.id, cabezas: 100, destinoPotreroId: P2.id, modo: 'ENTERO', fecha: hace(2) }).expect(201);
    await agent.post(`${API}/movimientos`).send({ loteOrigenId: B.id, cabezas: 100, destinoPotreroId: P1.id, modo: 'ENTERO', fecha: hace(1) }).expect(201);
    l = await lineas(agent, P1);
    expect(l['Lote B']).toMatchObject({ desde: hace(1), dias: 1 });
    expect(l['Lote A']).toMatchObject({ desde: hace(10), dias: 10 });
  });

  // Revisión final (01/12): lo que no saca al lote del potrero no reinicia la cuenta.
  it('un cambio de categoría, sumarle animales o ir y volver de la Manga no reinician los días', async () => {
    const base = await prepararCampo();
    const { agent, cat } = base;
    const { potrero: P1, lote } = await base.potrero('P1', { hectareas: 100, usoNombre: 'Campo natural', fecha: hace(10), lotes: [['Lote A', 'Terneros', 300, 250]] });
    const A = lote['Lote A'];
    // Lotes en grupos: lo que se le suma es otro grupo del mismo lote.
    const { lote: otros } = await base.potrero('P2', { hectareas: 50, usoNombre: 'Raygras', fecha: hace(20), lotes: [['Lote C', 'Terneros', 40, 240, { de: A }]] });
    await asegurarMangas(prisma, () => {});
    await agent.post(`${API}/movimientos`).send({ loteOrigenId: A.id, cabezas: 300, destinoPotreroId: P1.id, modo: 'CATEGORIA', categoriaId: cat.Novillos, fecha: hace(4) }).expect(201);
    await agent.post(`${API}/movimientos`).send({ loteOrigenId: otros['Lote C'].id, cabezas: 5, destinoPotreroId: P1.id, modo: 'SUMAR', loteDestinoId: A.id, fecha: hace(3) }).expect(201);
    const { body } = await agent.post(`${API}/movimientos`).send({ loteOrigenId: A.id, cabezas: 305, porManga: true, fecha: hace(2) }).expect(201);
    await agent.post(`${API}/operaciones/${body.operacion.id}/sacar`).send({ fecha: hace(1), partes: [{ loteId: A.id, cabezas: 305, destinoPotreroId: P1.id }] }).expect(201);
    expect((await lineas(agent, P1))['Lote A']).toMatchObject({ desde: hace(10), dias: 10 });
  });

  // Recorrida en el navegador (01/12): de la Manga vuelve una parte (lote nuevo
  // de la misma familia); sus días siguen contando desde antes de la Manga.
  it('una parte que vuelve de la Manga en la misma operación sigue contando desde antes', async () => {
    const base = await prepararCampo();
    const { agent } = base;
    const { potrero: P1, lote } = await base.potrero('P1', { hectareas: 100, usoNombre: 'Campo natural', fecha: hace(10), lotes: [['Lote A', 'Terneros', 120, 250]] });
    const { potrero: P2 } = await base.potrero('P2', { hectareas: 50, usoNombre: 'Raygras', fecha: hace(20) });
    await asegurarMangas(prisma, () => {});
    const A = lote['Lote A'];
    const { body } = await agent.post(`${API}/movimientos`).send({ loteOrigenId: A.id, cabezas: 120, porManga: true, fecha: hace(2) }).expect(201);
    await agent
      .post(`${API}/operaciones/${body.operacion.id}/sacar`)
      .send({ fecha: hace(1), partes: [{ loteId: A.id, cabezas: 100, destinoPotreroId: P1.id }, { loteId: A.id, cabezas: 20, destinoPotreroId: P2.id }] })
      .expect(201);
    const l = Object.values(await lineas(agent, P1));
    expect(l).toHaveLength(1);
    expect(l[0]).toMatchObject({ cabezas: 100, desde: hace(10), dias: 10 });
    // A P2 llegaron 20: para ese potrero son nuevos.
    expect(Object.values(await lineas(agent, P2))[0]).toMatchObject({ cabezas: 20, desde: hace(1), dias: 1 });
  });
});

// Ficha con una sola tabla (01/12), task 2: las filas juntan versiones y eventos.
describe('las filas del historial: movimientos y eventos juntos', () => {
  it('las filas juntan versiones y eventos, del más nuevo al más viejo', async () => {
    const { agent, cat, tipos, P1, P2, A } = await preparar();
    await agent.post(`${API}/eventos-registro`).send({ tipoId: tipos.VACUNA_AFTOSA.id, fecha: '2026-11-20', lineas: [{ loteId: A.id }] }).expect(201);
    // El mismo día, cargado después: sale primero (más nuevo).
    await agent.post(`${API}/movimientos`).send({ loteOrigenId: A.id, cabezas: 5, destinoPotreroId: P2.id, modo: 'NUEVO', nuevoLote: { categoriaId: cat.Terneros }, fecha: '2026-11-20' }).expect(201);
    const { filas } = await historial(agent, P1);
    expect(filas.map((f) => f.clase)).toEqual(['VERSION', 'EVENTO', 'VERSION']);
    expect(filas[0]).toMatchObject({ titulo: 'Salieron 5' });
    expect(filas[1]).toMatchObject({ clase: 'EVENTO', fecha: '2026-11-20', tipo: { clave: 'VACUNA_AFTOSA' }, cabezas: 300 });
    expect(filas[2]).toMatchObject({ titulo: 'Planilla' });
  });

  it('el mismo día, primero el movimiento y después el evento: el evento queda arriba', async () => {
    const { agent, cat, tipos, P1, P2, A } = await preparar();
    await agent.post(`${API}/movimientos`).send({ loteOrigenId: A.id, cabezas: 5, destinoPotreroId: P2.id, modo: 'NUEVO', nuevoLote: { categoriaId: cat.Terneros }, fecha: '2026-11-20' }).expect(201);
    await agent.post(`${API}/eventos-registro`).send({ tipoId: tipos.VACUNA_AFTOSA.id, fecha: '2026-11-20', lineas: [{ loteId: A.id }] }).expect(201);
    const { filas } = await historial(agent, P1);
    expect(filas.map((f) => f.clase)).toEqual(['EVENTO', 'VERSION', 'VERSION']);
  });

  it('un recuento con diferencia va una sola vez, en su versión', async () => {
    const { agent, tipos, P1, A } = await preparar();
    await agent.post(`${API}/eventos-registro`).send({ tipoId: tipos.RECUENTO.id, lineas: [{ loteId: A.id, contadas: 298, motivo: 'faltan 2' }] }).expect(201);
    const { filas } = await historial(agent, P1);
    expect(filas.filter((f) => f.clase === 'EVENTO')).toEqual([]);
    expect(filas[0]).toMatchObject({ clase: 'VERSION', cabezas: 298 });
  });

  it('una pesada va una sola vez, en su versión', async () => {
    const { agent, tipos, P1, A } = await preparar();
    await agent.post(`${API}/eventos-registro`).send({ tipoId: tipos.PESADA.id, lineas: [{ loteId: A.id, pesoPromedioKg: 262 }] }).expect(201);
    const { filas } = await historial(agent, P1);
    expect(filas.filter((f) => f.clase === 'EVENTO')).toEqual([]);
    expect(filas[0]).toMatchObject({ clase: 'VERSION', titulo: 'Pesada' });
  });

  it('un evento anulado sigue en las filas, marcado', async () => {
    const { agent, tipos, P1, A } = await preparar();
    const { body } = await agent.post(`${API}/eventos-registro`).send({ tipoId: tipos.VACUNA_AFTOSA.id, lineas: [{ loteId: A.id }] }).expect(201);
    await agent.post(`${API}/eventos-registro/grupo/${body.grupoId}/anular`).send({ motivo: 'Prueba' }).expect(200);
    const evento = (await historial(agent, P1)).filas.find((f) => f.clase === 'EVENTO');
    expect(evento).toMatchObject({ anulado: true, tipo: { clave: 'VACUNA_AFTOSA' } });
  });
});
