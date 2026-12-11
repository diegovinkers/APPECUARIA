// Toda la navegación de la app sale de esta lista (docs/DECISIONES.md §11).
// Cada ítem dice qué permiso pide en `requiere`; menuPara(user) deja solo lo
// que ese usuario puede usar. Se diseña para el que ve todo y cada uno ve su
// parte.
//
// `requiere` es 'modulo:ACCION', igual que en el servidor (requirePermission).
// Los permisos del usuario llegan en /verify (user.permisos).
//
// Ocultar algo acá es comodidad visual: quien protege los datos es la API.

// 'superadmin': lo que hace solo el superadministrador (la corrección del
// stock a mano, Diego 02/12), no un permiso de un rol.
export const SOLO_SUPERADMIN = 'superadmin';

// Trabajo diario: barra de abajo en el celular, navbar en la compu.
export const PRINCIPAL = [
  // Vistas por rol (06/12): el Resumen es lo del dueño (y del encargado) y
  // Tareas, lo del capataz (y del encargado). Quien ve los dos los tiene en un
  // solo lugar de la barra de abajo, "Inicio" (INICIO), con pestañas arriba.
  { clave: 'resumen', texto: 'Resumen', ruta: '/pecuaria/resumen', icono: 'resumen', requiere: 'pecuaria-resumen:VER' },
  { clave: 'tareas', texto: 'Tareas', ruta: '/pecuaria/tareas', icono: 'tareas', requiere: 'tareas:VER' },
  { clave: 'potreros', texto: 'Potreros', ruta: '/pecuaria/potreros', icono: 'potreros', requiere: 'pecuaria:VER' },
  // Operaciones (01/12, operaciones fase 4): en el lugar de Procesos, que pasó
  // a ser su pestaña (/pecuaria/procesos redirige). Desde la fase 5 del diseño
  // (02/12) va al lado del "+", y Historial a la derecha de todo.
  { clave: 'operaciones', texto: 'Operaciones', ruta: '/pecuaria/operaciones', icono: 'procesos', requiere: 'pecuaria:VER' },
  // Historial (20/11 "Registro"): pestañas Movimientos y Eventos (pages/pecuaria/RegistroPage.jsx).
  { clave: 'registro', texto: 'Historial', ruta: '/pecuaria/historial', icono: 'registro', requiere: 'pecuaria:VER' },
];

// Panel izquierdo, por grupos. Un grupo sin ítems visibles no se muestra.
export const PANEL = [
  {
    grupo: 'Campo',
    items: [
      { clave: 'pecuaria', texto: 'Pecuaria', ruta: '/pecuaria/resumen', activoEn: '/pecuaria', icono: 'pecuaria', requiere: 'pecuaria:VER' },
      { clave: 'parcelas', texto: 'Parcelas', icono: 'parcelas', pronto: true },
    ],
  },
  {
    grupo: 'Pecuaria',
    items: [
      { clave: 'importar', texto: 'Importar planilla', ruta: '/pecuaria/importar', icono: 'importar', requiere: 'pecuaria:EDITAR' },
      { clave: 'configuracion', texto: 'Configuración', ruta: '/pecuaria/configuracion', icono: 'configuracion', requiere: 'pecuaria:EDITAR' },
    ],
  },
  {
    grupo: 'Administración',
    items: [
      { clave: 'usuarios', texto: 'Usuarios', ruta: '/users', icono: 'usuarios', requiere: 'usuarios:VER' },
      { clave: 'roles', texto: 'Roles y permisos', ruta: '/roles', icono: 'roles', requiere: 'roles:VER' },
    ],
  },
];

// Botón "+" = mover: lo que cambia dónde están o cuántos son (DECISIONES §11;
// orden del boceto de los eventos, 20/11). Lo que no los mueve (pesada,
// vacuna...) va en el botón "Eventos" (EVENTOS, abajo).
// `pide` dice qué hay que elegir antes de ir a la pantalla: el potrero, o el
// potrero y el lote. Sin `pide`, va directo (la pantalla pregunta lo suyo).
// `seccion`: 'mover' (arriba; el primero, grande), 'entra' y 'sale' (en dos
// columnas) y 'otro' (abajo, chico).
// `manga` (operaciones, fase 3): dónde va la pregunta "¿Por la Manga o
// derecho?". 'lote': después de elegir el lote (y `sigue` dice qué se hace
// después, ya en la Manga); 'entrada': antes del potrero (por la Manga no se
// pide). Sin `manga`, no pregunta (entre campos, múltiple, corrección).
const entrada = (clave, texto, tipo) => ({
  clave,
  texto,
  tipo,
  manga: 'entrada',
  seccion: 'entra',
  icono: 'entrada',
  pide: 'potrero',
  pregunta: '¿A qué potrero entran?',
  destino: (potreroId) => `/pecuaria/registrar?efecto=ENTRA&potrero=${potreroId}&tipo=${tipo}`,
  requiere: 'pecuaria:CREAR',
});
const salida = (clave, texto, tipo) => ({
  clave,
  texto,
  manga: 'lote',
  sigue: `salida:${tipo}`,
  seccion: 'sale',
  icono: 'salir',
  tono: 'salida',
  pide: 'lote',
  pregunta: '¿De qué potrero salen?',
  destino: (potreroId, loteId) => `/pecuaria/registrar?efecto=SALE&potrero=${potreroId}&lote=${loteId}&tipo=${tipo}`,
  requiere: 'pecuaria:CREAR',
});

