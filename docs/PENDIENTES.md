# Pendientes

> Lista armada el 27/11/2026 a partir de `CLAUDE.md` (todas las sesiones). Se tacha lo que se hace (`~~así~~`) y se suma lo nuevo. Orden: lo más urgente arriba.

> **Cómo encararlo todo (Diego, 30/11):**
> 1. Operaciones, fases 2 a 6, **de corrido**: un commit por fase y se para una sola vez al final.
> 2. Lluvia: pruebas y publicar.
> 3. Lo que no depende de nadie: Excel, el "+" con Todas, pasto 2 y 3.
>
> **Publicar** por bloques probados, con un "dale" de Diego antes de cada push.
>
> **Suite completa del servidor:** una noche, con la PC sola (Diego avisa).
>
> **En paralelo:**
> - Un solo documento con todas las preguntas para el jefe (feedlot, tandas de parición, movimientos y bastón), con opciones para marcar.
> - La tabla de mezclas, para que Diego marque lo que cambia.
> - Una sesión guiada para lo que es de sus cuentas.
> - INAC: con un correo genérico de SAPSA.
>
> ~~**Historial:** un traslado entre campos va en una sola fila (los pasos por la Manga, en el detalle).~~ (fase 4, 01/12)

## 1. Urgente: seguridad y datos

