import { describe, expect, it } from 'vitest';
import { EVENTOS, PANEL, PRINCIPAL, REGISTRAR, esCarga, inicioPara, menuPara, puede, rutaEvento, seccionActiva, seccionDe, veValor } from './menu.js';

const PECUARIA_TODO = ['pecuaria:ANULAR', 'pecuaria:CREAR', 'pecuaria:EDITAR', 'pecuaria:VER'];
const superadmin = { nombre: 'Superadmin', esSuperadmin: true, roles: [], permisos: [] };
// Como los roles del seed (vistas por rol, 06/12).
const DUENO = ['pecuaria-resumen:VER', 'pecuaria-valor:VER'];
const TAREAS_TODO = ['tareas:ANULAR', 'tareas:CREAR', 'tareas:EDITAR', 'tareas:VER'];
const PROCESOS_TODO = ['pecuaria-procesos:CREAR', 'pecuaria-procesos:VER'];
const encargado = { nombre: 'Encargado', esSuperadmin: false, permisos: [...PECUARIA_TODO, ...DUENO, ...TAREAS_TODO, ...PROCESOS_TODO], todasLasEstancias: true };
const capataz = { nombre: 'Capataz', esSuperadmin: false, permisos: ['pecuaria:CREAR', 'pecuaria:VER', 'tareas:EDITAR', 'tareas:VER'] };
const direccion = { nombre: 'Dirección', esSuperadmin: false, permisos: ['auditoria:VER', 'pecuaria:VER', 'pecuaria-procesos:VER', ...DUENO] };
const admin = { nombre: 'Admin', esSuperadmin: false, permisos: ['roles:VER', 'usuarios:CREAR', 'usuarios:EDITAR', 'usuarios:VER'] };
const sinRol = { nombre: 'Sin rol', esSuperadmin: false, permisos: [] };
const claves = (items) => items.map((i) => i.clave);
const panel = (user) => Object.fromEntries(menuPara(user).panel.map((g) => [g.grupo, claves(g.items)]));

