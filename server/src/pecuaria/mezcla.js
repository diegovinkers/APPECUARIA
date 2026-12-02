// Avisos por mezcla (reglas del campo, R10, 25/11): cuando una carga de un
// proceso o un movimiento del "+" deja juntos en un potrero animales que no se
// deberían juntar, la vista previa avisa y deja seguir. No bloquea nada.
//
// Dos avisos:
//   1. El más importante: dos grupos del mismo proceso en distinto estado
//      (preñadas con vacías, sin ecografiar con ecografiadas, inseminadas con
//      sin inseminar), aunque sean de la misma categoría. Las paridas con su
//      cría y las preñadas conviven (procesos.calculos.js, `conviven`).
//   2. Por categoría, con los grupos de manejo de abajo.
//
// La tabla (aprobada como base por Diego el 02/12; se ajusta con lo que digan
// los encargados) da el grupo de cada categoría la primera vez; después cada
// categoría elige el suyo en Configuración (categoria.grupo_manejo). Al
// comparar nombres se normaliza (sin tildes ni mayúsculas) y se saca "Wagyu"
// ("Vacas de cría Wagyu" = "Vacas de cría"). Una categoría sin grupo no avisa.
// Las que dicen un estado ("Vacas paridas", "Vaquillonas preñadas") o un
// tamaño ("Terneros chicos") no tienen grupo: el estado lo cuida el aviso del
// proceso y el tamaño, el aparte.
import { normalizarTexto } from './normalizar.js';
import { conviven, nombreEstado } from './procesos.calculos.js';
import { deducirSexo } from './sexo.js';

export const GRUPOS_DE_MANEJO = {
  // Las vacas que crían, las vaquillonas para servir y la cría al pie.
  VIENTRES: {
    nombre: 'vientres',
    categorias: ['Vacas', 'Vacas de cría', 'Vacas CUT', 'Vaquillonas 1-2', 'Vaquillonas +2', 'Terneros/as'],
  },
  ENGORDE_HEMBRAS: {
    nombre: 'engorde de hembras',
    categorias: ['Vacas invernar', 'Vaquillonas 1-2 invernar', 'Vaquillonas +2 invernar'],
  },
  RECRIA: { nombre: 'recría', categorias: ['Vaquillonas'] },
  // Entre ellos, avisa si son de distinto sexo.
  DESTETADOS: { nombre: 'destetados', categorias: ['Terneros', 'Terneras'], porSexo: true },
  // Además de sus parejas, avisa con cualquier hembra.
  ENGORDE_MACHOS: { nombre: 'novillos', prefijos: ['novillos'], conHembras: true },
  // Avisa con cualquier hembra que no sea vientre (con los vientres es el entore).
  TOROS: { nombre: 'toros', prefijos: ['toros'], conHembrasSalvo: 'VIENTRES' },
};

// Para el selector de Configuración: [clave, nombre].
export const OPCIONES_GRUPO = Object.entries(GRUPOS_DE_MANEJO).map(([clave, g]) => [clave, g.nombre]);

// Las parejas de grupos que avisan (da igual el orden).
export const SE_AVISA = [
  ['VIENTRES', 'ENGORDE_HEMBRAS'],
  ['VIENTRES', 'ENGORDE_MACHOS'],
  ['VIENTRES', 'RECRIA'],
  ['VIENTRES', 'DESTETADOS'],
  ['ENGORDE_HEMBRAS', 'ENGORDE_MACHOS'],
  ['ENGORDE_HEMBRAS', 'DESTETADOS'],
  ['RECRIA', 'ENGORDE_MACHOS'],
  ['RECRIA', 'TOROS'],
];

const sinWagyu = (nombre) => normalizarTexto(nombre).replace(/\bwagyu\b/g, ' ').replace(/\s+/g, ' ').trim();

const POR_NOMBRE = new Map();
for (const [clave, g] of Object.entries(GRUPOS_DE_MANEJO)) {
  for (const c of g.categorias ?? []) POR_NOMBRE.set(sinWagyu(c), clave);
}

// El grupo de manejo de una categoría (por su nombre), o null.
export function grupoDeManejo(categoria) {
  const nombre = sinWagyu(categoria);
  if (!nombre) return null;
  if (POR_NOMBRE.has(nombre)) return POR_NOMBRE.get(nombre);
  for (const [clave, g] of Object.entries(GRUPOS_DE_MANEJO)) {
    if ((g.prefijos ?? []).some((p) => nombre === p || nombre.startsWith(`${p} `))) return clave;
  }
  return null;
}

const avisan = (a, b) => SE_AVISA.some(([x, y]) => (x === a && y === b) || (x === b && y === a));

