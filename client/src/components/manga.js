// La Manga y las operaciones en el "+" (operaciones, fase 3:
// docs/superpowers/plans/2026-12-01-operaciones-fase3-mas.md). Lo puro.

export const esManga = (potrero) => potrero?.tipo === 'MANGA';

// Las estancias y granjas tienen Manga; los feedlots no.
export const llevaManga = (campo) => campo?.tipo === 'ESTANCIA' || campo?.tipo === 'GRANJA';

// "¿Por la Manga o derecho?" ya no recuerda la última respuesta: arranca sin
// nada marcado y se contesta cada vez (revisión del 11/12).

const conParams = (ruta, params) => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v != null && v !== '') q.set(k, String(v));
  return `${ruta}?${q}`;
};

// El primer paso por la Manga: llevar el lote (o una parte) a la Manga.
// sigue: lo que se eligió en el "+" ('mover', 'categoria', 'salida:VENTA'...),
// para seguir con eso ya en la Manga.
export const rutaAManga = ({ potreroId, loteId, sigue, operacionId }) =>
  conParams('/pecuaria/mover', { potrero: potreroId, lote: loteId, manga: 1, sigue, operacion: operacionId });

// Una entrada (compra, nacimiento...) por la Manga: no pide potrero.
export const rutaEntradaManga = ({ campoId, tipo, operacionId }) =>
  conParams('/pecuaria/registrar', { efecto: 'ENTRA', manga: 1, campo: campoId, tipo, operacion: operacionId });

// Después de llevarlos a la Manga, lo que se eligió en el "+", ya en la Manga.
// null si no hay nada que seguir.
export function siguienteEnManga(sigue, { mangaId, loteId }) {
  if (!sigue || !mangaId || !loteId) return null;
  if (sigue === 'mover') return conParams('/pecuaria/mover', { potrero: mangaId, lote: loteId });
  if (sigue === 'categoria') return conParams('/pecuaria/mover', { potrero: mangaId, lote: loteId, cambio: 'categoria' });
  if (sigue.startsWith('salida:')) return conParams('/pecuaria/registrar', { efecto: 'SALE', potrero: mangaId, lote: loteId, tipo: sigue.slice(7) });
  return null;
}

// Qué viene después, para el aviso ("Ahora, a dónde van.").
export function textoSigue(sigue) {
  if (sigue === 'mover') return 'Ahora, a dónde van (o apartalos ahí).';
  if (sigue === 'categoria') return 'Ahora, la categoría nueva.';
  if (sigue?.startsWith('salida:')) return 'Ahora, la salida.';
  return '';
}

// A dónde ir después de registrar un paso: si fue parte de una operación de
// varios pasos (por la Manga, entre campos), a su ficha; si no, `porDefecto`.
export function rutaDespues(operacion, porDefecto) {
  if (operacion && operacion.tipo && operacion.tipo !== 'SIMPLE') return `/pecuaria/operaciones/${operacion.id}`;
  return porDefecto;
}

// "Quedan 100 en la Manga." ('' si se cerró o fue derecho).
export function textoSigueAbierta(operacion) {
  if (!operacion || operacion.estado !== 'ABIERTA' || !operacion.cabezasEnManga) return '';
  return `Quedan ${operacion.cabezasEnManga.toLocaleString('es-UY')} en la Manga.`;
}

// El día de una operación, "11/12": de la fecha ('AAAA-MM-DD') o, si no hay,
// del momento en que se abrió (con la hora de Montevideo).
function diaCorto(op) {
  const f = op?.fecha ?? op?.creadoEn ?? op?.abierta ?? null;
  if (!f) return '';
  const texto = String(f);
  const dia = texto.includes('T') ? new Date(texto).toLocaleDateString('sv-SE', { timeZone: 'America/Montevideo' }) : texto.slice(0, 10);
  const [, m, d] = dia.split('-');
  return d && m ? `${d}/${m}` : '';
}

// La palabra "operación" no se ve en pantalla (noche del 12/12): cada una se
// nombra por lo que se hizo. "Pesada en la Manga del 11/12", "Manga del
// 11/12" (todavía no se hizo nada), "Traslado EG → ER del 11/12",
// "Movimiento múltiple del 11/12", "Reversión del 11/12".
export function nombreOperacion(op) {
  if (!op) return 'Manga';
  const dia = diaCorto(op);
  const del = dia ? ` del ${dia}` : '';
  const titulo = op.titulo && op.titulo !== 'En la Manga' ? op.titulo.replace(/^Entre campos · /, 'Traslado ') : null;
  const porManga = op.porManga === true || op.tipo === 'MANGA';
  if (porManga && !(titulo && /Manga/.test(titulo))) return titulo ? `${titulo} en la Manga${del}` : `Manga${del}`;
  return `${titulo ?? 'Movimiento'}${del}`;
}

// "hoy", "ayer", "hace 3 d" (desde: 'AAAA-MM-DD'; hoy: lo mismo).
export function textoDesde(desde, hoy) {
  if (!desde || !hoy) return '';
  const dias = Math.round((Date.parse(`${hoy}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / 86_400_000);
  if (dias <= 0) return 'desde hoy';
  if (dias === 1) return 'desde ayer';
  return `hace ${dias} d`;
}

// Inicio (11/12): "desde las 09:40" (hoy), "desde ayer 09:40" o "desde el
// 09/12 09:40", con la hora de Montevideo en que se abrió la operación.
export function textoDesdeHora(momento, hoy) {
  if (!momento) return '';
  const d = new Date(momento);
  const zona = { timeZone: 'America/Montevideo' };
  const dia = d.toLocaleDateString('sv-SE', zona);
  const hora = d.toLocaleTimeString('es-UY', { ...zona, hour: '2-digit', minute: '2-digit', hour12: false });
  const dias = Math.round((Date.parse(`${hoy}T00:00:00Z`) - Date.parse(`${dia}T00:00:00Z`)) / 86_400_000);
  if (dias <= 0) return `desde las ${hora}`;
  if (dias === 1) return `desde ayer ${hora}`;
  return `desde el ${dia.slice(8, 10)}/${dia.slice(5, 7)} ${hora}`;
}

// "120 Terneros · 12 Vacas" (lotes: [{ categoria, cabezas }]).
export function textoEnLaManga(lotes) {
  const porCategoria = new Map();
  for (const l of lotes ?? []) if (l.cabezas > 0) porCategoria.set(l.categoria, (porCategoria.get(l.categoria) ?? 0) + l.cabezas);
  return [...porCategoria].map(([categoria, cabezas]) => `${cabezas.toLocaleString('es-UY')} ${categoria}`).join(' · ');
}

// Las operaciones abiertas con animales en la Manga, de lo que devuelve
// GET /campos/:id/manga (uno) o GET /manga (una lista).
// → [{ id, titulo, campo, desde, abierta, cabezas, lotes, texto }] (abierta:
// cuándo se abrió la operación, con la hora).
export function operacionesAbiertas(mangas) {
  const lista = Array.isArray(mangas) ? mangas : mangas ? [mangas] : [];
  const res = [];
  for (const m of lista) {
    for (const g of m.operaciones ?? []) {
      if (!g.operacion || g.operacion.estado !== 'ABIERTA' || !g.cabezas) continue;
      res.push({
        id: g.operacion.id,
        titulo: g.operacion.titulo,
        campo: m.campo,
        desde: g.desde,
        abierta: g.operacion.creadoEn ?? null,
        cabezas: g.cabezas,
        lotes: (g.lotes ?? []).length,
        texto: textoEnLaManga(g.lotes),
      });
    }
  }
  return res;
}
