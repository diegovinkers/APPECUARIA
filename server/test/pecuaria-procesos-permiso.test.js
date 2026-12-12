// Procesos: el capataz mira, no carga (11/12, cambios del sábado §4).
// Empezar un proceso, cargar sus pasos y anotar los eventos de reproducción
// (que se cuelgan solos de un proceso abierto) piden pecuaria-procesos:CREAR.
// El capataz ve el proceso en la ficha del lote. Y la migración que reparte el
// permiso nuevo.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { prisma } from '../src/db.js';
import { BOB, CAPATAZ_PERMISOS, loggedAgent, rolConPermisos, useTestDatabase, usuarioCon } from './helpers.js';
import { prepararCampo } from './pecuaria-helpers.js';

useTestDatabase();

const API = '/api/pecuaria';

async function preparar() {
  const base = await prepararCampo();
  base.cat['Vacas de cría'] = (await prisma.categoria.create({ data: { nombre: 'Vacas de cría', sexo: 'HEMBRA' } })).id;
  const p8 = await base.potrero('P8', { hectareas: 100, usoNombre: 'Campo natural', lotes: [['Lote V', 'Vaquillonas', 50, 300]] });
  const tipos = Object.fromEntries((await base.agent.get(`${API}/tipos-movimiento`).expect(200)).body.map((t) => [t.clave, t]));
  await usuarioCon(BOB, { permisos: CAPATAZ_PERMISOS, campoIds: [base.campo.id] });
  const capataz = await loggedAgent(BOB);
  return { ...base, tipos, capataz, V: p8.lote['Lote V'] };
}
const servicio = (V) => ({ fecha: '2026-11-15', modalidad: 'TOROS', toros: 2, lineas: [{ loteId: V.id }] });

describe('el capataz no carga procesos', () => {
  it('no empieza un proceso ni carga sus pasos; el jefe sí. El capataz lo ve en la ficha del lote', async () => {
    const { agent, capataz, V } = await preparar();
    await capataz.post(`${API}/procesos/vista-previa`).send(servicio(V)).expect(403);
    await capataz.post(`${API}/procesos`).send(servicio(V)).expect(403);
    expect(await prisma.proceso.count()).toBe(0);

    const { proceso } = (await agent.post(`${API}/procesos`).send(servicio(V)).expect(201)).body;
    await capataz.post(`${API}/procesos/${proceso.id}/etapas/FIN_SERVICIO/vista-previa`).send({ fecha: '2026-12-01' }).expect(403);
    await capataz.post(`${API}/procesos/${proceso.id}/etapas/FIN_SERVICIO`).send({ fecha: '2026-12-01' }).expect(403);
    await capataz.patch(`${API}/procesos/${proceso.id}`).send({ nombre: 'Otro nombre' }).expect(403);
    await capataz.post(`${API}/procesos/${proceso.id}/cerrar`).send({}).expect(403);
    await capataz.post(`${API}/procesos/${proceso.id}/sugerencias`).send({ clave: 'FIN_SERVICIO', descartada: true }).expect(403);

    // Mirar, sí: la ficha del proceso y el proceso en la ficha del lote.
    expect((await capataz.get(`${API}/procesos/${proceso.id}`).expect(200)).body.proceso.id).toBe(proceso.id);
    const lote = (await capataz.get(`${API}/lotes/${V.id}`).expect(200)).body;
    expect(lote.procesos.map((p) => p.id)).toEqual([proceso.id]);
  });

  it('los eventos de reproducción (entore, inseminación, embriones, fin del servicio, ecografía, aborto): 403; una vacuna, sí', async () => {
    const { capataz, tipos, V, campo } = await preparar();
    for (const clave of ['ENTORE', 'INSEMINACION', 'TRANSFERENCIA_EMBRIONES', 'FIN_SERVICIO', 'ECOGRAFIA', 'ABORTO']) {
      const r = await capataz.post(`${API}/eventos-registro`).send({ tipoId: tipos[clave].id, lineas: [{ loteId: V.id }] }).expect(403);
      expect(r.body.code).toBe('SOLO_PROCESOS');
      await capataz.post(`${API}/eventos-registro/vista-previa`).send({ tipoId: tipos[clave].id, lineas: [{ loteId: V.id }] }).expect(403);
    }
    expect(await prisma.eventoRegistro.count()).toBe(0);
    const hoy = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Montevideo' });
    await capataz
      .post(`${API}/eventos-registro`)
      .send({ tipoId: tipos.VACUNA_AFTOSA.id, nivel: 'CAMPO', campoId: campo.id, fecha: hoy, datos: { producto: 'Bivalente' } })
      .expect(201);
  });
});

