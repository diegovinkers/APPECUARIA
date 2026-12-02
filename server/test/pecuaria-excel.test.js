// Ficha del potrero con una sola tabla (01/12), task 3: "Descargar Excel".
// El servidor arma un .xlsx con dos hojas: Historial (las filas de la ficha,
// con el filtro elegido) y Lotes hoy. Datos ficticios (Estancia Ejemplo).
import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { prisma } from '../src/db.js';
import { BOB, PECUARIA_TODO, loggedAgent, useTestDatabase, usuarioCon } from './helpers.js';
import { prepararCampo } from './pecuaria-helpers.js';

useTestDatabase();

const API = '/api/pecuaria';
const binario = (res, cb) => {
  const partes = [];
  res.on('data', (c) => partes.push(c));
  res.on('end', () => cb(null, Buffer.concat(partes)));
};
async function excel(agent, potreroId, ver, esperado = 200) {
  const r = await agent.get(`${API}/potreros/${potreroId}/historial.xlsx${ver ? `?ver=${ver}` : ''}`).buffer(true).parse(binario).expect(esperado);
  if (esperado !== 200) return r;
  const libro = new ExcelJS.Workbook();
  await libro.xlsx.load(r.body);
  return { r, libro };
}
const valores = (hoja, n) => hoja.getRow(n).values.slice(1);

// P1: Lote A = 300 Terneros de 250 kg (planilla 13/11), una vacuna y una salida de 5 el 20/11.
async function preparar() {
  const base = await prepararCampo();
  const { potrero: P1, lote } = await base.potrero('P1', { hectareas: 100, usoNombre: 'Campo natural', lotes: [['Lote A', 'Terneros', 300, 250]] });
  const { potrero: P2 } = await base.potrero('P2', { hectareas: 50, usoNombre: 'Raygras' });
  const A = lote['Lote A'];
  const vacuna = await prisma.tipoMovimiento.findFirst({ where: { clave: 'VACUNA_AFTOSA' } });
  const { body: ev } = await base.agent.post(`${API}/eventos-registro`).send({ tipoId: vacuna.id, fecha: '2026-11-20', lineas: [{ loteId: A.id }] }).expect(201);
  await base.agent
    .post(`${API}/movimientos`)
    .send({ loteOrigenId: A.id, cabezas: 5, destinoPotreroId: P2.id, modo: 'NUEVO', nuevoLote: { categoriaId: base.cat.Terneros }, fecha: '2026-11-20' })
    .expect(201);
  return { ...base, P1, P2, A, ev };
}

describe('Descargar Excel de la ficha del potrero', () => {
  it('el Excel trae las hojas Historial y Lotes hoy, con sus títulos', async () => {
    const { agent, P1 } = await preparar();
    const { r, libro } = await excel(agent, P1.id);
    expect(r.headers['content-type']).toMatch(/spreadsheetml\.sheet/);
    expect(r.headers['content-disposition']).toMatch(/^attachment; filename="potrero-P1-\d{4}-\d{2}-\d{2}\.xlsx"$/);
    expect(libro.worksheets.map((h) => h.name)).toEqual(['Historial', 'Lotes hoy']);
    const historial = libro.getWorksheet('Historial');
    expect(valores(historial, 1)).toEqual(['Fecha', 'Qué pasó', 'Detalle', 'Cabezas', 'Variación', 'Peso prom.', 'kg/ha', 'cab/ha']);
    // Una fila por fila del historial: la salida, la vacuna y la planilla.
    expect(historial.rowCount).toBe(4);
    // La fecha es una fecha de Excel (se ordena y se filtra), con formato dd/mm/aaaa.
    expect(historial.getRow(2).getCell(1).value).toEqual(new Date(Date.UTC(2026, 10, 20)));
    expect(historial.getRow(2).getCell(1).numFmt).toBe('dd/mm/yyyy');
    expect(valores(historial, 2)[1]).toBe('Salieron 5');
    expect(valores(historial, 2)[3]).toBe(295); // número, no texto
    expect(valores(historial, 3)[1]).toBe('Vacuna aftosa');
    // Un evento no cambia los números del potrero: celdas vacías (no texto), así se pueden sumar.
    for (const c of [4, 5, 6, 7, 8]) expect(historial.getRow(3).getCell(c).value).toBeNull();
    const lotes = libro.getWorksheet('Lotes hoy');
    expect(valores(lotes, 1)).toEqual(['Lote', 'Categoría', 'Cabezas', 'Peso prom.', 'Días']);
    expect(valores(lotes, 2).slice(0, 4)).toEqual(['Lote A', 'Terneros', 295, 250]);
  });

  it('ver=eventos trae solo los eventos; un anulado dice (anulado)', async () => {
    const { agent, P1, ev } = await preparar();
    await agent.post(`${API}/eventos-registro/grupo/${ev.grupoId}/anular`).send({ motivo: 'Prueba' }).expect(200);
    const { libro } = await excel(agent, P1.id, 'eventos');
    const historial = libro.getWorksheet('Historial');
    expect(historial.rowCount).toBe(2);
    expect(valores(historial, 2)[1]).toBe('Vacuna aftosa (anulado)');
    const { libro: mov } = await excel(agent, P1.id, 'movimientos');
    expect(mov.getWorksheet('Historial').rowCount).toBe(3);
  });

  it('un potrero sin historial sale con los títulos y sin filas', async () => {
    const { agent, P2 } = await preparar();
    const vacio = await prisma.potrero.create({ data: { campoId: P2.campoId, nombre: 'P3', hectareas: 10 } });
    const { libro } = await excel(agent, vacio.id);
    expect(libro.getWorksheet('Historial').rowCount).toBe(1);
    expect(libro.getWorksheet('Lotes hoy').rowCount).toBe(1);
  });

  it('de otra estancia, 404', async () => {
    const { P1 } = await preparar();
    const otra = await prisma.campo.create({ data: { sigla: 'OT', nombre: 'Estancia Otra' } });
    await usuarioCon(BOB, { permisos: PECUARIA_TODO, campoIds: [otra.id] });
    await excel(await loggedAgent(BOB), P1.id, null, 404);
  });
});
