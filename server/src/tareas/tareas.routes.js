import { Router } from 'express';
import { authRequired } from '../auth/auth.middleware.js';
import { requirePermission } from '../auth/permisos.js';
import { validateBody } from '../middlewares/validate.js';
import { ACCION, registrar } from '../audit/audit.js';
import { crearTareaSchema, editarTareaSchema, estadoTareaSchema } from './tareas.schema.js';
import * as tareas from './tareas.service.js';

// Objetivos y tareas (vistas por rol, 06/12): VER ver, CREAR crear y editar,
// EDITAR marcar hecha o pendiente, ANULAR borrar. Dónde: las estancias del
// usuario (lo de otra estancia contesta 404).
const router = Router();
router.use(authRequired);

const entidad = 'tarea';

router.get('/', requirePermission('tareas', 'VER'), async (req, res) => {
  res.json(await tareas.listar(req.user, { campoId: req.query.campoId }));
});

router.post('/', requirePermission('tareas', 'CREAR'), validateBody(crearTareaSchema), async (req, res) => {
  const { tarea, auditoria } = await tareas.crear(req.user, req.body);
  await registrar(req, { accion: ACCION.TAREA_CREADA, entidad, entidadId: tarea.id, detalle: auditoria });
  res.status(201).json(tarea);
});

router.patch('/:id', requirePermission('tareas', 'CREAR'), validateBody(editarTareaSchema), async (req, res) => {
  const { tarea, auditoria } = await tareas.editar(req.user, req.params.id, req.body);
  await registrar(req, { accion: ACCION.TAREA_EDITADA, entidad, entidadId: tarea.id, detalle: auditoria });
  res.json(tarea);
});

router.put('/:id/estado', requirePermission('tareas', 'EDITAR'), validateBody(estadoTareaSchema), async (req, res) => {
  const { tarea, auditoria } = await tareas.cambiarEstado(req.user, req.params.id, req.body.estado);
  if (auditoria) await registrar(req, { accion: ACCION.TAREA_ESTADO, entidad, entidadId: tarea.id, detalle: auditoria });
  res.json(tarea);
});

router.delete('/:id', requirePermission('tareas', 'ANULAR'), async (req, res) => {
  const { id, auditoria } = await tareas.borrar(req.user, req.params.id);
  await registrar(req, { accion: ACCION.TAREA_BORRADA, entidad, entidadId: id, detalle: auditoria });
  res.status(204).end();
});

export default router;
