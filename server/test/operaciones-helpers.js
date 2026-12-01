// Escenario de las operaciones (docs/superpowers/plans/2026-11-30-operaciones-fase2-servidor.md):
// EJ con 8.1 (120 Terneros), 12 y P 55 vacíos y su Manga; OT con P4 y su Manga.
import { prisma } from '../src/db.js';
import { asegurarMangas } from '../src/pecuaria/manga.js';
import { prepararCampo } from './pecuaria-helpers.js';

export const quiet = () => {};

export async function prepararOperaciones() {
  const base = await prepararCampo();
  const { potrero: P81, lote } = await base.potrero('8.1', { hectareas: 50, usoNombre: 'Campo natural', lotes: [['Terneros 8.1', 'Terneros', 120, 180]] });
  const { potrero: P12 } = await base.potrero('12', { hectareas: 30, usoNombre: 'Campo natural' });
  const { potrero: P55 } = await base.potrero('P 55', { hectareas: 40, usoNombre: 'Campo natural' });
  const otro = await prisma.campo.create({ data: { sigla: 'OT', nombre: 'Estancia Otra', orden: 2 } });
  const P4 = await prisma.potrero.create({ data: { campoId: otro.id, nombre: 'P4', hectareas: 60 } });
  await asegurarMangas(prisma, quiet);
  const mangaEJ = await prisma.potrero.findFirst({ where: { campoId: base.campo.id, tipo: 'MANGA' } });
  const mangaOT = await prisma.potrero.findFirst({ where: { campoId: otro.id, tipo: 'MANGA' } });
  return { ...base, otro, P81, P12, P55, P4, A: lote['Terneros 8.1'], mangaEJ, mangaOT };
}

// Las líneas de la última versión del potrero: [[lote, categoría, cabezas]], ordenadas.
export async function stock(potreroId) {
  const v = await prisma.versionStock.findFirst({
    where: { potreroId },
    orderBy: [{ fecha: 'desc' }, { id: 'desc' }],
    include: { lineas: { include: { lote: true, categoria: true } } },
  });
  return (v?.lineas ?? [])
    .filter((l) => l.cabezas > 0)
    .map((l) => [l.lote.nombre, l.categoria.nombre, l.cabezas])
    .sort((a, b) => a[0].localeCompare(b[0]));
}

export const tipoPorClave = (clave) => prisma.tipoMovimiento.findFirst({ where: { clave } });
