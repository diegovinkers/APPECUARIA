// Invariantes del stock con partidas (plan 2026-12-02-partidas-fase1).
// Uso, desde server/:
//   node --env-file=.env scripts/invariantes.mjs           controla (solo lee)
//   node --env-file=.env scripts/invariantes.mjs --probar  arma lo ya cargado en
//     una transacción, controla adentro y la deshace (no cambia nada)
// Muestra solo cantidades e ids: nunca datos de personas.
import { prisma } from '../src/db.js';
import { controlarInvariantes } from '../src/pecuaria/invariantes.js';
import { guardarHistoria, planHistoria } from '../src/pecuaria/partidas.migracion.js';

class Deshacer extends Error {}

function mostrar(titulo, { errores, movimientosControlados }) {
  console.log(`${titulo}: ${errores.length} errores (${movimientosControlados} movimientos controlados)`);
  for (const e of errores.slice(0, 30)) console.log(`  - ${e}`);
  if (errores.length > 30) console.log(`  … y ${errores.length - 30} más`);
}

try {
  if (process.argv.includes('--probar')) {
    if ((await prisma.versionStockComposicion.count()) > 0) {
      console.log('La base ya tiene composiciones: la migración de lo ya cargado no correría. Controlo lo que hay.');
      mostrar('Invariantes', await controlarInvariantes(prisma));
    } else {
      try {
        await prisma.$transaction(
          async (tx) => {
            const plan = await planHistoria(tx);
            await guardarHistoria(tx, plan);
            console.log(`Lo ya cargado: ${plan.partidas.length} partidas, ${plan.composiciones.length} composiciones, ${plan.cambios.length} cambios`);
            console.log(`Avisos: ${plan.avisos.length}`);
            for (const a of plan.avisos.slice(0, 30)) console.log(`  - ${a}`);
            mostrar('Invariantes (dentro de la prueba)', await controlarInvariantes(tx));
            throw new Deshacer();
          },
          { timeout: 600_000, maxWait: 30_000 },
        );
      } catch (e) {
        if (!(e instanceof Deshacer)) throw e;
        console.log('Prueba deshecha: la base quedó como estaba.');
      }
    }
  } else {
    mostrar('Invariantes', await controlarInvariantes(prisma));
  }
} finally {
  await prisma.$disconnect();
}
