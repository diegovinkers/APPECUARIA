import { describe, expect, it } from 'vitest';
import {
  subDeEventos,
  armarFilas,
  conSiglas,
  corregibleEvento,
  corregibleMovimiento,
  fechaHistorial,
  nombreMovimiento,
  nombreOperacion,
  nombresCortos,
  partesRecorrido,
  queSeDeshace,
  rutaDetalle,
  textoRecorrido,
} from './historial';

// Historial, fase 3 del diseño (02/12/2026): cómo se lee cada fila.
const EJ = 1;
const ER = 2;
const L = (id, nombre, campoId = EJ, extra = {}) => ({ id, nombre, campoId, sigla: campoId === EJ ? 'EJ' : 'ER', estancia: campoId === EJ ? 'Estancia Ejemplo' : 'Estancia Río', manga: false, ...extra });
const MANGA = L(90, 'Manga', EJ, { manga: true });
const texto = (r, campoId = EJ) => textoRecorrido(conSiglas(partesRecorrido(r), campoId));

describe('la fecha', () => {
  it('"01/12" si es de este año; "01/01/27" si no', () => {
    expect(fechaHistorial('2026-12-01', '2026-12-02')).toBe('01/12');
    expect(fechaHistorial('2027-01-01', '2026-12-02')).toBe('01/01/27');
    expect(fechaHistorial('2025-11-30', '2026-12-02')).toBe('30/11/25');
    expect(fechaHistorial(null)).toBe('—');
  });
});

describe('el recorrido (columna Dónde)', () => {
  it('origen → destino; la Manga solo si pasaron por ahí', () => {
    expect(texto({ origenes: [L(9, 'P 9')], manga: MANGA, destinos: [L(9, 'P 9')] })).toBe('P 9 → Manga → P 9');
    expect(texto({ origenes: [L(3, '10.3')], destinos: [L(7, '44')] })).toBe('10.3 → 44');
  });

  it('una entrada empieza con la flecha; una salida termina con ella; un evento no tiene flecha', () => {
    expect(texto({ destinos: [L(16, 'P 53')] })).toBe('→ P 53');
    expect(texto({ origenes: [L(10, '72.1/2')] })).toBe('72.1/2 →');
    expect(texto({ origenes: [L(19, 'Frente B')], quieto: true })).toBe('Frente B');
  });

  it('a lo sumo tres lugares: más de dos potreros son "3 potreros"', () => {
    expect(texto({ origenes: [L(15, 'P 15')], manga: MANGA, destinos: [L(1, '8.1'), L(2, '8.2'), L(3, '10.3')] })).toBe('P 15 → Manga → 3 potreros');
    expect(texto({ origenes: [L(6, '42'), L(4, '8.8/9')], destinos: [L(20, 'Pivot 1'), L(6, '42')] })).toBe('42, 8.8/9 → Pivot 1, 42');
  });

  it('las siglas: con "Todas", adelante y cada vez que cambia la estancia; con una elegida, solo las de otra', () => {
    const entreCampos = { origenes: [L(22, 'Olivera')], destinos: [L(27, 'Cuaro chico', ER)] };
    expect(texto(entreCampos, null)).toBe('EJ Olivera → ER Cuaro chico');
    expect(texto(entreCampos, EJ)).toBe('Olivera → ER Cuaro chico');
    expect(texto(entreCampos, ER)).toBe('EJ Olivera → Cuaro chico');
    expect(texto({ origenes: [L(9, 'P 9')], manga: MANGA, destinos: [L(9, 'P 9')] }, null)).toBe('EJ P 9 → Manga → P 9');
  });
});

