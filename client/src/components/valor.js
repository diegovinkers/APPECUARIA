// Quien no ve el valor del ganado (useVeValor, 06/12): se lo saca a los datos
// antes de dibujar, así cada pantalla se comporta como si no hubiera precios
// (no aparece la tarjeta, la columna ni el gráfico del valor).
const sinUsd = (x) => (x ? { ...x, valorUsd: 0, valorCompleto: true } : x);

export function resumenSinValor(r) {
  if (!r) return r;
  return {
    ...r,
    valor: null,
    filas: (r.filas ?? []).map(sinUsd),
    porGrupo: r.porGrupo?.map(sinUsd),
    razas: r.razas?.map(sinUsd),
    estancias: r.estancias?.map(sinUsd),
  };
}

export const evolucionSinValor = (e) => (e?.puntos ? { ...e, puntos: e.puntos.map((p) => ({ ...p, valorUsd: 0 })) } : e);

export function feedlotSinValor(a) {
  if (!a) return a;
  return {
    ...a,
    totales: a.totales && { ...a.totales, valorUsd: 0 },
    filas: (a.filas ?? []).map(sinUsd),
    feedlots: a.feedlots?.map(sinUsd),
    ventas: a.ventas?.map((v) => ({ ...v, valorVentaUsd: null })),
  };
}
