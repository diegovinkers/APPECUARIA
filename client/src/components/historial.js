// Historial (fase 3 de las mejoras de diseño, 02/12/2026): cómo se lee cada
// fila. Lo puro, para probarlo sin pantalla.
//
// Una fila por cosa que pasó (lista aprobada por Diego, 02/12;
// docs/superpowers/specs/2026-12-02-mejoras-diseno-propuesta.md §2):
//   - un movimiento suelto (derecho, un paso);
//   - una operación de varios pasos (por la Manga, múltiple, entre campos, la
//     carga de un proceso), con sus pasos en el detalle;
//   - una carga de eventos suelta (una vacuna a 3 lotes es una fila).
// Las reversiones no tienen fila: lo revertido queda tachado, "revertida".
//
// La columna Movimiento dice qué pasó, nunca "Lote entero" ni "Proceso":
// "Cambio de potrero", "Cambio de categoría", "Compra", "Traslado a La Seda";
// una operación con eventos, los eventos (hasta 2 y "+N"); un proceso, la
// etapa (y el proceso, chico, debajo).
// La columna Dónde: "origen → destino", con la Manga solo si pasaron por ahí y
// a lo sumo tres lugares (más de dos potreros: "3 potreros").

// "01/12" si es de este año; si no, "01/01/27".
export function fechaHistorial(iso, hoy = new Date().toLocaleDateString('sv-SE')) {
  if (!iso) return '—';
  const [a, m, d] = iso.split('-');
  return a === hoy.slice(0, 4) ? `${d}/${m}` : `${d}/${m}/${a.slice(2)}`;
}

const unicos = (lista) => [...new Set(lista.filter((x) => x != null && x !== '' && x !== '—'))];

export const lugarDe = (p) =>
  p ? { id: p.id, nombre: p.nombre, manga: p.tipo === 'MANGA', campoId: p.campoId ?? null, sigla: p.campo?.sigla ?? null } : null;

// Un lado del recorrido: un potrero, dos ("8.1, 8.2"), o más ("3 potreros").
function grupo(lista) {
  if (lista.length <= 2) return lista;
  return [{ id: `n${lista.length}`, nombre: `${lista.length} potreros`, varios: true, campoId: lista[0].campoId, sigla: lista[0].sigla }];
}

// Las partes del recorrido, en orden, para dibujarlas o escribirlas:
// [{ tipo: 'lugar', lugar } | { tipo: 'flecha' } | { tipo: 'coma' }].
//   origenes, manga, destinos: lo que pasó;
//   quieto: un evento o un cambio de categoría (no se movieron: sin flecha).
export function partesRecorrido({ origenes = [], manga = null, destinos = [], quieto = false }) {
  const partes = [];
  const poner = (lista) =>
    lista.forEach((l, i) => {
      if (i) partes.push({ tipo: 'coma' });
      partes.push({ tipo: 'lugar', lugar: l });
    });
  const o = grupo(origenes);
  const d = grupo(destinos);
  poner(o);
  if (quieto) return partes;
  if (manga) {
    if (o.length) partes.push({ tipo: 'flecha' });
    partes.push({ tipo: 'lugar', lugar: { ...manga, manga: true } });
  }
  if (d.length) {
    if (o.length || manga) partes.push({ tipo: 'flecha' });
    else partes.push({ tipo: 'flecha', antes: true });
    poner(d);
  } else if (o.length && !manga) {
    partes.push({ tipo: 'flecha', despues: true });
  }
  return partes;
}

// La sigla de la estancia va adelante del primer lugar y cada vez que cambia
// de estancia. Con una estancia elegida (campoId), solo en los de otra.
export function conSiglas(partes, campoId = null) {
  let anterior = null;
  return partes.map((p) => {
    if (p.tipo !== 'lugar') return p;
    const { lugar } = p;
    const deOtra = campoId == null || (lugar.campoId != null && lugar.campoId !== campoId);
    const sigla = deOtra && lugar.sigla && lugar.campoId !== anterior ? lugar.sigla : null;
    anterior = lugar.campoId;
    return { ...p, sigla };
  });
}

