// R1/R4 al salir de la Manga (operaciones, fase 5; diseño 2026-11-30 §6.7).
// En la Manga se aparta: preñadas, vacías y sin ecografiar pueden estar juntas
// ahí. Cuando una parte sale a un potrero, no puede quedar con otro estado del
// mismo proceso que no conviva con el suyo (como al ecografiar derecho).
// Archivo aparte para que movimientos.service lo use sin importar procesos.service.
import { conviven, nombreEstado } from './procesos.calculos.js';

// Las vacías que se fueron a engorde salen del proceso (LIBRES, con fecha de
// salida), pero mientras el proceso siga abierto cuentan como "vacías para
// engorde": si no, al salir de la Manga podrían quedar con las preñadas.
const ROLES_QUE_CUENTAN = [{ hasta: null, rol: { not: 'LIBRES' } }, { rol: 'LIBRES', destino: 'INVERNADA' }];

const estadoDe = (pl) => (pl.rol === 'LIBRES' ? 'VACIAS:INVERNADA' : pl.rol === 'VACIAS' && pl.destino ? `VACIAS:${pl.destino}` : pl.rol);

// null si no hay problema; si no, el texto del error.
//   db: prisma o la transacción; loteId: el lote que sale; potreroId: adonde va.
export async function mezclaDeProcesoAlLlegar(db, loteId, potreroId) {
  const roles = await db.procesoLote.findMany({
    where: { loteId, proceso: { estado: 'ABIERTO' }, OR: ROLES_QUE_CUENTAN },
    select: { procesoId: true, rol: true, destino: true, proceso: { select: { nombre: true } } },
  });
  for (const r of roles) {
    const otros = await db.procesoLote.findMany({
      where: { procesoId: r.procesoId, loteId: { not: loteId }, lote: { activo: true, potreroId }, OR: ROLES_QUE_CUENTAN },
      select: { rol: true, destino: true },
    });
    const estado = estadoDe(r);
    const choca = [...new Set(otros.map(estadoDe))].find((e) => !conviven(estado, e));
    if (choca) {
      return `Las ${nombreEstado(estado)} del proceso ${r.proceso.nombre} no pueden quedar con las ${nombreEstado(choca)}: en el campo no se distinguen. Elegí otro potrero`;
    }
  }
  return null;
}
