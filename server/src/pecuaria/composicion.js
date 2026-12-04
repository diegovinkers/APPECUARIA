// Composición de los lotes por partida (plan 2026-12-02-partidas-fase1,
// docs/PECUARIA.md §11). Todo puro: sin base.
//
// Una composición es una lista [{ partidaId, cabezas, estimado }]: de qué
// partidas son las cabezas de una línea de la foto. estimado = salió de un
// reparto proporcional (no se sabía de qué partida eran).
//
// Una línea de la foto: { loteId, categoriaId, cabezas, composicion }.

export class ErrorComposicion extends Error {}

const ordenar = (comp) => [...comp].sort((a, b) => a.partidaId - b.partidaId);

export const total = (comp) => (comp ?? []).reduce((s, c) => s + c.cabezas, 0);

// Junta los renglones de la misma partida y saca los que quedan en 0.
export function normalizar(comp) {
  const por = new Map();
  for (const c of comp ?? []) {
    if (!Number.isInteger(c.cabezas)) throw new ErrorComposicion('Las cabezas tienen que ser un número entero');
    const prev = por.get(c.partidaId);
    por.set(c.partidaId, {
      partidaId: c.partidaId,
      cabezas: (prev?.cabezas ?? 0) + c.cabezas,
      estimado: Boolean(prev?.estimado || c.estimado),
    });
  }
  return ordenar([...por.values()].filter((c) => c.cabezas !== 0));
}

// La composición tiene que sumar las cabezas de la línea, sin negativos.
export function validar(comp, cabezas) {
  const n = normalizar(comp);
  if (n.some((c) => c.cabezas < 0)) throw new ErrorComposicion('Una partida quedaría con cabezas negativas');
  const suma = total(n);
  if (suma !== cabezas) throw new ErrorComposicion(`La composición suma ${suma} y el lote tiene ${cabezas}`);
  return n;
}

export const sumar = (a, b) => normalizar([...(a ?? []), ...(b ?? [])]);

export function restar(a, b) {
  const n = normalizar([...(a ?? []), ...(b ?? []).map((c) => ({ ...c, cabezas: -c.cabezas, estimado: false }))]);
  if (n.some((c) => c.cabezas < 0)) throw new ErrorComposicion('Se sacan más cabezas de una partida que las que tiene');
  // Lo que queda conserva la marca de estimado de lo que había.
  const antes = new Map((a ?? []).map((c) => [c.partidaId, c.estimado]));
  return n.map((c) => ({ ...c, estimado: Boolean(antes.get(c.partidaId) || c.estimado) }));
}

// Cuántas cabezas de cada partida se van, si se van `cabezas` de la composición.
//   aMano: [{ partidaId, cabezas }] si el usuario dice de cuáles (exacto).
// Sin aMano: proporcional con resto mayor; los empates, a la partida más vieja
// (id menor). Con una sola partida, o si se van todas, es exacto (conserva la
// marca de lo que había); si no, lo que se va y lo que queda, estimado.
// Devuelve { sale, queda }.
export function repartir(comp, cabezas, aMano = null) {
  const base = normalizar(comp);
  const disponible = total(base);
  if (!Number.isInteger(cabezas) || cabezas < 0) throw new ErrorComposicion('Las cabezas tienen que ser un número entero positivo');
  if (cabezas > disponible) throw new ErrorComposicion(`Se quieren sacar ${cabezas} y hay ${disponible}`);

  let sale;
  if (aMano) {
    const pedido = normalizar(aMano.map((c) => ({ partidaId: c.partidaId, cabezas: c.cabezas })));
    if (total(pedido) !== cabezas) throw new ErrorComposicion(`El reparto suma ${total(pedido)} y salen ${cabezas}`);
    const hay = new Map(base.map((c) => [c.partidaId, c]));
    sale = pedido.map((p) => {
      const h = hay.get(p.partidaId);
      if (!h) throw new ErrorComposicion('El lote no tiene animales de esa partida');
      if (p.cabezas > h.cabezas) throw new ErrorComposicion('Se sacan más cabezas de una partida que las que tiene');
      return { partidaId: p.partidaId, cabezas: p.cabezas, estimado: h.estimado };
    });
  } else if (cabezas === disponible || base.length <= 1) {
    sale = base.map((c) => ({ ...c, cabezas: cabezas === disponible ? c.cabezas : cabezas }));
  } else {
    sale = proporcional(base, cabezas).map((c) => ({ ...c, estimado: true }));
    // Si se adivinó cuáles se van, también se adivinó cuáles quedan.
    sale = normalizar(sale);
    return { sale, queda: restar(base, sale).map((c) => ({ ...c, estimado: true })) };
  }
  sale = normalizar(sale);
  return { sale, queda: restar(base, sale) };
}

// Reparte `n` cabezas entre las partidas, proporcional a lo que tiene cada una
// (resto mayor; los empates, a la partida más vieja).
function proporcional(base, n) {
  const disponible = total(base);
  const cuotas = base.map((c) => {
    const exacta = (n * c.cabezas) / disponible;
    return { c, piso: Math.floor(exacta), resto: exacta - Math.floor(exacta) };
  });
  let falta = n - cuotas.reduce((s, q) => s + q.piso, 0);
  for (const q of [...cuotas].sort((x, y) => y.resto - x.resto || x.c.partidaId - y.c.partidaId)) {
    if (falta === 0) break;
    q.piso += 1;
    falta -= 1;
  }
  return cuotas.map((q) => ({ partidaId: q.c.partidaId, cabezas: q.piso }));
}