- [ ] **Copia de seguridad automática de la base de Railway**, cifrada, a Cloudflare R2 (gratis), solo las noches con cambios. En el plan Hobby Railway no hace copias; hoy la única es la manual del 26/11 (`C:\backups-sapsa\`). **El programa está hecho y publicado (27/11); faltan los pasos de Diego en Railway y Cloudflare: `docs/COPIAS_PUESTA_EN_MARCHA.md`.** Cómo funciona: `docs/COPIAS.md`.
- [ ] **Cambiar las contraseñas que se vieron en el chat:** la de la base local (`sapsa_app`), la de `sapsa-db` de Render y la del Postgres de Railway (usuario `postgres`, se vio en una captura el 28/11 al cargar las variables de las copias). — *Diego (Claude lo guía).*
- [ ] **Verificación en dos pasos** en Railway y en GitHub. — *Diego.*

## 2. Orden y limpieza

- [ ] Borrar el proyecto de Railway que quedó con un Postgres solo.
- [ ] Apagar Render cuando ya no se use (la producción es Railway: `https://appecuaria-production.up.railway.app`).
- [ ] Mirar en la auditoría de Railway que la IP registrada sea la real (`IP_HEADER=X-Real-IP`).
- [ ] Instalar la app en el celular de Diego desde la dirección de Railway; el dueño, en su iPhone (Safari → Compartir → Agregar a inicio).

## 3. Respuestas que esperan de Diego

- [ ] **Tandas de parición:** las 7 preguntas de `docs/superpowers/prompts/2026-11-27-tandas-de-paricion.md`.
- [ ] **Avisos de mezcla:** confirmar la tabla de grupos de manejo (`server/src/pecuaria/mezcla.js`: qué categorías pueden compartir potrero).
- [ ] **Feedlot:** las 7 preguntas para el jefe en `docs/FEEDLOT.md`. Con eso siguen las fases 2 a 5.
- [ ] **Precios de INAC:** el email para el User-Agent y el secreto `PRECIOS_TOKEN` en GitHub. Con eso sigue la actualización automática semanal (fase 3 de `docs/PRECIOS_INAC.md`).
- [ ] **Movimientos y bastón:** las preguntas para el encargado en `docs/PROPUESTA_MOVIMIENTOS.md` y `docs/LOGISTICA_MOVIMIENTOS.md`.
- [ ] **Asistente (bot):** ~~fase 1 probada~~ y ~~fase 2 (movimientos con Confirmar) andando en Railway~~ (Diego, 28/11). Detalle (`docs/superpowers/specs/2026-11-27-asistente-design.md`). ~~Clave de Anthropic en `server/.env`~~ (hecho, 27/11). ~~Publicado y con la clave en Railway~~ (27/11). Queda decidir: logo más chico en el celular (el selector dice "Todas ...") y el Total de ha cortado ("10.03") con Todas las estancias.
- [ ] **Clave de Anthropic de prueba (`sapsa-appecuaria`) vence el 27/12/2026** (30 días, espacio Default, USD 3 de saldo de la cuenta de Diego). **Decidido (30/11):** cuando se terminen los USD 3, lo paga SAPSA desde su cuenta de Claude: crear la clave en esa cuenta y cargarla en Railway (en la sesión guiada).
- [ ] **Logo de Pecuaria en mejor calidad** (el original grande o en SVG), para regenerar el ícono de 512 px.

## 3b. Pruebas que faltan (30/11)

- [ ] **Lluvia:** correr la suite completa del servidor (la del 30/11 se trabó con la PC cargada y se cortó; el front pasó 521/521 y `vite build` anda), la revisión en el navegador a 375 y 1280 px (scripts en `.superpowers/sdd/2026-11-30-lluvia/`) y la revisión final del código. **Diego pidió esperar:** se hace después del cambio del área común (abajo), porque ese cambio va a modificar muchos tests de movimientos y eventos.

## 4. Revisar en el celular (publicado, falta el OK de Diego)

> **Recordarle a Diego (pedido del 30/11):** revisar esto desde la app del celular **en Render y en Railway**. Recordárselo al terminar cada bloque de trabajo.

- [ ] Procesos: tablero, reglas del campo (IATF → ecografía → entore una vez → engorde) y transferencia de embriones.
- [ ] Ficha del potrero rehecha (movimientos con la variación de cada número).
- [ ] Pasto de los potreros (al mover y en una recorrida; Pasto y Descanso en la tabla).
- [ ] Tabla de Corrales del feedlot (nunca se miró en el navegador).

## 5. Funcionalidades que siguen

- [ ] **Asistente (bot que entiende lo que le pedís):** ~~fase 1, solo preguntas~~ (27/11) y ~~fase 2, acciones con Confirmar~~ (publicada el 28/11, `7b2e339`; Diego confirmó que anda). Fase 3: procesos, foto del bastón, WhatsApp. Después: probar las mismas preguntas con Sonnet 5.5 para comparar (`docs/superpowers/specs/2026-11-27-asistente-design.md`).
- [ ] **La Manga: área común de cada estancia (pedido de Diego, 30/11; sin diseñar). Nombre decidido por Diego: "Manga"** (en la app, "corral" es el feedlot). Es un lugar de cada estancia, fuera de los potreros numerados, por donde pasan los animales. Ahí llegan cuando entran al campo (o vienen de otro campo), y ahí se juntan los del campo antes de un movimiento, un evento o un proceso: primero se los lleva al área y después se hace la tarea. Va a cambiar muchos tests de movimientos y eventos (por eso se postergaron las pruebas de la lluvia). **Se amplió a "Operaciones"** (todo es una operación; una Manga por estancia; aviso sin bloquear; el botón Procesos pasa a "Operaciones"). Encargo completo con las preguntas abiertas: `docs/superpowers/prompts/2026-11-30-operaciones-y-manga.md`. **Diseño aprobado** (`docs/superpowers/specs/2026-11-30-operaciones-design.md`). **Fase 1 (la Manga y el modelo) hecha y publicada el 30/11. Fase 2 (operaciones en el servidor) hecha el 30/11, fase 3 (el "+"), fase 4 (la página Operaciones) y fase 5 (la ecografía por la Manga) el 01/12**, commiteadas sin publicar, esperando el OK; sigue la fase 6 (pruebas completas y revisión).
- [x] ~~**Operaciones entre campos, dos casos para decidir**~~ (decidido por Diego el 01/12 y hecho en la fase 6: cada uno actúa en su estancia; el entre campos es de quien ve todas; se puede repartir a varias estancias).
- [ ] **Tandas de parición** (cabeza / cuerpo / cola), cuando Diego conteste las preguntas.
- [ ] **Pasto, pasos 2 y 3:** rendimiento por potrero y datos de afuera (`docs/superpowers/plans/2026-11-26-pasto.md`). La lluvia anotada a mano ya está (30/11, `docs/superpowers/plans/2026-11-30-lluvia.md`); faltan el estimado del clima (solo para comparar), el CONEAT y lo satelital.
- [ ] **Feedlot, fases 2 a 5** (`docs/FEEDLOT.md`).
- [ ] **Logística y bastón:** fases 2 a 8 (`docs/LOGISTICA_MOVIMIENTOS.md`; la 1, familia de lotes, está hecha).
- [ ] **Libro del rodeo:** atajos por nivel, balance y solicitudes (`docs/DECISIONES.md` §11).
- [ ] **"Descargar Excel"** de las tablas (Potreros, Historial).
- [ ] **El "+" con "Todas las estancias"** (hoy pide elegir una).
- [ ] **Módulo Parcelas:** mapa, GPS y operaciones; en diseño (`docs/DECISIONES.md` §9).
