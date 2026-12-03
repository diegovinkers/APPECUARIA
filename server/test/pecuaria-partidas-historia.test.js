// Partidas, paso 3 (plan 2026-12-02-partidas-fase1): lo ya cargado. La
// migración rehace la composición y el detalle de toda la historia como los
// habría guardado la app. Prueba: se arma una historia con la app, se borran
// las partidas y la migración tiene que dejar exactamente lo mismo.
import { describe, expect, it } from 'vitest';
import { prisma } from '../src/db.js';
import { rehacerHistoria } from '../src/pecuaria/partidas.historia.js';
import { rellenarPartidas } from '../src/pecuaria/partidas.migracion.js';
import { asegurarMangas } from '../src/pecuaria/manga.js';
import { useTestDatabase } from './helpers.js';
import { prepararCampo, sinErroresDeStock } from './pecuaria-helpers.js';

useTestDatabase();

const API = '/api/pecuaria';

describe('rehacerHistoria (puro)', () => {
  const V = (id, potreroId, fecha, origen, lineas) => ({ id, potreroId, fecha, origen, manga: false, lineas });
  const L = (id, loteId, cabezas, categoriaId = 1) => ({ id, loteId, categoriaId, cabezas });

  it('planilla, compra, mover una parte y revertir', () => {
    const versiones = [
      V(1, 10, '2026-11-13', 'PLANILLA', [L(1, 7, 40)]),
      V(2, 10, '2026-11-20', 'MOVIMIENTO', [L(2, 7, 45)]), // compra 5
      V(3, 10, '2026-11-21', 'MOVIMIENTO', [L(3, 7, 36)]), // salen 9
      V(4, 11, '2026-11-21', 'MOVIMIENTO', [L(4, 8, 9)]), // llegan a un lote nuevo
      V(5, 10, '2026-11-22', 'MOVIMIENTO', [L(5, 7, 45)]), // reversión
      V(6, 11, '2026-11-22', 'MOVIMIENTO', []),
    ];
    const movimientos = [
      { id: 1, modo: 'ENTRADA', tipoClave: 'COMPRA', cabezas: 5, fecha: '2026-11-20', loteDestinoId: 7, versionDestinoId: 2 },
      { id: 2, modo: 'NUEVO', cabezas: 9, fecha: '2026-11-21', loteOrigenId: 7, loteDestinoId: 8, versionOrigenId: 3, versionDestinoId: 4 },
      { id: 3, modo: 'REVERSION', cabezas: 9, revierteAId: 2, loteOrigenId: 8, loteDestinoId: 7, versionOrigenId: 6, versionDestinoId: 5 },
    ];
    const r = rehacerHistoria({ versiones, movimientos, primeraPartidaId: 100 });
    expect(r.partidas).toEqual([
      { id: 100, origen: 'EXISTENCIA_INICIAL', loteInicialId: 7 },
      { id: 101, origen: 'COMPRADO', movimientoId: 1, fecha: '2026-11-20' },
    ]);
    const de = (lineaId) => r.composiciones.filter((c) => c.lineaId === lineaId).map((c) => [c.partidaId, c.cabezas, c.estimado]);
    expect(de(3)).toEqual([
      [100, 32, true],
      [101, 4, true],
    ]);
    expect(de(4)).toEqual([
      [100, 8, true],
      [101, 1, true],
    ]);
    // La reversión vuelve exacto a lo de antes.
    expect(de(5)).toEqual([
      [100, 40, false],
      [101, 5, false],
    ]);
    expect(r.avisos).toEqual([]);
    // Sumar el detalle da la foto de hoy de cada potrero.
    const suma = (potrero) =>
      r.cambios
        .filter((c) => versiones.find((v) => v.id === c.versionId).potreroId === potrero)
        .reduce((m, c) => m.set(c.partidaId, (m.get(c.partidaId) ?? 0) + c.cabezas), new Map());
    expect([...suma(10)]).toEqual([
      [100, 40],
      [101, 5],
    ]);
    expect([...suma(11)].filter(([, n]) => n !== 0)).toEqual([]);
  });

  it('lo que no cierra no frena: va a la existencia inicial y avisa', () => {
    const r = rehacerHistoria({
      versiones: [V(1, 10, '2026-11-13', 'MOVIMIENTO', [L(1, 7, 3)])],
      movimientos: [],
    });
    expect(r.partidas).toEqual([{ id: 1, origen: 'EXISTENCIA_INICIAL', loteInicialId: 7 }]);
    expect(r.avisos).toEqual(['Foto 1: lote 7: aparece sin saber de dónde (va a su existencia inicial)']);
  });
});

