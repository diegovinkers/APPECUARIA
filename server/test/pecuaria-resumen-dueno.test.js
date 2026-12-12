import { describe, expect, it, vi } from 'vitest';
import { useTestDatabase } from './helpers.js';
import { prisma } from '../src/db.js';
import { dia, prepararCampo } from './pecuaria-helpers.js';
import { armarSerie, fechasDeLaSerie, hoyUY, pasoDe } from '../src/pecuaria/evolucion.service.js';

useTestDatabase();

// Resumen para el dueño (05/12): los totales que cierran, los indicadores de
// la planilla de cargas y la evolución en el tiempo.
//
// Campo ficticio EJ (todo General):
//   A  Campo natural (CN), 100 ha: 999 Vacas de 450 al 01/11; al 13/11, 150 Vacas de 450
//   B  Raygras (Verdeo), 40 ha: 80 Terneros de 200 (13/11)
//   F  corral, sin ha: 20 Vacas de 500 (12/11)
//   D  Arroz (Otro), 10 ha: sin ganado
//   E  sin uso, 30 ha: sin ganado
async function preparar() {
  const base = await prepararCampo();
  const a = await base.potrero('A', { hectareas: 100, usoNombre: 'Campo natural', fecha: '2026-11-01', lotes: [['A vacas', 'Vacas', 999, 450]] });
  // El 13/11 A tiene 150 (la planilla nueva corrige el número).
  await prisma.versionStock.create({
    data: {
      potreroId: a.potrero.id,
      fecha: dia('2026-11-13'),
      origen: 'PLANILLA',
      lineas: { create: [{ loteId: a.lote['A vacas'].id, categoriaId: base.cat.Vacas, cabezas: 150, pesoPromedioKg: 450 }] },
    },
  });
  await base.potrero('B', { hectareas: 40, usoNombre: 'Raygras', lotes: [['B terneros', 'Terneros', 80, 200]] });
  await base.potrero('F', { tipo: 'CORRAL', usoNombre: 'Raygras', fecha: '2026-11-12', lotes: [['F vacas', 'Vacas', 20, 500]] });
  await base.potrero('D', { hectareas: 10, usoNombre: 'Arroz' });
  await base.potrero('E', { hectareas: 30 });
  return base;
}

describe('resumen para el dueño: los totales cierran', () => {
  it('cuenta todos los potreros, los con ganado y las hectáreas, y la carga por grupo suma lo mismo', async () => {
    const { agent, campo } = await preparar();
    const { body } = await agent.get(`/api/pecuaria/campos/${campo.id}/resumen`).expect(200);

    expect(body.lugares).toEqual({ potreros: 5, conGanado: 3, hectareas: 180, aConfirmar: 1 });
    const g = Object.fromEntries(body.porGrupo.map((x) => [x.grupo, x]));
    expect(g.OTRO).toMatchObject({ total: 2, conGanado: 0, hectareasTotales: 40, cabezas: 0 });
    expect(g.CN).toMatchObject({ total: 1, conGanado: 1, hectareasTotales: 100, cabHa: 1.5 });
    // La lista cierra con el total de arriba.
    expect(body.porGrupo.reduce((s, x) => s + x.total, 0)).toBe(body.lugares.potreros);
    expect(body.porGrupo.reduce((s, x) => s + x.hectareasTotales, 0)).toBe(body.lugares.hectareas);
  });

  it('con un filtro de raza, los potreros siguen siendo todos y "con ganado" cuenta solo esa raza', async () => {
    const { agent, campo } = await preparar();
    const { body } = await agent.get(`/api/pecuaria/campos/${campo.id}/resumen?raza=WAGYU`).expect(200);
    expect(body.lugares).toMatchObject({ potreros: 5, conGanado: 0 });
    expect(body.totales.total).toBe(0);
  });

  it('las estancias de "Todas" traen sus potreros con ganado', async () => {
    const { agent } = await preparar();
    const { body } = await agent.get('/api/pecuaria/resumen').expect(200);
    expect(body.estancias.find((e) => e.sigla === 'EJ')).toMatchObject({ potreros: 5, conGanado: 3, cabezas: 250 });
    expect(body.lugares).toMatchObject({ potreros: 5, conGanado: 3 });
  });
});

describe('indicadores de la planilla de cargas', () => {
  it('peso promedio, kilos, kg PV/ha y UG/ha, y de dónde sale cada peso', async () => {
    const { agent, campo } = await preparar();
    const { body } = await agent.get(`/api/pecuaria/campos/${campo.id}/resumen`).expect(200);
    // 150 × 450 + 80 × 200 + 20 × 500 = 67.500 + 16.000 + 10.000
    expect(body.indicadores).toMatchObject({
      cabezas: 250,
      kilos: 93500,
      pesoPromedio: 374,
      cabezasPesoLote: 250,
      cabezasPesoCategoria: 0,
      cabezasSinPeso: 0,
      // CN 100 + Verdeos 40 + Otro 40 (el corral no tiene ha)
      hectareasCarga: 180,
      // Por hectárea, solo los potreros con ha: (150 + 80) / 180
      cabHa: 1.28,
      kgPvHa: 463.89,
      ugHa: 1.22,
      kgPorUg: 380,
    });
    // Cada categoría trae sus kilos.
    expect(body.filas.map((f) => [f.categoria, f.kilos, f.kilosCompletos])).toEqual([
      ['Terneros', 16000, true],
      ['Vacas', 77500, true],
    ]);
  });

  it('sin pesos: el peso promedio y los kilos por hectárea quedan sin dato', async () => {
    const base = await prepararCampo();
    await prisma.categoria.updateMany({ data: { pesoPromedioKg: null } });
    await base.potrero('A', { hectareas: 100, usoNombre: 'Campo natural', lotes: [['A vacas', 'Vacas', 10, null]] });
    const { body } = await base.agent.get(`/api/pecuaria/campos/${base.campo.id}/resumen`).expect(200);
    expect(body.indicadores).toMatchObject({ cabezas: 10, cabezasSinPeso: 10, pesoPromedio: null, kgPvHa: null, ugHa: null, cabHa: 0.1 });
  });
});

