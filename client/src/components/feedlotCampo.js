// Al feedlot y Sacar a campo (diseño 2026-12-07-feedlot-y-campo): lo puro de
// la pantalla, el "+" y las fichas.
import { cabezasPorCategoria, formatNumero } from './pecuaria';

export const ENTRADA = 'ENTRADA';
export const SALIDA = 'SALIDA';
export const NOMBRE = { ENTRADA: 'Al feedlot', SALIDA: 'Sacar a campo' };
export const esFeedlot = (campo) => campo?.tipo === 'CONFINAMIENTO';

// Las rutas de las dos acciones (las dos abren la misma pantalla; la dirección
// la dice el servidor según dónde está el lote).
export const rutaAlFeedlot = (loteId) => `/pecuaria/al-feedlot?lote=${loteId}`;
export const rutaSacarACampo = (loteId) => `/pecuaria/sacar-a-campo?lote=${loteId}`;
export const rutaFeedlot = (direccion, loteId) => (direccion === SALIDA ? rutaSacarACampo(loteId) : rutaAlFeedlot(loteId));

// Los feedlots activos de una estancia, de los campos que ve el usuario.
export const feedlotsDe = (campos, estancia) => (estancia ? (campos ?? []).filter((c) => esFeedlot(c) && c.activo !== false && c.estanciaId === estancia.id) : []);
// La estancia de un feedlot (si el usuario la ve).
export const estanciaDe = (campos, feedlot) => (esFeedlot(feedlot) && feedlot.estanciaId != null ? ((campos ?? []).find((c) => c.id === feedlot.estanciaId && c.activo !== false) ?? null) : null);
// ¿Tiene pareja (estancia con su feedlot, o feedlot con su estancia) que el usuario ve?
export const tienePareja = (campos, campo) => (esFeedlot(campo) ? Boolean(estanciaDe(campos, campo)) : feedlotsDe(campos, campo).length > 0);

// ¿Los campos (ids) son una estancia y sus feedlots, y el usuario los ve a
// todos? Como exigirDeshacer del servidor: entonces puede deshacer una
// operación que tocó los dos lados aunque no vea todas las estancias.
export function esFamiliaVisible(campos, ids) {
  const unicos = [...new Set(ids.filter((id) => id != null))];
  if (unicos.length < 2) return true;
  const lista = unicos.map((id) => (campos ?? []).find((c) => c.id === id));
  if (lista.some((c) => !c)) return false;
  return new Set(lista.map((c) => (esFeedlot(c) && c.estanciaId != null ? c.estanciaId : c.id))).size === 1;
}

// La acción entre este campo y su pareja: ENTRADA (una estancia con feedlot:
// "Al feedlot"), SALIDA (un feedlot con estancia: "Sacar a campo") o null.
export function direccionDe(campos, campoId) {
  const campo = (campos ?? []).find((c) => c.id === campoId);
  if (!campo || !tienePareja(campos, campo)) return null;
  return esFeedlot(campo) ? SALIDA : ENTRADA;
}

// ¿Esta acción del "+" va con este campo? Al feedlot, en una estancia con
// feedlot; Sacar a campo, en un feedlot con estancia. Las demás, siempre.
export function accionVaEn(accion, campos, campo) {
  if (accion.pareja === 'estancia') return Boolean(campo) && !esFeedlot(campo) && tienePareja(campos, campo);
  if (accion.pareja === 'feedlot') return esFeedlot(campo) && tienePareja(campos, campo);
  return true;
}

// Las acciones del "+" para lo elegido arriba: un campo, o un grupo entero
// ("Todas las estancias" / "Todos los feedlots": van si alguno del grupo sirve).
// En un feedlot, "Mover de potrero" se llama "Mover de corral".
export function accionesPara(acciones, { campos, campo, camposDelGrupo, esFeedlot: enFeedlot }) {
  const candidatos = campo ? [campo] : (camposDelGrupo ?? []);
  return acciones
    .filter((a) => !a.pareja || candidatos.some((c) => accionVaEn(a, campos, c)))
    .map((a) => (a.clave === 'mover' && enFeedlot ? { ...a, texto: 'Mover de corral', pregunta: '¿De qué corral salen?' } : a));
}

// Los corrales para elegir: los vacíos primero, después por nombre.
const orden = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });
export function ordenarDestinos(potreros, direccion) {
  const vacio = (p) => (p.stock?.cabezas ?? 0) === 0;
  return [...(potreros ?? [])].sort((a, b) => (direccion === ENTRADA ? vacio(b) - vacio(a) : 0) || orden.compare(a.nombre, b.nombre));
}

// "C 3 · 98 Novillos 1-2" / "C 5 · vacío" / "12 · 40 Vacas · Campo natural".
export function textoDestino(p, direccion) {
  const que = cabezasPorCategoria(p.stock?.lotes);
  if (direccion === ENTRADA) return `${p.nombre} · ${que}`;
  return `${p.nombre} · ${que}${p.usoActual?.nombre ? ` · ${p.usoActual.nombre}` : ''}`;
}