// ¿Estas dos categorías dan aviso si quedan juntas?
function chocan(a, b) {
  // Una sin grupo solo choca con los novillos, si es hembra.
  if (!a.grupo || !b.grupo) {
    const conG = a.grupo ? a : b;
    const otra = a.grupo ? b : a;
    return Boolean(conG.grupo && GRUPOS_DE_MANEJO[conG.grupo].conHembras && otra.sexo === 'HEMBRA');
  }
  if (a.grupo === b.grupo) return Boolean(GRUPOS_DE_MANEJO[a.grupo].porSexo && a.sexo && b.sexo && a.sexo !== b.sexo);
  if (avisan(a.grupo, b.grupo)) return true;
  // "otro": la categoría que se compara con el grupo que avisa con hembras.
  for (const [g, otro] of [
    [GRUPOS_DE_MANEJO[a.grupo], b],
    [GRUPOS_DE_MANEJO[b.grupo], a],
  ]) {
    if (otro.sexo !== 'HEMBRA') continue;
    if (g.conHembras) return true;
    if (g.conHembrasSalvo && otro.grupo !== g.conHembrasSalvo) return true;
  }
  return false;
}

// ¿Estas dos categorías dan aviso? Cada una: { nombre, grupo?, sexo? } (sin
// grupo: el de su nombre). Devuelve el texto del choque ("vientres con
// novillos") o null.
export function choque(a, b) {
  const x = conGrupo(a);
  const y = conGrupo(b);
  if (!chocan(x, y)) return null;
  return `${nombreGrupo(x)} con ${nombreGrupo(y)}`;
}

const nombreGrupo = (c) => (c.grupo ? GRUPOS_DE_MANEJO[c.grupo].nombre : c.nombre.toLowerCase());

const conGrupo = (c) => {
  const nombre = c.nombre ?? c.categoria?.nombre ?? c.categoria;
  return { nombre, grupo: 'grupo' in c ? c.grupo : grupoDeManejo(nombre), sexo: c.sexo ?? deducirSexo(nombre) };
};

// Los avisos de un potrero.
//   lotes: [{ nombre?, categoria (nombre), grupo? (de la categoría), sexo?, rol?, proceso?: { id, nombre } }]
//     (rol: el del lote en ese proceso; sin proceso o LIBRES no cuenta para el
//     aviso de estados)
//   potrero: el nombre, para el texto ("En P12, ...")
// Devuelve una lista de textos, primero los de estados.
export function avisosDeMezcla(lotes, { potrero = null } = {}) {
  const en = potrero ? `En ${potrero} quedan juntas` : 'Quedan juntas';
  const avisos = [];

  // 1. Estados del mismo proceso.
  const porProceso = new Map();
  for (const l of lotes) {
    if (!l.proceso?.id || !l.rol || l.rol === 'LIBRES') continue;
    if (!porProceso.has(l.proceso.id)) porProceso.set(l.proceso.id, { nombre: l.proceso.nombre, roles: [] });
    const p = porProceso.get(l.proceso.id);
    if (!p.roles.includes(l.rol)) p.roles.push(l.rol);
  }
  for (const p of porProceso.values()) {
    for (let i = 0; i < p.roles.length; i++) {
      for (let j = i + 1; j < p.roles.length; j++) {
        if (conviven(p.roles[i], p.roles[j])) continue;
        const del = p.nombre ? ` de "${p.nombre}"` : ' del mismo proceso';
        avisos.push(`${en} ${nombreEstado(p.roles[i])} y ${nombreEstado(p.roles[j])}${del}: en el campo no se van a poder distinguir`);
      }
    }
  }

  // 2. Por categoría (una vez por pareja de categorías).
  const cats = [];
  for (const l of lotes) {
    const nombre = l.categoria?.nombre ?? l.categoria;
    // El grupo de la categoría (Configuración); si no viene, el de su nombre.
    const grupo = 'grupo' in l ? l.grupo : grupoDeManejo(nombre);
    const sexo = l.sexo ?? deducirSexo(nombre);
    if ((!grupo && sexo !== 'HEMBRA') || cats.some((c) => normalizarTexto(c.nombre) === normalizarTexto(nombre))) continue;
    cats.push({ nombre, grupo, sexo });
  }
  const enCat = potrero ? `En ${potrero} quedan juntos` : 'Quedan juntos';
  for (let i = 0; i < cats.length; i++) {
    for (let j = i + 1; j < cats.length; j++) {
      if (chocan(cats[i], cats[j])) avisos.push(`${enCat} ${cats[i].nombre} y ${cats[j].nombre}: no se suelen mezclar (${nombreGrupo(cats[i])} con ${nombreGrupo(cats[j])})`);
    }
  }
  return avisos;
}

// Nacidos acá con comprados en el mismo lote (decidido el 02/12: aviso
// discreto, se confirma o se cancela). que y lote: composiciones con su
// partida ({ partida: { origen, loteInicialId } }); destino: el nombre del lote.
const tiene = (comp, origen) => (comp ?? []).some((c) => c.partida?.origen === origen && c.cabezas > 0);
export function avisoNacidosConComprados(que, lote, destino) {
  const juntan = (tiene(que, 'NACIDO') && tiene(lote, 'COMPRADO')) || (tiene(que, 'COMPRADO') && tiene(lote, 'NACIDO'));
  return juntan ? `En el lote ${destino} quedan juntos nacidos acá y comprados` : null;
}
