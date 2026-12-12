// La plata (11/12, docs/superpowers/prompts/2026-12-11-cambios-sabado.md §1):
// quien no tiene pecuaria-valor:VER (el capataz) no recibe ningún monto, en
// ninguna respuesta de la API. Le quedan las cabezas, los kilos, los potreros,
// las categorías y la lluvia.
import { describe, expect, it } from 'vitest';
import { prisma } from '../src/db.js';
import { CLAVES_PLATA, sacarPlata } from '../src/auth/plata.js';
import { BOB, CAPATAZ_PERMISOS, loggedAgent, useTestDatabase, usuarioCon } from './helpers.js';
import { dia, hoy, numeroDeLote, prepararCampo } from './pecuaria-helpers.js';
import { sumarDias } from '../src/pecuaria/feedlot.service.js';

useTestDatabase();

const API = '/api/pecuaria';

// Las claves de plata que hay en una respuesta, en cualquier nivel.
function plataEn(x, camino = '') {
  if (Array.isArray(x)) return x.flatMap((v, i) => plataEn(v, `${camino}[${i}]`));
  if (x === null || typeof x !== 'object') return [];
  return Object.entries(x).flatMap(([k, v]) => {
    const aca = CLAVES_PLATA.has(k) || (k === 'valor' && v && typeof v === 'object' && 'usd' in v) ? [`${camino}.${k}`] : [];
    return [...aca, ...plataEn(v, `${camino}.${k}`)];
  });
}

describe('sacarPlata (pura)', () => {
  it('saca los montos en cualquier nivel y deja lo demás', () => {
    const fecha = new Date('2026-12-11T00:00:00Z');
    const r = sacarPlata({
      valor: { usd: 10, completo: true },
      totales: { total: 5, valorUsd: 3 },
      filas: [{ cabezas: 2, kilos: 400, valorUsd: 1, valorCompleto: true, valorAprox: false }],
      categoria: { nombre: 'Terneros', precioUsd: 2.5, precioPor: 'KG', pesoPromedioKg: 190 },
      movimiento: { cabezas: 3, precioVentaUsd: 3, precioVentaPor: 'KG', valorVentaUsd: 9 },
      parametro: { clave: 'KG_POR_UG', valor: 380 },
      pasto: { valor: 'BAJO' },
      fecha,
    });
    expect(r).toEqual({
      totales: { total: 5 },
      filas: [{ cabezas: 2, kilos: 400 }],
      categoria: { nombre: 'Terneros', pesoPromedioKg: 190 },
      movimiento: { cabezas: 3 },
      parametro: { clave: 'KG_POR_UG', valor: 380 },
      pasto: { valor: 'BAJO' },
      fecha,
    });
  });
});