const numero = (texto) => {
  const n = Number(String(texto).replace(',', '.'));
  return texto !== '' && Number.isFinite(n) && n > 0 ? n : null;
};

// Lo que la pantalla manda (null si falta algo). f: lo elegido en la pantalla.
// destino: id de un potrero/corral, 'manga' (quedan en la Manga) o ''.
export function cuerpoFeedlot(f, { direccion, lote, causa }) {
  const cabezas = Number.parseInt(f.cabezas, 10) || 0;
  if (!lote || !causa || cabezas < 1 || cabezas > lote.cabezas) return null;
  const aLaManga = f.porManga && f.destino === 'manga';
  if (!aLaManga && !f.destino) return null;
  if (causa.pideNota && !f.nota.trim()) return null;
  const peso = numero(f.peso);
  if (direccion === ENTRADA && causa.pidePeso && peso == null) return null;
  return {
    direccion,
    loteOrigenId: lote.id,
    cabezas,
    causaId: causa.id,
    ...(f.porManga && { porManga: true }),
    ...(!aLaManga && { destinoPotreroId: Number(f.destino) }),
    ...(peso != null && { pesoPromedioKg: peso }),
    ...(f.categoriaId && { categoriaId: Number(f.categoriaId) }),
    ...(f.pastoOrigen && { pastoOrigen: f.pastoOrigen }),
    ...(f.pastoDestino && !aLaManga && { pastoDestino: f.pastoDestino }),
    ...(f.fecha && { fecha: f.fecha }),
    ...(f.nota.trim() && { nota: f.nota.trim() }),
  };
}

// A dónde ir al confirmar: por la Manga, a la operación; derecho, a la ficha
// del corral (al feedlot) o del potrero (a campo).
export function rutaAlTerminar(data) {
  // Por la Manga, o la operación sigue abierta (quedan otros lotes en la Manga).
  const viaManga = (data.pasos?.length ?? 0) > 1 || data.movimiento?.enLaManga || data.operacion?.estado === 'ABIERTA';
  if (viaManga && data.operacion?.id) return `/pecuaria/operaciones/${data.operacion.id}`;
  return `/pecuaria/potreros/${data.movimiento.potreroDestinoId}`;
}

// El aviso de arriba al terminar.
export function textoListo(data) {
  const m = data.movimiento;
  const base = `Listo: ${formatNumero(m.cabezas)} cabezas de ${m.potreroOrigen} a ${m.enLaManga ? 'la Manga' : m.potreroDestino}`;
  if (data.direccion === SALIDA && data.encierre?.texto) return `${base}. ${data.encierre.texto}.`;
  return `${base} (${data.causa.nombre}).`;
}

// --- En el Historial y las fichas ---

export const CLAVES = ['ENTRADA_FEEDLOT', 'SALIDA_FEEDLOT'];
export const esMovimientoFeedlot = (m) => CLAVES.includes(m?.tipo?.clave);
// El color de cada uno: al feedlot, el del corral; a campo, el del pasto.
export const COLOR = { ENTRADA_FEEDLOT: 'bg-amber-500/15 text-amber-900', SALIDA_FEEDLOT: 'bg-lime-500/15 text-lime-800' };

const kg = (n) => `${String(n).replace('.', ',')} kg`;

// El resultado del encierre (como en el servidor, feedlot.movimientos.js):
// "85 días en el corral · entraron con 180 kg, salen con 290 kg · +110 kg por
// cabeza · GMD 1,29 kg/día". Con el peso estimado, "≈". null si no hay datos.
export function textoEncierre(e) {
  if (!e || e.fechaSalida == null) return null;
  const aprox = e.estimado ? '≈' : '';
  const partes = [];
  if (e.dias != null) partes.push(`${e.dias} ${e.dias === 1 ? 'día' : 'días'} en el corral`);
  if (e.pesoEntradaKg != null && e.pesoSalidaKg != null) partes.push(`entraron con ${kg(e.pesoEntradaKg)}, salen con ${aprox}${kg(e.pesoSalidaKg)}`);
  else if (e.pesoSalidaKg != null) partes.push(`salen con ${aprox}${kg(e.pesoSalidaKg)}`);
  if (e.kgGanados != null) partes.push(`${e.kgGanados >= 0 ? '+' : ''}${aprox}${kg(e.kgGanados)} por cabeza`);
  if (e.gmdKg != null) partes.push(`GMD ${aprox}${String(e.gmdKg).replace('.', ',')} kg/día`);
  return partes.join(' · ') || null;
}

// Corto, para una línea: "+110 kg · GMD 1,29" (null si no hay).
export function resultadoCorto(e) {
  if (!e || e.fechaSalida == null) return null;
  const aprox = e.estimado ? '≈' : '';
  const partes = [];
  if (e.kgGanados != null) partes.push(`${e.kgGanados >= 0 ? '+' : ''}${aprox}${kg(e.kgGanados)}`);
  if (e.gmdKg != null) partes.push(`GMD ${aprox}${String(e.gmdKg).replace('.', ',')}`);
  return partes.join(' · ') || null;
}