describe('evolución en el tiempo', () => {
  const kg = { kgPorUg: 380, categorias: new Map([[1, { pesoPromedioKg: 400, precioUsd: 2, precioPor: 'KG' }]]) };
  const v = (potreroId, iso, cabezas, raza = 'GENERAL') => ({
    potreroId,
    fecha: new Date(`${iso}T00:00:00Z`),
    lineas: [{ categoriaId: 1, cabezas, pesoPromedioKg: null, raza }],
  });

  it('elige el paso según el largo', () => {
    const d = (iso) => new Date(`${iso}T00:00:00Z`);
    expect(pasoDe(d('2026-11-01'), d('2026-12-05'))).toBe('dia');
    expect(pasoDe(d('2026-01-01'), d('2026-12-05'))).toBe('semana');
    expect(pasoDe(d('2024-01-01'), d('2026-12-05'))).toBe('mes');
    const semanas = fechasDeLaSerie(d('2026-06-01'), d('2026-07-01'), 'semana').map((f) => f.toISOString().slice(0, 10));
    expect(semanas[0]).toBe('2026-06-01');
    expect(semanas.at(-1)).toBe('2026-07-01');
    const meses = fechasDeLaSerie(d('2026-01-15'), d('2026-04-10'), 'mes').map((f) => f.toISOString().slice(0, 10));
    expect(meses).toEqual(['2026-01-15', '2026-01-31', '2026-02-28', '2026-03-31', '2026-04-10']);
  });

  it('en cada fecha vale la última foto de cada potrero, con el valor a precios de hoy', () => {
    const serie = armarSerie([v(1, '2026-11-01', 100), v(2, '2026-11-03', 50), v(1, '2026-11-04', 80)], { kg, hoy: new Date('2026-11-05T12:00:00Z') });
    expect(serie).toMatchObject({ desde: '2026-11-01', paso: 'dia', suficiente: true });
    expect(serie.puntos.map((p) => [p.fecha, p.cabezas, p.valorUsd])).toEqual([
      ['2026-11-01', 100, 80000],
      ['2026-11-02', 100, 80000],
      ['2026-11-03', 150, 120000],
      ['2026-11-04', 130, 104000],
      ['2026-11-05', 130, 104000],
    ]);
  });

  it('con un filtro de raza, cuenta solo esa raza', () => {
    const serie = armarSerie([v(1, '2026-11-01', 100), v(2, '2026-11-02', 30, 'WAGYU')], { kg, raza: 'WAGYU', hoy: new Date('2026-11-02T12:00:00Z') });
    expect(serie.puntos.map((p) => p.cabezas)).toEqual([0, 30]);
  });

  it('con fotos de un solo día no hay historial suficiente; sin fotos, nada', () => {
    expect(armarSerie([v(1, '2026-11-01', 100), v(2, '2026-11-01', 5)], { kg, hoy: new Date('2026-11-20T12:00:00Z') }).suficiente).toBe(false);
    expect(armarSerie([], { kg })).toEqual({ desde: null, paso: null, suficiente: false, puntos: [] });
  });

  it('a las 23:14 de Montevideo, hoy sigue siendo hoy (revisión del 11/12: salía el día de mañana)', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2026-12-12T02:14:00Z')); // 11/12, 23:14 en Montevideo
      expect(hoyUY().toISOString()).toBe('2026-12-11T00:00:00.000Z');
      const serie = armarSerie([v(1, '2026-12-01', 100)], { kg });
      expect(serie.puntos.at(-1).fecha).toBe('2026-12-11');
    } finally {
      vi.useRealTimers();
    }
  });

  it('la API arma la serie desde las fotos de la estancia y respeta el alcance', async () => {
    const { agent, campo } = await preparar();
    const { body } = await agent.get(`/api/pecuaria/campos/${campo.id}/evolucion`).expect(200);
    expect(body).toMatchObject({ desde: '2026-11-01', suficiente: true, precios: 'hoy' });
    const porFecha = Object.fromEntries(body.puntos.map((p) => [p.fecha, p.cabezas]));
    expect(porFecha['2026-11-01']).toBe(999);
    expect(porFecha['2026-11-12']).toBe(1019);
    expect(porFecha['2026-11-13']).toBe(250);
    expect(body.puntos.at(-1).cabezas).toBe(250);

    const todas = await agent.get('/api/pecuaria/evolucion').expect(200);
    expect(todas.body.puntos.at(-1).cabezas).toBe(250);
    await agent.get('/api/pecuaria/campos/999999/evolucion').expect(404);
  });
});