// EJ: potrero 1 con 100 terneros (precio por kilo) y potrero 2 con 20 vacas;
// una venta de 5 vacas con precio. FX (feedlot): corral C1 con 80 novillos que
// entraron hace 30 días, y una venta con precio desde ahí. El capataz tiene EJ
// y FX; el jefe (Alice), todo.
async function preparar() {
  const base = await prepararCampo();
  const { agent, cat, campo } = base;
  await agent.patch(`${API}/categorias/${base.cat.Terneros}`).send({ pesoPromedioKg: 190, precioUsd: 2.5, precioPor: 'KG' }).expect(200);
  await agent.patch(`${API}/categorias/${base.cat.Vacas}`).send({ precioUsd: 800, precioPor: 'CABEZA' }).expect(200);
  await agent.patch(`${API}/categorias/${base.cat.Novillos}`).send({ precioUsd: 3, precioPor: 'KG' }).expect(200);
  const { potrero: P1, lote: l1 } = await base.potrero('1', { hectareas: 50, usoNombre: 'Campo natural', lotes: [['A', 'Terneros', 100, null]] });
  const { potrero: P2, lote: l2 } = await base.potrero('2', { hectareas: 40, usoNombre: 'Campo natural', lotes: [['B', 'Vacas', 20, 450]] });

  const fx = await prisma.campo.create({ data: { sigla: 'FX', nombre: 'Feedlot Ejemplo', tipo: 'CONFINAMIENTO', orden: 10 } });
  const C1 = await prisma.potrero.create({ data: { campoId: fx.id, nombre: 'C1', tipo: 'CORRAL', metrosComedero: 40, orden: 1 } });
  const F = await prisma.lote.create({
    data: { ...(await numeroDeLote()), campoId: fx.id, potreroId: C1.id, categoriaId: cat.Novillos, nombre: 'F', fechaEntrada: dia(sumarDias(hoy(), -30)), pesoEntradaKg: 300 },
  });
  await prisma.versionStock.create({
    data: { potreroId: C1.id, fecha: dia('2026-11-12'), origen: 'PLANILLA', lineas: { create: [{ loteId: F.id, categoriaId: cat.Novillos, cabezas: 80, pesoPromedioKg: 300 }] } },
  });

  const tipos = Object.fromEntries((await prisma.tipoMovimiento.findMany()).map((t) => [t.clave, t]));
  const venta = (loteId, extra) => agent.post(`${API}/entradas-salidas`).send({ tipoId: tipos.VENTA.id, loteId, cabezas: 5, guia: 'V-1', ...extra }).expect(201);
  await venta(l2.B.id, { precioVentaUsd: 800, precioVentaPor: 'CABEZA' });
  await venta(F.id, { pesoPromedioKg: 360, precioVentaUsd: 3.2, precioVentaPor: 'KG' });

  await usuarioCon(BOB, { permisos: CAPATAZ_PERMISOS, campoIds: [campo.id, fx.id] });
  return { ...base, P1, P2, A: l1.A, fx, C1, F, tipos, capataz: await loggedAgent(BOB) };
}

