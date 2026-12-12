// Datos al día (bloque 8 de la noche del 12/12,
// docs/superpowers/prompts/2026-12-12-cambios-noche.md): lo que mira el jefe
// pecuario para saber si en cada estancia se está anotando. Se cuenta por
// estancia, no por persona:
//   pasto     potreros con pasto anotado esta semana (lunes a domingo) y este
//             mes, de los potreros de la estancia (sin corrales ni la Manga);
//   lluvia    cuándo se anotó la última;
//   recuento  cuántos de los lotes que hoy tienen animales se contaron este mes.
// Si un dato no se anota hace varias semanas seguidas (DIAS_SIN_DATO), va
// marcado (en gris en la pantalla: sin rojo).
import { prisma } from '../db.js';
import { filtroGrupo } from './alcance.js';
import { aFecha, hoyISO } from './importaciones.service.js';
import { potrerosConPasto, semanaDe } from '../tareas/tareas.medida.js';

export const DIAS_SIN_DATO = 21;

const diasEntre = (desde, hasta) => Math.round((Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / 86_400_000);
const iso = (fecha) => (fecha ? fecha.toISOString().slice(0, 10) : null);

// La última vez que se anotó y hace cuántos días. Sin dato, o hace tres
// semanas o más: atrasado.
export function estadoDato(ultima, hoy) {
  const dias = ultima ? diasEntre(ultima, hoy) : null;
  return { ultima, dias, atrasado: dias == null || dias >= DIAS_SIN_DATO };
}

const porCampo = (filas, valor) => Object.fromEntries(filas.map((f) => [f.campoId, valor(f)]));

// Los lotes con animales hoy en cada estancia (la última foto de cada potrero,
// sin la Manga): [{ campoId, loteId }].
function lotesConAnimales(ids) {
  return prisma.$queryRaw`
    WITH ultima AS (
      SELECT DISTINCT ON (v.potrero_id) v.potrero_id, v.id
      FROM version_stock v JOIN potrero p ON p.id = v.potrero_id
      WHERE p.campo_id = ANY(${ids}::int[]) AND p.activo AND p.tipo <> 'MANGA'
      ORDER BY v.potrero_id, v.fecha DESC, v.id DESC
    )
    SELECT DISTINCT p.campo_id AS "campoId", l.lote_id AS "loteId"
    FROM ultima u
    JOIN version_stock_linea l ON l.version_id = u.id
    JOIN potrero p ON p.id = u.potrero_id
    WHERE l.cabezas > 0`;
}

// Las estancias del usuario (o una sola: campoId), con sus tres datos.
export async function datosAlDia(user, { campoId = null, hoy = hoyISO() } = {}) {
  const semana = semanaDe(hoy);
  const mes = { desde: `${hoy.slice(0, 7)}-01`, hasta: hoy };
  const campos = await prisma.campo.findMany({
    where: { ...filtroGrupo(user, 'estancias'), activo: true, ...(campoId && { id: campoId }) },
    select: { id: true, sigla: true, nombre: true },
    orderBy: [{ orden: 'asc' }, { sigla: 'asc' }],
  });
  const ids = campos.map((c) => c.id);
  if (!ids.length) return { hoy, semana, mes, estancias: [] };

  const hastaHoy = { lte: aFecha(hoy) };
  const recuento = await prisma.tipoMovimiento.findUnique({ where: { clave: 'RECUENTO' }, select: { id: true } });
  const [potreros, pastoSemana, pastoMes, ultimoPasto, ultimaLluvia, lotes, contados, ultimoRecuento] = await Promise.all([
    prisma.potrero.groupBy({ by: ['campoId'], where: { campoId: { in: ids }, activo: true, tipo: 'POTRERO' }, _count: { _all: true } }),
    potrerosConPasto(ids, semana),
    potrerosConPasto(ids, mes),
    prisma.lecturaPasto.groupBy({ by: ['campoId'], where: { campoId: { in: ids }, anulada: false, fecha: hastaHoy }, _max: { fecha: true } }),
    prisma.lecturaLluvia.groupBy({ by: ['campoId'], where: { campoId: { in: ids }, anulada: false, fecha: hastaHoy }, _max: { fecha: true } }),
    lotesConAnimales(ids),
    recuento
      ? prisma.eventoRegistro.findMany({
          where: { campoId: { in: ids }, tipoId: recuento.id, anulado: false, loteId: { not: null }, fecha: { gte: aFecha(mes.desde), lte: aFecha(hoy) } },
          select: { loteId: true },
          distinct: ['loteId'],
        })
      : [],
    recuento
      ? prisma.eventoRegistro.groupBy({ by: ['campoId'], where: { campoId: { in: ids }, tipoId: recuento.id, anulado: false, fecha: hastaHoy }, _max: { fecha: true } })
      : [],
  ]);

  const totalPotreros = porCampo(potreros, (f) => f._count._all);
  const pasto = porCampo(ultimoPasto, (f) => iso(f._max.fecha));
  const lluvia = porCampo(ultimaLluvia, (f) => iso(f._max.fecha));
  const recontado = porCampo(ultimoRecuento, (f) => iso(f._max.fecha));
  const seContaron = new Set(contados.map((c) => c.loteId));
  const lotesDe = {};
  for (const { campoId: id, loteId } of lotes) {
    const cuenta = (lotesDe[id] ??= { lotes: 0, contados: 0 });
    cuenta.lotes += 1;
    if (seContaron.has(loteId)) cuenta.contados += 1;
  }

  return {
    hoy,
    semana,
    mes,
    estancias: campos.map((c) => ({
      campo: c,
      pasto: { potreros: totalPotreros[c.id] ?? 0, semana: pastoSemana[c.id] ?? 0, mes: pastoMes[c.id] ?? 0, ...estadoDato(pasto[c.id] ?? null, hoy) },
      lluvia: estadoDato(lluvia[c.id] ?? null, hoy),
      recuento: { lotes: lotesDe[c.id]?.lotes ?? 0, contados: lotesDe[c.id]?.contados ?? 0, ...estadoDato(recontado[c.id] ?? null, hoy) },
    })),
  };
}