describe('menuPara', () => {
  it('el superadmin ve todo: lo diario, el panel completo y todo el "+"', () => {
    const m = menuPara(superadmin);
    // Con Procesos, Tareas va en el ☰ (noche del 12/12).
    expect(claves(m.principal)).toEqual(['inicio', 'potreros', 'procesos', 'registro']);
    expect(claves(m.abajo)).toEqual(claves(m.principal));
    expect(panel(superadmin)).toEqual({
      Campo: ['pecuaria', 'parcelas', 'tareas'],
      Pecuaria: ['importar', 'configuracion'],
      Administración: ['usuarios', 'roles', 'avisos'],
    });
    expect(claves(m.registrar)).toEqual(claves(REGISTRAR));
  });

  it('el encargado: todo Pecuaria, nada de Administración', () => {
    expect(panel(encargado)).toEqual({ Campo: ['pecuaria', 'parcelas', 'tareas'], Pecuaria: ['importar', 'configuracion'] });
    // Todo el "+" menos la Corrección de stock (solo el superadmin, 02/12).
    expect(claves(menuPara(encargado).registrar)).toEqual(claves(REGISTRAR).filter((c) => c !== 'correccion'));
    expect(claves(menuPara(superadmin).registrar)).toContain('correccion');
  });

  it('el capataz: ve y registra, pero no importa ni configura', () => {
    expect(panel(capataz)).toEqual({ Campo: ['pecuaria', 'parcelas'] });
    // Inicio (sus objetivos) y Tareas (11/12).
    // Sin Procesos (no tiene pecuaria-procesos:VER).
    expect(claves(menuPara(capataz).principal)).toEqual(['inicio', 'tareas', 'potreros', 'registro']);
    expect(claves(menuPara(capataz).abajo)).toEqual(['inicio', 'tareas', 'potreros', 'registro']);
    // Mover entre campos, solo quien ve todas las estancias (Diego, 01/12).
    expect(claves(menuPara(capataz).registrar)).toEqual(claves(REGISTRAR).filter((c) => c !== 'entreCampos' && c !== 'correccion'));
  });

  it('el "+" ya no tiene la pestaña Procesos (11/12)', () => {
    expect(menuPara(capataz).procesos).toBeUndefined();
    expect(menuPara(encargado).procesos).toBeUndefined();
  });

  it('el jefe (todo): Inicio, Potreros, Procesos e Historial; Tareas en el ☰ (noche del 12/12)', () => {
    expect(claves(menuPara(encargado).abajo)).toEqual(['inicio', 'potreros', 'procesos', 'registro']);
    expect(menuPara(encargado).abajo.find((i) => i.clave === 'procesos').ruta).toBe('/pecuaria/procesos');
  });

  it('Dirección: mira, sin el "+"', () => {
    // El dueño, sin Tareas: Inicio es su Resumen.
    expect(claves(menuPara(direccion).principal)).toEqual(['inicio', 'potreros', 'procesos', 'registro']);
    expect(claves(menuPara(direccion).abajo)).toEqual(['inicio', 'potreros', 'procesos', 'registro']);
    expect(menuPara(direccion).registrar).toEqual([]);
  });

  it('Avisos (anulaciones y reversiones, 11/12): solo el superadmin', () => {
    const item = menuPara(superadmin).panel.flatMap((g) => g.items).find((i) => i.clave === 'avisos');
    expect(item.ruta).toBe('/avisos');
    for (const user of [encargado, capataz, direccion, admin]) {
      expect(menuPara(user).panel.flatMap((g) => g.items).some((i) => i.clave === 'avisos'), user.nombre).toBe(false);
    }
  });

  it('un administrador sin Pecuaria ve solo Administración', () => {
    const m = menuPara(admin);
    expect(m.principal).toEqual([]);
    expect(panel(admin)).toEqual({ Administración: ['usuarios', 'roles'] });
  });

  it('sin sesión, con la contraseña por cambiar o sin rol, no hay menú', () => {
    for (const user of [null, { ...superadmin, debeCambiarPassword: true }, sinRol]) {
      const m = menuPara(user);
      expect(m.principal).toEqual([]);
      expect(m.panel).toEqual([]);
      expect(m.registrar).toEqual([]);
    }
  });

  it('"Parcelas · pronto" se muestra pero sin dirección', () => {
    const parcelas = PANEL.flatMap((g) => g.items).find((i) => i.clave === 'parcelas');
    expect(parcelas.pronto).toBe(true);
    expect(parcelas.ruta).toBeUndefined();
  });
});

describe('inicioPara', () => {
  it('la primera pantalla que puede usar', () => {
    expect(inicioPara(direccion)).toBe('/pecuaria/inicio');
    expect(inicioPara(encargado)).toBe('/pecuaria/inicio');
    expect(inicioPara(capataz)).toBe('/pecuaria/inicio');
    // Un rol de Pecuaria sin Resumen ni Tareas: Potreros.
    expect(inicioPara({ ...sinRol, permisos: ['pecuaria:VER'] })).toBe('/pecuaria/potreros');
    expect(inicioPara(admin)).toBe('/users');
    expect(inicioPara(sinRol)).toBe('/profile');
  });
});

describe('puede', () => {
  it('el superadmin puede todo; los demás, lo que den sus roles', () => {
    expect(puede(null, undefined)).toBe(true);
    expect(puede(null, 'pecuaria:VER')).toBe(false);
    expect(puede(superadmin, 'usuarios:ANULAR')).toBe(true);
    expect(puede(capataz, 'pecuaria:CREAR')).toBe(true);
    expect(puede(capataz, 'pecuaria:ANULAR')).toBe(false);
    expect(puede(direccion, 'pecuaria:CREAR')).toBe(false);
  });
});

