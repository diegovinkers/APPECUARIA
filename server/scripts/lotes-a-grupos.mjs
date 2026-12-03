// Lotes en grupos, fase 3: lo ya cargado pasa a la regla nueva
// (src/pecuaria/grupos.migracion.js). Uso, desde server/:
//   node --env-file=.env scripts/lotes-a-grupos.mjs --probar   lo hace en una
//     transacción, muestra los conteos y la deshace (no cambia nada)
//   node --env-file=.env scripts/lotes-a-grupos.mjs            lo hace de verdad
// Muestra solo cantidades e ids: nunca datos de personas.
import { prisma } from '../src/db.js';
import { pasarAGrupos } from '../src/pecuaria/grupos.migracion.js';

class Deshacer extends Error {}
const probar = process.argv.includes('--probar');

function mostrar(r) {
  console.log(`Cabezas: ${r.antes.cabezas} antes y ${r.despues.cabezas} después (${r.potreros} potreros y ${r.categorias} categorías: iguales uno por uno)`);
  console.log(`Lotes (con número): ${r.antes.lotes} antes y ${r.despues.lotes} después (con animales: ${r.antes.lotesActivos} y ${r.despues.lotesActivos})`);
  console.log(`Grupos de un lote: ${r.antes.grupos} antes y ${r.despues.grupos} después (con animales: ${r.antes.gruposActivos} y ${r.despues.gruposActivos})`);
  const nuevos = r.lotes.filter((l) => l.comoLoteNuevo).length;
  console.log(`Pasan a ser grupos de su lote: ${r.lotes.length} (${r.lotes.length - nuevos} partes y ${nuevos} creados "como lote nuevo")`);
  console.log(`Grupos iguales que se juntan: ${r.juntados.length} (en ${new Set(r.juntados.map((j) => j.potreroId)).size} potreros)`);
  console.log(`Errores del stock que ya estaban antes: ${r.erroresDeAntes} (ninguno nuevo)`);
}

try {
  await prisma.$transaction(
    async (tx) => {
      const r = await pasarAGrupos(tx);
      mostrar(r);
      if (probar) throw new Deshacer();
    },
    { timeout: 600_000, maxWait: 30_000 },
  );
  console.log('Hecho.');
} catch (e) {
  if (!(e instanceof Deshacer)) throw e;
  console.log('Prueba deshecha: la base quedó como estaba.');
} finally {
  await prisma.$disconnect();
}
