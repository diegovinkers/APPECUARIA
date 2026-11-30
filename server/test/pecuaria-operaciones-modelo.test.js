// Operaciones y la Manga, fase 1 (docs/superpowers/specs/2026-11-30-operaciones-design.md §5):
// el modelo. Una operación es un EventoMovimiento ampliado (estado, título,
// estancia de destino, cierre); los registros y los lotes apuntan a ella; la
// Manga es un potrero de tipo MANGA, una por campo.
import { describe, expect, it } from 'vitest';
import { prisma } from '../src/db.js';
import { useTestDatabase } from './helpers.js';
import { dia, prepararCampo } from './pecuaria-helpers.js';

useTestDatabase();

const operacion = (campoId, data = {}) => prisma.eventoMovimiento.create({ data: { tipo: 'MANGA', campoId, fecha: dia('2026-11-28'), ...data } });

describe('operación', () => {
  it('una operación abierta guarda título, destino y quién la cerró', async () => {
    const { campo } = await prepararCampo();
    const otro = await prisma.campo.create({ data: { sigla: 'OT', nombre: 'Estancia Otra' } });
    const op = await operacion(campo.id, { estado: 'ABIERTA', titulo: 'Vacunación', porManga: true });
    expect(op.estado).toBe('ABIERTA');
    expect(op.titulo).toBe('Vacunación');
    const usuario = await prisma.usuario.findFirst();
    await prisma.eventoMovimiento.update({
      where: { id: op.id },
      data: { estado: 'CERRADA', cerradaEn: new Date(), cerradaPorId: usuario.id, campoDestinoId: otro.id },
    });
    const leida = await prisma.eventoMovimiento.findUnique({ where: { id: op.id }, include: { campoDestino: true, cerradaPor: true } });
    expect(leida.estado).toBe('CERRADA');
    expect(leida.campoDestino.sigla).toBe('OT');
    expect(leida.cerradaPor.id).toBe(usuario.id);
    expect(leida.cerradaEn).toBeInstanceOf(Date);
  });

  it('un registro y un lote apuntan a la operación', async () => {
    const { campo, potrero, cat } = await prepararCampo();
    const { potrero: p, lote } = await potrero('8.1', { lotes: [['Terneros 8.1', 'Terneros', 20, 180]] });
    const op = await operacion(campo.id, { estado: 'ABIERTA' });
    const tipo = await prisma.tipoMovimiento.findFirst({ where: { efecto: 'REGISTRO' } });
    await prisma.eventoRegistro.create({
      data: {
        tipoId: tipo.id,
        fecha: dia('2026-11-28'),
        campoId: campo.id,
        potreroId: p.id,
        loteId: lote['Terneros 8.1'].id,
        categoriaId: cat.Terneros,
        cabezas: 20,
        grupoId: '00000000-0000-0000-0000-000000000001',
        eventoId: op.id,
        paso: 2,
      },
    });
    await prisma.lote.update({ where: { id: lote['Terneros 8.1'].id }, data: { operacionId: op.id } });
    const leida = await prisma.eventoMovimiento.findUnique({ where: { id: op.id }, include: { registros: true, lotesEnManga: true } });
    expect(leida.registros).toHaveLength(1);
    expect(leida.registros[0].paso).toBe(2);
    expect(leida.lotesEnManga).toHaveLength(1);
  });

  it('por defecto, una operación queda CERRADA y sin Manga', async () => {
    const { campo } = await prepararCampo();
    const op = await operacion(campo.id, { tipo: 'SIMPLE' });
    expect(op.estado).toBe('CERRADA');
    expect(op.porManga).toBe(false);
    expect(op.titulo).toBeNull();
  });
});

describe('Manga', () => {
  it('un campo no puede tener dos Mangas', async () => {
    const { campo } = await prepararCampo();
    await prisma.potrero.create({ data: { campoId: campo.id, nombre: 'Manga', tipo: 'MANGA' } });
    await expect(prisma.potrero.create({ data: { campoId: campo.id, nombre: 'Manga 2', tipo: 'MANGA' } })).rejects.toMatchObject({
      code: 'P2002',
    });
    const otro = await prisma.campo.create({ data: { sigla: 'OT', nombre: 'Estancia Otra' } });
    const m = await prisma.potrero.create({ data: { campoId: otro.id, nombre: 'Manga', tipo: 'MANGA' } });
    expect(m.tipo).toBe('MANGA');
  });
});