describe('los nombres (columna Movimiento)', () => {
  it('lo que pasó, nunca "Lote entero"', () => {
    expect(nombreMovimiento({ modo: 'ENTERO', tipo: { clave: 'LOTE_ENTERO', nombre: 'Lote entero' } })).toBe('Cambio de potrero');
    expect(nombreMovimiento({ modo: 'NUEVO', tipo: { clave: 'LOTE_NUEVO', nombre: 'Lote nuevo' } })).toBe('Cambio de potrero');
    expect(nombreMovimiento({ modo: 'CATEGORIA', tipo: { clave: 'CAMBIO_CATEGORIA', nombre: 'Cambio de categoría' } })).toBe('Cambio de categoría');
    expect(nombreMovimiento({ modo: 'SALIDA', tipo: { clave: 'VENTA', nombre: 'Venta o faena' } })).toBe('Venta o faena');
    expect(nombreMovimiento({ modo: 'ENTRADA', tipo: { clave: 'COMPRA', nombre: 'Compra' } })).toBe('Compra');
  });

  it('una operación: los eventos (hasta dos y "+N"); un proceso, la etapa; nunca "Proceso"', () => {
    expect(nombresCortos(['Vacuna aftosa', 'Pesada', 'Recuento'])).toBe('Vacuna aftosa · Pesada +1');
    expect(nombreOperacion({ tipo: 'MANGA', eventos: ['Vacuna aftosa', 'Pesada'], movimientos: [] })).toBe('Vacuna aftosa · Pesada');
    expect(nombreOperacion({ tipo: 'PROCESO', etapa: 'Ecografía', eventos: [], movimientos: [] })).toBe('Ecografía');
    expect(nombreOperacion({ tipo: 'MANGA', etapa: 'Ecografía', eventos: ['Vacuna aftosa'], movimientos: [] })).toBe('Ecografía · Vacuna aftosa');
  });

  it('sin eventos: "Cambio de potrero (2 lotes)", "Traslado a Estancia Río", o lo que no es solo mover', () => {
    expect(nombreOperacion({ tipo: 'MULTIPLE', eventos: [], movimientos: [], cantidadLotes: 2 })).toBe('Cambio de potrero (2 lotes)');
    expect(nombreOperacion({ tipo: 'MANGA', eventos: [], movimientos: [], cantidadLotes: 1 })).toBe('Cambio de potrero');
    expect(nombreOperacion({ tipo: 'ENTRE_CAMPOS', destinoTraslado: 'Estancia Río', eventos: [], movimientos: [] })).toBe('Traslado a Estancia Río');
    expect(nombreOperacion({ tipo: 'MANGA', eventos: [], movimientos: ['Venta o faena'] })).toBe('Venta o faena');
    // Al feedlot / Sacar a campo (07/12): el título con el motivo, sin repetir "Al feedlot".
    expect(nombreOperacion({ tipo: 'FEEDLOT', titulo: 'Al feedlot · Engorde / terminación', eventos: [], movimientos: ['Al feedlot'] })).toBe('Al feedlot · Engorde / terminación');
    expect(nombreOperacion({ tipo: 'FEEDLOT', titulo: 'Sacar a campo · Recría', eventos: ['Pesada'], movimientos: ['Sacar a campo'] })).toBe('Sacar a campo · Recría · Pesada');
    expect(nombreMovimiento({ modo: 'ENTERO', tipo: { clave: 'SALIDA_FEEDLOT', nombre: 'Sacar a campo' } })).toBe('Sacar a campo');
  });
});