// Un recuento que da más cabezas de las que había: no se sabe de qué partida
// son las que aparecieron, se suman proporcional (decisión de Diego, 02/12).
// Con una sola partida es exacto; con varias, todo queda estimado.
export function agrandar(comp, cabezas) {
  const base = normalizar(comp);
  const extra = cabezas - total(base);
  if (!base.length) throw new ErrorComposicion('No se sabe de qué partidas son los animales');
  if (extra < 0) throw new ErrorComposicion(`Hay ${total(base)} y quedarían ${cabezas}: eso es sacar, no sumar`);
  if (base.length === 1) return [{ ...base[0], cabezas }];
  const mas = new Map(proporcional(base, extra).map((c) => [c.partidaId, c.cabezas]));
  return base.map((c) => ({ partidaId: c.partidaId, cabezas: c.cabezas + (mas.get(c.partidaId) ?? 0), estimado: true }));
}

// El detalle de un cambio: en qué se diferencia la foto de después de la de
// antes (las dos de un mismo potrero), por lote, partida y categoría.
// Devuelve [{ loteId, partidaId, categoriaId, cabezas (con signo), estimado }].
export function diferencia(lineasAntes, lineasDespues) {
  const delta = new Map();
  const acumular = (lineas, signo) => {
    for (const l of lineas ?? []) {
      for (const c of l.composicion ?? []) {
        const k = `${l.loteId}|${c.partidaId}|${l.categoriaId}`;
        const prev = delta.get(k) ?? { loteId: l.loteId, partidaId: c.partidaId, categoriaId: l.categoriaId, cabezas: 0, estimado: false };
        prev.cabezas += signo * c.cabezas;
        if (signo > 0) prev.estimado = prev.estimado || Boolean(c.estimado);
        delta.set(k, prev);
      }
    }
  };
  acumular(lineasAntes, -1);
  acumular(lineasDespues, +1);
  return [...delta.values()]
    .filter((d) => d.cabezas !== 0)
    .sort((a, b) => a.loteId - b.loteId || a.partidaId - b.partidaId || a.categoriaId - b.categoriaId);
}

// Sumar todos los detalles de un potrero tiene que dar su foto: por lote,
// partida y categoría. Devuelve las líneas (sin las de 0).
export function reconstruir(cambios) {
  const por = new Map();
  for (const d of cambios ?? []) {
    const k = `${d.loteId}|${d.partidaId}|${d.categoriaId}`;
    por.set(k, (por.get(k) ?? 0) + d.cabezas);
  }
  return [...por.entries()]
    .filter(([, n]) => n !== 0)
    .map(([k, cabezas]) => {
      const [loteId, partidaId, categoriaId] = k.split('|').map(Number);
      return { loteId, partidaId, categoriaId, cabezas };
    })
    .sort((a, b) => a.loteId - b.loteId || a.partidaId - b.partidaId || a.categoriaId - b.categoriaId);
}

// La foto aplanada igual que reconstruir(), para compararlas.
export function aplanar(lineas) {
  return reconstruir(diferencia([], lineas));
}

// La etiqueta corta de una composición, para ver en cada lote (fase 2):
//   - por zafra de los animales: "30 del 26 y 10 del 27";
//   - sin zafra: "sin dato" (lo que ya estaba), "comprados", "traídos";
//   - "≈" delante del número que salió de un reparto proporcional;
//   - un solo grupo, sin números ("del 26"); lo que ya estaba sin ningún dato
//     no se muestra (null): es lo de todos los lotes cargados hasta hoy.
// partidas: Map partidaId → { origen, zafra: { nombre } | null, loteInicialId? }.
const SIN_ZAFRA = { COMPRADO: 'comprados', TRASLADO: 'traídos', NACIDO: 'nacidos' };
const orden = (t) => (t.startsWith('del ') ? 0 : t === 'sin dato' ? 2 : 1);
const conY = (textos) => (textos.length === 1 ? textos[0] : `${textos.slice(0, -1).join(', ')} y ${textos.at(-1)}`);

// Agrupa una composición para mostrarla: [{ t: 'del 26', n, estimado, sinDato }],
// primero las zafras, después lo comprado o traído y al final lo que no tiene dato.
export function gruposDePartidas(comp, partidas) {
  const grupos = new Map();
  for (const c of normalizar(comp)) {
    const p = partidas.get(c.partidaId);
    const yaEstaban = p?.origen === 'EXISTENCIA_INICIAL';
    const texto = p?.zafra?.nombre ? `del ${p.zafra.nombre}` : yaEstaban || !p ? 'sin dato' : SIN_ZAFRA[p.origen] ?? 'sin dato';
    const g = grupos.get(texto) ?? { t: texto, n: 0, estimado: false, sinDato: texto === 'sin dato' };
    g.n += c.cabezas;
    g.estimado ||= Boolean(c.estimado);
    grupos.set(texto, g);
  }
  return [...grupos.values()].sort((a, b) => orden(a.t) - orden(b.t) || a.t.localeCompare(b.t));
}

// "30 del 26 y 10 del 27" ("≈" en lo estimado).
export const textoDeGrupos = (partes) => conY(partes.map((p) => `${p.estimado ? '≈' : ''}${p.n} ${p.t}`));

export function etiqueta(comp, partidas) {
  const partes = gruposDePartidas(comp, partidas);
  if (!partes.length) return null;
  if (partes.length === 1) return partes[0].sinDato ? null : partes[0].t;
  return textoDeGrupos(partes);
}
