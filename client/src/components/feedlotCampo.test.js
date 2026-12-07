// Al feedlot y Sacar a campo (07/12): lo puro.
import { describe, expect, it } from 'vitest';
import {
  accionesPara,
  cuerpoFeedlot,
  direccionDe,
  esFamiliaVisible,
  ordenarDestinos,
  resultadoCorto,
  rutaAlTerminar,
  textoDestino,
  textoEncierre,
  textoListo,
} from './feedlotCampo';
import { REGISTRAR } from '../navegacion/menu';

// Estancia Ejemplo (EJ) con su feedlot (FE); Otra (OT) sin feedlot; un feedlot suelto (FS).
const EJ = { id: 1, nombre: 'Estancia Ejemplo', tipo: 'ESTANCIA', activo: true };
const OT = { id: 2, nombre: 'Otra', tipo: 'ESTANCIA', activo: true };
const FE = { id: 3, nombre: 'Feedlot Ejemplo', tipo: 'CONFINAMIENTO', estanciaId: 1, activo: true };
const FS = { id: 4, nombre: 'Feedlot Suelto', tipo: 'CONFINAMIENTO', estanciaId: null, activo: true };
const campos = [EJ, OT, FE, FS];

const claves = (lista) => lista.map((a) => a.clave);

describe('el "+" según dónde estás', () => {
  it('en una estancia con feedlot: Al feedlot (no Sacar a campo)', () => {
    const a = accionesPara(REGISTRAR, { campos, campo: EJ, esFeedlot: false });
    expect(claves(a)).toContain('alFeedlot');
    expect(claves(a)).not.toContain('sacarACampo');
    expect(a.find((x) => x.clave === 'mover').texto).toBe('Mover de potrero');
  });
  it('en una estancia sin feedlot, ninguna de las dos', () => {
    const a = claves(accionesPara(REGISTRAR, { campos, campo: OT, esFeedlot: false }));
    expect(a).not.toContain('alFeedlot');
    expect(a).not.toContain('sacarACampo');
  });
  it('en un feedlot con estancia: Sacar a campo y "Mover de corral"', () => {
    const a = accionesPara(REGISTRAR, { campos, campo: FE, esFeedlot: true });
    expect(claves(a)).toContain('sacarACampo');
    expect(claves(a)).not.toContain('alFeedlot');
    expect(a.find((x) => x.clave === 'mover').texto).toBe('Mover de corral');
  });
  it('un feedlot sin estancia (o con la estancia que el usuario no tiene) no ofrece Sacar a campo', () => {
    expect(claves(accionesPara(REGISTRAR, { campos, campo: FS, esFeedlot: true }))).not.toContain('sacarACampo');
    expect(claves(accionesPara(REGISTRAR, { campos: [FE], campo: FE, esFeedlot: true }))).not.toContain('sacarACampo');
  });
  it('con "Todas las estancias": Al feedlot si alguna tiene feedlot', () => {
    expect(claves(accionesPara(REGISTRAR, { campos, campo: null, camposDelGrupo: [EJ, OT], esFeedlot: false }))).toContain('alFeedlot');
    expect(claves(accionesPara(REGISTRAR, { campos, campo: null, camposDelGrupo: [OT], esFeedlot: false }))).not.toContain('alFeedlot');
  });
  it('esFamiliaVisible: una estancia y su feedlot, si los ve a los dos', () => {
    expect(esFamiliaVisible(campos, [1, 3])).toBe(true);
    expect(esFamiliaVisible(campos, [1, 3, 3, null])).toBe(true);
    expect(esFamiliaVisible(campos, [1, 2])).toBe(false);
    expect(esFamiliaVisible(campos, [2, 3])).toBe(false);
    expect(esFamiliaVisible([EJ], [1, 3])).toBe(false);
    expect(esFamiliaVisible(campos, [1])).toBe(true);
  });
  it('direccionDe: ENTRADA en la estancia, SALIDA en su feedlot, null si no hay pareja', () => {
    expect(direccionDe(campos, 1)).toBe('ENTRADA');
    expect(direccionDe(campos, 3)).toBe('SALIDA');
    expect(direccionDe(campos, 2)).toBeNull();
    expect(direccionDe(campos, 4)).toBeNull();
    expect(direccionDe(undefined, 1)).toBeNull();
  });
});

