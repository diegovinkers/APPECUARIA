// Paso 5 del rediseño (docs/superpowers/plans/2026-11-18-traslados.md):
// mover entre campos y movimiento múltiple, guardados como un evento con sus
// pasos que se revierte entero.
import { describe, expect, it } from 'vitest';
import { prisma } from '../src/db.js';
import { PECUARIA_TODO, loggedAgent, useTestDatabase, usuarioCon } from './helpers.js';
import { auditoria, prepararCampo, ultimoLote } from './pecuaria-helpers.js';

useTestDatabase();

const ENCARGADO = { usuario: 'encargado.test', nombre: 'Encargado Test', password: 'encargado-password' };

// Estancia EJ: potrero 1 con 100 terneros (lote A), potrero 2 con 80 vacas
// (lote B), potrero 3 vacío. Estancia OT: potrero O1 vacío.
async function preparar() {
  const base = await prepararCampo();
  const { potrero: P1, lote: l1 } = await base.potrero('1', { hectareas: 50, lotes: [['A', 'Terneros', 100, 180]] });
  const { potrero: P2, lote: l2 } = await base.potrero('2', { hectareas: 40, lotes: [['B', 'Vacas', 80, 450]] });
  const { potrero: P3 } = await base.potrero('3', { hectareas: 30 });
  const otra = await prisma.campo.create({ data: { sigla: 'OT', nombre: 'Otra Estancia' } });
  const O1 = await prisma.potrero.create({ data: { campoId: otra.id, nombre: 'O1', hectareas: 25 } });
  return { ...base, P1, P2, P3, A: l1.A, B: l2.B, otra, O1 };
}

const lineas = async (agent, potrero) =>
  (await agent.get(`/api/pecuaria/potreros/${potrero.id}`).expect(200)).body.stock?.lineas.map((l) => [l.lote, l.categoria, l.cabezas]) ?? [];
const lista = async (agent, campo) => (await agent.get(`/api/pecuaria/campos/${campo.id}/movimientos`).expect(200)).body.movimientos;

