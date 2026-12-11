import { z } from 'zod';

const id = (mensaje) => z.int({ error: mensaje }).positive(mensaje);

// Fecha "AAAA-MM-DD" real. Puede ser futura (para cuándo es), pero no
// disparatada: entre 2020 y dos años para adelante.
const fecha = z
  .string({ error: 'La fecha tiene que tener el formato AAAA-MM-DD' })
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'La fecha tiene que tener el formato AAAA-MM-DD')
  .refine((v) => new Date(`${v}T00:00:00Z`).toISOString().startsWith(v), 'La fecha no es válida')
  .refine((v) => v >= '2020-01-01', 'La fecha es demasiado vieja')
  .refine((v) => {
    const tope = new Date();
    tope.setFullYear(tope.getFullYear() + 2);
    return v <= tope.toISOString().slice(0, 10);
  }, 'La fecha es demasiado lejana');

const titulo = z
  .string({ error: 'Escribí qué hay que hacer' })
  .trim()
  .min(1, 'Escribí qué hay que hacer')
  .max(120, 'El título no puede superar los 120 caracteres');

const tipo = z.enum(['OBJETIVO', 'TAREA'], { error: 'El tipo es Objetivo o Tarea' });

// Un objetivo que se mide solo (11/12): qué cuenta y la meta (N potreros).
const medida = z.enum(['PASTO_SEMANAL'], { error: 'Esa medida no existe' });
const meta = z
  .int({ error: 'La meta tiene que ser un número entero' })
  .min(1, 'La meta tiene que ser 1 o más')
  .max(500, 'La meta no puede superar los 500 potreros');

// Con medida: es un objetivo, con meta; el título y la fecha los pone el servidor.
export const crearTareaSchema = z
  .object({
    tipo: tipo.default('TAREA'),
    titulo: titulo.optional(),
    campoId: id('Elegí la estancia'),
    potreroId: id('Elegí el potrero').nullish(),
    fecha: fecha.optional(),
    medida: medida.nullish(),
    meta: meta.nullish(),
  })
  .superRefine((v, ctx) => {
    if (v.medida) {
      if (v.tipo !== 'OBJETIVO') ctx.addIssue({ code: 'custom', message: 'Solo un objetivo se mide solo' });
      if (v.meta == null) ctx.addIssue({ code: 'custom', message: 'Poné en cuántos potreros por semana' });
      if (v.potreroId != null) ctx.addIssue({ code: 'custom', message: 'El objetivo de pasto es de toda la estancia, no de un potrero' });
      return;
    }
    if (v.meta != null) ctx.addIssue({ code: 'custom', message: 'La meta va con un objetivo que se mide solo' });
    if (!v.titulo) ctx.addIssue({ code: 'custom', message: 'Escribí qué hay que hacer' });
    if (!v.fecha) ctx.addIssue({ code: 'custom', message: 'La fecha tiene que tener el formato AAAA-MM-DD' });
  });

export const editarTareaSchema = z
  .object({
    tipo: tipo.optional(),
    titulo: titulo.optional(),
    potreroId: id('Elegí el potrero').nullish(),
    fecha: fecha.optional(),
    // Solo en un objetivo que se mide solo.
    meta: meta.optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'No hay nada para cambiar');

export const estadoTareaSchema = z.object({
  estado: z.enum(['PENDIENTE', 'HECHA'], { error: 'El estado es Pendiente o Hecha' }),
});