describe('la lista', () => {
  it('cada ítem con dirección pide un permiso con el formato del servidor (modulo:ACCION)', () => {
    const todos = [...PRINCIPAL, ...PANEL.flatMap((g) => g.items), ...REGISTRAR];
    // 'superadmin': lo que hace solo el superadmin (la corrección del stock).
    // Una lista (el Inicio) es "alguno de estos".
    for (const item of todos) if (!item.pronto) for (const r of [item.requiere].flat()) expect(r, item.clave).toMatch(/^([a-z-]+:(VER|CREAR|EDITAR|APROBAR|ANULAR)|superadmin)$/);
  });

  it('las acciones del "+" arman la dirección de la pantalla que ya existe', () => {
    const por = Object.fromEntries(REGISTRAR.map((a) => [a.clave, a]));
    expect(por.mover.destino(3, 7)).toBe('/pecuaria/mover?potrero=3&lote=7');
    expect(por.categoria.destino(3, 7)).toBe('/pecuaria/mover?potrero=3&lote=7&cambio=categoria');
    // Cada entrada y cada salida, con su tipo ya elegido.
    expect(por.nacimiento.destino(3)).toBe('/pecuaria/registrar?efecto=ENTRA&potrero=3&tipo=NACIMIENTO');
    expect(por.trasladoEntrada.destino(3)).toBe('/pecuaria/registrar?efecto=ENTRA&potrero=3&tipo=TRASLADO_ENTRADA');
    expect(por.venta.destino(3, 7)).toBe('/pecuaria/registrar?efecto=SALE&potrero=3&lote=7&tipo=VENTA');
    expect(por.perdida.destino(3, 7)).toBe('/pecuaria/registrar?efecto=SALE&potrero=3&lote=7&tipo=PERDIDA');
    expect(por.correccion.destino(3)).toBe('/pecuaria/potreros/3');
    // El destete no está en el "+" (es un evento: se hace desde su proceso).
    expect(por.destete).toBeUndefined();
    // Paso 5: van directo a su pantalla (cada una pregunta lo suyo).
    expect(por.entreCampos.pide).toBeUndefined();
    expect(por.entreCampos.destino()).toBe('/pecuaria/mover-entre-campos');
    expect(por.multiple.destino()).toBe('/pecuaria/movimiento-multiple');
  });
});

describe('el "+" ordenado y el botón Eventos (20/11)', () => {
  it('el "+" en el orden del boceto: mover arriba (el primero grande), entra y sale, y la corrección abajo', () => {
    const de = (seccion) => REGISTRAR.filter((a) => a.seccion === seccion).map((a) => a.texto);
    expect(de('mover')).toEqual(['Mover de potrero', 'Cambio de categoría', 'Al feedlot', 'Sacar a campo', 'Mover entre campos', 'Movimiento múltiple']);
    expect(de('entra')).toEqual(['Nacimiento', 'Compra', 'Traslado']);
    expect(de('sale')).toEqual(['Venta', 'Muerte', 'Traslado', 'Consumo', 'Pérdida']);
    expect(de('otro')).toEqual(['Corrección de stock']);
    expect(REGISTRAR.filter((a) => a.grande).map((a) => a.clave)).toEqual(['mover']);
  });

  it('"Eventos" pide registrar (pecuaria:CREAR): el capataz lo tiene, Dirección no', () => {
    expect(EVENTOS.requiere).toBe('pecuaria:CREAR');
    expect(menuPara(capataz).eventos).toBe(EVENTOS);
    expect(menuPara(superadmin).eventos).toBe(EVENTOS);
    expect(menuPara(direccion).eventos).toBeNull();
    expect(menuPara(null).eventos).toBeNull();
  });

  it('la dirección del camino de un evento, con lo de dónde se abrió', () => {
    expect(rutaEvento(5)).toBe('/pecuaria/eventos/nuevo?tipo=5');
    expect(rutaEvento(5, { potrero: 10 })).toBe('/pecuaria/eventos/nuevo?tipo=5&potrero=10');
    expect(rutaEvento(5, { lote: 7 })).toBe('/pecuaria/eventos/nuevo?tipo=5&lote=7');
  });
});