// El recorrido escrito: "EJ P 9 → Manga → P 9" (para el título, el orden y las pruebas).
export function textoRecorrido(partes) {
  const texto = partes
    .map((p) => (p.tipo === 'lugar' ? `${p.sigla ? `${p.sigla} ` : ''}${p.lugar.manga ? 'Manga' : p.lugar.nombre}` : p.tipo === 'coma' ? ',' : '→'))
    .join(' ')
    .replace(/ ,/g, ',');
  return texto || '—';
}

// Qué pasó, para la columna Movimiento.
const NOMBRE_MODO = { SUMAR: 'Cambio de potrero', NUEVO: 'Cambio de potrero', ENTERO: 'Cambio de potrero', CATEGORIA: 'Cambio de categoría' };
export function nombreMovimiento(m) {
  // Al feedlot / Sacar a campo (07/12) se llaman así.
  if (m.modo === 'ENTRADA' || m.modo === 'SALIDA' || ['DESTETE', 'ENTRADA_FEEDLOT', 'SALIDA_FEEDLOT'].includes(m.tipo?.clave)) return m.tipo.nombre;
  if (m.tipo?.clave === 'ENTRE_CAMPOS') return 'Traslado';
  return NOMBRE_MODO[m.modo] ?? m.tipo?.nombre ?? 'Movimiento';
}

// Hasta dos nombres y "+N" ("Vacuna aftosa · Pesada +1").
export function nombresCortos(nombres) {
  const [a, b, ...resto] = nombres;
  return [a, b].filter(Boolean).join(' · ') + (resto.length ? ` +${resto.length}` : '');
}

// El nombre de una operación (resumen que manda el servidor, historial.js).
export function nombreOperacion(op) {
  const traslado = op.tipo === 'ENTRE_CAMPOS' ? [`Traslado${op.destinoTraslado ? ` a ${op.destinoTraslado}` : ''}`] : [];
  // Al feedlot / Sacar a campo (07/12): el título dice el motivo ("Al feedlot · Engorde").
  if (op.tipo === 'FEEDLOT' && op.titulo) {
    const resto = (op.movimientos ?? []).filter((n) => !op.titulo.startsWith(n));
    return nombresCortos(unicos([op.titulo, ...(op.eventos ?? []), ...resto]));
  }
  const nombres = unicos([...traslado, op.etapa, ...(op.eventos ?? []), ...(op.movimientos ?? [])]);
  if (nombres.length) return nombresCortos(nombres);
  return `Cambio de potrero${op.cantidadLotes > 1 ? ` (${op.cantidadLotes} lotes)` : ''}`;
}

const categoriaDe = (m) =>
  m.categoriaOrigen && m.categoriaDestino && m.categoriaOrigen !== m.categoriaDestino
    ? `${m.categoriaOrigen} → ${m.categoriaDestino}`
    : (m.categoriaOrigen ?? m.categoriaDestino ?? null);

const estanciasDe = (partes) =>
  unicos(partes.filter((p) => p.tipo === 'lugar').map((p) => p.lugar.sigla)).join(' → ');

// Es una reversión (no tiene fila propia: lo revertido queda tachado).
const esReversion = (x) => x.modo === 'REVERSION' || x.operacion?.tipo === 'REVERSION';
// Va en la fila de su operación (las de un paso, SIMPLE, van sueltas).
const opDe = (x, operaciones) => (x.operacion && operaciones[x.operacion.id] ? operaciones[x.operacion.id] : null);

