// Clima con MET Norway (cambios del sábado §9, 11/12/2026). La API de MET
// Norway va simulada: ningún test sale a internet.
import { spawnSync } from 'node:child_process';
import { describe, expect, it, vi } from 'vitest';
import { prisma } from '../src/db.js';
import { loggedAgent, useTestDatabase, usuarioCon } from './helpers.js';
import { prepararCampo } from './pecuaria-helpers.js';
import { diaEnMontevideo, lluviaDelDia, pedirPronostico, urlPronostico } from '../src/clima/metno.js';
import { actualizarPronosticos, ayerDe, preguntasDelClima } from '../src/clima/clima.service.js';

useTestDatabase();

const UA = 'app-de-prueba/1.0 contacto@ejemplo.test';
const CAPATAZ = { usuario: 'capataz.test', nombre: 'Capataz Test', password: 'capataz-password' };
const JEFE = { usuario: 'jefe.test', nombre: 'Jefe Test', password: 'jefe-password' };
const dia = (iso) => new Date(`${iso}T00:00:00Z`);

// Una serie como la de Locationforecast "compact": de a una hora y, más
// adelante, de a 6. puntos: [[hora UTC, mm de la hora siguiente, mm de las 6 siguientes?]].
const serie = (puntos) => ({
  properties: {
    timeseries: puntos.map(([time, una, seis]) => ({
      time,
      data: {
        instant: { details: {} },
        ...(una != null ? { next_1_hours: { details: { precipitation_amount: una } } } : {}),
        ...(seis != null ? { next_6_hours: { details: { precipitation_amount: seis } } } : {}),
      },
    })),
  },
});

// Todas las horas del 10/12 de Montevideo (03:00Z del 10 a 02:00Z del 11),
// más una antes y una después. Llueve 1 mm entre las 9 y las 12 de la mañana.
function dia10() {
  const puntos = [['2026-12-10T02:00:00Z', 5]];
  for (let h = 0; h < 24; h++) {
    const t = new Date(Date.UTC(2026, 11, 10, 3 + h)).toISOString();
    puntos.push([t, h >= 9 && h < 12 ? 1 : 0]);
  }
  puntos.push(['2026-12-11T03:00:00Z', 7]);
  return serie(puntos);
}

// Un fetch de mentira: guarda lo que se pidió y devuelve lo que se le diga.
function fetchFalso(respuesta = () => ({ ok: true, status: 200, json: async () => dia10() })) {
  const fn = vi.fn(async (url, opciones) => respuesta(url, opciones));
  return fn;
}

async function escenario() {
  const base = await prepararCampo();
  await prisma.campo.update({ where: { id: base.campo.id }, data: { latitud: -32.123456, longitud: -55.987654 } });
  const sinCoordenadas = await prisma.campo.create({ data: { sigla: 'SC', nombre: 'Sin Coordenadas' } });
  const feedlot = await prisma.campo.create({ data: { sigla: 'FX', nombre: 'Feedlot Ejemplo', tipo: 'CONFINAMIENTO', latitud: -33, longitud: -56 } });
  await usuarioCon(CAPATAZ, { permisos: ['pecuaria:VER', 'pecuaria:CREAR', 'tareas:VER', 'tareas:EDITAR'], campoIds: [base.campo.id] });
  await usuarioCon(JEFE, { permisos: ['pecuaria:VER', 'tareas:VER'], todas: true });
  return { ...base, sinCoordenadas, feedlot, capataz: await loggedAgent(CAPATAZ), jefe: await loggedAgent(JEFE) };
}

describe('MET Norway (puro)', () => {
  it('la dirección lleva 4 decimales, como piden', () => {
    expect(urlPronostico(-32.123456, -55.987654)).toBe('https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=-32.1235&lon=-55.9877');
  });

  it('el día de Montevideo de una hora UTC', () => {
    expect(diaEnMontevideo('2026-12-11T02:59:00Z')).toBe('2026-12-10');
    expect(diaEnMontevideo('2026-12-11T03:00:00Z')).toBe('2026-12-11');
    expect(ayerDe('2026-12-01')).toBe('2026-11-30');
  });

  it('suma solo las horas de ese día', () => {
    expect(lluviaDelDia(dia10(), '2026-12-10')).toEqual({ mm: 3, horas: 24 });
  });

  it('de a 6 horas: cuenta la parte del bloque que cae en el día', () => {
    // De las 21 a las 3 de Montevideo: 3 horas del 10 y 3 del 11.
    const s = serie([['2026-12-11T00:00:00Z', null, 6]]);
    expect(lluviaDelDia(s, '2026-12-10')).toEqual({ mm: 3, horas: 3 });
    expect(lluviaDelDia(s, '2026-12-11')).toEqual({ mm: 3, horas: 3 });
    // Donde hay dato de una hora, ese; el bloque de 6 no se cuenta dos veces.
    const juntos = serie([
      ['2026-12-10T21:00:00Z', 2, 12],
      ['2026-12-10T22:00:00Z', null, 12],
    ]);
    expect(lluviaDelDia(juntos, '2026-12-10')).toEqual({ mm: 2 + 10, horas: 6 });
  });

  it('un pronóstico sin serie es un error', () => {
    expect(() => lluviaDelDia({}, '2026-12-10')).toThrow(/serie/);
  });

  it('pide con el User-Agent; sin él, no pide', async () => {
    const fetch = fetchFalso();
    await pedirPronostico({ latitud: -32, longitud: -55, userAgent: UA, fetch });
    expect(fetch.mock.calls[0][1].headers['User-Agent']).toBe(UA);
    await expect(pedirPronostico({ latitud: -32, longitud: -55, userAgent: null, fetch })).rejects.toThrow(/CLIMA_USER_AGENT/);
    const mal = fetchFalso(() => ({ ok: false, status: 429 }));
    await expect(pedirPronostico({ latitud: -32, longitud: -55, userAgent: UA, fetch: mal })).rejects.toThrow(/429/);
  });
});