describe('vistas por rol (06/12)', () => {
  it('el valor en USD es un permiso: el capataz no lo tiene; Dirección, el encargado y el superadmin sí', () => {
    expect(veValor(capataz)).toBe(false);
    expect(veValor(direccion)).toBe(true);
    expect(veValor(encargado)).toBe(true);
    expect(veValor(superadmin)).toBe(true);
    expect(veValor(null)).toBe(true);
  });

  it('solo el permiso decide: un capataz al que le marcan el valor lo ve', () => {
    expect(veValor({ ...capataz, permisos: [...capataz.permisos, 'pecuaria-valor:VER'] })).toBe(true);
    expect(veValor({ ...encargado, permisos: PECUARIA_TODO })).toBe(false);
  });

  it('Inicio: quien tiene Objetivos (tareas) o el Resumen; marcado también en /pecuaria/resumen', () => {
    expect(puede(capataz, ['tareas:VER', 'pecuaria-resumen:VER'])).toBe(true);
    expect(puede(direccion, ['tareas:VER', 'pecuaria-resumen:VER'])).toBe(true);
    expect(puede({ ...capataz, permisos: ['pecuaria:VER'] }, ['tareas:VER', 'pecuaria-resumen:VER'])).toBe(false);
    expect(menuPara(encargado).abajo[0]).toMatchObject({ texto: 'Inicio', ruta: '/pecuaria/inicio', activoEn: ['/pecuaria/inicio', '/pecuaria/resumen'] });
  });
});

describe('dónde estás (noche del 12/12)', () => {
  const abajo = menuPara(capataz).abajo;
  const jefe = menuPara(encargado).abajo;

  it('las cargas: pasos, cargas y formularios con su barra de acciones', () => {
    for (const r of ['/pecuaria/mover', '/pecuaria/registrar', '/pecuaria/eventos/nuevo', '/pecuaria/pasto/nuevo', '/pecuaria/lluvia/nueva', '/pecuaria/al-feedlot', '/pecuaria/movimiento-multiple', '/pecuaria/procesos/nuevo', '/pecuaria/procesos/7/etapa/DESTETE', '/pecuaria/procesos/7/tanda', '/pecuaria/potreros/nuevo', '/pecuaria/configuracion']) {
      expect(esCarga(r), r).toBe(true);
    }
    for (const r of ['/pecuaria/potreros', '/pecuaria/potreros/12', '/pecuaria/historial', '/pecuaria/procesos', '/pecuaria/procesos/7', '/pecuaria/inicio', '/pecuaria/lotes/3']) {
      expect(esCarga(r), r).toBe(false);
    }
  });

  it('las fichas de potrero y de lote marcan Potreros; la de la Manga, Historial', () => {
    expect(seccionDe('/pecuaria/potreros', abajo)).toBe('potreros');
    expect(seccionDe('/pecuaria/potreros/12', abajo)).toBe('potreros');
    expect(seccionDe('/pecuaria/lotes/3', abajo)).toBe('potreros');
    expect(seccionDe('/pecuaria/operaciones/45', abajo)).toBe('registro');
    expect(seccionDe('/pecuaria/historial/operacion/45', abajo)).toBe('registro');
    expect(seccionDe('/pecuaria/resumen', abajo)).toBe('inicio');
    expect(seccionDe('/pecuaria/procesos/7', jefe)).toBe('procesos');
    expect(seccionDe('/pecuaria/configuracion', jefe)).toBeNull();
  });

  it('una carga marca la sección desde donde se entró, o Inicio', () => {
    expect(seccionActiva('/pecuaria/mover', abajo, 'potreros')).toBe('potreros');
    expect(seccionActiva('/pecuaria/mover', abajo, null)).toBe('inicio');
    // Una sección que no está en su barra (el capataz no tiene Procesos): Inicio.
    expect(seccionActiva('/pecuaria/mover', abajo, 'procesos')).toBe('inicio');
    expect(seccionActiva('/pecuaria/potreros', abajo, 'registro')).toBe('potreros');
  });
});
