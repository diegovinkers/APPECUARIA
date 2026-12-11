// Clima con MET Norway (cambios del sábado §9, 11/12/2026).
//
// Una vez por día, para cada estancia con coordenadas, se guarda la lluvia
// prevista de ese día (lluvia_prevista), al lado de lo que se anota
// (lectura_lluvia), para compararlos más adelante. La lluvia prevista NUNCA
// sale de la API: solo decide si Tareas hace la pregunta del clima (Diego,
// 30/11: si ven un estimado, lo copian). Si lo previsto para ayer llega al
// umbral (CLIMA_UMBRAL_MM, 2 mm), se pregunta. Sin coordenadas, con el clima
// apagado (CLIMA_ACTIVO) o si la consulta falló, se pregunta todos los días.
import { prisma } from '../db.js';
import { CLIMA } from '../config.js';
import { badRequest, notFound, parseId } from '../errors.js';
import { filtroCampos } from '../pecuaria/alcance.js';
import { aFecha, fechaISO, hoyISO } from '../pecuaria/importaciones.service.js';
import { lluviaDelDia, pedirPronostico } from './metno.js';

export const FUENTE = 'MET_NORWAY';
export const UMBRAL_CLAVE = 'CLIMA_UMBRAL_MM';
export const UMBRAL_POR_DEFECTO = 2;
const DIA_MS = 24 * 60 * 60 * 1000;

// Los feedlots no llevan clima: el de su estancia.
const esEstancia = (c) => c.tipo !== 'CONFINAMIENTO';
const numero = (d) => (d == null ? null : Number(d));

export const ayerDe = (iso) => fechaISO(new Date(aFecha(iso).getTime() - DIA_MS));

export async function umbralMm(db = prisma) {
  const p = await db.parametro.findUnique({ where: { clave: UMBRAL_CLAVE }, select: { valor: true } });
  return p ? Number(p.valor) : UMBRAL_POR_DEFECTO;
}

// Pide el pronóstico de hoy para las estancias con coordenadas que todavía no
// lo tienen. Se llama cada hora: la primera vez después de medianoche lo pide;
// si MET Norway falla, se vuelve a intentar en la hora siguiente. De a una
// estancia por vez (pocas consultas, como piden).
export async function actualizarPronosticos({ hoy = hoyISO(), activo = CLIMA.activo, userAgent = CLIMA.userAgent, fetch } = {}) {
  if (!activo) return { activo: false, guardadas: 0, errores: [] };
  const fecha = aFecha(hoy);
  const campos = await prisma.campo.findMany({
    where: {
      activo: true,
      tipo: { not: 'CONFINAMIENTO' },
      latitud: { not: null },
      longitud: { not: null },
      lluviasPrevistas: { none: { fecha } },
    },
    select: { id: true, sigla: true, latitud: true, longitud: true },
    orderBy: { id: 'asc' },
  });
  let guardadas = 0;
  const errores = [];
  for (const c of campos) {
    try {
      const pronostico = await pedirPronostico({ latitud: Number(c.latitud), longitud: Number(c.longitud), userAgent, fetch });
      const { mm, horas } = lluviaDelDia(pronostico, hoy);
      if (!horas) throw new Error('El pronóstico no trae horas de hoy');
      await prisma.lluviaPrevista.upsert({
        where: { campoId_fecha: { campoId: c.id, fecha } },
        create: { campoId: c.id, fecha, mm, horas, fuente: FUENTE },
        update: {},
      });
      guardadas++;
    } catch (error) {
      errores.push({ sigla: c.sigla, error: error.message });
    }
  }
  return { activo: true, guardadas, errores };
}

// Para Tareas: por cada estancia, si hoy se pregunta. Sin milímetros.
// conPronostico: hubo un dato de ayer que decidió (si no, se pregunta igual).
export async function preguntasDelClima(campos, hoy = hoyISO()) {
  const estancias = campos.filter(esEstancia);
  if (!estancias.length) return [];
  const [previstas, umbral] = await Promise.all([
    prisma.lluviaPrevista.findMany({
      where: { campoId: { in: estancias.map((c) => c.id) }, fecha: aFecha(ayerDe(hoy)) },
      select: { campoId: true, mm: true },
    }),
    umbralMm(),
  ]);
  const porCampo = new Map(previstas.map((p) => [p.campoId, Number(p.mm)]));
  return estancias.map((c) => {
    const mm = porCampo.get(c.id);
    return { campoId: c.id, preguntar: mm == null ? true : mm >= umbral, conPronostico: mm != null };
  });
}

// Configuración → Clima: las estancias del usuario con sus coordenadas, el
// umbral, si las consultas están prendidas y la fecha del último dato (sin
// milímetros).
export async function configuracionClima(user) {
  const campos = await prisma.campo.findMany({
    where: { ...filtroCampos(user), activo: true, tipo: { not: 'CONFINAMIENTO' } },
    select: { id: true, sigla: true, nombre: true, latitud: true, longitud: true },
    orderBy: [{ orden: 'asc' }, { sigla: 'asc' }],
  });
  const [ultimos, umbral] = await Promise.all([
    campos.length
      ? prisma.lluviaPrevista.groupBy({ by: ['campoId'], where: { campoId: { in: campos.map((c) => c.id) } }, _max: { fecha: true } })
      : [],
    umbralMm(),
  ]);
  const ultimo = new Map(ultimos.map((u) => [u.campoId, fechaISO(u._max.fecha)]));
  return {
    activo: CLIMA.activo,
    fuente: 'MET Norway',
    umbralMm: umbral,
    estancias: campos.map((c) => ({
      id: c.id,
      sigla: c.sigla,
      nombre: c.nombre,
      latitud: numero(c.latitud),
      longitud: numero(c.longitud),
      ultimoDato: ultimo.get(c.id) ?? null,
    })),
  };
}

// Las coordenadas de una estancia (las dos, o ninguna). Devuelve { antes, despues }.
export async function guardarCoordenadas(campoId, { latitud, longitud }) {
  const id = parseId(campoId);
  const campo = id && (await prisma.campo.findUnique({ where: { id }, select: { id: true, sigla: true, nombre: true, tipo: true, latitud: true, longitud: true } }));
  if (!campo) throw notFound('Campo no encontrado');
  if (!esEstancia(campo)) throw badRequest('Los feedlots no llevan coordenadas: el clima es el de su estancia');
  const despues = await prisma.campo.update({
    where: { id },
    data: { latitud, longitud },
    select: { id: true, sigla: true, nombre: true, latitud: true, longitud: true },
  });
  const coords = (c) => ({ latitud: numero(c.latitud), longitud: numero(c.longitud) });
  return { campo: { id, sigla: campo.sigla, nombre: campo.nombre }, antes: coords(campo), despues: coords(despues) };
}