export const REGISTRAR = [
  {
    clave: 'mover',
    texto: 'Mover de potrero',
    seccion: 'mover',
    grande: true,
    icono: 'movimientos',
    pide: 'lote',
    manga: 'lote',
    sigue: 'mover',
    pregunta: '¿De qué potrero salen?',
    destino: (potreroId, loteId) => `/pecuaria/mover?potrero=${potreroId}&lote=${loteId}`,
    requiere: 'pecuaria:CREAR',
  },
  {
    clave: 'categoria',
    texto: 'Cambio de categoría',
    seccion: 'mover',
    icono: 'categoria',
    pide: 'lote',
    manga: 'lote',
    sigue: 'categoria',
    pregunta: '¿En qué potrero está el lote?',
    destino: (potreroId, loteId) => `/pecuaria/mover?potrero=${potreroId}&lote=${loteId}&cambio=categoria`,
    requiere: 'pecuaria:CREAR',
  },
  // Al feedlot y Sacar a campo (07/12, diseño 2026-12-07-feedlot-y-campo):
  // entre una estancia y su feedlot, con motivo. `pareja`: Al feedlot va en una
  // estancia con feedlot; Sacar a campo, en un feedlot con estancia
  // (accionesPara en components/feedlotCampo.js). La pantalla pregunta "¿Por
  // la Manga o derecho?".
  {
    clave: 'alFeedlot',
    texto: 'Al feedlot',
    detalle: 'de un potrero a un corral, con el motivo',
    seccion: 'mover',
    icono: 'feedlot',
    pide: 'lote',
    pareja: 'estancia',
    pregunta: '¿De qué potrero salen?',
    destino: (potreroId, loteId) => `/pecuaria/al-feedlot?lote=${loteId}`,
    requiere: 'pecuaria:CREAR',
  },
  {
    clave: 'sacarACampo',
    texto: 'Sacar a campo',
    detalle: 'de un corral a un potrero de la estancia',
    seccion: 'mover',
    icono: 'pasto',
    pide: 'lote',
    pareja: 'feedlot',
    pregunta: '¿De qué corral salen?',
    destino: (potreroId, loteId) => `/pecuaria/sacar-a-campo?lote=${loteId}`,
    requiere: 'pecuaria:CREAR',
  },
  // El destete no va en el "+" (pedido de Diego, 24/11: es un evento): se
  // hace desde su proceso (Procesos → ficha → Destete).
  {
    clave: 'entreCampos',
    texto: 'Mover entre campos',
    detalle: 'a otra estancia, con su guía',
    seccion: 'mover',
    icono: 'traslado',
    destino: () => '/pecuaria/mover-entre-campos',
    requiere: 'pecuaria:CREAR',
    // Solo los encargados de todas las estancias (Diego, 01/12): un capataz
    // ve su estancia y saca de su Manga lo que le llega, pero no manda.
    soloTodas: true,
  },
  {
    clave: 'multiple',
    texto: 'Movimiento múltiple',
    detalle: 'A → B, B → C… todo junto',
    seccion: 'mover',
    icono: 'multiple',
    destino: () => '/pecuaria/movimiento-multiple',
    requiere: 'pecuaria:CREAR',
  },
  entrada('nacimiento', 'Nacimiento', 'NACIMIENTO'),
  entrada('compra', 'Compra', 'COMPRA'),
  entrada('trasladoEntrada', 'Traslado', 'TRASLADO_ENTRADA'),
  salida('venta', 'Venta', 'VENTA'),
  salida('muerte', 'Muerte', 'MUERTE'),
  salida('trasladoSalida', 'Traslado', 'TRASLADO_SALIDA'),
  salida('consumo', 'Consumo', 'CONSUMO'),
  salida('perdida', 'Pérdida', 'PERDIDA'),
  {
    clave: 'correccion',
    texto: 'Corrección de stock',
    detalle: 'cuando el conteo no coincide (mejor: Eventos → Recuento)',
    seccion: 'otro',
    icono: 'correccion',
    tono: 'correccion',
    pide: 'potrero',
    pregunta: '¿Qué potrero corregís?',
    destino: (potreroId) => `/pecuaria/potreros/${potreroId}`,
    // Solo el superadmin, con motivo (Diego, 02/12): lo de todos los días es un Recuento.
    requiere: SOLO_SUPERADMIN,
  },
];

