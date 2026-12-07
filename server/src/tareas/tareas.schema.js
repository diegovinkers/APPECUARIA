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

export const crearTareaSchema = z.object({
  tipo: tipo.default('TAREA'),
  titulo,
  campoId: id('Elegí la estancia'),
  potreroId: id('Elegí el potrero').nullish(),
  fecha,
});

export const editarTareaSchema = z
  .object({
    tipo: tipo.optional(),
    titulo: titulo.optional(),
    potreroId: id('Elegí el potrero').nullish(),
    fecha: fecha.optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'No hay nada para cambiar');

export const estadoTareaSchema = z.object({
  estado: z.enum(['PENDIENTE', 'HECHA'], { error: 'El estado es Pendiente o Hecha' }),
});
