// Rutas del asistente (docs/superpowers/specs/2026-11-27-asistente-design.md).
//   GET  /api/asistente/estado     → { configurado, modelo, puedeRegistrar }
//   POST /api/asistente            → la respuesta, de a poco (NDJSON: un JSON por renglón)
//     Sin conversacionId empieza una conversación nueva; con él, sigue esa.
// Las conversaciones de la persona (30/11, como Claude; nadie ve las de otro):
//   GET    /api/asistente/conversaciones      → { conversaciones: [{ id, titulo, creadaEn, actualizadaEn, preguntas }] }
//   GET    /api/asistente/conversaciones/:id  → { id, titulo, consultas, sePuedeSeguir, motivo }
//   PATCH  /api/asistente/conversaciones/:id  { titulo } → { id, titulo }
//   DELETE /api/asistente/conversaciones/:id  → 204
// La voz (30/11, docs/superpowers/specs/2026-11-30-asistente-voz-design.md):
//   POST   /api/asistente/voz  { texto } → audio/mpeg (Azure); 503 SIN_VOZ o VOZ_NO_DISPONIBLE
//   POST /api/asistente/propuestas/:id/confirmar → registra la propuesta (fase 2)
//   POST /api/asistente/propuestas/:id/cancelar
// Preguntar pide pecuaria:VER; las herramientas proponer_* se ofrecen solo con
// pecuaria:CREAR, y confirmar lo pide. Todo pasa, además, por las rutas de
// siempre con la cookie de la persona (llamar.js).
import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { authRequired } from '../auth/auth.middleware.js';
import { requirePermission, tienePermiso } from '../auth/permisos.js';
import { validateBody } from '../middlewares/validate.js';
import { HttpError, parseId } from '../errors.js';
import {
  borrarConversacion,
  cancelarPropuesta,
  confirmarPropuesta,
  contestar,
  dependencias,
  estaConfigurado,
  guardar,
  listarConversaciones,
  modelo,
  preparar,
  renombrarConversacion,
  verConversacion,
} from './asistente.service.js';
import { MAX_LETRAS, sintetizar, vozConfigurada } from './voz.js';

const router = Router();
const ver = requirePermission('pecuaria', 'VER');
const crear = requirePermission('pecuaria', 'CREAR');

// Lo que necesitan las herramientas para llamar a las rutas de siempre como la persona.
const contexto = (req) => ({ app: req.app, cookie: req.headers.cookie, ip: req.ip, usuarioId: req.user.id });

export const preguntaSchema = z.object({
  conversacionId: z.uuid({ error: 'La conversación no es válida' }).optional(),
  pregunta: z
    .string({ error: 'Escribí una pregunta' })
    .trim()
    .min(1, 'Escribí una pregunta')
    .max(2000, 'La pregunta es muy larga (hasta 2000 letras)'),
});

// Cada pregunta cuesta: como mucho 40 cada 10 minutos por persona.
const limitePreguntas = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 40,
  keyGenerator: (req) => `usuario-${req.user.id}`,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (req, res) =>
    res.status(429).json({ errors: ['Hiciste muchas preguntas seguidas. Esperá unos minutos.'], code: 'DEMASIADAS_PREGUNTAS' }),
});

router.get('/estado', authRequired, ver, (req, res) => {
  res.json({
    configurado: estaConfigurado(),
    modelo: modelo(),
    puedeRegistrar: tienePermiso(req.user, 'pecuaria', 'CREAR'),
    // Con qué voz se leen las respuestas: la de Azure o la del celular.
    voz: vozConfigurada() ? 'azure' : 'celular',
  });
});

export const vozSchema = z.object({
  texto: z.string({ error: 'Falta el texto' }).trim().min(1, 'Falta el texto').max(MAX_LETRAS, `El texto es muy largo (hasta ${MAX_LETRAS} letras)`),
});

