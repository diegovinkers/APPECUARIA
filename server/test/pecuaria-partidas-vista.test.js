// Partidas, fase 2, paso 1 (plan 2026-12-02-partidas-fase2): ver de qué
// partidas son los animales de cada lote (lista, fichas y vista previa de mover).
import { describe, expect, it } from 'vitest';
import { prisma } from '../src/db.js';
import { zafraDe } from '../src/pecuaria/lotes.js';
import { describirPartida, textoSale } from '../src/pecuaria/partidas.vista.js';
import { useTestDatabase } from './helpers.js';
import { hoy, prepararCampo } from './pecuaria-helpers.js';

useTestDatabase();

const API = '/api/pecuaria';
// La zafra de hoy (los nacimientos de las pruebas son de hoy).
const Z = zafraDe(hoy()).nombre;

describe('textos (puro)', () => {
  const d = (s) => new Date(`${s}T00:00:00Z`);
  it('de dónde vienen', () => {
    expect(describirPartida({ origen: 'EXISTENCIA_INICIAL', loteInicialId: 1 })).toBe('Ya estaban · sin dato');
    expect(describirPartida({ origen: 'NACIDO', loteInicialId: 1, zafra: { nombre: '25' } })).toBe('Ya estaban · nacidos acá · zafra 25');
    expect(describirPartida({ origen: 'NACIDO', nacimientoDesde: d('2026-09-15'), nacimientoHasta: d('2026-09-15'), zafra: { nombre: '26' } })).toBe(
      'Nacidos acá el 15/09/2026 · zafra 26',
    );
    expect(describirPartida({ origen: 'COMPRADO', fechaCompra: d('2026-11-10'), nacimientoDesde: d('2026-03-01'), nacimientoHasta: d('2026-04-30') })).toBe(
      'Comprados el 10/11/2026 · nacidos entre el 01/03/2026 y el 30/04/2026',
    );
    expect(describirPartida({ origen: 'TRASLADO' })).toBe('Traídos de otro campo');
  });

  it('lo que sale', () => {
    const comp = [
      { partidaId: 1, partida: { origen: 'NACIDO', zafra: { nombre: '26' } } },
      { partidaId: 2, partida: { origen: 'COMPRADO', zafra: null } },
    ];
    expect(textoSale(comp, [{ partidaId: 1, cabezas: 8, estimado: true }, { partidaId: 2, cabezas: 2, estimado: true }])).toBe('Salen ≈8 del 26 y ≈2 comprados');
    expect(textoSale(comp, [{ partidaId: 2, cabezas: 5 }])).toBe('Salen 5 comprados');
  });
});

describe('las pantallas reciben las partidas', () => {
  it('lista, ficha del potrero, ficha del lote y vista previa de mover', async () => {
    const base = await prepararCampo();
    const { agent, campo, cat } = base;
    const p1 = await base.potrero('P1', { hectareas: 100, usoNombre: 'Campo natural', lotes: [['Lote A', 'Terneros', 40, 250]] });
    const { potrero: P2 } = await base.potrero('P2', { hectareas: 50, usoNombre: 'Raygras' });
    // Lotes en grupos: A es el lote de terneros de P1 (recibe un nacimiento).
    const A = await prisma.lote.update({ where: { id: p1.lote['Lote A'].id }, data: { potreroNacimientoId: p1.potrero.id } });
    const tipos = Object.fromEntries((await agent.get(`${API}/tipos-movimiento`).expect(200)).body.map((t) => [t.clave, t]));

    // Una sola partida sin datos: no se muestra nada.
    let lista = (await agent.get(`${API}/campos/${campo.id}/potreros`).expect(200)).body;
    let lote = lista.find((p) => p.id === p1.potrero.id).stock.lotes[0];
    expect(lote.partidasTexto).toBeNull();
    expect(lote.partidas).toEqual([expect.objectContaining({ cabezas: 40, yaEstaban: true, texto: 'Ya estaban · sin dato' })]);
    // Con una sola partida, al mover no hay nada que elegir.
    const cuerpo = { loteOrigenId: A.id, cabezas: 10, destinoPotreroId: P2.id, modo: 'NUEVO', nuevoLote: { categoriaId: cat.Terneros } };
    expect((await agent.post(`${API}/movimientos/vista-previa`).send(cuerpo).expect(200)).body.partidas).toBeNull();

    // Un nacimiento en el lote.
    await agent.post(`${API}/entradas-salidas`).send({ tipoId: tipos.NACIMIENTO.id, potreroId: p1.potrero.id, lineas: [{ loteId: A.id, cabezas: 10 }] }).expect(201);
    lista = (await agent.get(`${API}/campos/${campo.id}/potreros`).expect(200)).body;
    lote = lista.find((p) => p.id === p1.potrero.id).stock.lotes[0];
    expect(lote.partidasTexto).toBe(`10 del ${Z} y 40 sin dato`);

    const ficha = (await agent.get(`${API}/potreros/${p1.potrero.id}`).expect(200)).body;
    expect(ficha.stock.lineas[0].partidasTexto).toBe(`10 del ${Z} y 40 sin dato`);
    const delLote = (await agent.get(`${API}/lotes/${A.id}`).expect(200)).body;
    expect(delLote.actual.partidas.map((p) => [p.origen, p.cabezas, p.falta])).toEqual([
      ['EXISTENCIA_INICIAL', 40, ['origen', 'zafra', 'nacimiento']],
      ['NACIDO', 10, []],
    ]);

    // Vista previa de mover: proporcional, o a mano.
    let vp = (await agent.post(`${API}/movimientos/vista-previa`).send(cuerpo).expect(200)).body;
    expect(vp.partidas).toMatchObject({ aMano: false, texto: `Salen ≈2 del ${Z} y ≈8 sin dato` });
    expect(vp.partidas.delLote).toHaveLength(2);
    const compra = vp.partidas.delLote.find((p) => p.origen === 'NACIDO');
    vp = (await agent.post(`${API}/movimientos/vista-previa`).send({ ...cuerpo, partidas: [{ partidaId: compra.id, cabezas: 10 }] }).expect(200)).body;
    expect(vp.partidas).toMatchObject({ aMano: true, texto: `Salen 10 del ${Z}` });
    // Un reparto que no suma: 400 con el motivo.
    const r = await agent.post(`${API}/movimientos/vista-previa`).send({ ...cuerpo, partidas: [{ partidaId: compra.id, cabezas: 4 }] }).expect(400);
    expect(r.body.errors[0]).toMatch(/suma 4 y salen 10/);
  });
});
