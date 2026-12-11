# Pendientes

> Lista armada el 27/11/2026 a partir de `CLAUDE.md` (todas las sesiones). Se tacha lo que se hace (`~~así~~`) y se suma lo nuevo. Orden: lo más urgente arriba.

> **Cómo encararlo todo (Diego, 30/11):**
> 1. ~~Operaciones, fases 2 a 6, **de corrido**~~ (hechas y publicadas el 01/12).
> 2. ~~Lluvia: pruebas y publicar.~~ (01/12, con la fase 6.)
> 3. Lo que no depende de nadie: Excel, el "+" con Todas, pasto 2 y 3.
>
> **Publicar** por bloques probados, con un "dale" de Diego antes de cada push.
>
> **Suite completa del servidor:** ~~una noche, con la PC sola~~: corrió el 01/12 (872 en verde, 24 min). Se puede correr de día si la PC no está cargada.
>
> **En paralelo:**
> - Un solo documento con todas las preguntas para el jefe (feedlot, tandas de parición, movimientos y bastón), con opciones para marcar.
> - La tabla de mezclas, para que Diego marque lo que cambia.
> - Una sesión guiada para lo que es de sus cuentas.
> - INAC: con un correo genérico de SAPSA.
>
> ~~**Historial:** un traslado entre campos va en una sola fila (los pasos por la Manga, en el detalle).~~ (fase 4, 01/12)

## 1. Urgente: seguridad y datos