// Una fila de un movimiento suelto.
function filaMovimiento(m, campoId) {
  const o = lugarDe(m.potreroOrigen);
  const d = lugarDe(m.potreroDestino);
  const quieto = o && d && o.id === d.id;
  const partes = conSiglas(partesRecorrido({ origenes: o ? [o] : [], destinos: d && !quieto ? [d] : [], quieto }), campoId);
  return {
    clave: `m${m.id}`,
    m,
    fecha: m.fecha,
    creadoEn: m.creadoEn,
    tipo: nombreMovimiento(m),
    sub: categoriaDe(m) ?? '',
    partes,
    donde: textoRecorrido(partes),
    estancia: estanciasDe(partes),
    lotes: unicos([m.loteOrigen?.nombre, m.loteDestino?.nombre]).join(', '),
    cabezas: m.cabezas,
    signo: m.modo === 'ENTRADA' ? '+' : m.modo === 'SALIDA' ? '−' : '',
    peso: m.pesoPromedioKg ?? null,
    usuario: m.usuario ?? '',
    revertido: Boolean(m.revertido),
    puedeRevertir: Boolean(m.puedeRevertir),
    nota: m.nota,
    guia: m.guia ?? '',
  };
}

// Una fila de una operación de varios pasos.
function filaOperacion(op, items, campoId) {
  const primero = [...items].sort((a, b) => (a.fecha ?? '').localeCompare(b.fecha ?? '') || String(a.creadoEn).localeCompare(String(b.creadoEn)))[0];
  const partes = conSiglas(partesRecorrido(op.recorrido), campoId);
  const conMov = items.filter((x) => x.modo);
  return {
    clave: `o${op.id}`,
    op,
    pasos: op.pasos,
    fecha: primero.fecha,
    creadoEn: primero.creadoEn,
    tipo: nombreOperacion(op),
    proceso: op.proceso?.nombre ?? null,
    sub: [op.proceso?.nombre, op.categorias?.join(', ')].filter(Boolean).join(' · '),
    partes,
    donde: textoRecorrido(partes),
    estancia: (op.estancias ?? []).join(' → '),
    lotes: (op.lotes ?? []).join(', '),
    cabezas: op.cabezas,
    signo: '',
    peso: conMov.length === 1 ? (conMov[0].pesoPromedioKg ?? null) : null,
    usuario: primero.usuario ?? '',
    revertido: Boolean(op.revertida),
    puedeRevertir: Boolean(op.puedeRevertir),
    nota: items.find((x) => x.nota)?.nota ?? null,
    guia: unicos(conMov.map((m) => m.guia)).join(', '),
  };
}

// La segunda línea de una carga de eventos: el proceso, el dato y las
// categorías, sin repetir una categoría que ya dice el nombre del proceso
// ("Servicio 2026-27 · Vacas paridas", no "… · Vacas paridas · Vacas paridas").
export function subDeEventos(proceso, dato, categorias = []) {
  const ya = [proceso, dato].filter(Boolean).join(' ').toLowerCase();
  const cats = categorias.filter((c) => c && !ya.includes(c.toLowerCase()));
  return [proceso, dato, cats.join(', ')].filter(Boolean).join(' · ');
}

// Una fila de una carga de eventos suelta (lo que se anotó junto).
function filaEventos(lista, campoId) {
  const eventos = [...lista].sort((a, b) => a.id - b.id);
  const [e] = eventos;
  const vigentes = eventos.filter((x) => !x.anulado);
  const n = eventos.length;
  const lugares = [];
  for (const x of eventos) {
    const l = lugarDe(x.potrero);
    if (l && !lugares.some((y) => y.id === l.id)) lugares.push(l);
  }
  const partes = conSiglas(partesRecorrido({ origenes: lugares, quieto: true }), campoId);
  const dato = unicos(eventos.map((x) => x.texto)).join(' · ');
  return {
    clave: `g${e.grupoId}`,
    eventos,
    fecha: e.fecha,
    creadoEn: e.creadoEn,
    tipo: `${e.etapaNombre ?? e.tipo.nombre}${n > 1 ? ` (${n} lotes)` : ''}`,
    proceso: e.proceso?.nombre ?? null,
    dato,
    sub: subDeEventos(e.proceso?.nombre, dato, unicos(eventos.map((x) => x.categoria))),
    partes,
    donde: lugares.length ? textoRecorrido(partes) : (e.campo?.nombre ?? '—'),
    estancia: estanciasDe(partes),
    lotes: unicos(eventos.map((x) => x.lote?.nombre)).join(', '),
    cabezas: eventos.reduce((s, x) => s + x.cabezas, 0),
    signo: '',
    peso: e.tipo.clave === 'PESADA' && n === 1 ? (e.datos?.pesoPromedioKg ?? null) : null,
    usuario: e.usuario ?? '',
    revertido: vigentes.length === 0,
    // Se anula la carga entera si ninguno de sus lotes tuvo cambios después.
    puedeRevertir: vigentes.length > 0 && vigentes.every((x) => x.puedeAnular),
    nota: e.nota,
    guia: '',
  };
}

