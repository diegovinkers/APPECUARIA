// Sin conexión (Diego, 02/12; plan 2026-12-02-partidas-fase1): cada envío del
// celular puede traer un código propio (`uid`). Si el mismo envío llega dos
// veces (se cortó la señal y el celular lo manda de nuevo), la segunda vez
// contesta lo mismo que la primera, sin cargarlo otra vez.
//
// Va antes de validateBody (que saca los campos que no conoce). El código se
// anota antes de cargar: si llegan dos a la vez, el segundo recibe un 409.
//   - Salió bien: se guarda la respuesta (la repetición la devuelve).
//   - Error del pedido (4xx): no se cargó nada; el código se borra y se puede
//     volver a mandar.
//   - Error del servidor (5xx) o se cortó a mitad de camino: no se sabe si
//     quedó cargado (la auditoría va después de la carga). El código queda
//     y la repetición pide revisar el Historial antes de mandarlo de nuevo:
//     mejor eso que cargarlo dos veces.
// Límite (fase 1): la respuesta se anota después de la transacción de la
// carga, no adentro. La fase 6 (sin conexión) lo cierra del todo.
import { prisma } from './db.js';
import { badRequest, conflict } from './errors.js';

const UID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CARGANDO_MS = 2 * 60_000;
const NO_SE_SABE = 'No se sabe si ese envío quedó cargado: revisá el Historial antes de mandarlo de nuevo';

export function envio(ruta) {
  return async (req, res, next) => {
    const uid = req.body?.uid;
    if (uid == null) return next();
    if (typeof uid !== 'string' || !UID.test(uid)) throw badRequest('El código del envío no es válido');
    const usuarioId = req.user?.id ?? null;
    try {
      await prisma.envio.create({ data: { uid, usuarioId, ruta, respuesta: { pendiente: true } } });
    } catch (e) {
      if (e.code !== 'P2002') throw e;
      const ya = await prisma.envio.findUnique({ where: { uid } });
      if (ya.usuarioId !== usuarioId || ya.ruta !== ruta) throw conflict('Ese código de envío ya se usó para otra cosa');
      if (ya.respuesta?.pendiente) {
        throw conflict(Date.now() - ya.creadoEn.getTime() < CARGANDO_MS ? 'Ese envío se está cargando: probá de nuevo en un momento' : NO_SE_SABE);
      }
      if (ya.respuesta?.error) throw conflict(NO_SE_SABE);
      res.set('Envio-Repetido', '1');
      return res.status(ya.respuesta.status).json(ya.respuesta.cuerpo);
    }
    const json = res.json.bind(res);
    res.json = (cuerpo) => {
      const status = res.statusCode;
      let guardar;
      if (status < 400) guardar = prisma.envio.update({ where: { uid }, data: { respuesta: { status, cuerpo: JSON.parse(JSON.stringify(cuerpo ?? null)) } } });
      else if (status < 500) guardar = prisma.envio.delete({ where: { uid } });
      else guardar = prisma.envio.update({ where: { uid }, data: { respuesta: { error: true, status } } });
      guardar
        .catch((e) => console.error(`envio ${ruta}: no se pudo anotar la respuesta (${e.message})`))
        .finally(() => json(cuerpo));
      return res;
    };
    return next();
  };
}
