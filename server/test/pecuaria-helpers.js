// Arma un campo ficticio (EJ) con potreros, usos y lotes, directo en la base.
import { expect } from 'vitest';
import { prisma } from '../src/db.js';
import { seedPecuaria } from '../src/seed/seed.js';
import { crearVersion, zafraYNumero } from '../src/pecuaria/lotes.js';
import { controlarInvariantes } from '../src/pecuaria/invariantes.js';
import { ALICE, PECUARIA_TODO, loggedAgent, usuarioCon } from './helpers.js';

export const dia = (iso) => new Date(`${iso}T00:00:00Z`);

// La zafra y el número de un lote creado directo en la base (como los pone la
// app: el que sigue en la zafra de hoy).
export async function numeroDeLote(fecha = null) {
  const { zafraId, numero } = await zafraYNumero(prisma, fecha);
  return { zafraId, numero };
}
// Un nombre automático cualquiera ("26-07"). El número exacto se prueba en
// pecuaria-nombres-lote.test.js; los demás tests buscan el lote por lo que es.
export const AUTO = expect.stringMatching(/^\d{2}-\d{2,}$/);
// El último lote creado que cumple (una parte, un lote nuevo): por dónde está,
// de dónde salió (raizId) o qué categoría tiene.
export const ultimoLote = (where = {}) => prisma.lote.findFirst({ where, orderBy: { id: 'desc' } });
// Un lote de un proceso por lo que es hoy en el proceso: su rol (VIENTRES,
// PRENADAS, VACIAS, PARIDAS, CRIAS, LIBRES…) y, si hace falta, el mes, la
// categoría, el potrero o de qué lote salió. El último que cumple.
export async function loteDelProceso(procesoId, rol, { mes, categoria, potreroId, raizId, activo = true } = {}) {
  const pl = await prisma.procesoLote.findFirst({
    where: {
      procesoId,
      rol,
      ...(mes && { mes }),
      lote: {
        ...(activo != null && { activo }),
        ...(categoria && { categoria: { nombre: categoria } }),
        ...(potreroId && { potreroId }),
        ...(raizId && { raizId }),
      },
    },
    orderBy: { id: 'desc' },
    include: { lote: true },
  });
  return pl?.lote ?? null;
}
export const hoy = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Montevideo' });

export async function prepararCampo() {
  await seedPecuaria(prisma, () => {});
  await usuarioCon(ALICE, { permisos: PECUARIA_TODO, todas: true });
  const agent = await loggedAgent(ALICE);
  const cat = Object.fromEntries((await prisma.categoria.findMany()).map((c) => [c.nombre, c.id]));
  const uso = Object.fromEntries((await prisma.usoSuelo.findMany()).map((u) => [u.nombre, u.id]));
  const campo = await prisma.campo.create({ data: { sigla: 'EJ', nombre: 'Estancia Ejemplo' } });

  // lotes: [[nombre, categoría, cabezas, peso]]. Crea el potrero, su uso y una
  // versión de stock con esos lotes. Devuelve { potrero, lote: { nombre: lote } }.
  async function potrero(nombre, { hectareas = null, tipo = 'POTRERO', usoNombre, fecha = '2026-11-13', lotes = [] } = {}) {
    const p = await prisma.potrero.create({
      data: { campoId: campo.id, nombre, tipo, hectareas, hectareasAConfirmar: hectareas == null },
    });
    if (usoNombre) await prisma.potreroUso.create({ data: { potreroId: p.id, usoSueloId: uso[usoNombre], desde: dia('2026-11-01') } });
    const lote = {};
    // [nombre, categoría, cabezas, peso, { de }]: con `de` (un lote), es un
    // grupo de ese lote (lotes en grupos): lleva su nombre, zafra y número.
    for (const [nombreLote, categoria, , , opciones] of lotes) {
      const de = opciones?.de;
      lote[nombreLote] = await prisma.lote.create({
        data: de
          ? { campoId: campo.id, potreroId: p.id, categoriaId: cat[categoria], nombre: de.nombre, raizId: de.id, zafraId: de.zafraId, numero: de.numero }
          : { ...(await numeroDeLote()), campoId: campo.id, potreroId: p.id, categoriaId: cat[categoria], nombre: nombreLote },
      });
    }
    if (lotes.length) {
      // Como la planilla: por crearVersion (cada lote, su existencia inicial).
      await crearVersion(prisma, {
        potreroId: p.id,
        fecha: dia(fecha),
        origen: 'PLANILLA',
        usuarioId: null,
        lineas: lotes.map(([nombreLote, categoria, cabezas, peso]) => ({
          loteId: lote[nombreLote].id,
          categoriaId: cat[categoria],
          cabezas,
          pesoPromedioKg: peso,
        })),
      });
    }
    return { potrero: p, lote };
  }

  return { agent, campo, cat, uso, potrero };
}

export const auditoria = (accion) => prisma.auditoria.findMany({ where: { accion }, orderBy: { id: 'asc' } });

// Las invariantes del stock con partidas (src/pecuaria/invariantes.js): la
// prueba de punta a punta del plan 2026-12-02-partidas-fase1.
export async function sinErroresDeStock() {
  expect((await controlarInvariantes(prisma)).errores).toEqual([]);
}