// Una operación por la Manga: P 9 → Manga → vacuna y pesada → P 9.
const potrero = (id, nombre, campoId = EJ, tipo = 'COMUN') => ({ id, nombre, campoId, tipo, campo: { sigla: campoId === EJ ? 'EJ' : 'ER' } });
const OP1 = { id: 1, tipo: 'MANGA', titulo: 'Vacunación', estado: 'CERRADA', porManga: true };
const RESUMEN1 = {
  id: 1,
  tipo: 'MANGA',
  titulo: 'Vacunación',
  proceso: null,
  etapa: null,
  eventos: ['Vacuna aftosa', 'Pesada'],
  movimientos: [],
  cantidadLotes: 1,
  recorrido: { origenes: [L(9, 'P 9')], manga: MANGA, destinos: [L(9, 'P 9')] },
  estancias: ['EJ'],
  lotes: ['26-14'],
  categorias: ['Terneros'],
  cabezas: 120,
  revertida: false,
  puedeRevertir: false,
  pasos: [],
};
const mov = (id, extra) => ({
  id,
  fecha: '2026-11-28',
  creadoEn: `2026-11-28T10:0${id % 10}:00Z`,
  modo: 'ENTERO',
  tipo: { clave: 'LOTE_ENTERO', nombre: 'Lote entero' },
  cabezas: 120,
  categoriaOrigen: 'Terneros',
  categoriaDestino: 'Terneros',
  potreroOrigen: potrero(9, 'P 9'),
  potreroDestino: potrero(90, 'Manga', EJ, 'MANGA'),
  loteOrigen: { id: 14, nombre: '26-14' },
  loteDestino: { id: 14, nombre: '26-14' },
  usuario: 'Capataz',
  revertido: false,
  puedeRevertir: false,
  operacion: OP1,
  ...extra,
});
const evento = (id, extra) => ({
  id,
  grupoId: `g${id}`,
  fecha: '2026-11-28',
  creadoEn: '2026-11-28T10:05:00Z',
  tipo: { clave: 'VACUNA_AFTOSA', nombre: 'Vacuna aftosa' },
  cabezas: 120,
  texto: '',
  potrero: potrero(90, 'Manga', EJ, 'MANGA'),
  lote: { id: 14, nombre: '26-14' },
  categoria: 'Terneros',
  operacion: OP1,
  anulado: false,
  puedeAnular: true,
  ...extra,
});

describe('una fila por operación o por cosa que pasó', () => {
  it('la operación por la Manga es una sola fila en Movimientos: "Vacuna aftosa · Pesada", P 9 → Manga → P 9', () => {
    const movimientos = [mov(2, { potreroOrigen: potrero(90, 'Manga', EJ, 'MANGA'), potreroDestino: potrero(9, 'P 9') }), mov(1)];
    const filas = armarFilas(movimientos, EJ, [], { 1: RESUMEN1 });
    expect(filas).toHaveLength(1);
    expect(filas[0]).toMatchObject({ clave: 'o1', tipo: 'Vacuna aftosa · Pesada', donde: 'P 9 → Manga → P 9', cabezas: 120, sub: 'Terneros', lotes: '26-14' });
  });

  it('y también en Eventos (la misma fila, armada con sus eventos)', () => {
    const filas = armarFilas([], EJ, [evento(41), evento(42, { tipo: { clave: 'PESADA', nombre: 'Pesada' } })], { 1: RESUMEN1 });
    expect(filas).toHaveLength(1);
    expect(filas[0]).toMatchObject({ clave: 'o1', tipo: 'Vacuna aftosa · Pesada', donde: 'P 9 → Manga → P 9' });
  });

  it('las reversiones no tienen fila: lo revertido queda tachado ("revertida")', () => {
    const original = { ...mov(15, { operacion: { id: 9, tipo: 'SIMPLE' }, potreroDestino: potrero(20, 'Pivot 1') }), revertido: true };
    const reversion = { ...mov(16, { operacion: { id: 10, tipo: 'REVERSION' }, potreroOrigen: potrero(20, 'Pivot 1'), potreroDestino: potrero(9, 'P 9') }), modo: 'REVERSION' };
    const filas = armarFilas([reversion, original], EJ, [], {});
    expect(filas).toHaveLength(1);
    expect(filas[0]).toMatchObject({ clave: 'm15', tipo: 'Cambio de potrero', revertido: true, donde: 'P 9 → Pivot 1' });
  });

  it('un proceso: la etapa arriba y el proceso (chico) debajo', () => {
    const resumen = { ...RESUMEN1, id: 5, tipo: 'PROCESO', etapa: 'Ecografía', eventos: [], proceso: { id: 3, nombre: 'Entore 2026-27 · P 15' }, categorias: ['Vacas de cría'] };
    const [fila] = armarFilas([mov(30, { operacion: { id: 5, tipo: 'PROCESO' } })], EJ, [], { 5: resumen });
    expect(fila).toMatchObject({ tipo: 'Ecografía', proceso: 'Entore 2026-27 · P 15', sub: 'Entore 2026-27 · P 15 · Vacas de cría' });
  });

  it('una carga de eventos suelta: el nombre, "(3 lotes)", los potreros y el dato debajo', () => {
    const suelta = { id: 7, tipo: 'SIMPLE' };
    const lista = [
      evento(51, { grupoId: 'g', operacion: suelta, potrero: potrero(13, '81.1/2/3/4'), categoria: 'Vacas de cría', texto: 'Aftosa bivalente' }),
      evento(52, { grupoId: 'g', operacion: suelta, potrero: potrero(13, '81.1/2/3/4'), categoria: 'Terneros/as', texto: 'Aftosa bivalente' }),
      evento(53, { grupoId: 'g', operacion: suelta, potrero: potrero(23, 'Cerro'), categoria: 'Vacas de cría', texto: 'Aftosa bivalente' }),
    ];
    const [fila] = armarFilas([], EJ, lista, {});
    expect(fila).toMatchObject({ clave: 'gg', tipo: 'Vacuna aftosa (3 lotes)', donde: '81.1/2/3/4, Cerro', cabezas: 360, sub: 'Aftosa bivalente · Vacas de cría, Terneros/as' });
  });
});