- [x] ~~**Copia de seguridad automática de la base de Railway**~~ **Andando y probada (01/12):** corre cada noche, y la copia del 30/11 se abrió y se restauró completa. Probar de nuevo una vez por mes (`docs/COPIAS.md`). Queda renombrar el servicio a `copias` (menor). Lo de abajo es la historia:, cifrada, a Cloudflare R2 (gratis), solo las noches con cambios. En el plan Hobby Railway no hace copias; hoy la única es la manual del 26/11 (`C:\backups-sapsa\`). **El programa está hecho y publicado (27/11); faltan los pasos de Diego en Railway y Cloudflare: `docs/COPIAS_PUESTA_EN_MARCHA.md`.** Cómo funciona: `docs/COPIAS.md`.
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
- [ ] **Resumen para el dueño (06/12): lo anotado sin resolver** (del encargo de 3 fases):
  - **Sinónimos en el resumen:** qué nombres del campo valen lo mismo (p. ej. categorías con otro nombre en la planilla) y si se muestran juntos.
  - **Qué números pide el dueño y cada cuánto:** confirmar con él la lista y si quiere un envío (semanal, mensual).
  - **cab/ha por grupo:** se dejó el cálculo de siempre (cabezas ÷ hectáreas de los potreros con ganado del grupo, con el área utilizable). Falta decidir si va sobre todas las hectáreas del grupo.
  - **Vacías Wagyu:** la regla de qué se hace con las vacías Wagyu no se tocó.
  - **UG/ha:** decidido por Diego (06/12): solo en el Resumen del dueño (en Kilos y carga); en las demás pantallas sigue sin mostrarse.
  - **Fase 3, vistas por rol (06/12): hecha en desarrollo, espera el OK de Diego** (`docs/superpowers/plans/2026-12-06-vistas-por-rol.md`).
  - **Valor en USD (06/12):** ahora es el permiso "Pecuaria: valor en USD" de cada rol (Roles y permisos). Falta: (a) que Diego confirme quién lo ve (hoy: Dirección, jefe y encargado sí; capataz no); (b) es solo en pantalla: la API lo sigue mandando; ocultarlo también en la API; (c) los precios de venta que el capataz carga en una salida se siguen viendo en el Historial.
  - **Clima de Tareas:** la pregunta "¿Está lloviendo?" es de prueba (sin fuente del clima; la respuesta queda en el teléfono). Cuando se conecte una fuente, decidir cuándo preguntar y si la respuesta se guarda.
- [ ] **Del campo al feedlot (07/12):** preguntas para el jefe (`docs/superpowers/specs/2026-12-07-feedlot-y-campo-design.md` §12): (a) si los motivos de entrada y salida están bien (se editan en Configuración → Causas); (b) si la recría en el corral tiene su propio plazo (hoy usa los 120 días del ciclo); (c) confirmar que el feedlot tiene el mismo DICOSE que su estancia (por eso no pide guía).
- [ ] **Logo de Pecuaria en mejor calidad** (el original grande o en SVG), para regenerar el ícono de 512 px.

## 3b. Pruebas que faltan (30/11)

- [x] ~~**Lluvia:** suite completa, revisión en el navegador y revisión del código~~ (01/12, fase 6 de operaciones).

## 4. Revisar en el celular (publicado, falta el OK de Diego)

> **Recordarle a Diego (pedido del 30/11):** revisar esto desde la app del celular **en Render y en Railway**. Recordárselo al terminar cada bloque de trabajo.

- [ ] Procesos: tablero, reglas del campo (IATF → ecografía → entore una vez → engorde) y transferencia de embriones.
- [ ] Ficha del potrero rehecha (movimientos con la variación de cada número).
- [ ] Pasto de los potreros (al mover y en una recorrida; Pasto y Descanso en la tabla).
- [ ] Tabla de Corrales del feedlot (nunca se miró en el navegador).
- [ ] **Operaciones y la Manga** (01/12): el "+" con "¿Por la Manga o derecho?", la página Operaciones, la ecografía por la Manga, un capataz de una sola estancia (sin "Mover entre campos"; saca de su Manga) y repartir a dos estancias.
- [ ] **Lluvia** (publicada el 01/12): anotar para toda la estancia, corregir un potrero y el cuadrito de la ficha.

## 5. Funcionalidades que siguen

- [ ] **Asistente (bot que entiende lo que le pedís):** ~~fase 1, solo preguntas~~ (27/11) y ~~fase 2, acciones con Confirmar~~ (publicada el 28/11, `7b2e339`; Diego confirmó que anda). Fase 3: procesos, foto del bastón, WhatsApp. Después: probar las mismas preguntas con Sonnet 5.5 para comparar (`docs/superpowers/specs/2026-11-27-asistente-design.md`).
- [x] ~~**La Manga y las operaciones**~~: las 6 fases hechas y publicadas el 01/12 (`docs/superpowers/specs/2026-11-30-operaciones-design.md`). Queda para después, si hace falta: la parición y el destete por la Manga.
- [x] ~~**Operaciones entre campos, dos casos para decidir**~~ (decidido por Diego el 01/12 y hecho en la fase 6: cada uno actúa en su estancia; el entre campos es de quien ve todas; se puede repartir a varias estancias).
- [ ] **Tandas de parición** (cabeza / cuerpo / cola), cuando Diego conteste las preguntas.
- [ ] **Pasto, pasos 2 y 3:** rendimiento por potrero y datos de afuera (`docs/superpowers/plans/2026-11-26-pasto.md`). La lluvia anotada a mano ya está (30/11, `docs/superpowers/plans/2026-11-30-lluvia.md`); faltan el estimado del clima (solo para comparar), el CONEAT y lo satelital.
- [ ] **Feedlot, fases 2 a 5** (`docs/FEEDLOT.md`).
- [ ] **Logística y bastón:** fases 2 a 8 (`docs/LOGISTICA_MOVIMIENTOS.md`; la 1, familia de lotes, está hecha).
- [ ] **Libro del rodeo:** atajos por nivel, balance y solicitudes (`docs/DECISIONES.md` §11).
- [ ] **"Descargar Excel"** de las tablas (Potreros, Historial).
- [ ] **El "+" con "Todas las estancias"** (hoy pide elegir una).
- [ ] **Módulo Parcelas:** mapa, GPS y operaciones; en diseño (`docs/DECISIONES.md` §9).

## 6. Ideas para después (salieron con los cambios del sábado, 11/12)

> El encargo decía: nada que no esté pedido; lo que se ocurra, acá. Ninguna está hecha.

- [ ] **La pregunta del clima dice "¿Está lloviendo en …?"**, pero ahora se hace cuando llovió **ayer** según lo previsto. Quizás conviene "¿Llovió en … desde ayer?". El texto no se cambió.
- [ ] **"Lo mío" en Historial → Operaciones** (hoy el filtro aplica a Movimientos y Eventos).
- [ ] **Motivo al borrar una tarea, un rol o al desactivar un usuario:** no son anulaciones del libro del campo y quedaron sin motivo ni aviso.
- [ ] **Resumen semanal de los avisos** (`avisosEntre(desde, hasta)` en `server/src/avisos/avisos.js` ya los junta).
- [ ] **Comparar lo previsto con lo anotado** (`lluvia_prevista` al lado de `lectura_lluvia`).
- [ ] **El borrador del "+" en el múltiple, entre campos, Al feedlot / Sacar a campo y los procesos** (hoy: mover, entradas y salidas, eventos, pasto y lluvia, lo que pedía el encargo).
