// Avisos al superadmin (11/12/2026): las anulaciones y reversiones de todos.
import { Router } from 'express';
import { authRequired } from '../auth/auth.middleware.js';
import { soloSuperadmin } from '../auth/permisos.js';
import { contarNuevos, listarAvisos, marcarVisto } from './avisos.js';

const router = Router();
router.use(authRequired);

router.get('/', soloSuperadmin, async (req, res) => {
  res.json(await listarAvisos({ ver: req.query.ver === 'vistos' ? 'vistos' : 'nuevos' }));
});
router.get('/cuantos', soloSuperadmin, async (req, res) => {
  res.json({ nuevos: await contarNuevos() });
});
router.post('/:id/visto', soloSuperadmin, async (req, res) => {
  res.json(await marcarVisto(req.params.id, req.user.id));
});

export default router;