describe('el capataz no recibe plata', () => {
  it('ninguna respuesta de lectura trae montos; el jefe sí los ve', async () => {
    const { agent: jefe, capataz, campo, fx, P1, A, F } = await preparar();
    const rutas = [
      `/campos/${campo.id}/resumen`,
      '/resumen',
      '/resumen?grupo=feedlots',
      `/campos/${fx.id}/resumen`,
      `/campos/${campo.id}/evolucion`,
      '/evolucion',
      `/campos/${campo.id}/potreros`,
      '/potreros',
      `/campos/${fx.id}/potreros`,
      `/potreros/${P1.id}`,
      `/potreros/${P1.id}/historial`,
      `/lotes/${A.id}`,
      `/lotes/${F.id}`,
      '/categorias',
      '/categorias/opciones',
      `/campos/${campo.id}/movimientos`,
      '/movimientos',
      `/campos/${fx.id}/movimientos`,
      `/campos/${fx.id}/feedlot`,
      '/feedlots',
      '/operaciones',
    ];
    for (const ruta of rutas) {
      const { body } = await capataz.get(`${API}${ruta}`).expect(200);
      expect(plataEn(body), ruta).toEqual([]);
    }
    // Lo demás sigue: cabezas, kilos y categorías.
    const resumen = (await capataz.get(`${API}/campos/${campo.id}/resumen`).expect(200)).body;
    expect(resumen.totales.total).toBe(115);
    const ficha = (await capataz.get(`${API}/potreros/${P1.id}`).expect(200)).body;
    expect(ficha.stock).toMatchObject({ cabezas: 100, kilos: 19000 });

    // El jefe ve el valor, el precio de la categoría y el de la venta.
    expect((await jefe.get(`${API}/campos/${campo.id}/resumen`).expect(200)).body.valor.usd).toBeGreaterThan(0);
    expect((await jefe.get(`${API}/potreros/${P1.id}`).expect(200)).body.stock.valorUsd).toBe(47500);
    expect((await jefe.get(`${API}/categorias`).expect(200)).body.find((c) => c.nombre === 'Terneros').precioUsd).toBe(2.5);
    const movs = (await jefe.get(`${API}/campos/${campo.id}/movimientos`).expect(200)).body.movimientos;
    expect(movs.find((m) => m.precioVentaUsd != null)).toMatchObject({ precioVentaUsd: 800, valorVentaUsd: 4000 });
    expect((await jefe.get(`${API}/campos/${fx.id}/feedlot`).expect(200)).body.ventas[0]).toMatchObject({ precioVentaUsd: 3.2 });
  });

  it('el capataz con el Resumen marcado (pecuaria-resumen:VER) y sin el valor: el Resumen no trae plata (noche del 12/12)', async () => {
    const { campo } = await preparar();
    const CON_RESUMEN = { usuario: 'capataz.resumen', nombre: 'Capataz Resumen', password: 'password789' };
    await usuarioCon(CON_RESUMEN, { permisos: [...CAPATAZ_PERMISOS, 'pecuaria-resumen:VER'], campoIds: [campo.id] });
    const capataz = await loggedAgent(CON_RESUMEN);
    for (const ruta of [`/campos/${campo.id}/resumen`, '/resumen', `/campos/${campo.id}/evolucion`, '/evolucion']) {
      const { body } = await capataz.get(`${API}${ruta}`).expect(200);
      expect(plataEn(body), ruta).toEqual([]);
    }
    expect((await capataz.get(`${API}/campos/${campo.id}/resumen`).expect(200)).body.totales.total).toBe(115);
  });

  it('lo que registra tampoco vuelve con montos (vista previa y venta)', async () => {
    const { capataz, tipos, potrero, A } = await preparar();
    const { potrero: P3 } = await potrero('3', { hectareas: 10, usoNombre: 'Campo natural' });
    const cuerpo = { tipoId: tipos.VENTA.id, loteId: A.id, cabezas: 2, guia: 'V-9', pesoPromedioKg: 200, precioVentaUsd: 3, precioVentaPor: 'KG' };
    const previa = (await capataz.post(`${API}/entradas-salidas/vista-previa`).send(cuerpo).expect(200)).body;
    expect(plataEn(previa)).toEqual([]);
    const hecho = (await capataz.post(`${API}/entradas-salidas`).send(cuerpo).expect(201)).body;
    expect(plataEn(hecho)).toEqual([]);
    const mover = (await capataz.post(`${API}/movimientos/vista-previa`).send({ loteOrigenId: A.id, cabezas: 10, destinoPotreroId: P3.id, modo: 'NUEVO' }).expect(200)).body;
    expect(plataEn(mover)).toEqual([]);
  });

  it('los precios de INAC piden ver el valor', async () => {
    const { agent: jefe, capataz } = await preparar();
    await capataz.get(`${API}/precios/ultimos`).expect(403);
    await capataz.get(`${API}/precios`).expect(403);
    await capataz.get(`${API}/precios/importaciones`).expect(403);
    await capataz.post(`${API}/precios`).send({}).expect(403);
    await jefe.get(`${API}/precios/importaciones`).expect(200);
  });

  it('quien configura sin ver el valor no borra el precio de una categoría', async () => {
    const { cat } = await preparar();
    const CONFIG = { usuario: 'config.test', nombre: 'Configura Test', password: 'password999' };
    await usuarioCon(CONFIG, { permisos: ['pecuaria:VER', 'pecuaria:EDITAR'], todas: true });
    const config = await loggedAgent(CONFIG);
    const { body } = await config.patch(`${API}/categorias/${cat.Terneros}`).send({ pesoPromedioKg: 200, precioUsd: null, precioPor: 'CABEZA' }).expect(200);
    expect(plataEn(body)).toEqual([]);
    const c = await prisma.categoria.findUnique({ where: { id: cat.Terneros } });
    expect([Number(c.pesoPromedioKg), Number(c.precioUsd), c.precioPor]).toEqual([200, 2.5, 'KG']);
  });
});