// --- El detalle (fase 4 del diseño, 02/12/2026) ---
const tipoEv = (clave, nombre) => ({ id: 1, clave, nombre });
const unEvento = (extra = {}) => ({
  id: 41,
  grupoId: 'g1',
  tipo: tipoEv('VACUNA_AFTOSA', 'Vacuna aftosa'),
  lote: { id: 5, nombre: '26-05' },
  potrero: { id: 9, nombre: 'P 9', tipo: 'COMUN' },
  anulado: false,
  cambiaStock: false,
  operacion: { id: 60, tipo: 'SIMPLE' },
  ...extra,
});

describe('adónde lleva tocar una fila', () => {
  it('a la página de su operación (también un movimiento suelto o una carga de eventos: son una SIMPLE)', () => {
    expect(rutaDetalle({ op: { id: 8 } })).toBe('/pecuaria/historial/operacion/8');
    expect(rutaDetalle({ m: { operacion: { id: 3, tipo: 'SIMPLE' } } })).toBe('/pecuaria/historial/operacion/3');
    expect(rutaDetalle({ eventos: [unEvento()] })).toBe('/pecuaria/historial/operacion/60');
  });
  it('sin operación (los anclas de un proceso), a la de su carga; sin nada, a ningún lado', () => {
    expect(rutaDetalle({ eventos: [unEvento({ operacion: null, grupoId: 'abc' })] })).toBe('/pecuaria/historial/carga/abc');
    expect(rutaDetalle({ m: { operacion: null } })).toBeNull();
  });
});

