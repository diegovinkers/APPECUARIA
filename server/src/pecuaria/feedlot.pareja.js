// Cada feedlot es de una estancia (diseño 2026-12-07-feedlot-y-campo): FEG es
// de La Gateada, FELS de La Seda. Se siguen mostrando aparte (Resumen,
// Corrales, "Todos los feedlots"), pero entre los dos se mueve con "Al
// feedlot" y "Sacar a campo", no con "Mover entre campos".
import { badRequest } from '../errors.js';

export const DIRECCION = { ENTRADA: 'ENTRADA', SALIDA: 'SALIDA' };
// El tipo de movimiento de cada dirección (seed/pecuaria.catalog.js).
export const TIPO_DE_DIRECCION = { ENTRADA: 'ENTRADA_FEEDLOT', SALIDA: 'SALIDA_FEEDLOT' };
export const CLAVES_FEEDLOT = Object.values(TIPO_DE_DIRECCION);
export const NOMBRE_DIRECCION = { ENTRADA: 'Al feedlot', SALIDA: 'Sacar a campo' };
// El motivo que pide el peso de entrada (engorde: sin peso no hay GMD) y los
// "Otro", que piden la nota.
export const CAUSA_ENGORDE = 'FE-001';
export const CAUSAS_OTRO = ['FE-009', 'FS-009'];

export const esFeedlot = (campo) => campo?.tipo === 'CONFINAMIENTO';

// Función pura: la dirección entre dos campos, o null si no son pareja (una
// estancia y su feedlot). ENTRADA: de la estancia a su feedlot; SALIDA: del
// feedlot a su estancia. campos: { id, tipo, estanciaId }.
export function direccionEntre(origen, destino) {
  if (!origen || !destino || origen.id === destino.id) return null;
  if (esFeedlot(destino) && !esFeedlot(origen) && destino.estanciaId === origen.id) return DIRECCION.ENTRADA;
  if (esFeedlot(origen) && !esFeedlot(destino) && origen.estanciaId === destino.id) return DIRECCION.SALIDA;
  return null;
}

// Función pura: ¿todas esas estancias son una estancia y sus feedlots?
// campos: [{ id, tipo, estanciaId }].
export function mismaFamilia(campos) {
  const raices = new Set(campos.map((c) => (esFeedlot(c) && c.estanciaId != null ? c.estanciaId : c.id)));
  return raices.size === 1;
}

const campoSelect = { id: true, sigla: true, nombre: true, tipo: true, estanciaId: true, activo: true };

// La dirección entre dos campos, por id (null si no son pareja).
export async function direccionEntreIds(db, origenId, destinoId) {
  if (origenId == null || destinoId == null || origenId === destinoId) return null;
  const [o, d] = await Promise.all([
    db.campo.findUnique({ where: { id: origenId }, select: campoSelect }),
    db.campo.findUnique({ where: { id: destinoId }, select: campoSelect }),
  ]);
  return direccionEntre(o, d);
}

// El otro lado de un campo: de una estancia, sus feedlots activos; de un
// feedlot, su estancia. [] si no tiene.
export async function parejaDe(db, campoId) {
  const campo = await db.campo.findUnique({ where: { id: campoId }, select: campoSelect });
  if (!campo) return { campo: null, otros: [] };
  if (esFeedlot(campo)) {
    const estancia = campo.estanciaId != null ? await db.campo.findUnique({ where: { id: campo.estanciaId }, select: campoSelect }) : null;
    return { campo, otros: estancia?.activo ? [estancia] : [] };
  }
  const feedlots = await db.campo.findMany({ where: { estanciaId: campo.id, tipo: 'CONFINAMIENTO', activo: true }, select: campoSelect, orderBy: [{ orden: 'asc' }, { sigla: 'asc' }] });
  return { campo, otros: feedlots };
}

// ¿Son una estancia y sus feedlots? (por ids)
export async function mismaFamiliaIds(db, ids) {
  const unicos = [...new Set(ids)];
  if (unicos.length < 2) return true;
  const campos = await db.campo.findMany({ where: { id: { in: unicos } }, select: campoSelect });
  return campos.length === unicos.length && mismaFamilia(campos);
}

// El mensaje para quien intenta mover entre una estancia y su feedlot por el
// camino equivocado (Mover de potrero o Mover entre campos).
export const usarFeedlot = (direccion, campo) =>
  direccion === DIRECCION.ENTRADA
    ? `${campo.nombre} es el feedlot de esta estancia: para llevarlos a un corral, usá "Al feedlot"`
    : `Para sacarlos del feedlot a ${campo.nombre}, usá "Sacar a campo"`;

// Al crear o editar un campo: la estancia de un feedlot tiene que ser una
// estancia (o granja) activa; un campo que no es feedlot no tiene estancia.
// datos: lo que llega (tipo y estanciaId); antes: el campo como estaba.
export async function controlarEstanciaDelFeedlot(db, datos, antes = null) {
  const tipo = datos.tipo ?? antes?.tipo ?? 'ESTANCIA';
  if (tipo !== 'CONFINAMIENTO') {
    if (datos.estanciaId != null) throw badRequest('Solo un feedlot es de una estancia');
    return antes?.estanciaId != null ? { estanciaId: null } : {};
  }
  if (datos.estanciaId === undefined) return {};
  if (datos.estanciaId === null) return { estanciaId: null };
  if (antes && datos.estanciaId === antes.id) throw badRequest('Un feedlot no puede ser de sí mismo');
  const estancia = await db.campo.findUnique({ where: { id: datos.estanciaId }, select: campoSelect });
  if (!estancia) throw badRequest('La estancia del feedlot no existe');
  if (esFeedlot(estancia)) throw badRequest('Un feedlot tiene que ser de una estancia, no de otro feedlot');
  if (!estancia.activo) throw badRequest(`${estancia.nombre} está desactivada`);
  return { estanciaId: estancia.id };
}
