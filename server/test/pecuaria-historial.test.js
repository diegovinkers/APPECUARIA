// Historial, fase 3 de las mejoras de diseño (02/12/2026): la lista trae un
// resumen de cada operación de varios pasos, para mostrarla en una sola fila.
import { describe, expect, it } from 'vitest';
import { nombreEtapa, recorridoDe } from '../src/pecuaria/historial.js';
import { prepararOperaciones, tipoPorClave } from './operaciones-helpers.js';
import { useTestDatabase } from './helpers.js';

useTestDatabase();

const API = '/api/pecuaria';
const lugar = (id, nombre, tipo = 'COMUN', campoId = 1, sigla = 'EJ') => ({ id, nombre, tipo, campoId, campo: { sigla, nombre: `Estancia ${sigla}` } });

describe('las cuentas puras', () => {
  it('la etapa: el diagnóstico es la ecografía', () => {
    expect(nombreEtapa('DIAGNOSTICO')).toBe('Ecografía');
    expect(nombreEtapa(null)).toBeNull();
  });

  it('el recorrido: la Manga solo si pasaron por ahí; un entre campos va sin las Mangas', () => {
    const P9 = lugar(9, 'P 9');
    const MANGA = lugar(90, 'Manga', 'MANGA');
    const ida = { potreroOrigen: P9, potreroDestino: MANGA };
    const vuelta = { potreroOrigen: MANGA, potreroDestino: P9 };
    const r = recorridoDe('MANGA', [ida, vuelta]);
    expect(r.origenes.map((p) => p.nombre)).toEqual(['P 9']);
    expect(r.manga).toMatchObject({ nombre: 'Manga', manga: true });
    expect(r.destinos.map((p) => p.nombre)).toEqual(['P 9']);
    // Todavía en la Manga: es el destino, no un lugar de paso.
    expect(recorridoDe('MANGA', [ida])).toMatchObject({ manga: null, destinos: [{ nombre: 'Manga', manga: true }] });

    const MANGA_ER = lugar(91, 'Manga', 'MANGA', 2, 'ER');
    const CUARO = lugar(27, 'Cuaro chico', 'COMUN', 2, 'ER');
    const entre = recorridoDe('ENTRE_CAMPOS', [
      { potreroOrigen: P9, potreroDestino: MANGA },
      { potreroOrigen: MANGA, potreroDestino: MANGA_ER },
      { potreroOrigen: MANGA_ER, potreroDestino: CUARO },
    ]);
    expect(entre.manga).toBeNull();
    expect(entre.origenes.map((p) => `${p.sigla} ${p.nombre}`)).toEqual(['EJ P 9']);
    expect(entre.destinos.map((p) => `${p.sigla} ${p.nombre}`)).toEqual(['ER Cuaro chico']);
  });
});

describe('la lista con las operaciones', () => {
  it('una vacunación por la Manga: el resumen con el evento, P → Manga → P, las cabezas una vez y los pasos; en las dos pestañas', async () => {
    const { agent, campo, A, P81 } = await prepararOperaciones();
    const vacuna = await tipoPorClave('VACUNA_AFTOSA');
    const { body } = await agent.post(`${API}/eventos-registro`).send({ tipoId: vacuna.id, porManga: true, lineas: [{ loteId: A.id }] }).expect(201);
    const opId = body.operacion.id;
    await agent.post(`${API}/operaciones/${opId}/sacar`).send({ partes: [{ loteId: A.id, cabezas: 120, destinoPotreroId: P81.id }] }).expect(201);

    const { body: lista } = await agent.get(`${API}/campos/${campo.id}/movimientos?ver=movimientos`).expect(200);
    const op = lista.operaciones[opId];
    expect(op).toMatchObject({ tipo: 'MANGA', eventos: [vacuna.nombre], movimientos: [], cabezas: 120, revertida: false, puedeRevertir: true, cantidadLotes: 1 });
    expect(op.recorrido.origenes.map((p) => p.nombre)).toEqual(['8.1']);
    expect(op.recorrido.manga).toMatchObject({ nombre: 'Manga', manga: true });
    expect(op.recorrido.destinos.map((p) => p.nombre)).toEqual(['8.1']);
    expect(op.categorias).toEqual(['Terneros']);
    expect(op.pasos.map((p) => [p.paso, p.clase, p.nombre])).toEqual([
      [1, 'movimiento', 'A la Manga'],
      [2, 'evento', vacuna.nombre],
      [3, 'movimiento', 'Sale de la Manga'],
    ]);
    // Cada movimiento de la lista dice de qué operación es.
    expect(lista.movimientos.every((m) => m.operacion?.id === opId)).toBe(true);

    // En Eventos, la misma operación (para armar la misma fila).
    const { body: eventos } = await agent.get(`${API}/campos/${campo.id}/movimientos?ver=eventos`).expect(200);
    expect(eventos.eventos.map((e) => e.operacion?.id)).toEqual([opId]);
    expect(eventos.operaciones[opId]).toMatchObject({ eventos: [vacuna.nombre], cabezas: 120 });
  });

  it('un movimiento derecho no trae resumen: va como fila suelta', async () => {
    const { agent, campo, A, P12 } = await prepararOperaciones();
    const { body } = await agent.post(`${API}/movimientos`).send({ loteOrigenId: A.id, cabezas: 120, destinoPotreroId: P12.id, modo: 'ENTERO' }).expect(201);
    const { body: lista } = await agent.get(`${API}/campos/${campo.id}/movimientos`).expect(200);
    expect(lista.operaciones).toEqual({});
    expect(lista.movimientos[0].operacion).toMatchObject({ id: body.operacion.id, tipo: 'SIMPLE' });
  });
});