// Leer en voz alta también cuesta (letras de Azure): como mucho 60 cada 10 minutos.
const limiteVoz = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 60,
  keyGenerator: (req) => `voz-${req.user.id}`,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (req, res) => res.status(429).json({ errors: ['Pediste muchas lecturas seguidas. Esperá unos minutos.'], code: 'DEMASIADAS_VOCES' }),
});

router.post('/voz', authRequired, ver, limiteVoz, validateBody(vozSchema), async (req, res) => {
  const audio = await sintetizar(req.body.texto);
  res.set('Content-Type', 'audio/mpeg');
  res.send(audio);
});

export const tituloSchema = z.object({
  titulo: z.string({ error: 'Escribí un nombre' }).trim().min(1, 'Escribí un nombre').max(80, 'El nombre es muy largo (hasta 80 letras)'),
});

router.get('/conversaciones', authRequired, ver, async (req, res) => {
  res.json({ conversaciones: await listarConversaciones(req.user.id) });
});

router.get('/conversaciones/:id', authRequired, ver, async (req, res) => {
  res.json(await verConversacion(req.user.id, req.params.id, tienePermiso(req.user, 'pecuaria', 'CREAR')));
});

router.patch('/conversaciones/:id', authRequired, ver, validateBody(tituloSchema), async (req, res) => {
  res.json(await renombrarConversacion(req.user.id, req.params.id, req.body.titulo));
});

router.delete('/conversaciones/:id', authRequired, ver, async (req, res) => {
  await borrarConversacion(req.user.id, req.params.id);
  res.status(204).end();
});

router.post('/', authRequired, ver, limitePreguntas, validateBody(preguntaSchema), async (req, res) => {
  const cliente = dependencias.crearCliente();
  if (!cliente) throw new HttpError(503, 'El asistente no está configurado todavía.', 'SIN_CLAVE');

  const usuarioId = req.user.id;
  const ctx = contexto(req);
  const { pregunta } = req.body;
  // Lo que puede fallar con un error común (conversación vieja, catálogo),
  // antes de empezar a mandar la respuesta.
  const preparada = await preparar({
    ctx,
    usuarioId,
    conversacionId: req.body.conversacionId,
    puedeRegistrar: tienePermiso(req.user, 'pecuaria', 'CREAR'),
  });

  // Si la persona cierra la pantalla, se corta la pregunta a Claude.
  const corte = new AbortController();
  let terminado = false;
  res.on('close', () => {
    if (!terminado) corte.abort();
  });

  res.status(200);
  res.set({ 'Content-Type': 'application/x-ndjson; charset=utf-8', 'X-Accel-Buffering': 'no' });
  res.flushHeaders();
  const emitir = (evento) => {
    if (!res.writableEnded) res.write(`${JSON.stringify(evento)}\n`);
  };
  emitir({ tipo: 'conversacion', id: preparada.conversacionId });

  const resultado = await contestar({ cliente, ctx, preparada, pregunta, emitir, signal: corte.signal });
  terminado = true;
  try {
    await guardar({ usuarioId, preparada, pregunta, resultado });
  } catch (error) {
    console.error('Asistente: no se pudo guardar la consulta:', error.message);
  }
  emitir(resultado.error ? { tipo: 'error', mensaje: resultado.error } : { tipo: 'fin' });
  res.end();
});

const idPropuesta = (req) => {
  const id = parseId(req.params.id);
  if (!id) throw new HttpError(404, 'Esa propuesta no existe.');
  return id;
};

router.post('/propuestas/:id/confirmar', authRequired, crear, async (req, res) => {
  res.json({ propuesta: await confirmarPropuesta({ ctx: contexto(req), usuarioId: req.user.id, id: idPropuesta(req) }) });
});

router.post('/propuestas/:id/cancelar', authRequired, ver, async (req, res) => {
  res.json({ propuesta: await cancelarPropuesta({ usuarioId: req.user.id, id: idPropuesta(req) }) });
});

export default router;