describe('el pronóstico de cada día', () => {
  it('apagado (CLIMA_ACTIVO), no pide nada', async () => {
    await escenario();
    const fetch = fetchFalso();
    expect(await actualizarPronosticos({ hoy: '2026-12-10', activo: false, userAgent: UA, fetch })).toMatchObject({ activo: false, guardadas: 0 });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('prendido: solo las estancias con coordenadas, una vez por día', async () => {
    const e = await escenario();
    const fetch = fetchFalso();
    const r = await actualizarPronosticos({ hoy: '2026-12-10', activo: true, userAgent: UA, fetch });
    expect(r).toEqual({ activo: true, guardadas: 1, errores: [] });
    // Ni el feedlot (aunque tenga coordenadas) ni la estancia sin coordenadas.
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0][0]).toContain('lat=-32.1235&lon=-55.9877');
    const filas = await prisma.lluviaPrevista.findMany();
    expect(filas).toHaveLength(1);
    expect(filas[0]).toMatchObject({ campoId: e.campo.id, horas: 24, fuente: 'MET_NORWAY' });
    expect(Number(filas[0].mm)).toBe(3);
    // La hora siguiente ya no pide.
    await actualizarPronosticos({ hoy: '2026-12-10', activo: true, userAgent: UA, fetch });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('si MET Norway falla, no guarda nada y lo vuelve a intentar la próxima vez', async () => {
    await escenario();
    const falla = fetchFalso(() => ({ ok: false, status: 503 }));
    const r = await actualizarPronosticos({ hoy: '2026-12-10', activo: true, userAgent: UA, fetch: falla });
    expect(r.errores).toEqual([{ sigla: 'EJ', error: 'MET Norway contestó 503' }]);
    expect(await prisma.lluviaPrevista.count()).toBe(0);
    const anda = fetchFalso();
    expect((await actualizarPronosticos({ hoy: '2026-12-10', activo: true, userAgent: UA, fetch: anda })).guardadas).toBe(1);
  });
});

describe('la pregunta del clima de Tareas', () => {
  it('sin dato de ayer (sin coordenadas, apagado o falló): se pregunta igual', async () => {
    const e = await escenario();
    const { body } = await e.jefe.get('/api/tareas').expect(200);
    const clima = Object.fromEntries(body.clima.map((c) => [c.campoId, c]));
    expect(clima[e.campo.id]).toEqual({ campoId: e.campo.id, preguntar: true, conPronostico: false });
    expect(clima[e.sinCoordenadas.id]).toMatchObject({ preguntar: true, conPronostico: false });
    // Los feedlots no tienen pregunta del clima.
    expect(clima[e.feedlot.id]).toBeUndefined();
  });

  it('con lo previsto para ayer: se pregunta si llega al umbral (2 mm), y nunca salen los milímetros', async () => {
    const e = await escenario();
    const hoy = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Montevideo' });
    await prisma.lluviaPrevista.create({ data: { campoId: e.campo.id, fecha: dia(ayerDe(hoy)), mm: 1.5, horas: 24 } });
    let { body } = await e.capataz.get('/api/tareas').expect(200);
    expect(body.clima).toEqual([{ campoId: e.campo.id, preguntar: false, conPronostico: true }]);
    expect(JSON.stringify(body)).not.toMatch(/"mm"|1\.5/);

    await prisma.lluviaPrevista.updateMany({ data: { mm: 2 } });
    ({ body } = await e.capataz.get('/api/tareas').expect(200));
    expect(body.clima[0].preguntar).toBe(true);

    // El umbral se cambia en Configuración.
    await e.agent.put('/api/pecuaria/parametros/CLIMA_UMBRAL_MM').send({ valor: 5 }).expect(200);
    ({ body } = await e.capataz.get('/api/tareas').expect(200));
    expect(body.clima[0].preguntar).toBe(false);
  });

  it('lo de anteayer no cuenta', async () => {
    const e = await escenario();
    await prisma.lluviaPrevista.create({ data: { campoId: e.campo.id, fecha: dia('2026-12-08'), mm: 30, horas: 24 } });
    expect(await preguntasDelClima([{ id: e.campo.id, tipo: 'ESTANCIA' }], '2026-12-10')).toEqual([{ campoId: e.campo.id, preguntar: true, conPronostico: false }]);
  });
});

describe('Configuración → Clima', () => {
  it('las estancias con sus coordenadas, el umbral y si está prendido; sin feedlots ni milímetros', async () => {
    const e = await escenario();
    await prisma.lluviaPrevista.create({ data: { campoId: e.campo.id, fecha: dia('2026-12-09'), mm: 12.5, horas: 24 } });
    const { body } = await e.agent.get('/api/pecuaria/clima').expect(200);
    expect(body).toMatchObject({ activo: false, fuente: 'MET Norway', umbralMm: 2 });
    expect(body.estancias.map((c) => c.sigla).sort()).toEqual(['EJ', 'SC']);
    expect(body.estancias.find((c) => c.sigla === 'EJ')).toEqual({
      id: e.campo.id,
      sigla: 'EJ',
      nombre: 'Estancia Ejemplo',
      latitud: -32.123456,
      longitud: -55.987654,
      ultimoDato: '2026-12-09',
    });
    expect(JSON.stringify(body)).not.toContain('12.5');
    // Quien no configura, no.
    await e.capataz.get('/api/pecuaria/clima').expect(403);
  });

  it('guardar las coordenadas (las dos o ninguna), con auditoría; los feedlots no', async () => {
    const e = await escenario();
    const { body } = await e.agent.put(`/api/pecuaria/campos/${e.sinCoordenadas.id}/coordenadas`).send({ latitud: -31.5, longitud: -54.25 }).expect(200);
    expect(body).toEqual({ id: e.sinCoordenadas.id, latitud: -31.5, longitud: -54.25 });
    const [a] = await prisma.auditoria.findMany({ where: { accion: 'CLIMA_COORDENADAS' } });
    expect(a.detalle).toEqual({ campo: 'SC', antes: { latitud: null, longitud: null }, despues: { latitud: -31.5, longitud: -54.25 } });

    const solo = await e.agent.put(`/api/pecuaria/campos/${e.sinCoordenadas.id}/coordenadas`).send({ latitud: -31.5, longitud: null }).expect(400);
    expect(solo.body.errors[0]).toMatch(/las dos/);
    await e.agent.put(`/api/pecuaria/campos/${e.sinCoordenadas.id}/coordenadas`).send({ latitud: -91, longitud: -54 }).expect(400);
    const fl = await e.agent.put(`/api/pecuaria/campos/${e.feedlot.id}/coordenadas`).send({ latitud: -33, longitud: -56 }).expect(400);
    expect(fl.body.errors[0]).toMatch(/feedlots/);
    // Borrarlas: vuelve a preguntar todos los días.
    await e.agent.put(`/api/pecuaria/campos/${e.sinCoordenadas.id}/coordenadas`).send({ latitud: null, longitud: null }).expect(200);
    expect(await prisma.campo.findUnique({ where: { id: e.sinCoordenadas.id }, select: { latitud: true } })).toEqual({ latitud: null });
    // El capataz no las cambia.
    await e.capataz.put(`/api/pecuaria/campos/${e.campo.id}/coordenadas`).send({ latitud: -30, longitud: -55 }).expect(403);
  });
});

describe('CLIMA_ACTIVO y CLIMA_USER_AGENT (config.js)', () => {
  // config.js se valida al importarse: se prueba en otro proceso.
  const cargar = (env) =>
    spawnSync(process.execPath, ['--input-type=module', '-e', "const { CLIMA } = await import('./src/config.js'); console.log(JSON.stringify(CLIMA));"], {
      cwd: new URL('..', import.meta.url),
      env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, ...env },
      encoding: 'utf8',
    });

  it('apagado por defecto; prendido pide un User-Agent con un contacto', () => {
    expect(JSON.parse(cargar({}).stdout)).toEqual({ activo: false, userAgent: null });
    expect(JSON.parse(cargar({ CLIMA_ACTIVO: 'true', CLIMA_USER_AGENT: UA }).stdout)).toEqual({ activo: true, userAgent: UA });
    const sinUA = cargar({ CLIMA_ACTIVO: 'true' });
    expect(sinUA.status).not.toBe(0);
    expect(sinUA.stderr).toMatch(/CLIMA_USER_AGENT: falta/);
    const sinContacto = cargar({ CLIMA_USER_AGENT: 'app-de-prueba/1.0' });
    expect(sinContacto.stderr).toMatch(/CLIMA_USER_AGENT: tiene que tener un contacto/);
  });
});