describe('mover entre campos', () => {
  it('el lote entero pasa a la otra estancia, con la guía; se ve en las dos listas', async () => {
    const { agent, campo, otra, A, P1, O1 } = await preparar();
    const { body } = await agent
      .post('/api/pecuaria/movimientos/entre-campos')
      .send({ loteOrigenId: A.id, cabezas: 100, destinoPotreroId: O1.id, modo: 'ENTERO', guia: 'G-123', fecha: '2026-11-14' })
      .expect(201);
    expect(body.evento.tipo).toBe('ENTRE_CAMPOS');
    expect(await lineas(agent, P1)).toEqual([]);
    expect(await lineas(agent, O1)).toEqual([['A', 'Terneros', 100]]);
    expect((await prisma.lote.findUnique({ where: { id: A.id } })).campoId).toBe(otra.id);

    // Por las dos Mangas (operaciones, fase 2): potrero → Manga EJ → Manga OT → O1.
    const enOrigen = (await lista(agent, campo)).find((m) => m.tipo.clave === 'ENTRE_CAMPOS');
    const enDestino = (await lista(agent, otra)).find((m) => m.tipo.clave === 'ENTRE_CAMPOS');
    expect(enOrigen.id).toBe(enDestino.id);
    expect(enOrigen).toMatchObject({ guia: 'G-123', campoOtro: { sigla: 'OT' }, evento: { tipo: 'ENTRE_CAMPOS', pasos: 3, puedeRevertir: true } });
    const [a] = await auditoria('MOVIMIENTO_ENTRE_CAMPOS');
    expect(a.detalle).toMatchObject({ campoDestino: 'OT', guia: 'G-123', cabezas: 100 });
  });

  // Lotes en grupos: la parte es un grupo del mismo lote en la otra estancia.
  it('una parte va como grupo del mismo lote a la otra estancia (la guía es opcional)', async () => {
    const { agent, cat, otra, A, P1, O1 } = await preparar();
    await agent
      .post('/api/pecuaria/movimientos/entre-campos')
      .send({ loteOrigenId: A.id, cabezas: 40, destinoPotreroId: O1.id, modo: 'NUEVO', nuevoLote: { categoriaId: cat.Terneros } })
      .expect(201);
    expect(await lineas(agent, P1)).toEqual([['A', 'Terneros', 60]]);
    expect(await lineas(agent, O1)).toEqual([['A', 'Terneros', 40]]);
    const nuevo = await ultimoLote({ potreroId: O1.id });
    expect(nuevo.campoId).toBe(otra.id);
  });

  it('no suma a un lote del destino ni sirve dentro de la misma estancia', async () => {
    const { agent, A, B, P2, O1 } = await preparar();
    await agent.post('/api/pecuaria/movimientos/entre-campos').send({ loteOrigenId: A.id, cabezas: 10, destinoPotreroId: O1.id, modo: 'SUMAR', loteDestinoId: B.id }).expect(400);
    const mismo = await agent.post('/api/pecuaria/movimientos/entre-campos').send({ loteOrigenId: A.id, cabezas: 100, destinoPotreroId: P2.id, modo: 'ENTERO' }).expect(400);
    expect(mismo.body.errors[0]).toMatch(/otro campo/);
    // Y "mover" común no cruza de estancia.
    const comun = await agent.post('/api/pecuaria/movimientos').send({ loteOrigenId: A.id, cabezas: 100, destinoPotreroId: O1.id, modo: 'ENTERO' }).expect(400);
    expect(comun.body.errors[0]).toMatch(/Mover entre campos/);
  });

  it('la vista previa no guarda nada y del destino muestra solo lo que llega', async () => {
    const { agent, A, O1 } = await preparar();
    const { body } = await agent
      .post('/api/pecuaria/movimientos/entre-campos/vista-previa')
      .send({ loteOrigenId: A.id, cabezas: 100, destinoPotreroId: O1.id, modo: 'ENTERO' })
      .expect(200);
    expect(body.origen.despues.cabezas).toBe(0);
    expect(body.destino).toMatchObject({ campo: { sigla: 'OT' }, potrero: 'O1', lote: 'A', cabezas: 100, loteEntero: true });
    expect(body.destino).not.toHaveProperty('antes');
    expect(await prisma.movimiento.count()).toBe(0);
  });

  it('revertir: el evento entero (no el paso suelto) deja todo como estaba', async () => {
    const { agent, campo, otra, A, P1, O1 } = await preparar();
    const { body } = await agent
      .post('/api/pecuaria/movimientos/entre-campos')
      .send({ loteOrigenId: A.id, cabezas: 100, destinoPotreroId: O1.id, modo: 'ENTERO' })
      .expect(201);
    const res = await agent.post(`/api/pecuaria/movimientos/${body.movimiento.id}/revertir`).send({ motivo: 'Prueba' }).expect(400);
    expect(res.body.errors[0]).toMatch(/revertí la operación entera/);

    await agent.post(`/api/pecuaria/eventos/${body.evento.id}/revertir`).send({ motivo: 'Prueba' }).expect(201);
    expect(await lineas(agent, P1)).toEqual([['A', 'Terneros', 100]]);
    expect(await lineas(agent, O1)).toEqual([]);
    expect((await prisma.lote.findUnique({ where: { id: A.id } })).campoId).toBe(campo.id);
    // La reversión también se ve en las dos estancias.
    expect((await lista(agent, otra)).map((m) => m.modo)).toEqual(['REVERSION', 'REVERSION', 'ENTERO', 'ENTERO']);
    await agent.post(`/api/pecuaria/eventos/${body.evento.id}/revertir`).send({ motivo: 'Prueba' }).expect(409);
    const [a] = await auditoria('EVENTO_REVERTIDO');
    expect(a.detalle).toMatchObject({ revierteA: body.evento.id, tipoOriginal: 'ENTRE_CAMPOS' });
  });

  it('de las estancias que ve, cada destino trae qué hay y su uso (para elegir bien)', async () => {
    const { agent, campo, A, O1 } = await preparar();
    await agent.post('/api/pecuaria/movimientos/entre-campos').send({ loteOrigenId: A.id, cabezas: 100, destinoPotreroId: O1.id, modo: 'ENTERO' }).expect(201);
    const [destino] = (await agent.get(`/api/pecuaria/movimientos/entre-campos/destinos?origen=${campo.id}`).expect(200)).body;
    const [o1] = destino.potreros;
    expect(o1.nombre).toBe('O1');
    expect(o1).toHaveProperty('usoActual');
    expect(o1.stock.lotes.map((l) => [l.categoria, l.cabezas])).toEqual([['Terneros', 100]]);
  });

  // Antes (DECISIONES §11) lo registraba el encargado de la estancia de origen.
  // Desde el 01/12 (Diego) es solo de quien ve todas las estancias.
  it('quien ve solo la estancia de origen no lo registra (es de quien ve todas)', async () => {
    const { campo, A, O1 } = await preparar();
    await usuarioCon(ENCARGADO, { permisos: PECUARIA_TODO, campoIds: [campo.id] });
    const deUna = await loggedAgent(ENCARGADO);
    const motivo = 'Mover animales a otra estancia lo hace un encargado de todas las estancias';
    expect((await deUna.get(`/api/pecuaria/movimientos/entre-campos/destinos?origen=${campo.id}`).expect(403)).body.errors[0]).toBe(motivo);
    const cuerpo = { loteOrigenId: A.id, cabezas: 100, destinoPotreroId: O1.id, modo: 'ENTERO' };
    await deUna.post('/api/pecuaria/movimientos/entre-campos/vista-previa').send(cuerpo).expect(403);
    expect((await deUna.post('/api/pecuaria/movimientos/entre-campos').send(cuerpo).expect(403)).body.errors[0]).toBe(motivo);
  });
});

