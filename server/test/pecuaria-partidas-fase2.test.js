// Partidas, fase 2 (plan 2026-12-02-partidas-fase2): completar una partida
// (la carga firme), grupo de manejo y línea de DICOSE, avisos de mezcla
// nuevos y el aparte (punta / medio / cola).
import { describe, expect, it } from 'vitest';
import { prisma } from '../src/db.js';
import { avisoNacidosConComprados, avisosDeMezcla, choque, grupoDeManejo } from '../src/pecuaria/mezcla.js';
import { lineaDicosePorNombre } from '../src/pecuaria/dicose.js';
import { etiquetaAparte, zafraPrincipal } from '../src/pecuaria/apartes.js';
import { superAgent, useTestDatabase } from './helpers.js';
import { auditoria, prepararCampo, sinErroresDeStock, ultimoLote } from './pecuaria-helpers.js';

useTestDatabase();

const API = '/api/pecuaria';

async function preparar() {
  const base = await prepararCampo();
  const p1 = await base.potrero('P1', { hectareas: 100, usoNombre: 'Campo natural', lotes: [['Lote A', 'Terneros', 40, 250]] });
  const p2 = await base.potrero('P2', { hectareas: 50, usoNombre: 'Raygras', lotes: [['Lote B', 'Terneras', 20, 200]] });
  const { potrero: P3 } = await base.potrero('P3', { hectareas: 40, usoNombre: 'Raygras' });
  const tipos = Object.fromEntries((await base.agent.get(`${API}/tipos-movimiento`).expect(200)).body.map((t) => [t.clave, t]));
  const A = p1.lote['Lote A'];
  const B = p2.lote['Lote B'];
  const ei = async (lote) => (await prisma.partida.findUnique({ where: { loteInicialId: lote.id } })).id;
  return { ...base, tipos, P1: p1.potrero, P2: p2.potrero, P3, A, B, eiA: await ei(A), eiB: await ei(B) };
}

describe('completar una partida (la carga firme)', () => {
  it('lo que es "no sé" se completa; la zafra sale del nacimiento; se ve en la etiqueta', async () => {
    const { agent, A, eiA, campo, P1 } = await preparar();
    const r = await agent.patch(`${API}/lotes/${A.id}/partidas/${eiA}`).send({ origen: 'NACIDO', nacimientoDesde: '2025-09-01', nacimientoHasta: '2025-10-31' }).expect(200);
    expect(r.body).toMatchObject({ origen: 'NACIDO', zafra: '25', nacimientoDesde: '2025-09-01', texto: 'Ya estaban · nacidos acá · nacidos entre el 01/09/2025 y el 31/10/2025 · zafra 25' });
    const p = await prisma.partida.findUnique({ where: { id: eiA } });
    expect(p).toMatchObject({ certeza: 'ESTIMADA', fuente: 'ANOTADO', loteInicialId: A.id });
    const [a] = await auditoria('PARTIDA_COMPLETADA');
    expect(a.detalle).toMatchObject({ antes: { origen: 'EXISTENCIA_INICIAL', zafra: null }, despues: { origen: 'NACIDO', zafra: '25' } });
    // La lista ya muestra la zafra.
    const lista = (await agent.get(`${API}/campos/${campo.id}/potreros`).expect(200)).body;
    expect(lista.find((x) => x.id === P1.id).stock.lotes[0].partidasTexto).toBe('del 25');
  });

  it('controles: zafra que no coincide, dato ya cargado (solo superadmin con motivo), partida de otro lote', async () => {
    const { agent, A, B, eiA, eiB } = await preparar();
    let r = await agent.patch(`${API}/lotes/${A.id}/partidas/${eiA}`).send({ zafra: '24', nacimientoDesde: '2025-09-01' }).expect(400);
    expect(r.body.errors[0]).toMatch(/no es de la zafra 24/);
    await agent.patch(`${API}/lotes/${A.id}/partidas/${eiA}`).send({ zafra: '25' }).expect(200);
    r = await agent.patch(`${API}/lotes/${A.id}/partidas/${eiA}`).send({ zafra: '24' }).expect(403);
    expect(r.body.errors[0]).toMatch(/solo el superadministrador/);
    const sa = await superAgent();
    r = await sa.patch(`${API}/lotes/${A.id}/partidas/${eiA}`).send({ zafra: '24' }).expect(400);
    expect(r.body.errors[0]).toMatch(/motivo/);
    await sa.patch(`${API}/lotes/${A.id}/partidas/${eiA}`).send({ zafra: '24', motivo: 'Mal anotada' }).expect(200);
    const [, corr] = await auditoria('PARTIDA_COMPLETADA');
    expect(corr.detalle).toMatchObject({ corrige: ['zafra'], motivo: 'Mal anotada' });
    await agent.patch(`${API}/lotes/${A.id}/partidas/${eiB}`).send({ zafra: '25' }).expect(404);
    await agent.patch(`${API}/lotes/${B.id}/partidas/${eiB}`).send({ fechaCompra: '2026-01-01' }).expect(400);
    await agent.patch(`${API}/lotes/${B.id}/partidas/${eiB}`).send({}).expect(400);
  });
});

