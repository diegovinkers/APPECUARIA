// Completar una partida (plan 2026-12-02-partidas-fase2, paso 2): la carga
// firme. Lo que es "no sé" (origen de lo que ya estaba, zafra, nacimiento,
// fecha de compra) se completa cuando se sabe. Una partida no cambia nunca
// salvo eso (fase 1): un dato ya cargado lo corrige solo el superadmin, con
// motivo, y queda en la auditoría.
import { prisma } from '../db.js';
import { badRequest, forbidden, notFound, parseId } from '../errors.js';
import { zafraDe } from './lotes.js';
import { PARTIDA_SELECT, describirPartida, faltaDe } from './partidas.vista.js';

const iso = (d) => (d ? d.toISOString().slice(0, 10) : null);
const aFecha = (s) => new Date(`${s}T00:00:00Z`);

// Lo que se puede mostrar y comparar de una partida.
const foto = (p) => ({
  origen: p.origen,
  zafra: p.zafra?.nombre ?? null,
  nacimientoDesde: iso(p.nacimientoDesde),
  nacimientoHasta: iso(p.nacimientoHasta),
  fechaCompra: iso(p.fechaCompra),
});

async function zafraId(tx, nombre) {
  const anio = 2000 + Number(nombre);
  await tx.$executeRaw`INSERT INTO zafra (nombre, inicio, fin) VALUES (${nombre}, ${`${anio}-07-01`}::date, ${`${anio + 1}-06-30`}::date) ON CONFLICT (nombre) DO NOTHING`;
  const [{ id }] = await tx.$queryRaw`SELECT id FROM zafra WHERE nombre = ${nombre}`;
  return id;
}

// ¿La partida es de ese lote? (está hoy en su composición, o es su existencia inicial)
async function esDelLote(tx, loteId, partidaId) {
  const lote = await tx.lote.findUnique({ where: { id: loteId }, select: { id: true, potreroId: true } });
  if (!lote) throw notFound('Lote no encontrado');
  const v = await tx.versionStock.findFirst({ where: { potreroId: lote.potreroId }, orderBy: [{ fecha: 'desc' }, { id: 'desc' }], select: { id: true } });
  const enLaFoto = v && (await tx.versionStockComposicion.findFirst({ where: { partidaId, linea: { versionId: v.id, loteId } }, select: { lineaId: true } }));
  const p = await tx.partida.findUnique({ where: { id: partidaId }, select: { loteInicialId: true } });
  if (!p) throw notFound('Partida no encontrada');
  if (!enLaFoto && p.loteInicialId !== loteId) throw notFound('Esa partida no está en este lote');
}

// cambio: { origen?, zafra?, nacimientoDesde?, nacimientoHasta?, fechaCompra?, motivo? }
// usuario: { id, esSuperadmin }. Devuelve { partida, antes, despues, corrige }.
export async function completarPartida(loteIdTexto, partidaIdTexto, cambio, usuario) {
  const loteId = parseId(loteIdTexto);
  const partidaId = parseId(partidaIdTexto);
  if (!loteId) throw notFound('Lote no encontrado');
  if (!partidaId) throw notFound('Partida no encontrada');
  return prisma.$transaction(async (tx) => {
    await esDelLote(tx, loteId, partidaId);
    await tx.$queryRaw`SELECT id FROM partida WHERE id = ${partidaId} FOR UPDATE`;
    const p = await tx.partida.findUnique({ where: { id: partidaId }, select: PARTIDA_SELECT });
    const antes = foto(p);

    // Lo nuevo, campo por campo.
    const nuevo = { ...antes };
    if (cambio.origen !== undefined) {
      if (p.loteInicialId == null) throw badRequest('El origen solo se completa en lo que ya estaba (nacidos acá o comprados)');
      nuevo.origen = cambio.origen;
    }
    if (cambio.nacimientoDesde !== undefined) {
      nuevo.nacimientoDesde = cambio.nacimientoDesde;
      nuevo.nacimientoHasta = cambio.nacimientoHasta ?? cambio.nacimientoDesde;
    }
    if (cambio.fechaCompra !== undefined) {
      if (nuevo.origen !== 'COMPRADO') throw badRequest('La fecha de compra va solo en animales comprados');
      nuevo.fechaCompra = cambio.fechaCompra;
    }
    if (cambio.zafra !== undefined) nuevo.zafra = cambio.zafra;
    // Sin zafra y con el nacimiento dentro de una sola zafra: sale de ahí.
    if (!nuevo.zafra && nuevo.nacimientoDesde && zafraDe(nuevo.nacimientoDesde).nombre === zafraDe(nuevo.nacimientoHasta).nombre) {
      nuevo.zafra = zafraDe(nuevo.nacimientoDesde).nombre;
    }
    if (nuevo.zafra && nuevo.nacimientoDesde) {
      const z = zafraDe(nuevo.nacimientoDesde);
      if (z.nombre !== nuevo.zafra || nuevo.nacimientoHasta > z.fin) {
        throw badRequest(`El nacimiento no es de la zafra ${nuevo.zafra} (va del 01/07/20${nuevo.zafra} al 30/06/20${String(Number(nuevo.zafra) + 1).padStart(2, '0')})`);
      }
    }

    // Qué cambia: completar lo que era "no sé" lo puede cualquiera con EDITAR;
    // pisar un dato que ya estaba, solo el superadmin con motivo.
    const claves = Object.keys(nuevo).filter((k) => nuevo[k] !== antes[k]);
    if (!claves.length) throw badRequest('No hay nada para cambiar');
    const pisa = claves.filter((k) => (k === 'origen' ? antes.origen !== 'EXISTENCIA_INICIAL' : antes[k] != null));
    if (pisa.length) {
      if (!usuario.esSuperadmin) throw forbidden('Ese dato ya está cargado: lo corrige solo el superadministrador, con motivo');
      if (!cambio.motivo) throw badRequest('Escribí el motivo de la corrección');
    }

    const certeza = nuevo.nacimientoDesde ? (nuevo.nacimientoDesde === nuevo.nacimientoHasta ? 'REAL' : 'ESTIMADA') : null;
    const guardada = await tx.partida.update({
      where: { id: partidaId },
      data: {
        origen: nuevo.origen,
        zafraId: nuevo.zafra ? await zafraId(tx, nuevo.zafra) : null,
        nacimientoDesde: nuevo.nacimientoDesde ? aFecha(nuevo.nacimientoDesde) : null,
        nacimientoHasta: nuevo.nacimientoHasta ? aFecha(nuevo.nacimientoHasta) : null,
        certeza,
        ...(claves.some((k) => k.startsWith('nacimiento')) && { fuente: 'ANOTADO' }),
        fechaCompra: nuevo.fechaCompra ? aFecha(nuevo.fechaCompra) : null,
      },
      select: PARTIDA_SELECT,
    });
    const soloClaves = (o) => Object.fromEntries(claves.map((k) => [k, o[k]]));
    return {
      partida: { id: guardada.id, ...foto(guardada), texto: describirPartida(guardada), falta: faltaDe(guardada) },
      auditoria: { loteId, partidaId, antes: soloClaves(antes), despues: soloClaves(nuevo), ...(pisa.length && { corrige: pisa, motivo: cambio.motivo }) },
    };
  });
}
