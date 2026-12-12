// Cómo se nombra un lote en pantalla (cambios de la noche del 12/12): por lo
// que es y dónde está, con el código al final: "Terneros chicos de 8.1 · 26-02".
// Un capataz reconoce los lotes por la categoría y el potrero; el código
// ("26-02") solo los distingue cuando hay dos iguales.
//   codigo: el nombre del lote ("26-02" o su apodo);
//   categoria: "Terneros chicos";
//   potrero: el nombre ("8.1") o el potrero ({ nombre, tipo }). En la Manga,
//   "en la Manga".
// Sin categoría o sin potrero, lo que haya: "Terneros chicos · 26-02",
// "Lote de 8.1 · 26-02", "Lote 26-02".

const esManga = (p) => (typeof p === 'object' ? p?.tipo === 'MANGA' || p?.manga === true : p === 'Manga');

export function dondeLote(potrero) {
  if (!potrero) return null;
  if (esManga(potrero)) return 'en la Manga';
  const nombre = typeof potrero === 'string' ? potrero : potrero.nombre;
  return nombre ? `de ${nombre}` : null;
}

export function nombreLote({ codigo, categoria, potrero } = {}) {
  const donde = dondeLote(potrero);
  const que = categoria ? [categoria, donde].filter(Boolean).join(' ') : donde ? `Lote ${donde}` : null;
  if (!que) return codigo ? `Lote ${codigo}` : 'Lote';
  return codigo ? `${que} · ${codigo}` : que;
}
