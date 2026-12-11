// Datos iniciales. Todo es de ejemplo y PROVISORIO: módulos y roles son filas
// de la base y se editan desde la app; el seed solo crea lo que falta.
// Los usuarios de ejemplo son ficticios (dominio reservado .test).

// clave: identificador estable que usa el código. nombre: lo que se ve.
// Los nombres de los cuatro primeros siguen a los módulos de CIGAM.
export const MODULOS = [
  { clave: 'pecuaria', nombre: 'Pecuaria', orden: 5 },
  // Vistas por rol (06/12, docs/superpowers/plans/2026-12-06-vistas-por-rol.md).
  // `acciones`: un módulo que solo tiene algunas (la matriz muestra esas).
  { clave: 'pecuaria-resumen', nombre: 'Pecuaria: Resumen del dueño', orden: 6, acciones: ['VER'] },
  { clave: 'pecuaria-valor', nombre: 'Pecuaria: valor en USD', orden: 7, acciones: ['VER'] },
  // Procesos (11/12, docs/superpowers/prompts/2026-12-11-cambios-sabado.md §4):
  // VER, la página Procesos; CREAR, empezar uno y cargar sus pasos (también los
  // eventos de reproducción que se cuelgan de uno). El capataz no lo tiene.
  { clave: 'pecuaria-procesos', nombre: 'Pecuaria: Procesos', orden: 9, acciones: ['VER', 'CREAR'] },
  { clave: 'tareas', nombre: 'Objetivos y tareas', orden: 8, acciones: ['VER', 'CREAR', 'EDITAR', 'ANULAR'] },
  { clave: 'gestao-materiais', nombre: 'Gestão de Materiais', orden: 10 },
  { clave: 'compras', nombre: 'Compras', orden: 20 },
  { clave: 'recebimento', nombre: 'Recebimento/Pré Nota', orden: 30 },
  { clave: 'gestao-financeira', nombre: 'Gestão Financeira', orden: 40 },
  { clave: 'usuarios', nombre: 'Usuarios', orden: 90, esAdministracion: true },
  { clave: 'roles', nombre: 'Roles', orden: 91, esAdministracion: true },
  { clave: 'auditoria', nombre: 'Auditoría', orden: 92, esAdministracion: true },
];

const TODAS = ['VER', 'CREAR', 'EDITAR', 'APROBAR', 'ANULAR'];

// permisos: { claveDelModulo: [acciones] }
// Pecuaria (paso 3 del rediseño, DECISIONES §11): VER mirar, CREAR registrar,
// ANULAR revertir, EDITAR importar la planilla y configurar. Qué estancias ve
// cada uno no va en el rol: se asigna a cada usuario.
// Lo que ve el encargado además de Pecuaria (06/12): lo del dueño (el Resumen
// y el valor) y lo del capataz (objetivos y tareas, que además crea y borra).
// Desde el 11/12, también los procesos (los empieza y carga sus pasos).
const ENCARGADO = {
  'pecuaria-resumen': ['VER'],
  'pecuaria-procesos': ['VER', 'CREAR'],
  'pecuaria-valor': ['VER'],
  tareas: ['VER', 'CREAR', 'EDITAR', 'ANULAR'],
};

export const ROLES = [
  {
    nombre: 'Dirección',
    descripcion: 'Ve todo Pecuaria y la auditoría, sin cargar nada.',
    permisos: { pecuaria: ['VER'], 'pecuaria-resumen': ['VER'], 'pecuaria-valor': ['VER'], 'pecuaria-procesos': ['VER'], auditoria: ['VER'] },
  },
  {
    nombre: 'Jefe pecuario',
    descripcion: 'Registra, revierte, importa y configura. Normalmente, con todas las estancias.',
    permisos: { pecuaria: ['VER', 'CREAR', 'ANULAR', 'EDITAR'], ...ENCARGADO },
  },
  {
    nombre: 'Encargado de estancia',
    descripcion: 'Registra, revierte, importa y configura en su estancia.',
    permisos: { pecuaria: ['VER', 'CREAR', 'ANULAR', 'EDITAR'], ...ENCARGADO },
  },
  {
    nombre: 'Capataz',
    descripcion: 'Ve y registra en su estancia, sin revertir, importar ni configurar.',
    permisos: { pecuaria: ['VER', 'CREAR'], tareas: ['VER', 'EDITAR'] },
  },
  {
    nombre: 'Administrador',
    descripcion: 'Crea y desactiva usuarios y les asigna roles. Ve la auditoría.',
    permisos: { usuarios: ['VER', 'CREAR', 'EDITAR', 'ANULAR'], roles: ['VER'], auditoria: ['VER'] },
  },
  {
    nombre: 'Solicitante',
    descripcion: 'Carga solicitudes de compra.',
    permisos: { 'gestao-materiais': ['VER'], compras: ['VER', 'CREAR', 'EDITAR'] },
  },
  {
    nombre: 'Comprador',
    descripcion: 'Gestiona las compras.',
    permisos: { 'gestao-materiais': ['VER'], compras: ['VER', 'CREAR', 'EDITAR', 'ANULAR'], recebimento: ['VER'] },
  },
  {
    nombre: 'Aprobador',
    descripcion: 'Aprueba compras.',
    permisos: { compras: ['VER', 'APROBAR'], 'gestao-financeira': ['VER'] },
  },
  {
    nombre: 'Recepción',
    descripcion: 'Registra la recepción de mercadería.',
    permisos: { 'gestao-materiais': ['VER'], compras: ['VER'], recebimento: ['VER', 'CREAR', 'EDITAR'] },
  },
  {
    nombre: 'Financiero',
    descripcion: 'Gestión financiera de lo recibido.',
    permisos: { compras: ['VER'], recebimento: ['VER'], 'gestao-financeira': TODAS },
  },
];

// Ficticios. Solo se crean fuera de producción y si SEED_PASSWORD_EJEMPLO
// está definida. Algunos sin email a propósito (es opcional).
export const USUARIOS_EJEMPLO = [
  { usuario: 'admin.demo', nombre: 'Administrador Demo', email: 'admin.demo@ejemplo.test', roles: ['Administrador'] },
  { usuario: 'solicitante.demo', nombre: 'Solicitante Demo', email: 'solicitante.demo@ejemplo.test', roles: ['Solicitante'] },
  { usuario: 'comprador.demo', nombre: 'Comprador Demo', email: 'comprador.demo@ejemplo.test', roles: ['Comprador'] },
  { usuario: 'aprobador.demo', nombre: 'Aprobador Demo', email: 'aprobador.demo@ejemplo.test', roles: ['Aprobador'] },
  { usuario: 'recepcion.demo', nombre: 'Recepción Demo', email: null, roles: ['Recepción'] },
  { usuario: 'financiero.demo', nombre: 'Financiero Demo', email: 'financiero.demo@ejemplo.test', roles: ['Financiero'] },
  { usuario: 'multirol.demo', nombre: 'Multirol Demo', email: null, roles: ['Comprador', 'Recepción'] },
];
