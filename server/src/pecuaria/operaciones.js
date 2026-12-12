// Operaciones (docs/superpowers/specs/2026-11-30-operaciones-design.md): lo puro.
// Cada paso tiene una clase:
//   A_MANGA   llevar animales a la Manga
//   DE_MANGA  sacarlos de la Manga a un potrero
//   VIAJE     de una estancia a otra (entre campos)
//   EVENTO    un evento (vacuna, pesada, recuento...)
//   ENTRADA   compra, nacimiento...
//   SALIDA    venta, muerte...
//   MOVIMIENTO un movimiento derecho (o un aparte dentro de la Manga)
//   PROCESO   una carga de un proceso

export const EN_LA_MANGA = 'En la Manga';

// Las estancias de una operación: la de origen y todas las de destino (una
// operación puede repartir desde la Manga a varias; Diego, 01/12). Sin repetir.
export function estanciasDe(op) {
  return [...new Set([op.campoId, op.campoDestinoId, ...(op.camposDestino ?? [])].filter((c) => c != null))];
}

// La lista de destinos con uno más (sin repetir; el de origen no cuenta).
export function conDestino(op, campoId) {
  const lista = op.camposDestino ?? [];
  return campoId == null || campoId === op.campoId || lista.includes(campoId) ? lista : [...lista, campoId];
}
const DE_PASO = new Set(['A_MANGA', 'DE_MANGA']);

// El título de la operación: lo primero que no sea entrar o salir de la Manga
// (el evento, la compra, el viaje...); si no hay, "En la Manga".
export function tituloDe({ pasos }) {
  const principal = (pasos ?? []).find((p) => p && !DE_PASO.has(p.clase) && p.nombre);
  return principal ? principal.nombre.slice(0, 80) : EN_LA_MANGA;
}

const lista = (partes) => (partes.length <= 1 ? partes.join('') : `${partes.slice(0, -1).join(', ')} y ${partes[partes.length - 1]}`);

// El aviso de que la Manga ya tiene animales de otras operaciones.
// grupos: [{ operacionId, lotes: [{ cabezas, categoria }] }]. null si no hay nada.
export function textoAvisoManga(grupos) {
  const frases = (grupos ?? [])
    .filter((g) => g.lotes?.some((l) => l.cabezas > 0))
    .map((g) => {
      const porCategoria = new Map();
      for (const l of g.lotes) if (l.cabezas > 0) porCategoria.set(l.categoria, (porCategoria.get(l.categoria) ?? 0) + l.cabezas);
      const partes = [...porCategoria].map(([categoria, cabezas]) => `${cabezas} ${categoria}`);
      return `En la Manga ya hay ${lista(partes)} de otro trabajo`;
    });
  return frases.length ? frases.join('. ') : null;
}

// El nombre de un paso de entrada: "Entrada (compra)" (12/12: "entraron", nunca "llegaron").
export const nombreEntrada = (tipo) => `Entrada (${tipo.nombre.toLowerCase()})`;
export const nombreViaje = (origen, destino) => `Entre campos · ${origen} → ${destino}`;