describe('movimiento múltiple', () => {
  // A → 2 (donde están las vacas) y, para liberarlo, las vacas de 2 → 3.
  const cadena = ({ A, B, P2, P3 }, cat) => ({
    fecha: '2026-11-14',
    nota: 'Liberar el 2 para los terneros',
    pasos: [
      { loteOrigenId: A.id, cabezas: 50, destinoPotreroId: P2.id, modo: 'NUEVO', mismoLote: true, categoriaId: cat.Terneros },
      { loteOrigenId: B.id, cabezas: 80, destinoPotreroId: P3.id, modo: 'ENTERO' },
    ],
  });

  it('A → B y B → C se guardan juntos, como un evento de dos pasos', async () => {
    const datos = await preparar();
    const { agent, campo, cat, P1, P2, P3 } = datos;
    const { body } = await agent.post('/api/pecuaria/movimientos/multiple').send(cadena(datos, cat)).expect(201);
    expect(body.evento.tipo).toBe('MULTIPLE');
    expect(body.pasos.map((p) => [p.paso, p.potreroOrigen, p.potreroDestino, p.cabezas])).toEqual([
      [1, '1', '2', 50],
      [2, '2', '3', 80],
    ]);
    expect(await lineas(agent, P1)).toEqual([['A', 'Terneros', 50]]);
    expect(await lineas(agent, P2)).toEqual([['A', 'Terneros', 50]]);
    expect(await lineas(agent, P3)).toEqual([['B', 'Vacas', 80]]);

    const movs = await lista(agent, campo);
    expect(movs).toHaveLength(2);
    expect(new Set(movs.map((m) => m.evento.id))).toEqual(new Set([body.evento.id]));
    expect(movs.every((m) => m.puedeRevertir === false && m.evento.puedeRevertir === true && m.evento.pasos === 2)).toBe(true);
    expect(movs[0].evento.nota).toBe('Liberar el 2 para los terneros');
    const [a] = await auditoria('MOVIMIENTO_MULTIPLE');
    expect(a.detalle.pasos).toHaveLength(2);
  });

  it('todo o nada: si un paso falla, no se guarda ninguno (y el error dice cuál)', async () => {
    const datos = await preparar();
    const { agent, cat, P1, P2 } = datos;
    const malo = cadena(datos, cat);
    malo.pasos[1].cabezas = 500;
    const res = await agent.post('/api/pecuaria/movimientos/multiple').send(malo).expect(400);
    expect(res.body.errors[0]).toMatch(/^Paso 2: /);
    expect(await prisma.movimiento.count()).toBe(0);
    expect(await prisma.eventoMovimiento.count()).toBe(0);
    expect(await lineas(agent, P1)).toEqual([['A', 'Terneros', 100]]);
    expect(await lineas(agent, P2)).toEqual([['B', 'Vacas', 80]]);
  });

  it('cada paso mueve lo que había antes: no puede salir de un lote que recibió animales', async () => {
    const { agent, cat, A, P2, P3 } = await preparar();
    // Un grupo del lote A en el 3 (lotes en grupos: solo se suma al mismo lote).
    await agent.post('/api/pecuaria/movimientos').send({ loteOrigenId: A.id, cabezas: 20, destinoPotreroId: P3.id, modo: 'NUEVO', mismoLote: true, categoriaId: cat.Terneros }).expect(201);
    const G = await ultimoLote({ potreroId: P3.id });
    const res = await agent
      .post('/api/pecuaria/movimientos/multiple')
      .send({
        pasos: [
          { loteOrigenId: A.id, cabezas: 10, destinoPotreroId: P3.id, modo: 'SUMAR', loteDestinoId: G.id },
          { loteOrigenId: G.id, cabezas: 30, destinoPotreroId: P2.id, modo: 'ENTERO' },
        ],
      })
      .expect(400);
    expect(res.body.errors[0]).toMatch(/Paso 2: ese lote recibió animales en el paso 1/);
  });

  it('la vista previa no guarda nada y avisa si quedan categorías mezcladas', async () => {
    const { agent, cat, A, P2 } = await preparar();
    const antes = await prisma.lote.count();
    const { body } = await agent
      .post('/api/pecuaria/movimientos/multiple/vista-previa')
      .send({ pasos: [{ loteOrigenId: A.id, cabezas: 50, destinoPotreroId: P2.id, modo: 'NUEVO', nuevoLote: { categoriaId: cat.Terneros } }] })
      .expect(200);
    const p2 = body.potreros.find((p) => p.potrero === '2');
    expect(p2.antes.cabezas).toBe(80);
    expect(p2.despues.cabezas).toBe(130);
    expect(p2.aviso).toMatch(/En 2 quedan juntos: .*Vacas.*Terneros|En 2 quedan juntos: .*Terneros.*Vacas/);
    expect(await prisma.movimiento.count()).toBe(0);
    expect(await prisma.eventoMovimiento.count()).toBe(0);
    expect(await prisma.lote.count()).toBe(antes);
    expect(await lineas(agent, P2)).toEqual([['B', 'Vacas', 80]]);
  });

  it('todos los pasos tienen que ser de la misma estancia', async () => {
    const { agent, A, O1 } = await preparar();
    const res = await agent.post('/api/pecuaria/movimientos/multiple').send({ pasos: [{ loteOrigenId: A.id, cabezas: 10, destinoPotreroId: O1.id, modo: 'ENTERO' }] }).expect(400);
    expect(res.body.errors[0]).toMatch(/Paso 1: .*Mover entre campos/);
  });

  it('se revierte el evento entero, solo si después no hubo otros cambios', async () => {
    const datos = await preparar();
    const { agent, cat, P1, P2, P3, A } = datos;
    const { body } = await agent.post('/api/pecuaria/movimientos/multiple').send(cadena(datos, cat)).expect(201);
    await agent.post(`/api/pecuaria/eventos/${body.evento.id}/revertir`).send({ motivo: 'Prueba' }).expect(201);
    expect(await lineas(agent, P1)).toEqual([['A', 'Terneros', 100]]);
    expect(await lineas(agent, P2)).toEqual([['B', 'Vacas', 80]]);
    expect(await lineas(agent, P3)).toEqual([]);

    // Otra vez (hoy: la reversión dejó datos con fecha de hoy), y después un
    // cambio en el potrero 3: ya no se puede revertir.
    const segunda = cadena(datos, cat);
    delete segunda.fecha;
    const r2 = await agent.post('/api/pecuaria/movimientos/multiple').send(segunda);
    expect(r2.body.errors ?? []).toEqual([]);
    const otro = r2.body;
    const B = await prisma.lote.findFirst({ where: { nombre: 'B' } });
    await agent.post('/api/pecuaria/movimientos').send({ loteOrigenId: B.id, cabezas: 10, destinoPotreroId: P1.id, modo: 'NUEVO', mismoLote: true, categoriaId: cat.Vacas }).expect(201);
    const res = await agent.post(`/api/pecuaria/eventos/${otro.evento.id}/revertir`).send({ motivo: 'Prueba' }).expect(409);
    expect(res.body.errors[0]).toMatch(/Primero hay que revertir la operación #[0-9]+ del/);
  });

  it('el capataz (sin revertir) registra el múltiple pero no lo revierte', async () => {
    const datos = await preparar();
    await usuarioCon(ENCARGADO, { permisos: ['pecuaria:VER', 'pecuaria:CREAR'], campoIds: [datos.campo.id] });
    const capataz = await loggedAgent(ENCARGADO);
    const { body } = await capataz.post('/api/pecuaria/movimientos/multiple').send(cadena(datos, datos.cat)).expect(201);
    await capataz.post(`/api/pecuaria/eventos/${body.evento.id}/revertir`).send({ motivo: 'Prueba' }).expect(403);
  });
});
