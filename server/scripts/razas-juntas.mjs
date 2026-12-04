// Wagyu y General nunca juntos (plan 2026-12-04-raza-sin-mezcla): los potreros
// que hoy los tienen juntos (sin contar las crías al pie de su madre). Correrlo
// en una base antes de publicar la regla: si hay alguno, separarlos primero.
// Uso, desde server/: node --env-file=.env scripts/razas-juntas.mjs
import { prisma } from '../src/db.js';
import { potrerosMezclados } from '../src/pecuaria/razas.js';

try {
  const lista = await potrerosMezclados(prisma);
  console.log(`Potreros con Wagyu y General juntos: ${lista.length}`);
  for (const p of lista) console.log(`  - ${p}`);
} finally {
  await prisma.$disconnect();
}
