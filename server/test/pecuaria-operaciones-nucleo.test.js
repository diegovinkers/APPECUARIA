// Operaciones, fase 2, tarea 1: el núcleo (abrir, numerar pasos, estado, enOperacion).
import { describe, expect, it } from 'vitest';
import { prisma } from '../src/db.js';
import { useTestDatabase } from './helpers.js';
import { dia, numeroDeLote } from './pecuaria-helpers.js';
import { prepararOperaciones, tipoPorClave } from './operaciones-helpers.js';
import { textoAvisoManga, tituloDe } from '../src/pecuaria/operaciones.js';
import { abrirOperacion, actualizarEstado, bloquearOperacion, enOperacion, siguientePaso } from '../src/pecuaria/operaciones.service.js';

useTestDatabase();

describe('textos', () => {
  it('tituloDe: lo primero que no es entrar o salir de la Manga', () => {
    expect(tituloDe({ pasos: [{ clase: 'A_MANGA', nombre: 'A la Manga' }, { clase: 'EVENTO', nombre: 'Vacuna aftosa' }, { clase: 'DE_MANGA' }] })).toBe('Vacuna aftosa');
    expect(tituloDe({ pasos: [{ clase: 'A_MANGA', nombre: 'A la Manga' }] })).toBe('En la Manga');
    expect(tituloDe({ pasos: [{ clase: 'MOVIMIENTO', nombre: 'Lote entero' }] })).toBe('Lote entero');
  });

  it('textoAvisoManga', () => {
    expect(textoAvisoManga([{ operacionId: 45, lotes: [{ cabezas: 120, categoria: 'Terneros' }] }])).toBe('En la Manga ya hay 120 Terneros de otro trabajo');
    expect(
      textoAvisoManga([
        { operacionId: 45, lotes: [{ cabezas: 120, categoria: 'Terneros' }, { cabezas: 10, categoria: 'Vacas' }] },
        { operacionId: 46, lotes: [{ cabezas: 5, categoria: 'Toros' }] },
      ]),
    ).toBe('En la Manga ya hay 120 Terneros y 10 Vacas de otro trabajo. En la Manga ya hay 5 Toros de otro trabajo');
    expect(textoAvisoManga([])).toBeNull();
  });
});

describe('operación', () => {
  it('siguientePaso: 1 sin pasos; no cuenta lo revertido', async () => {
    const { campo, A, P81, P12 } = await prepararOperaciones();
    const op = await prisma.$transaction((tx) => abrirOperacion(tx, { tipo: 'MANGA', campoId: campo.id, fecha: dia('2026-11-28'), usuarioId: null }));
    expect(await prisma.$transaction((tx) => siguientePaso(tx, op.id))).toBe(1);
    const tipo = await tipoPorClave('LOTE_ENTERO');
    const base = { campoId: campo.id, fecha: dia('2026-11-28'), loteOrigenId: A.id, potreroOrigenId: P81.id, potreroDestinoId: P12.id, cabezas: 1, modo: 'ENTERO', tipoId: tipo.id, eventoId: op.id };
    await prisma.movimiento.create({ data: { ...base, paso: 2 } });
    const revertido = await prisma.movimiento.create({ data: { ...base, paso: 3 } });
    await prisma.movimiento.create({ data: { ...base, modo: 'REVERSION', revierteAId: revertido.id, paso: null } });
    expect(await prisma.$transaction((tx) => siguientePaso(tx, op.id))).toBe(3);
  });

  it('actualizarEstado: abierta con animales en la Manga, cerrada sin', async () => {
    const { campo, cat, mangaEJ } = await prepararOperaciones();
    const usuario = await prisma.usuario.findFirst();
    const op = await prisma.$transaction((tx) => abrirOperacion(tx, { tipo: 'MANGA', campoId: campo.id, fecha: dia('2026-11-28'), usuarioId: null, porManga: true, estado: 'ABIERTA' }));
    const lote = await prisma.lote.create({ data: { ...(await numeroDeLote()), campoId: campo.id, potreroId: mangaEJ.id, categoriaId: cat.Terneros, nombre: 'T Manga', operacionId: op.id } });
    await prisma.versionStock.create({ data: { potreroId: mangaEJ.id, fecha: dia('2026-11-28'), origen: 'MOVIMIENTO', lineas: { create: [{ loteId: lote.id, categoriaId: cat.Terneros, cabezas: 10 }] } } });
    expect(await prisma.$transaction((tx) => actualizarEstado(tx, op.id, usuario.id))).toEqual({ antes: 'ABIERTA', despues: 'ABIERTA' });

    await prisma.versionStock.create({ data: { potreroId: mangaEJ.id, fecha: dia('2026-11-28'), origen: 'MOVIMIENTO', lineas: { create: [] } } });
    expect(await prisma.$transaction((tx) => actualizarEstado(tx, op.id, usuario.id))).toEqual({ antes: 'ABIERTA', despues: 'CERRADA' });
    const leida = await prisma.eventoMovimiento.findUnique({ where: { id: op.id } });
    expect(leida).toMatchObject({ estado: 'CERRADA', cerradaPorId: usuario.id });
    expect(leida.cerradaEn).toBeInstanceOf(Date);
  });

  it('bloquearOperacion de una cerrada da 409', async () => {
    const { campo } = await prepararOperaciones();
    const op = await prisma.$transaction((tx) => abrirOperacion(tx, { tipo: 'SIMPLE', campoId: campo.id, fecha: dia('2026-11-28'), usuarioId: null }));
    await expect(prisma.$transaction((tx) => bloquearOperacion(tx, op.id))).rejects.toMatchObject({ status: 409, message: 'Ese trabajo en la Manga ya terminó' });
    await expect(prisma.$transaction((tx) => bloquearOperacion(tx, 999999))).rejects.toMatchObject({ status: 404 });
  });
});