describe('lo que manda la pantalla', () => {
  const lote = { id: 11, cabezas: 120 };
  const engorde = { id: 21, nombre: 'Engorde / terminación', pidePeso: true, pideNota: false };
  const otro = { id: 29, nombre: 'Otro', pidePeso: false, pideNota: true };
  const recria = { id: 22, nombre: 'Recría', pidePeso: false, pideNota: false };
  const f = (extra = {}) => ({ porManga: false, destino: '50', cabezas: '120', peso: '', categoriaId: '', pastoOrigen: '', pastoDestino: '', fecha: '2026-12-07', nota: '', ...extra });

  it('al feedlot por engorde pide el peso; por recría no', () => {
    expect(cuerpoFeedlot(f(), { direccion: 'ENTRADA', lote, causa: engorde })).toBeNull();
    expect(cuerpoFeedlot(f({ peso: '180,5' }), { direccion: 'ENTRADA', lote, causa: engorde })).toEqual({
      direccion: 'ENTRADA',
      loteOrigenId: 11,
      cabezas: 120,
      causaId: 21,
      destinoPotreroId: 50,
      pesoPromedioKg: 180.5,
      fecha: '2026-12-07',
    });
    expect(cuerpoFeedlot(f(), { direccion: 'ENTRADA', lote, causa: recria })).not.toBeNull();
  });
  it('"Otro" pide el motivo escrito; sin motivo elegido, nada', () => {
    expect(cuerpoFeedlot(f(), { direccion: 'SALIDA', lote, causa: otro })).toBeNull();
    expect(cuerpoFeedlot(f({ nota: ' rengos ' }), { direccion: 'SALIDA', lote, causa: otro }).nota).toBe('rengos');
    expect(cuerpoFeedlot(f(), { direccion: 'SALIDA', lote, causa: null })).toBeNull();
  });
  it('cabezas: de 1 a las del lote; el destino es obligatorio salvo que queden en la Manga', () => {
    expect(cuerpoFeedlot(f({ cabezas: '121' }), { direccion: 'SALIDA', lote, causa: recria })).toBeNull();
    expect(cuerpoFeedlot(f({ cabezas: '0' }), { direccion: 'SALIDA', lote, causa: recria })).toBeNull();
    expect(cuerpoFeedlot(f({ destino: '' }), { direccion: 'SALIDA', lote, causa: recria })).toBeNull();
    const manga = cuerpoFeedlot(f({ porManga: true, destino: 'manga', pastoDestino: 'ALTO' }), { direccion: 'SALIDA', lote, causa: recria });
    expect(manga.porManga).toBe(true);
    expect(manga.destinoPotreroId).toBeUndefined();
    // En la Manga no hay pasto al entrar.
    expect(manga.pastoDestino).toBeUndefined();
  });
  it('a campo: la categoría nueva y el pasto al entrar, si se eligieron', () => {
    const c = cuerpoFeedlot(f({ cabezas: '40', categoriaId: '7', pastoDestino: 'MEDIO', peso: '290' }), { direccion: 'SALIDA', lote, causa: recria });
    expect(c).toMatchObject({ cabezas: 40, categoriaId: 7, pastoDestino: 'MEDIO', pesoPromedioKg: 290, destinoPotreroId: 50 });
  });
});

