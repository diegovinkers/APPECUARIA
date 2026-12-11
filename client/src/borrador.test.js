// @vitest-environment jsdom
// Lo que se está cargando, guardado en el celular (11/12, cambios del sábado §7).
import { afterEach, describe, expect, it } from 'vitest';
import { abrirBorrador, borrarBorrador, cerrarBorrador, guardarBorrador, hace, hayQuePreguntar, leerBorrador } from './borrador';

afterEach(() => {
  localStorage.clear();
  cerrarBorrador('t1');
});

describe('borrador', () => {
  it('uno por persona: lo de una no lo ve otra', () => {
    guardarBorrador(7, { ruta: '/pecuaria/mover?potrero=1&lote=7', tipo: 'mover', titulo: 'Mover', estado: { cabezas: '20' }, token: 't1' });
    expect(leerBorrador(7)).toMatchObject({ ruta: '/pecuaria/mover?potrero=1&lote=7', estado: { cabezas: '20' } });
    expect(leerBorrador(7).guardado).toEqual(expect.any(Number));
    expect(leerBorrador(8)).toBeNull();
    expect(leerBorrador(null)).toBeNull();
  });

  it('borrar con token: solo el de esa pantalla', () => {
    guardarBorrador(7, { ruta: '/x', estado: {}, token: 't1' });
    borrarBorrador(7, 't2');
    expect(leerBorrador(7)).not.toBeNull();
    borrarBorrador(7, 't1');
    expect(leerBorrador(7)).toBeNull();
    guardarBorrador(7, { ruta: '/x', estado: {}, token: 't1' });
    borrarBorrador(7);
    expect(leerBorrador(7)).toBeNull();
  });

  it('algo roto en el celular no rompe nada', () => {
    localStorage.setItem('sapsa.borrador.7', '{no es json');
    expect(leerBorrador(7)).toBeNull();
    localStorage.setItem('sapsa.borrador.7', JSON.stringify({ ruta: '/x' }));
    expect(leerBorrador(7)).toBeNull();
  });

  it('se pregunta solo si la pantalla que lo llena no está abierta', () => {
    const b = { ruta: '/x', estado: {}, token: 't1' };
    expect(hayQuePreguntar(null)).toBe(false);
    expect(hayQuePreguntar(b)).toBe(true);
    abrirBorrador('t1');
    expect(hayQuePreguntar(b)).toBe(false);
    cerrarBorrador('t2');
    expect(hayQuePreguntar(b)).toBe(false);
    cerrarBorrador('t1');
    expect(hayQuePreguntar(b)).toBe(true);
  });

  it('hace cuánto', () => {
    const ahora = new Date(2026, 11, 11, 15, 0).getTime();
    expect(hace(ahora - 10_000, ahora)).toBe('recién');
    expect(hace(ahora - 5 * 60_000, ahora)).toBe('hace 5 min');
    expect(hace(ahora - 3 * 3600_000, ahora)).toBe('hace 3 h');
    expect(hace(new Date(2026, 11, 9, 8, 0).getTime(), ahora)).toBe('el 09/12');
  });
});