// Las filas de una pestaña: movimientos y eventos de la lista, y el resumen
// de sus operaciones ({ [id]: resumen } del servidor). Del más nuevo al más
// viejo; `i` es ese orden (el de los empates al ordenar).
export function armarFilas(movimientos = [], campoId = null, registros = [], operaciones = {}) {
  const porOp = new Map();
  const filas = [];
  const sumarAOp = (op, x) => {
    if (!porOp.has(op.id)) porOp.set(op.id, []);
    porOp.get(op.id).push(x);
  };
  for (const m of movimientos) {
    if (esReversion(m)) continue;
    const op = opDe(m, operaciones);
    if (op) sumarAOp(op, m);
    else filas.push(filaMovimiento(m, campoId));
  }
  const grupos = new Map();
  for (const e of registros) {
    const op = opDe(e, operaciones);
    if (op) sumarAOp(op, e);
    else grupos.set(e.grupoId, [...(grupos.get(e.grupoId) ?? []), e]);
  }
  for (const [id, items] of porOp) filas.push(filaOperacion(operaciones[id], items, campoId));
  for (const lista of grupos.values()) filas.push(filaEventos(lista, campoId));
  filas.sort((a, b) => (b.fecha ?? '').localeCompare(a.fecha ?? '') || String(b.creadoEn ?? '').localeCompare(String(a.creadoEn ?? '')));
  return filas.map((f, i) => ({ ...f, i }));
}

// Un trabajo en la Manga que no cambió a los animales de lugar (fueron y
// volvieron a los mismos potreros) y solo anotó eventos (una pesada, una
// vacuna) va solo en la pestaña Eventos (12/12: "las pesadas, solo en Eventos").
export function soloDeEventos(fila) {
  const op = fila.op;
  if (!op || op.tipo === 'ENTRE_CAMPOS' || op.proceso) return false;
  if (!op.eventos?.length || op.movimientos?.length) return false;
  const ids = (l) => (l ?? []).map((p) => p.id).sort((a, b) => a - b).join(',');
  const { origenes = [], destinos = [] } = op.recorrido ?? {};
  return origenes.length > 0 && ids(origenes) === ids(destinos);
}

// El filtro Tipo (12/12): los mismos nombres que la lista. Los tres modos de
// mover son "Cambio de potrero" y el entre campos, "Traslado"; la reversión no
// tiene fila (no va). Cada opción lleva los ids de sus tipos ("12,13,14").
const NOMBRE_FILTRO = { SUMAR_LOTE: 'Cambio de potrero', LOTE_NUEVO: 'Cambio de potrero', LOTE_ENTERO: 'Cambio de potrero', ENTRE_CAMPOS: 'Traslado' };
export function opcionesTipo(tipos = []) {
  const porNombre = new Map();
  for (const t of tipos) {
    if (t.clave === 'REVERSION') continue;
    const nombre = NOMBRE_FILTRO[t.clave] ?? t.nombre;
    porNombre.set(nombre, [...(porNombre.get(nombre) ?? []), t.id]);
  }
  return [...porNombre].map(([nombre, ids]) => ({ valor: ids.join(','), nombre }));
}

// La operación de una fila (para el enlace "Parte de la operación #45").
export function operacionDeFila(fila) {
  if (fila.op) return fila.op;
  const op = fila.m?.operacion ?? fila.eventos?.[0]?.operacion ?? null;
  return op && op.tipo !== 'SIMPLE' ? op : null;
}

