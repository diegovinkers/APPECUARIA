// Historial (fase 3 de las mejoras de diseño, 02/12/2026): lo que la tabla
// necesita para mostrar una operación de varios pasos (por la Manga, múltiple,
// entre campos, la carga de un proceso) en una sola fila, en las dos pestañas
// (Movimientos y Eventos), y sus pasos en el detalle.
//
// Por operación: los nombres (la etapa del proceso, los eventos, lo que no es
// solo mover), el recorrido (de dónde salieron, si pasaron por la Manga, a
// dónde llegaron), las estancias, los lotes, las cabezas y los pasos.
import { etapaDePlantilla } from './procesos.plantillas.js';
import { CLAVES_FEEDLOT } from './feedlot.pareja.js';

const lugar = { select: { id: true, nombre: true, tipo: true, campoId: true, campo: { select: { sigla: true, nombre: true } } } };
const esManga = (p) => p?.tipo === 'MANGA';

// Cómo se llama una etapa en el Historial: la del diagnóstico es la ecografía
// (así le dicen en el campo).
const NOMBRE_ETAPA = { DIAGNOSTICO: 'Ecografía', REVISION: 'Revisión de la ecografía' };
export const nombreEtapa = (clave) => (clave ? (NOMBRE_ETAPA[clave] ?? etapaDePlantilla(clave)?.nombre ?? clave) : null);

const aLugar = (p) => ({ id: p.id, nombre: p.nombre, manga: esManga(p), campoId: p.campoId, sigla: p.campo?.sigla ?? null, estancia: p.campo?.nombre ?? null });
const sinRepetir = (lista, clave = (x) => x) => {
  const vistos = new Set();
  return lista.filter((x) => {
    const k = clave(x);
    if (k == null || vistos.has(k)) return false;
    vistos.add(k);
    return true;
  });
};

// Lo que dice el movimiento si no es solo mover (una venta, un cambio de categoría…).
function nombreDeMovimiento(m) {
  if (m.modo === 'ENTRADA' || m.modo === 'SALIDA') return m.tipo.nombre;
  if (m.modo === 'CATEGORIA') return 'Cambio de categoría';
  // Al feedlot / Sacar a campo (diseño 2026-12-07-feedlot-y-campo).
  if (CLAVES_FEEDLOT.includes(m.tipo?.clave)) return m.tipo.nombre;
  if (m.tipo?.clave === 'DESTETE') return m.tipo.nombre;
  return null;
}

// Cada paso en el detalle: lo que hizo ("A la Manga", "Viaje", "Venta").
function nombreDePaso(m) {
  if (m.tipo?.clave === 'ENTRE_CAMPOS') return 'Viaje';
  const otro = nombreDeMovimiento(m);
  if (otro) return otro;
  if (esManga(m.potreroDestino) && !esManga(m.potreroOrigen)) return 'A la Manga';
  if (esManga(m.potreroOrigen) && !esManga(m.potreroDestino)) return 'Sale de la Manga';
  return 'Cambio de potrero';
}

// El recorrido de una operación: de dónde salieron, si pasaron por la Manga y
// a dónde llegaron. Un entre campos va sin las Mangas (de potrero a potrero);
// si quedaron en una Manga (todavía no salieron, o quedaron en la de la otra
// estancia), esa Manga es el destino.
export function recorridoDe(tipo, movimientos) {
  const origenes = sinRepetir(movimientos.map((m) => m.potreroOrigen).filter((p) => p && !esManga(p)), (p) => p.id).map(aLugar);
  let destinos = sinRepetir(movimientos.map((m) => m.potreroDestino).filter((p) => p && !esManga(p)), (p) => p.id).map(aLugar);
  const mangas = movimientos.flatMap((m) => [m.potreroOrigen, m.potreroDestino]).filter(esManga);
  // Siguen (o quedaron) en una Manga: el último lugar al que llegaron.
  const ultimo = movimientos.at(-1)?.potreroDestino;
  if (esManga(ultimo) && (tipo === 'ENTRE_CAMPOS' || !destinos.length)) destinos = [...destinos, aLugar(ultimo)];
  const pasaPorManga = tipo !== 'ENTRE_CAMPOS' && mangas.length > 0 && !(destinos.length === 1 && destinos[0].manga);
  const manga = pasaPorManga ? aLugar(mangas[0]) : null;
  return { origenes, manga, destinos };
}

// Las cabezas de la fila: en un entre campos, las del viaje; si no, las que
// salieron de los potreros (o entraron de afuera), sin contar dos veces las
// que pasan por la Manga.
function cabezasDe(tipo, movimientos) {
  if (tipo === 'ENTRE_CAMPOS') {
    const viaje = movimientos.find((m) => m.tipo?.clave === 'ENTRE_CAMPOS');
    return viaje?.cabezas ?? Math.max(0, ...movimientos.map((m) => m.cabezas));
  }
  const deAfuera = movimientos.filter((m) => !esManga(m.potreroOrigen));
  return (deAfuera.length ? deAfuera : movimientos).reduce((s, m) => s + m.cabezas, 0);
}