describe('qué se deshace (lo dice la ventana antes de revertir)', () => {
  it('una operación, del último paso al primero: "Vuelven de la Manga a P 9"', () => {
    const P9 = L(9, 'P 9');
    const fila = {
      pasos: [
        { clase: 'movimiento', cabezas: 120, categoria: 'Terneros', desde: P9, hasta: MANGA, revertido: false },
        { clase: 'evento', nombre: 'Vacuna aftosa', lote: { nombre: '26-05' }, revertido: false },
        { clase: 'movimiento', cabezas: 120, categoria: 'Terneros', desde: MANGA, hasta: L(12, 'P 12'), revertido: false },
      ],
    };
    expect(queSeDeshace(fila)).toEqual(['Vuelven de P 12 a la Manga: 120 Terneros', 'Se anula Vacuna aftosa del lote 26-05', 'Vuelven de la Manga a P 9: 120 Terneros']);
  });
  it('un movimiento suelto: una entrada se saca, una salida vuelve; lo ya revertido no se cuenta', () => {
    expect(queSeDeshace({ m: { cabezas: 10, categoriaDestino: 'Vacas', potreroOrigen: null, potreroDestino: { id: 4, nombre: 'P 4', tipo: 'COMUN' } } })).toEqual(['Se sacan de P 4: 10 Vacas']);
    expect(queSeDeshace({ m: { cabezas: 3, categoriaOrigen: 'Vacas', potreroOrigen: { id: 4, nombre: 'P 4', tipo: 'COMUN' }, potreroDestino: null } })).toEqual(['Vuelven a P 4: 3 Vacas']);
    expect(queSeDeshace({ pasos: [{ clase: 'evento', nombre: 'Pesada', revertido: true }] })).toEqual([]);
  });
  it('una carga de eventos: cada lote y, si tocó el stock, que vuelve', () => {
    expect(queSeDeshace({ eventos: [unEvento(), unEvento({ id: 42, anulado: true })] })).toEqual(['Se anula Vacuna aftosa del lote 26-05 en P 9']);
    expect(queSeDeshace({ eventos: [unEvento({ tipo: tipoEv('PESADA', 'Pesada'), cambiaStock: true })] })).toEqual([
      'Se anula Pesada del lote 26-05 en P 9',
      'El stock de esos lotes vuelve a como estaba antes.',
    ]);
  });
});

describe('qué se corrige sin revertir (regla d)', () => {
  it('el peso de una pesada y el conteo de un recuento; nada más', () => {
    expect(corregibleEvento(unEvento({ tipo: tipoEv('PESADA', 'Pesada') }))).toBe('peso');
    expect(corregibleEvento(unEvento({ tipo: tipoEv('RECUENTO', 'Recuento') }))).toBe('conteo');
    expect(corregibleEvento(unEvento())).toBeNull();
  });
  it('nunca lo anulado, lo ya corregido ni lo de un proceso', () => {
    const pesada = (extra) => unEvento({ tipo: tipoEv('PESADA', 'Pesada'), ...extra });
    expect(corregibleEvento(pesada({ anulado: true }))).toBeNull();
    expect(corregibleEvento(pesada({ corregidoPor: { id: 9 } }))).toBeNull();
    expect(corregibleEvento(pesada({ proceso: { id: 2 } }))).toBeNull();
  });
  it('el peso de un movimiento que llevó animales a un potrero (no una salida, ni lo revertido, ni lo ya corregido)', () => {
    const m = { modo: 'ENTERO', loteDestino: { id: 5 }, revertido: false, operacion: { tipo: 'SIMPLE' } };
    expect(corregibleMovimiento(m, null)).toBe(true);
    expect(corregibleMovimiento({ ...m, modo: 'SALIDA', loteDestino: null }, null)).toBe(false);
    expect(corregibleMovimiento({ ...m, revertido: true }, null)).toBe(false);
    expect(corregibleMovimiento(m, { id: 3 })).toBe(false);
    expect(corregibleMovimiento({ ...m, operacion: { tipo: 'PROCESO' } }, null)).toBe(false);
  });
});

describe('la segunda línea de una carga de eventos (12/12)', () => {
  it('no repite la categoría que ya dice el proceso', () => {
    expect(subDeEventos('Servicio 2026-27 · Vacas paridas', '', ['Vacas paridas'])).toBe('Servicio 2026-27 · Vacas paridas');
    expect(subDeEventos(null, '83 preñadas', ['Vacas', 'Vaquillonas'])).toBe('83 preñadas · Vacas, Vaquillonas');
  });
});