describe('enOperacion', () => {
  const opciones = (campo, extra = {}) => ({ campoId: campo.id, fecha: dia('2026-11-28'), usuarioId: null, ...extra });
  const paso = { clase: 'MOVIMIENTO', nombre: 'Lote entero' };

  it('sin nada abre una SIMPLE cerrada', async () => {
    const { campo } = await prepararOperaciones();
    const r = await prisma.$transaction((tx) => enOperacion(tx, opciones(campo), async ({ paso: n }) => ({ n, paso })));
    expect(r.n).toBe(1);
    expect(r.operacion).toMatchObject({ tipo: 'SIMPLE', estado: 'CERRADA', titulo: 'Lote entero', abrio: false });
  });

  it('con porManga abre una MANGA abierta', async () => {
    const { campo } = await prepararOperaciones();
    const r = await prisma.$transaction((tx) => enOperacion(tx, opciones(campo, { porManga: true }), async () => ({ paso: { clase: 'A_MANGA', nombre: 'A la Manga' } })));
    // Sin animales en la Manga (el fn no movió nada), se cierra enseguida.
    expect(r.operacion).toMatchObject({ tipo: 'MANGA', porManga: true, titulo: 'En la Manga', abrio: true });
  });

  it('con operacionId usa esa y numera el paso siguiente', async () => {
    const { campo, cat, mangaEJ } = await prepararOperaciones();
    const op = await prisma.$transaction((tx) => abrirOperacion(tx, { tipo: 'MANGA', campoId: campo.id, fecha: dia('2026-11-28'), usuarioId: null, porManga: true, estado: 'ABIERTA', titulo: 'En la Manga' }));
    const lote = await prisma.lote.create({ data: { ...(await numeroDeLote()), campoId: campo.id, potreroId: mangaEJ.id, categoriaId: cat.Terneros, nombre: 'T Manga', operacionId: op.id } });
    await prisma.versionStock.create({ data: { potreroId: mangaEJ.id, fecha: dia('2026-11-28'), origen: 'MOVIMIENTO', lineas: { create: [{ loteId: lote.id, categoriaId: cat.Terneros, cabezas: 10 }] } } });
    const tipo = await tipoPorClave('LOTE_ENTERO');
    await prisma.movimiento.create({ data: { campoId: campo.id, fecha: dia('2026-11-28'), loteDestinoId: lote.id, potreroDestinoId: mangaEJ.id, cabezas: 10, modo: 'ENTERO', tipoId: tipo.id, eventoId: op.id, paso: 1 } });
    const r = await prisma.$transaction((tx) =>
      enOperacion(tx, opciones(campo, { operacionId: op.id }), async ({ operacion, paso: n }) => ({ n, opId: operacion.id, paso: { clase: 'EVENTO', nombre: 'Vacuna aftosa' } })),
    );
    expect(r).toMatchObject({ n: 2, opId: op.id });
    expect(r.operacion).toMatchObject({ id: op.id, estado: 'ABIERTA', titulo: 'Vacuna aftosa', abrio: false, cerro: false });
  });
});