// La pestaña Procesos del "+" (operaciones, fase 3): empezar uno de los tres
// procesos, con la modalidad ya elegida en Nuevo proceso.
export const PROCESOS_NUEVOS = [
  { clave: 'iatf', texto: 'Inseminación (IATF)', detalle: 'Inseminación a tiempo fijo, por tandas', icono: 'procesos', modalidad: 'IATF', requiere: 'pecuaria:CREAR' },
  { clave: 'entore', texto: 'Entore', detalle: 'Con toros', icono: 'procesos', modalidad: 'TOROS', requiere: 'pecuaria:CREAR' },
  { clave: 'te', texto: 'Transferencia de embriones', detalle: 'Embriones en receptoras', icono: 'procesos', modalidad: 'TE', requiere: 'pecuaria:CREAR' },
];
export const rutaNuevoProceso = (modalidad) => `/pecuaria/procesos/nuevo?modalidad=${modalidad}`;

// Eventos = anotar: les hiciste algo y siguen donde estaban (pesada,
// recuento, vacuna...). Desde el 24/11 están en el "+", en la pestaña Eventos
// (HojaRegistrar); los de un proceso, desde su página.
export const EVENTOS = { clave: 'eventos', texto: 'Eventos', icono: 'eventos', requiere: 'pecuaria:CREAR' };

// La pantalla de un evento (el camino de 4 pasos). contexto: { potrero, lote }
// (de dónde se abrió, para que arranque ya elegido).
// La recorrida de pasto (26/11): desde la ficha de un potrero, con ese potrero primero.
export const rutaPasto = ({ potrero } = {}) => `/pecuaria/pasto/nuevo${potrero ? `?potrero=${potrero}` : ''}`;
// Anotar lluvia (30/11): desde la ficha de un potrero, con ese potrero primero.
export const rutaLluvia = ({ potrero } = {}) => `/pecuaria/lluvia/nueva${potrero ? `?potrero=${potrero}` : ''}`;

export function rutaEvento(tipoId, { potrero, lote } = {}) {
  const params = new URLSearchParams({ tipo: String(tipoId) });
  if (potrero) params.set('potrero', String(potrero));
  if (lote) params.set('lote', String(lote));
  return `/pecuaria/eventos/nuevo?${params}`;
}

// ¿Puede este usuario usar algo que pide `requiere` ('modulo:ACCION')?
// El superadmin puede todo; los demás, lo que den sus roles.
export function puede(user, requiere) {
  if (!requiere) return true;
  if (!user || user.debeCambiarPassword) return false;
  if (requiere === SOLO_SUPERADMIN) return Boolean(user.esSuperadmin);
  if (user.esSuperadmin) return true;
  return (user.permisos ?? []).includes(requiere);
}

// ¿Ve el valor del ganado en USD? (vistas por rol, 06/12): el permiso
// "Pecuaria: valor en USD", que se marca por rol en Roles y permisos (de
// arranque: Dirección, jefe y encargado sí; el capataz no). Desde el 11/12
// la API tampoco se lo manda (server/src/auth/plata.js); acá se esconden los
// lugares donde se vería o se escribiría un precio.
export const VER_VALOR = 'pecuaria-valor:VER';
export const veValor = (user) => !user || puede(user, VER_VALOR);

// ¿Ve todas las estancias? (la marca "Todas las estancias" de Usuarios).
export const veTodas = (user) => Boolean(user?.esSuperadmin || user?.todasLasEstancias);

// El lugar "Inicio" de la barra de abajo, para quien ve el Resumen y Tareas.
export const INICIO = {
  clave: 'inicio',
  texto: 'Inicio',
  ruta: '/pecuaria/resumen',
  icono: 'resumen',
  activoEn: ['/pecuaria/resumen', '/pecuaria/tareas'],
};

// La barra de abajo del celular no crece (06/12): el Resumen y Tareas, si van
// los dos, comparten un lugar.
function barraDeAbajo(principal) {
  const claves = principal.map((i) => i.clave);
  if (!claves.includes('resumen') || !claves.includes('tareas')) return principal;
  return principal.filter((i) => i.clave !== 'tareas').map((i) => (i.clave === 'resumen' ? INICIO : i));
}

// ¿Ve el Resumen y Tareas? Entonces las dos páginas llevan las pestañas.
export const veInicioDoble = (user) => puede(user, 'pecuaria-resumen:VER') && puede(user, 'tareas:VER');

export function menuPara(user) {
  const visible = (item) => item.pronto || (puede(user, item.requiere) && (!item.soloTodas || veTodas(user)));
  const principal = PRINCIPAL.filter(visible);
  return {
    principal,
    abajo: barraDeAbajo(principal),
    panel: PANEL.map((g) => ({ ...g, items: g.items.filter(visible) })).filter((g) => g.items.some((i) => !i.pronto)),
    registrar: REGISTRAR.filter(visible),
    eventos: puede(user, EVENTOS.requiere) ? EVENTOS : null,
    procesos: PROCESOS_NUEVOS.filter(visible),
  };
}

// A dónde va al entrar: la primera pantalla que puede usar (el dueño y el
// encargado, el Resumen; el capataz, Tareas; un administrador sin Pecuaria,
// Usuarios).
export function inicioPara(user) {
  const m = menuPara(user);
  return m.principal[0]?.ruta ?? m.panel.flatMap((g) => g.items).find((i) => i.ruta)?.ruta ?? '/profile';
}
