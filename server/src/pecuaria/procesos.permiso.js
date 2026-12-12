// Procesos: el capataz mira, no carga (11/12,
// docs/superpowers/prompts/2026-12-11-cambios-sabado.md §4). Empezar un
// proceso y cargar sus pasos lo hace quien está en esos momentos (el jefe):
// pide pecuaria-procesos:CREAR, como crear potreros pide configurar (09/12).
// Lo mismo los eventos de reproducción que se cuelgan solos de un proceso
// abierto (entore, inseminación, embriones, fin del servicio, ecografía y
// aborto), también anotados sueltos desde Eventos.
import { prisma } from '../db.js';
import { forbidden } from '../errors.js';
import { requirePermission, tienePermiso } from '../auth/permisos.js';
import { TIPOS_REPRODUCCION } from './procesos.plantillas.js';

export const MODULO_PROCESOS = 'pecuaria-procesos';
export const cargarProcesos = requirePermission(MODULO_PROCESOS, 'CREAR');
export const cargaProcesos = (user) => tienePermiso(user, MODULO_PROCESOS, 'CREAR');

export const SOLO_QUIEN_CARGA_PROCESOS =
  'El servicio, la ecografía, la parición y el destete los carga el jefe pecuario';

// Los tipos que son pasos de un proceso: los de reproducción, más la
// parición y el destete (noche del 12/12: el capataz tampoco desteta, ni con
// proceso ni suelto).
export const TIPOS_DE_PROCESO = new Set([...TIPOS_REPRODUCCION, 'PARICION', 'DESTETE']);

// Después de validateBody(eventoSchema): un tipo de reproducción pide el permiso.
export async function eventoDeReproduccion(req, res, next) {
  if (!cargaProcesos(req.user)) {
    const tipo = await prisma.tipoMovimiento.findUnique({ where: { id: req.body.tipoId }, select: { clave: true } });
    if (tipo && TIPOS_DE_PROCESO.has(tipo.clave)) throw forbidden(SOLO_QUIEN_CARGA_PROCESOS, 'SOLO_PROCESOS');
  }
  next();
}

// Después de validateBody(movimientoSchema o multipleSchema): un destete
// suelto (mover con destete: true) también pide el permiso.
export function desteteDeProcesos(req, res, next) {
  const destete = req.body.destete === true || (req.body.pasos ?? []).some((p) => p.destete === true);
  if (destete && !cargaProcesos(req.user)) throw forbidden(SOLO_QUIEN_CARGA_PROCESOS, 'SOLO_PROCESOS');
  next();
}
