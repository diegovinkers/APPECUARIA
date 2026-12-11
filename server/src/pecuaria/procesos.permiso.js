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
  'Los eventos de reproducción (entore, inseminación, embriones, fin del servicio, ecografía y aborto) los carga quien maneja los procesos';

// Después de validateBody(eventoSchema): un tipo de reproducción pide el permiso.
export async function eventoDeReproduccion(req, res, next) {
  if (!cargaProcesos(req.user)) {
    const tipo = await prisma.tipoMovimiento.findUnique({ where: { id: req.body.tipoId }, select: { clave: true } });
    if (tipo && TIPOS_REPRODUCCION.has(tipo.clave)) throw forbidden(SOLO_QUIEN_CARGA_PROCESOS, 'SOLO_PROCESOS');
  }
  next();
}