describe('los destinos', () => {
  const p = (id, nombre, cabezas, lotes = []) => ({ id, nombre, stock: { cabezas, lotes }, usoActual: { nombre: 'Campo natural' } });
  it('al feedlot, los corrales vacíos primero; a campo, por nombre', () => {
    const lista = [p(1, 'C 10', 0), p(2, 'C 2', 98), p(3, 'C 1', 0)];
    expect(ordenarDestinos(lista, 'ENTRADA').map((x) => x.nombre)).toEqual(['C 1', 'C 10', 'C 2']);
    expect(ordenarDestinos(lista, 'SALIDA').map((x) => x.nombre)).toEqual(['C 1', 'C 2', 'C 10']);
  });
  it('el texto: el corral con lo que tiene; el potrero, con su uso', () => {
    const lotes = [{ categoria: 'Novillos 1-2', cabezas: 98 }];
    expect(textoDestino(p(2, 'C 3', 98, lotes), 'ENTRADA')).toBe('C 3 · 98 Novillos 1-2');
    expect(textoDestino(p(1, 'C 5', 0), 'ENTRADA')).toBe('C 5 · vacío');
    expect(textoDestino(p(4, '12', 0), 'SALIDA')).toBe('12 · vacío · Campo natural');
  });
});

describe('al terminar', () => {
  const base = { operacion: { id: 45 }, causa: { nombre: 'Engorde / terminación' }, direccion: 'ENTRADA' };
  it('derecho, a la ficha del destino; por la Manga, a la operación', () => {
    expect(rutaAlTerminar({ ...base, pasos: [{}], movimiento: { potreroDestinoId: 50, enLaManga: false } })).toBe('/pecuaria/potreros/50');
    expect(rutaAlTerminar({ ...base, pasos: [{}, {}], movimiento: { potreroDestinoId: 50, enLaManga: false } })).toBe('/pecuaria/operaciones/45');
    expect(rutaAlTerminar({ ...base, pasos: [{}], movimiento: { potreroDestinoId: 9, enLaManga: true } })).toBe('/pecuaria/operaciones/45');
    // Desde la Manga, con otros lotes que siguen ahí: la operación sigue abierta.
    expect(rutaAlTerminar({ ...base, operacion: { id: 45, estado: 'ABIERTA' }, pasos: [{}], movimiento: { potreroDestinoId: 50, enLaManga: false } })).toBe('/pecuaria/operaciones/45');
  });
  it('el aviso dice el motivo o, al salir, el resultado', () => {
    const m = { cabezas: 120, potreroOrigen: '8.1', potreroDestino: 'C 3', enLaManga: false };
    expect(textoListo({ ...base, movimiento: m })).toBe('Listo: 120 cabezas de 8.1 a C 3 (Engorde / terminación).');
    expect(textoListo({ ...base, direccion: 'SALIDA', movimiento: { ...m, potreroOrigen: 'C 3', potreroDestino: '12' }, encierre: { texto: '85 días en el corral' } })).toBe(
      'Listo: 120 cabezas de C 3 a 12. 85 días en el corral.',
    );
  });
});

describe('el resultado del encierre', () => {
  const e = { fechaEntrada: '2026-09-13', pesoEntradaKg: 180, fechaSalida: '2026-12-07', dias: 85, pesoSalidaKg: 290, estimado: false, kgGanados: 110, gmdKg: 1.29 };
  it('como el servidor: días, pesos, kilos ganados y GMD', () => {
    expect(textoEncierre(e)).toBe('85 días en el corral · entraron con 180 kg, salen con 290 kg · +110 kg por cabeza · GMD 1,29 kg/día');
    expect(resultadoCorto(e)).toBe('+110 kg · GMD 1,29');
  });
  it('estimado: con "≈"; al entrar (sin salida) no hay resultado', () => {
    expect(resultadoCorto({ ...e, estimado: true })).toBe('+≈110 kg · GMD ≈1,29');
    expect(textoEncierre({ fechaEntrada: '2026-12-07', pesoEntradaKg: 180 })).toBeNull();
    expect(resultadoCorto(null)).toBeNull();
  });
});
