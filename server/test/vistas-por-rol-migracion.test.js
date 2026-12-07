// La migración vistas_por_rol (06/12): los módulos nuevos se reparten de modo
// que nadie vea distinto que antes (el Resumen y el valor, a quien hoy ve el
// valor; las tareas, a quien registra y configura).
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { prisma } from '../src/db.js';
import { rolConPermisos, useTestDatabase } from './helpers.js';

useTestDatabase();

const carpeta = join(import.meta.dirname, '../prisma/migrations');
const migracion = readdirSync(carpeta).find((d) => d.endsWith('_vistas_por_rol'));
const sql = readFileSync(join(carpeta, migracion, 'migration.sql'), 'utf8');
// Solo la parte de datos (la tabla ya está creada por migrate deploy).
const datos = sql.slice(sql.indexOf('-- Vistas por rol'));
const sentencias = datos
  .split(/;\s*\n/)
  .map((s) => s.replace(/^\s*--.*$/gm, '').trim())
  .filter(Boolean);

const permisosDe = async (nombre) =>
  (
    await prisma.rolPermiso.findMany({
      where: { rol: { nombre } },
      select: { permiso: { select: { accion: true, modulo: { select: { clave: true } } } } },
    })
  )
    .map(({ permiso }) => `${permiso.modulo.clave}:${permiso.accion}`)
    .filter((p) => /^(pecuaria-|tareas:)/.test(p))
    .sort();

describe('migración vistas_por_rol', () => {
  it('reparte el Resumen, el valor y las tareas según lo que cada rol hacía', async () => {
    await rolConPermisos('Dueño', ['pecuaria:VER']);
    await rolConPermisos('Encargado', ['pecuaria:VER', 'pecuaria:CREAR', 'pecuaria:EDITAR', 'pecuaria:ANULAR']);
    await rolConPermisos('Capataz', ['pecuaria:VER', 'pecuaria:CREAR']);
    await rolConPermisos('Compras', ['compras:VER']);
    // Como en una base que ya andaba: los módulos nuevos sin permisos dados.
    await prisma.$transaction(async (tx) => {
      await tx.modulo.deleteMany({ where: { clave: { in: ['pecuaria-resumen', 'pecuaria-valor', 'tareas'] } } });
      for (const s of sentencias) await tx.$executeRawUnsafe(s);
    });
    // Dos veces no cambia nada.
    for (const s of sentencias) await prisma.$executeRawUnsafe(s);

    expect(await permisosDe('Dueño')).toEqual(['pecuaria-resumen:VER', 'pecuaria-valor:VER']);
    expect(await permisosDe('Encargado')).toEqual(['pecuaria-resumen:VER', 'pecuaria-valor:VER', 'tareas:ANULAR', 'tareas:CREAR', 'tareas:EDITAR', 'tareas:VER']);
    expect(await permisosDe('Capataz')).toEqual(['tareas:EDITAR', 'tareas:VER']);
    expect(await permisosDe('Compras')).toEqual([]);
    const valor = await prisma.modulo.findUnique({ where: { clave: 'pecuaria-valor' }, select: { nombre: true, permisos: { select: { accion: true } } } });
    expect(valor).toEqual({ nombre: 'Pecuaria: valor en USD', permisos: [{ accion: 'VER' }] });
  });
});
