// Operaciones entre estancias (Diego, 01/12; revisión de la fase 6):
//   - Los encargados de todas las estancias hacen todo.
//   - El capataz ve su estancia y actúa en ella (también en su Manga, con lo
//     que le llega de otra), pero no manda animales a otra estancia ni deshace
//     una operación entre estancias.
//   - Desde la Manga se puede repartir a varias estancias: la operación las
//     recuerda todas y cada una ve la operación y saca lo suyo.
// Datos ficticios (Estancia Ejemplo, Estancia Otra, Estancia Tercera).
import { describe, expect, it } from 'vitest';
import { prisma } from '../src/db.js';
import { asegurarMangas } from '../src/pecuaria/manga.js';
import { PECUARIA_TODO, loggedAgent, useTestDatabase, usuarioCon } from './helpers.js';
import { prepararOperaciones, quiet, stock } from './operaciones-helpers.js';

useTestDatabase();

const API = '/api/pecuaria';

async function preparar() {
  const base = await prepararOperaciones();
  const tercera = await prisma.campo.create({ data: { sigla: 'TR', nombre: 'Estancia Tercera', orden: 3 } });
  const P7 = await prisma.potrero.create({ data: { campoId: tercera.id, nombre: 'P7', hectareas: 40 } });
  await asegurarMangas(prisma, quiet);
  const mangaTR = await prisma.potrero.findFirst({ where: { campoId: tercera.id, tipo: 'MANGA' } });
  const capataz = async (usuario, campoId) => {
    const datos = { usuario, nombre: `Capataz ${usuario}`, password: `${usuario}-clave-1` };
    await usuarioCon(datos, { permisos: PECUARIA_TODO, campoIds: [campoId] });
    return loggedAgent(datos);
  };
  return {
    ...base,
    tercera,
    P7,
    mangaTR,
    capEJ: await capataz('capataz.ej', base.campo.id),
    capOT: await capataz('capataz.ot', base.otro.id),
    capTR: await capataz('capataz.tr', tercera.id),
  };
}

describe('el capataz no manda animales a otra estancia', () => {
  it('destinos, vista previa y registrar: 403 con el motivo; el encargado sí', async () => {
    const { agent, capEJ, A, campo, otro } = await preparar();
    const cuerpo = { loteOrigenId: A.id, cabezas: 120, modo: 'ENTERO', campoDestinoId: otro.id };
    const { body: e1 } = await capEJ.get(`${API}/movimientos/entre-campos/destinos?origen=${campo.id}`).expect(403);
    expect(e1.errors[0]).toBe('Mover animales a otra estancia lo hace un encargado de todas las estancias');
    await capEJ.post(`${API}/movimientos/entre-campos/vista-previa`).send(cuerpo).expect(403);
    await capEJ.post(`${API}/movimientos/entre-campos`).send(cuerpo).expect(403);
    await agent.post(`${API}/movimientos/entre-campos`).send(cuerpo).expect(201);
  });
});

describe('cada uno actúa en su estancia', () => {
  it('lo que espera en la Manga de OT: lo saca el capataz de OT; el de EG solo mira y no deshace', async () => {
    const { agent, capEJ, capOT, A, otro, P4, P12 } = await preparar();
    const { body } = await agent.post(`${API}/movimientos/entre-campos`).send({ loteOrigenId: A.id, cabezas: 120, modo: 'ENTERO', campoDestinoId: otro.id }).expect(201);
    const id = body.operacion.id;

    // El de EG ve la operación (salió de su estancia), pero no toca la Manga de OT.
    await capEJ.get(`${API}/operaciones/${id}`).expect(200);
    await capEJ.post(`${API}/operaciones/${id}/sacar`).send({ partes: [{ loteId: A.id, cabezas: 120, destinoPotreroId: P4.id }] }).expect(404);
    await capEJ.post(`${API}/operaciones/${id}/sacar`).send({ partes: [{ loteId: A.id, cabezas: 120, destinoPotreroId: P12.id }] }).expect(404);
    await capEJ.post(`${API}/operaciones/${id}/salidas-rapidas`).send({ loteId: A.id, como: 'NO_ESTA', cabezas: 1, motivo: 'prueba' }).expect(404);
    const { body: e } = await capEJ.post(`${API}/operaciones/${id}/anular-ultimo`).send({ motivo: 'Prueba' }).expect(403);
    expect(e.errors[0]).toBe('Deshacer una operación entre estancias lo hace un encargado de todas las estancias');
    await capEJ.post(`${API}/operaciones/${id}/revertir`).send({ motivo: 'Prueba' }).expect(403);
    await capEJ.post(`${API}/eventos/${id}/revertir`).send({ motivo: 'Prueba' }).expect(403);

    // El de OT la ve y saca lo suyo.
    await capOT.get(`${API}/operaciones/${id}`).expect(200);
    await capOT.post(`${API}/operaciones/${id}/sacar`).send({ partes: [{ loteId: A.id, cabezas: 120, destinoPotreroId: P4.id }] }).expect(201);
    expect(await stock(P4.id)).toEqual([['Terneros 8.1', 'Terneros', 120]]);
  });

  it('en su propia estancia, el capataz sí deshace', async () => {
    const { capEJ, A, P12 } = await preparar();
    const { body } = await capEJ.post(`${API}/movimientos`).send({ loteOrigenId: A.id, cabezas: 120, porManga: true }).expect(201);
    await capEJ.post(`${API}/operaciones/${body.operacion.id}/sacar`).send({ partes: [{ loteId: A.id, cabezas: 120, destinoPotreroId: P12.id }] }).expect(201);
    await capEJ.post(`${API}/operaciones/${body.operacion.id}/anular-ultimo`).send({ motivo: 'Prueba' }).expect(201);
  });
});