// --- El detalle (fase 4 de las mejoras de diseño, 02/12/2026) ---

// Adónde lleva tocar la fila: la página de su operación (todo movimiento y
// toda carga de eventos es parte de una) o, si no tiene (los anclas de un
// proceso), la de su carga. null si no se sabe.
export function rutaDetalle(fila) {
  const op = fila.op?.id ?? fila.m?.operacion?.id ?? fila.eventos?.find((e) => e.operacion)?.operacion.id ?? null;
  if (op != null) return `/pecuaria/historial/operacion/${op}`;
  const grupo = fila.eventos?.[0]?.grupoId;
  return grupo ? `/pecuaria/historial/carga/${grupo}` : null;
}

const cabezas = (n) => Number(n).toLocaleString('es-UY');
const nombreLugar = (l) => (l ? (l.manga ? 'la Manga' : l.nombre) : '—');

// Un movimiento suelto como un paso (para decir qué se deshace).
const pasoDe = (m) => ({
  clase: 'movimiento',
  cabezas: m.cabezas,
  categoria: m.categoriaOrigen ?? m.categoriaDestino ?? null,
  desde: lugarDe(m.potreroOrigen),
  hasta: lugarDe(m.potreroDestino),
  lote: m.loteOrigen ?? m.loteDestino ?? null,
  revertido: false,
});

// Lo que se deshace al revertir (o anular), en renglones, del último paso al
// primero: "Vuelven de la Manga a P 9: 120 Terneros".
export function queSeDeshace(fila) {
  if (fila.eventos) {
    const vigentes = fila.eventos.filter((e) => !e.anulado);
    const lineas = vigentes.map(
      (e) => `Se anula ${e.tipo.nombre}${e.lote ? ` del lote ${e.lote.nombre}` : ''}${e.potrero ? ` en ${e.potrero.tipo === 'MANGA' ? 'la Manga' : e.potrero.nombre}` : ''}`,
    );
    if (vigentes.some((e) => e.cambiaStock)) lineas.push('El stock de esos lotes vuelve a como estaba antes.');
    return lineas;
  }
  const pasos = fila.pasos ?? (fila.m ? [pasoDe(fila.m)] : []);
  return [...pasos]
    .filter((p) => !p.revertido)
    .reverse()
    .map((p) => {
      if (p.clase === 'evento') return `Se anula ${p.nombre}${p.lote ? ` del lote ${p.lote.nombre}` : ''}`;
      const cuantas = `${cabezas(p.cabezas)}${p.categoria ? ` ${p.categoria}` : ''}`;
      if (!p.desde) return `Se sacan de ${nombreLugar(p.hasta)}: ${cuantas}`;
      if (!p.hasta) return `Vuelven a ${nombreLugar(p.desde)}: ${cuantas}`;
      if (p.desde.id === p.hasta.id) return `Vuelven a la categoría de antes: ${cabezas(p.cabezas)} cabezas en ${nombreLugar(p.desde)}`;
      return `Vuelven de ${nombreLugar(p.hasta)} a ${nombreLugar(p.desde)}: ${cuantas}`;
    });
}

// Qué se puede corregir sin revertir (regla d; Diego, 02/12): el peso de una
// pesada, el conteo de un recuento y el peso de un movimiento que llevó
// animales a un potrero. Nunca lo anulado, lo ya corregido ni lo de un proceso.
export function corregibleEvento(e) {
  if (e.anulado || e.corregidoPor || e.proceso) return null;
  if (e.tipo.clave === 'PESADA') return 'peso';
  if (e.tipo.clave === 'RECUENTO') return 'conteo';
  return null;
}
export const corregibleMovimiento = (m, correccion) =>
  Boolean(m && !m.revertido && m.modo !== 'REVERSION' && m.modo !== 'SALIDA' && m.loteDestino && !correccion && m.operacion?.tipo !== 'PROCESO');