// opIds: las operaciones (no SIMPLE ni REVERSION) que aparecen en la lista.
// estado: el de estadoEventos (revertida, se puede revertir). Devuelve
// { [id]: resumen }.
export async function resumenOperaciones(db, opIds, estado = new Map()) {
  const resultado = {};
  if (!opIds.length) return resultado;
  const ops = await db.eventoMovimiento.findMany({
    where: { id: { in: opIds } },
    select: {
      id: true,
      tipo: true,
      titulo: true,
      estado: true,
      porManga: true,
      fecha: true,
      grupoId: true,
      proceso: { select: { id: true, nombre: true } },
      revertidoPor: { select: { id: true } },
      movimientos: {
        where: { modo: { not: 'REVERSION' } },
        orderBy: { id: 'asc' },
        select: {
          id: true,
          paso: true,
          modo: true,
          cabezas: true,
          pesoPromedioKg: true,
          revertidoPor: { select: { id: true } },
          tipo: { select: { clave: true, nombre: true } },
          potreroOrigen: lugar,
          potreroDestino: lugar,
          loteOrigen: { select: { id: true, nombre: true } },
          loteDestino: { select: { id: true, nombre: true } },
          categoriaOrigenId: true,
          categoriaDestinoId: true,
        },
      },
      registros: {
        orderBy: { id: 'asc' },
        select: {
          id: true,
          paso: true,
          anulado: true,
          cabezas: true,
          etapa: true,
          tipo: { select: { clave: true, nombre: true } },
          lote: { select: { id: true, nombre: true } },
          potrero: lugar,
        },
      },
    },
  });
  // Las anclas de la carga de un proceso no cuelgan de la operación: se
  // encuentran por el grupo de la carga.
  const grupos = ops.map((o) => o.grupoId).filter(Boolean);
  const anclas = grupos.length
    ? await db.eventoRegistro.findMany({ where: { grupoId: { in: grupos }, etapa: { not: null } }, select: { grupoId: true, etapa: true }, orderBy: { id: 'asc' } })
    : [];
  const ids = [...new Set(ops.flatMap((o) => o.movimientos.flatMap((m) => [m.categoriaOrigenId, m.categoriaDestinoId])).filter((c) => c != null))];
  const categorias = new Map((await db.categoria.findMany({ where: { id: { in: ids } }, select: { id: true, nombre: true } })).map((c) => [c.id, c.nombre]));

  for (const op of ops) {
    const vigentes = op.movimientos.filter((m) => !m.revertidoPor);
    // Si se revirtió entera, el recorrido es el que tuvo (se muestra tachado).
    const paraMostrar = vigentes.length ? vigentes : op.movimientos;
    const eventos = op.registros.filter((r) => !r.anulado);
    const ancla = anclas.find((a) => a.grupoId === op.grupoId);
    // La etapa: la del ancla de la carga o, por la Manga, la del título ("Ecografía · <proceso>").
    const etapa = ancla ? nombreEtapa(ancla.etapa) : op.proceso && op.titulo ? op.titulo.split(' · ')[0] : null;
    const recorrido = recorridoDe(op.tipo, paraMostrar);
    const destinoTraslado = op.tipo === 'ENTRE_CAMPOS' ? (recorrido.destinos.at(-1)?.estancia ?? null) : null;
    // Lotes de donde salieron (los que se movieron desde un potrero).
    const lotesQueSalieron = sinRepetir(paraMostrar.filter((m) => !esManga(m.potreroOrigen)).map((m) => m.loteOrigen ?? m.loteDestino), (l) => l?.id);
    resultado[op.id] = {
      id: op.id,
      tipo: op.tipo,
      titulo: op.titulo,
      estado: op.estado,
      porManga: op.porManga,
      proceso: op.proceso,
      etapa,
      // Los nombres de los eventos (sin repetir, en el orden en que se anotaron).
      eventos: sinRepetir(eventos.map((r) => r.tipo.nombre)),
      // Lo que no es solo mover (venta, muerte, cambio de categoría…).
      movimientos: sinRepetir(paraMostrar.map(nombreDeMovimiento)),
      destinoTraslado,
      cantidadLotes: lotesQueSalieron.length,
      recorrido,
      estancias: sinRepetir([...recorrido.origenes, ...(recorrido.manga ? [recorrido.manga] : []), ...recorrido.destinos].map((p) => p.sigla)),
      lotes: sinRepetir([...paraMostrar.flatMap((m) => [m.loteOrigen?.nombre, m.loteDestino?.nombre]), ...eventos.map((r) => r.lote?.nombre)]),
      categorias: sinRepetir(paraMostrar.flatMap((m) => [categorias.get(m.categoriaOrigenId), categorias.get(m.categoriaDestinoId)])),
      cabezas: cabezasDe(op.tipo, paraMostrar),
      revertida: Boolean(op.revertidoPor),
      // Lo de un proceso se anula desde el proceso.
      puedeRevertir: !op.proceso && Boolean(estado.get(op.id)?.puedeRevertir),
      // Los pasos, para el detalle: movimientos y eventos, en el orden en que se hicieron.
      pasos: [
        ...op.movimientos.map((m) => ({
          clase: 'movimiento',
          id: m.id,
          paso: m.paso,
          nombre: nombreDePaso(m),
          cabezas: m.cabezas,
          desde: m.potreroOrigen ? aLugar(m.potreroOrigen) : null,
          hasta: m.potreroDestino ? aLugar(m.potreroDestino) : null,
          lote: m.loteOrigen ?? m.loteDestino,
          categoria: categorias.get(m.categoriaDestinoId) ?? categorias.get(m.categoriaOrigenId) ?? null,
          pesoPromedioKg: m.pesoPromedioKg == null ? null : Number(m.pesoPromedioKg),
          revertido: Boolean(m.revertidoPor),
        })),
        ...op.registros.map((r) => ({
          clase: 'evento',
          id: r.id,
          paso: r.paso,
          nombre: r.etapa ? nombreEtapa(r.etapa) : r.tipo.nombre,
          cabezas: r.cabezas,
          desde: r.potrero ? aLugar(r.potrero) : null,
          hasta: null,
          lote: r.lote,
          revertido: r.anulado,
        })),
      ].sort((a, b) => (a.paso ?? 0) - (b.paso ?? 0) || (a.clase === b.clase ? a.id - b.id : a.clase === 'movimiento' ? -1 : 1)),
    };
  }
  return resultado;
}