describe('repartir desde la Manga a varias estancias', () => {
  it('la operación recuerda las dos; cada capataz la ve y saca lo suyo', async () => {
    const { agent, capOT, capTR, A, otro, tercera, P4, P7, mangaOT, mangaTR, mangaEJ } = await preparar();
    const { body: m } = await agent.post(`${API}/movimientos`).send({ loteOrigenId: A.id, cabezas: 120, porManga: true }).expect(201);
    const id = m.operacion.id;
    await agent.post(`${API}/movimientos/entre-campos`).send({ loteOrigenId: A.id, cabezas: 30, modo: 'ENTERO', campoDestinoId: otro.id }).expect(201);
    await agent.post(`${API}/movimientos/entre-campos`).send({ loteOrigenId: A.id, cabezas: 20, modo: 'ENTERO', campoDestinoId: tercera.id }).expect(201);

    const op = await prisma.eventoMovimiento.findUnique({ where: { id } });
    expect(op).toMatchObject({ campoDestinoId: otro.id, estado: 'ABIERTA' });
    expect(op.camposDestino.sort()).toEqual([otro.id, tercera.id].sort());
    expect((await stock(mangaEJ.id)).map((l) => l[2])).toEqual([70]);
    expect((await stock(mangaOT.id)).map((l) => l[2])).toEqual([30]);
    expect((await stock(mangaTR.id)).map((l) => l[2])).toEqual([20]);

    // Cada capataz la ve en su lista y en la ficha.
    for (const [a, campoId] of [[capOT, otro.id], [capTR, tercera.id]]) {
      const { body: lista } = await a.get(`${API}/operaciones?campoId=${campoId}`).expect(200);
      expect(lista.abiertas.map((o) => o.id)).toContain(id);
    }
    const { body: ficha } = await capTR.get(`${API}/operaciones/${id}`).expect(200);
    expect(ficha.camposDestino.map((c) => c.sigla).sort()).toEqual(['OT', 'TR']);
    expect(ficha.enManga.map((g) => g.campo.sigla).sort()).toEqual(['EJ', 'OT', 'TR']);

    // El de TR saca sus 20; el de OT, sus 30. Los de TR no los toca el de OT.
    const loteTR = await prisma.lote.findFirst({ where: { potreroId: mangaTR.id, activo: true } });
    const loteOT = await prisma.lote.findFirst({ where: { potreroId: mangaOT.id, activo: true } });
    await capOT.post(`${API}/operaciones/${id}/sacar`).send({ partes: [{ loteId: loteTR.id, cabezas: 20, destinoPotreroId: P7.id }] }).expect(404);
    await capTR.post(`${API}/operaciones/${id}/sacar`).send({ partes: [{ loteId: loteTR.id, cabezas: 20, destinoPotreroId: P7.id }] }).expect(201);
    await capOT.post(`${API}/operaciones/${id}/sacar`).send({ partes: [{ loteId: loteOT.id, cabezas: 30, destinoPotreroId: P4.id }] }).expect(201);
    expect((await stock(P7.id)).map((l) => l[2])).toEqual([20]);
    expect((await stock(P4.id)).map((l) => l[2])).toEqual([30]);
  });
});