describe('grupo de manejo y línea de DICOSE', () => {
  it('salen del nombre y se editan en Configuración', async () => {
    const { agent } = await preparar();
    expect(grupoDeManejo('Vacas CUT')).toBe('VIENTRES');
    expect(grupoDeManejo('Vacas paridas')).toBeNull();
    expect(lineaDicosePorNombre('Novillos Wagyu 1-2')).toBe('NOVILLOS_1_2');
    expect(lineaDicosePorNombre('Terneros/as')).toBeNull();
    const cats = (await agent.get(`${API}/categorias`).expect(200)).body;
    const terneros = cats.find((c) => c.nombre === 'Terneros');
    expect(terneros).toMatchObject({ grupoManejo: 'DESTETADOS', lineaDicose: 'TERNEROS' });
    const op = (await agent.get(`${API}/categorias/opciones`).expect(200)).body;
    expect(op.grupos.map((g) => g.clave)).toContain('TOROS');
    expect(op.lineasDicose[0]).toEqual({ clave: 'TOROS', nombre: 'Toros' });
    await agent.patch(`${API}/categorias/${terneros.id}`).send({ grupoManejo: null, lineaDicose: 'TERNERAS' }).expect(200);
    await agent.patch(`${API}/categorias/${terneros.id}`).send({ lineaDicose: 'OTRA' }).expect(400);
    const nueva = (await agent.post(`${API}/categorias`).send({ nombre: 'Novillos 2-3 Wagyu' }).expect(201)).body;
    expect(nueva).toMatchObject({ grupoManejo: 'ENGORDE_MACHOS', lineaDicose: 'NOVILLOS_2_3' });
  });
});

describe('avisos de mezcla', () => {
  it('la tabla aprobada (puro)', () => {
    const juntos = (...c) => avisosDeMezcla(c.map((categoria) => ({ categoria })));
    expect(juntos('Vacas de cría', 'Vacas CUT', 'Terneros/as')).toEqual([]);
    expect(juntos('Toros', 'Vacas de cría')).toEqual([]);
    expect(juntos('Toros', 'Terneras')).toHaveLength(1);
    expect(juntos('Toros', 'Vacas invernar')).toHaveLength(1);
    expect(juntos('Novillos', 'Vaquillonas 1-2 preñadas')).toHaveLength(1);
    expect(juntos('Terneros/as', 'Terneros')).toHaveLength(1);
    // El grupo elegido en Configuración manda sobre el nombre.
    expect(avisosDeMezcla([{ categoria: 'Toros', grupo: null }, { categoria: 'Terneras' }])).toEqual([]);
    expect(choque({ nombre: 'Terneros' }, { nombre: 'Terneras' })).toBe('destetados con destetados');
    const comp = (origen) => [{ cabezas: 3, partida: { origen } }];
    expect(avisoNacidosConComprados(comp('COMPRADO'), comp('NACIDO'), '26-01')).toBe('En el lote 26-01 quedan juntos nacidos acá y comprados');
    expect(avisoNacidosConComprados(comp('COMPRADO'), comp('EXISTENCIA_INICIAL'), '26-01')).toBeNull();
  });

  // Lotes en grupos: solo se suma a un grupo del mismo lote; una compra o un
  // nacimiento ya no se suman a un lote (el aviso de nacidos y comprados queda
  // probado arriba, como cuenta pura).
  it('sumar a un grupo de otra categoría avisa que cambian de categoría', async () => {
    const { agent, cat, A, P3 } = await preparar();
    await agent.post(`${API}/movimientos`).send({ loteOrigenId: A.id, cabezas: 10, destinoPotreroId: P3.id, modo: 'NUEVO', mismoLote: true, categoriaId: cat.Terneras }).expect(201);
    const grupo = await prisma.lote.findFirst({ where: { raizId: A.id, potreroId: P3.id } });
    const vp = (await agent.post(`${API}/movimientos/vista-previa`).send({ loteOrigenId: A.id, cabezas: 5, destinoPotreroId: P3.id, modo: 'SUMAR', loteDestinoId: grupo.id }).expect(200)).body;
    expect(vp.avisos).toContain('5 Terneros se suman a un lote de Terneras: pasan a ser Terneras (no se suelen mezclar: destetados con destetados)');
  });
});

