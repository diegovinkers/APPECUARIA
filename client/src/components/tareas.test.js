import { describe, expect, it } from 'vitest';
import { cuando, diasEntre, donde, separar, textoHecha } from './tareas';

const t = (datos) => ({ id: 1, tipo: 'TAREA', titulo: 'X', fecha: '2026-12-06', estado: 'PENDIENTE', campo: { id: 1, sigla: 'EG' }, potrero: null, ...datos });

describe('objetivos y tareas (06/12)', () => {
  it('cuándo: atrasada, hoy, mañana o la fecha con lo que falta', () => {
    const hoy = '2026-12-06';
    expect(diasEntre(hoy, '2026-12-09')).toBe(3);
    expect(cuando(t({ fecha: '2026-12-04' }), hoy)).toEqual({ texto: 'atrasada 2 d · 04/12/2026', tono: 'atrasada' });
    expect(cuando(t({}), hoy)).toEqual({ texto: 'hoy', tono: 'hoy' });
    expect(cuando(t({ fecha: '2026-12-07' }), hoy)).toEqual({ texto: 'mañana', tono: 'pronto' });
    expect(cuando(t({ fecha: '2026-12-09' }), hoy)).toEqual({ texto: '09/12/2026 · faltan 3 d', tono: 'normal' });
    // Un objetivo es un plazo.
    expect(cuando(t({ tipo: 'OBJETIVO', fecha: '2026-12-31' }), hoy).texto).toBe('plazo 31/12/2026 · faltan 25 d');
    expect(cuando(t({ tipo: 'OBJETIVO', fecha: '2026-12-01' }), hoy).texto).toBe('vencido 5 d · 01/12/2026');
    expect(cuando(t({ tipo: 'OBJETIVO' }), hoy).texto).toBe('vence hoy');
  });

  it('dónde: la sigla solo con varias estancias, y el potrero si tiene', () => {
    expect(donde(t({ potrero: { nombre: '8.1' } }))).toBe('EG · 8.1');
    expect(donde(t({ potrero: { nombre: '8.1' } }), { conSigla: false })).toBe('8.1');
    expect(donde(t({}), { conSigla: false })).toBe('');
  });

  it('separa objetivos y tareas; pendientes por fecha, hechas la última primero', () => {
    const lista = [
      t({ id: 1, fecha: '2026-12-09' }),
      t({ id: 2, fecha: '2026-12-01' }),
      t({ id: 3, tipo: 'OBJETIVO', fecha: '2026-12-31' }),
      t({ id: 4, estado: 'HECHA', hechaEn: '2026-12-02T10:00:00Z' }),
      t({ id: 5, estado: 'HECHA', hechaEn: '2026-12-05T10:00:00Z' }),
    ];
    const p = separar(lista, 'PENDIENTE');
    expect(p.tareas.map((x) => x.id)).toEqual([2, 1]);
    expect(p.objetivos.map((x) => x.id)).toEqual([3]);
    expect(separar(lista, 'HECHA').tareas.map((x) => x.id)).toEqual([5, 4]);
  });

  it('quién la hizo y cuándo', () => {
    expect(textoHecha(t({ estado: 'HECHA', hechaEn: '2026-12-06T13:00:00Z', hechaPor: 'Capataz Test' }))).toBe('Hecha el 06/12/2026 por Capataz Test');
    expect(textoHecha(t({ estado: 'HECHA' }))).toBe('Hecha');
  });
});