describe('el destete (noche del 12/12): tampoco lo hace el capataz', () => {
  it('mover con destete, el múltiple con un paso de destete y el tipo DESTETE suelto: 403; el jefe sí', async () => {
    const { agent, capataz, tipos, potrero, cat } = await preparar();
    const p1 = await potrero('P1', { hectareas: 100, lotes: [['Madres', 'Vacas de cría', 80, 450], ['Al pie', 'Terneros', 75, 150]] });
    const { potrero: P2 } = await potrero('P2', { hectareas: 50 });
    const destete = { loteOrigenId: p1.lote['Al pie'].id, cabezas: 75, destinoPotreroId: P2.id, modo: 'ENTERO', destete: true, loteMadresId: p1.lote.Madres.id };
    for (const ruta of ['/movimientos/vista-previa', '/movimientos']) {
      const r = await capataz.post(`${API}${ruta}`).send(destete).expect(403);
      expect(r.body.code).toBe('SOLO_PROCESOS');
    }
    const { destete: _d, loteMadresId: _m, ...sinDestete } = destete;
    await capataz.post(`${API}/movimientos/multiple/vista-previa`).send({ pasos: [{ ...destete }] }).expect(403);
    await capataz.post(`${API}/movimientos/multiple`).send({ pasos: [{ ...destete }] }).expect(403);
    const r = await capataz.post(`${API}/eventos-registro`).send({ tipoId: tipos.DESTETE.id, lineas: [{ loteId: p1.lote['Al pie'].id }] }).expect(403);
    expect(r.body.code).toBe('SOLO_PROCESOS');
    expect(await prisma.movimiento.count({ where: { tipo: { clave: 'DESTETE' } } })).toBe(0);
    // Mover a los terneros sin destete, sí (es un movimiento cualquiera).
    await capataz.post(`${API}/movimientos/vista-previa`).send(sinDestete).expect(200);
    // El jefe desteta.
    await agent.post(`${API}/movimientos`).send({ ...destete, categoriaId: cat.Terneros }).expect(201);
  });
});

describe('migración permiso_procesos', () => {
  const carpeta = join(import.meta.dirname, '../prisma/migrations');
  const migracion = readdirSync(carpeta).find((d) => d.endsWith('_permiso_procesos'));
  const sentencias = readFileSync(join(carpeta, migracion, 'migration.sql'), 'utf8')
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
      .filter((p) => p.startsWith('pecuaria-procesos:'))
      .sort();

  it('ver y cargar a quien configura Pecuaria; ver a quien mira sin registrar; al capataz, nada', async () => {
    await rolConPermisos('Dueño', ['pecuaria:VER']);
    await rolConPermisos('Jefe', ['pecuaria:VER', 'pecuaria:CREAR', 'pecuaria:EDITAR', 'pecuaria:ANULAR']);
    await rolConPermisos('Capataz', ['pecuaria:VER', 'pecuaria:CREAR']);
    await rolConPermisos('Compras', ['compras:VER']);
    // Como en una base que ya andaba: el módulo nuevo todavía no existe.
    await prisma.$transaction(async (tx) => {
      await tx.modulo.deleteMany({ where: { clave: 'pecuaria-procesos' } });
      for (const s of sentencias) await tx.$executeRawUnsafe(s);
    });
    // Dos veces no cambia nada.
    for (const s of sentencias) await prisma.$executeRawUnsafe(s);

    expect(await permisosDe('Dueño')).toEqual(['pecuaria-procesos:VER']);
    expect(await permisosDe('Jefe')).toEqual(['pecuaria-procesos:CREAR', 'pecuaria-procesos:VER']);
    expect(await permisosDe('Capataz')).toEqual([]);
    expect(await permisosDe('Compras')).toEqual([]);
    const modulo = await prisma.modulo.findUnique({ where: { clave: 'pecuaria-procesos' }, select: { nombre: true, orden: true } });
    expect(modulo).toEqual({ nombre: 'Pecuaria: Procesos', orden: 9 });
  });
});