describe('el aparte', () => {
  it('se anota al separar, la parte hereda, revertir lo anula, y suelto en un lote', async () => {
    const { agent, cat, A, P1, P2, P3 } = await preparar();
    expect(etiquetaAparte('PUNTA', zafraPrincipal([{ zafra: '27', cabezas: 30 }, { zafra: '26', cabezas: 10 }]))).toBe('punta del 27');
    // Separar 15 grandes (punta); lo que queda, cola.
    const r = await agent
      .post(`${API}/movimientos`)
      .send({ loteOrigenId: A.id, cabezas: 15, destinoPotreroId: P3.id, modo: 'NUEVO', nuevoLote: { categoriaId: cat.Terneros }, aparte: { sale: 'PUNTA', queda: 'COLA' } })
      .expect(201);
    const punta = await ultimoLote();
    let lote = (await agent.get(`${API}/lotes/${punta.id}`).expect(200)).body;
    expect(lote.actual).toMatchObject({ aparte: { tamano: 'PUNTA', heredado: false }, aparteTexto: 'punta' });
    lote = (await agent.get(`${API}/lotes/${A.id}`).expect(200)).body;
    expect(lote.actual.aparte.tamano).toBe('COLA');
    // Una parte de la punta hereda "punta" (a P2: en P1 se juntaría con la cola, que es el mismo grupo).
    await agent.post(`${API}/movimientos`).send({ loteOrigenId: punta.id, cabezas: 5, destinoPotreroId: P2.id, modo: 'NUEVO', mismoLote: true }).expect(201);
    const parte = await ultimoLote();
    expect((await agent.get(`${API}/lotes/${parte.id}`).expect(200)).body.actual.aparte).toMatchObject({ tamano: 'PUNTA', heredado: true });
    // Revertir el movimiento anula sus apartes (el heredado).
    const mParte = await prisma.movimiento.findFirst({ where: { loteDestinoId: parte.id } });
    await agent.post(`${API}/movimientos/${mParte.id}/revertir`).send({ motivo: 'Prueba' }).expect(201);
    expect(await prisma.aparte.count({ where: { loteId: parte.id, anuladoEn: null } })).toBe(0);
    expect(r.body.movimiento.id).toBeGreaterThan(0);
    // Suelto: anotar y anular (vuelve el de antes).
    const a = (await agent.post(`${API}/lotes/${A.id}/apartes`).send({ tamano: 'MEDIO' }).expect(201)).body;
    const ficha = (await agent.get(`${API}/potreros/${P1.id}`).expect(200)).body;
    expect(ficha.stock.lineas.find((l) => l.loteId === A.id)).toMatchObject({ aparteTexto: 'medio' });
    expect((await agent.get(`${API}/lotes/${A.id}`).expect(200)).body.apartes.map((x) => x.tamano)).toEqual(['MEDIO', 'COLA']);
    await agent.post(`${API}/apartes/${a.id}/anular`).send({ motivo: 'Prueba' }).expect(200);
    await agent.post(`${API}/apartes/${a.id}/anular`).send({ motivo: 'Prueba' }).expect(400);
    expect((await agent.get(`${API}/lotes/${A.id}`).expect(200)).body.actual.aparte.tamano).toBe('COLA');
    // Los de un movimiento no se anulan sueltos.
    const delMov = await prisma.aparte.findFirst({ where: { movimientoId: r.body.movimiento.id } });
    await agent.post(`${API}/apartes/${delMov.id}/anular`).send({ motivo: 'Prueba' }).expect(400);
    expect((await auditoria('APARTE_ANOTADO')).length).toBe(1);
    // Al sumar a otro grupo no se anota el aparte.
    await agent.post(`${API}/movimientos`).send({ loteOrigenId: A.id, cabezas: 2, destinoPotreroId: P2.id, modo: 'NUEVO', mismoLote: true }).expect(201);
    const otro = await ultimoLote();
    const e = await agent.post(`${API}/movimientos`).send({ loteOrigenId: A.id, cabezas: 2, destinoPotreroId: P2.id, modo: 'SUMAR', loteDestinoId: otro.id, aparte: { sale: 'COLA' } }).expect(400);
    expect(e.body.errors[0]).toMatch(/Al sumar a otro lote/);
    await sinErroresDeStock();
  });
});