// La foto de las partidas: composiciones y detalle, con cada partida por lo
// que es (no por su id, que cambia al rehacerla).
async function fotoDePartidas() {
  const partidas = await prisma.partida.findMany();
  const clave = new Map(partidas.map((p) => [p.id, p.loteInicialId != null ? `EI:${p.loteInicialId}` : `M:${p.movimientoId}:${p.origen}`]));
  const comp = (await prisma.versionStockComposicion.findMany()).map((c) => `${c.lineaId}|${clave.get(c.partidaId)}|${c.cabezas}|${c.estimado}`).sort();
  const cambios = (await prisma.cambioStock.findMany()).map((c) => `${c.versionId}|${c.loteId}|${clave.get(c.partidaId)}|${c.categoriaId}|${c.cabezas}|${c.estimado}`).sort();
  return { comp, cambios, partidas: [...clave.values()].sort() };
}

describe('la migración de lo ya cargado', () => {
  it('rehace exactamente lo que guardó la app, se puede repetir y las invariantes dan 0', async () => {
    const base = await prepararCampo();
    const { agent, cat } = base;
    const p1 = await base.potrero('P1', { hectareas: 100, usoNombre: 'Campo natural', lotes: [['Lote A', 'Terneros', 40, 250]] });
    const { potrero: P2 } = await base.potrero('P2', { hectareas: 50, usoNombre: 'Raygras' });
    const p3 = await base.potrero('P3', { hectareas: 40, usoNombre: 'Raygras', lotes: [['Lote B', 'Terneros', 10, 200]] });
    await asegurarMangas(prisma, () => {});
    const P1 = p1.potrero;
    const P3 = p3.potrero;
    const A = p1.lote['Lote A'];
    const B = p3.lote['Lote B'];
    const tipos = Object.fromEntries((await agent.get(`${API}/tipos-movimiento`).expect(200)).body.map((t) => [t.clave, t]));
    const post = async (ruta, body, esperado = 201) => (await agent.post(`${API}${ruta}`).send(body).expect(esperado)).body;

    // Lotes en grupos: la compra forma su lote; A no se suma a B (otro lote): va como grupo.
    await post('/entradas-salidas', { tipoId: tipos.COMPRA.id, potreroId: P1.id, guia: 'G-1', lineas: [{ cabezas: 5, nuevoLote: { categoriaId: cat.Novillos } }] });
    await post('/movimientos', { loteOrigenId: A.id, cabezas: 9, destinoPotreroId: P3.id, modo: 'NUEVO', mismoLote: true, categoriaId: cat.Terneros });
    await post('/movimientos', { loteOrigenId: A.id, cabezas: 10, destinoPotreroId: P2.id, modo: 'NUEVO', nuevoLote: { categoriaId: cat.Terneros } });
    const ultimo = await prisma.movimiento.findFirst({ orderBy: { id: 'desc' } });
    await post(`/movimientos/${ultimo.id}/revertir`, { motivo: 'Prueba' });
    await post('/eventos-registro', { tipoId: tipos.RECUENTO.id, lineas: [{ loteId: A.id, contadas: 30, motivo: 'Faltan' }] });
    const mas = await post('/eventos-registro', { tipoId: tipos.RECUENTO.id, lineas: [{ loteId: A.id, contadas: 50, motivo: 'Aparecieron' }] });
    await post(`/eventos-registro/${mas.eventos[0].id}/anular`, { motivo: 'Prueba' }, 200);
    await post('/entradas-salidas', { tipoId: tipos.NACIMIENTO.id, potreroId: P2.id, lineas: [{ cabezas: 12, nuevoLote: { categoriaId: cat.Terneros } }] });
    await post('/movimientos', { loteOrigenId: B.id, cabezas: 10, destinoPotreroId: P3.id, modo: 'CATEGORIA', categoriaId: cat.Novillos });
    await post('/entradas-salidas', { tipoId: tipos.VENTA.id, loteId: B.id, cabezas: 3, guia: 'V-1' });
    // Por la Manga: A entero a la Manga y de ahí, en dos partes, a P1 y P2.
    const ida = await post('/movimientos', { loteOrigenId: A.id, cabezas: 30, porManga: true });
    await post(`/operaciones/${ida.operacion.id}/sacar`, {
      partes: [
        { loteId: A.id, cabezas: 20, destinoPotreroId: P1.id },
        { loteId: A.id, cabezas: 10, destinoPotreroId: P2.id },
      ],
    });
    await sinErroresDeStock();

    const antes = await fotoDePartidas();
    expect(antes.cambios.length).toBeGreaterThan(10);

    // Como si fuera lo cargado antes de las partidas: sin composición ni detalle.
    await prisma.cambioStock.deleteMany();
    await prisma.versionStockComposicion.deleteMany();
    await prisma.partida.deleteMany();

    const r = await rellenarPartidas(prisma);
    expect(r).toMatchObject({ avisos: 0 });
    expect(await fotoDePartidas()).toEqual(antes);
    await sinErroresDeStock();

    // La segunda vez no hace nada.
    expect(await rellenarPartidas(prisma)).toBeNull();
    expect(await fotoDePartidas()).toEqual(antes);
  });
});
