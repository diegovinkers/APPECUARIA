# Asistente: conversaciones y pestañita del borde. Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que cada persona tenga varias conversaciones con el asistente (lista, nueva, volver, renombrar, borrar) y que el asistente se abra desde una pestañita en el borde derecho.

**Architecture:**
- La conversación (`asistente_conversacion`) pasa a ser la unidad que ve la persona.
- Rutas nuevas: `/api/asistente/conversaciones`. El historial único se va.
- El cajón tiene dos vistas: chat y lista.
- El Marco cambia el botón "IA" por una pestañita fija a la derecha.

**Tech Stack:** Express 5, Prisma 7, zod 4, React 19, Tailwind 4, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-30-asistente-conversaciones-design.md`

## Global Constraints

- Una persona solo ve, sigue, renombra o borra **sus** conversaciones. Si una no es suya, se contesta 404.
- Textos en voseo. Colores `superficie`, `boton` y `boton-hover` (no `bg-white` ni `bg-campo-600`).
- Siguen igual: `MAX_PREGUNTAS` = 30, el borrado a los 90 días (`purgarAsistente`) y las propuestas.
- Sin commits (CLAUDE.md: hasta que Diego los pida).
- Tests del servidor: correrlos con `--maxWorkers=1 --testTimeout=120000`, desde `C:\dev\sapsa-app\server`.

## Review Focus

1. Si la primera pregunta de una conversación nueva falla, la conversación no se guarda. La pregunta siguiente no puede dar "Esa conversación ya no existe": empieza otra.
2. Al borrar una conversación, sus preguntas y respuestas quedan sin texto (como a los 90 días) y sus propuestas pendientes quedan CANCELADA.
3. Una conversación de una versión vieja de las instrucciones (o con otros permisos) se lee, pero no se sigue. El servidor la rechaza con `CONVERSACION_VIEJA` y la pantalla ofrece una nueva.
4. Si se borra la conversación abierta, el chat queda en una nueva, vacía.
5. La pestañita no tapa al cajón abierto ni queda arriba del teclado.

---

### Task 1: Servidor: conversaciones

**Files:**
- Modify: `server/prisma/schema.prisma` (`AsistenteConversacion.titulo String? @db.VarChar(80)`)
- Create: `server/prisma/migrations/<fecha>_asistente_titulo/migration.sql`:
  - Agrega la columna.
  - Completa el título de las conversaciones que ya existen con `left(primera pregunta, 60)`.
- Modify: `server/src/asistente/asistente.service.js`, `server/src/asistente/asistente.routes.js`
- Test: `server/test/asistente.test.js` (reemplaza los describe "un chat por persona" y "GET /api/asistente/historial")

**Interfaces (Produces):**
- `tituloDe(pregunta: string): string` recorta a 60 letras, en una palabra entera, con "…" al final.
- `listarConversaciones(usuarioId)` → `[{ id, titulo, creadaEn, actualizadaEn, preguntas }]`, ordenadas por `actualizadaEn desc`. `preguntas` cuenta las consultas con texto.
- `verConversacion(usuarioId, id, puedeRegistrar)` → `{ id, titulo, consultas, sePuedeSeguir, motivo }`:
  - `consultas` tiene la misma forma que el historial de antes, de la más vieja a la más nueva.
  - `motivo`: `null`, `'VIEJA'` o `'LARGA'`.
- `renombrarConversacion(usuarioId, id, titulo)` → `{ id, titulo }`.
- `borrarConversacion(usuarioId, id)`. En una transacción:
  - Las consultas de la conversación quedan con `pregunta` y `respuesta` en null.
  - Las propuestas PENDIENTE pasan a CANCELADA.
  - Se borra la conversación.
- Rutas, todas con `authRequired` y `pecuaria:VER`:
  - `GET /conversaciones`
  - `GET /conversaciones/:id`
  - `PATCH /conversaciones/:id` con `{ titulo }` (zod: trim, 1 a 80, "Escribí un nombre").
  - `DELETE /conversaciones/:id` (204).
  - Un id que no es uuid contesta 404.
- `preparar`:
  - Sin `conversacionId`, **siempre** empieza una nueva.
  - Con `conversacionId` que no sirve, lanza `HttpError(400, 'Esta conversación es de una versión anterior. Seguí en una nueva.', 'CONVERSACION_VIEJA')`.
- `guardar`: al crear la conversación, `titulo: tituloDe(pregunta)`.
- Se borran `conversacionActual`, `HORAS_DE_CONTEXTO`, `historial`, `POR_PAGINA` y la ruta `GET /historial`.

- [ ] **Step 1: Tests que fallan** en `asistente.test.js`:
  - `tituloDe` corta en palabra y deja igual lo corto.
  - Sin `conversacionId`, dos preguntas seguidas son dos conversaciones.
  - Con el id, sigue la misma (Claude recibe los mensajes anteriores).
  - `GET /conversaciones` trae solo las propias, la más nueva primero, con título y cantidad de preguntas.
  - `GET /conversaciones/:id` de otra persona → 404. La propia trae sus consultas y sus propuestas.
  - Una conversación con `mensajes.version` distinta: `sePuedeSeguir: false`, `motivo: 'VIEJA'`, y preguntar en ella da 400 con `CONVERSACION_VIEJA`.
  - Con 30 preguntas: `motivo: 'LARGA'`.
  - PATCH renombra (vacío → 400; de otra persona → 404).
  - DELETE:
    - Borra la conversación.
    - Deja sus consultas sin texto pero con los tokens.
    - Cancela las propuestas pendientes.
    - De otra persona → 404.
  - "Las rutas declaran su permiso" suma las nuevas.
- [ ] **Step 2:** Correr `npx vitest run test/asistente.test.js --maxWorkers=1 --testTimeout=120000`. Tienen que fallar.
- [ ] **Step 3:** La migración (`npm run db:migrate -- --name asistente_titulo`), el servicio y las rutas.
- [ ] **Step 4:** Correr `asistente.test.js` y `asistente-acciones.test.js`. Todo en verde.

### Task 2: Front: el cajón con la lista de conversaciones

**Files:**
- Modify: `client/src/api/asistente.js`:
  - Sale `historialAsistente`.
  - Entran `listarConversaciones()`, `verConversacion(id)`, `renombrarConversacion(id, titulo)` y `borrarConversacion(id)`.
- Create: `client/src/components/ListaConversaciones.jsx` con:
  - `ListaConversaciones({ conversaciones, actualId, onElegir, onNueva, onRenombrar, onBorrar })`.
  - `agruparPorDia(conversaciones, ahora)`, que devuelve `[{ dia, items }]` y usa `etiquetaDia`.
- Modify: `client/src/components/PanelAsistente.jsx`
- Test: `client/src/components/PanelAsistente.test.jsx`, `client/src/components/ListaConversaciones.test.jsx`

**Comportamiento:**
- Estado nuevo: `conversacionId`, `vista` (`'chat' | 'lista'`), `conversaciones` (null = sin cargar) y `seguir` (`{ sePuedeSeguir, motivo }`).
- **Al abrir el cajón la primera vez:**
  - Pide el estado y la lista.
  - Si hay conversaciones, abre la más nueva con `verConversacion`.
  - Si no hay, queda una nueva y vacía, con los ejemplos.
- **Encabezado:** botón ☰ "Conversaciones" a la izquierda. Alterna entre la lista y el chat; en la lista muestra la flecha para volver. El título es el de la conversación abierta, o "Nueva conversación".
- **Lista:**
  - Arriba, "+ Nueva conversación".
  - Las conversaciones van agrupadas por día ("Hoy", "Ayer", fecha) y la abierta se marca.
  - Cada una tiene ✎ (renombrar ahí mismo: Enter guarda, Escape cancela) y 🗑, que pregunta "¿Borrarla? Sí / No" en la misma fila.
- **Enviar:**
  - Manda `conversacionId` si hay uno.
  - El evento `conversacion` guarda el id, pero solo se queda si la respuesta terminó sin error o si la conversación ya existía. Si una nueva falla, el id vuelve a null.
  - Al terminar, `conversaciones = null` para que la lista se vuelva a pedir.
- **Si `seguir.sePuedeSeguir` es false:**
  - En lugar de la caja de escribir: "Esta conversación es de una versión anterior." (VIEJA) o "Esta conversación ya es muy larga." (LARGA), y el botón "Nueva conversación".
  - Si llega el error `CONVERSACION_LARGA` o `CONVERSACION_VIEJA` al preguntar, pasa lo mismo.
- **Borrar la abierta** deja el chat en una nueva y vacía.
- Se va "Ver anteriores" (una conversación tiene como mucho 30 preguntas).

- [ ] **Step 1: Tests que fallan:**
  - `agruparPorDia`.
  - La lista elige, renombra y borra con confirmación.
  - En el cajón:
    - Al abrir, trae la lista y la más nueva.
    - La segunda pregunta manda el `conversacionId` del evento `conversacion`.
    - "Nueva conversación" deja el chat vacío y la pregunta siguiente va sin id.
    - Si la primera pregunta de una nueva falla, la siguiente va sin id.
    - Con `sePuedeSeguir: false`, no hay caja de escribir y está "Nueva conversación".
    - Borrar la abierta deja una nueva.
  - Se ajustan los tests que usaban `historialAsistente`.
- [ ] **Step 2:** `npx vitest run src/components/PanelAsistente.test.jsx src/components/ListaConversaciones.test.jsx` (desde `client/`). Tienen que fallar.
- [ ] **Step 3:** Escribir el código.
- [ ] **Step 4:** Correr esos tests. En verde.

### Task 3: Marco: pestañita en el borde derecho

**Files:**
- Modify: `client/src/components/Marco.jsx`. Sale `<BotonAsistente>` de la barra. Entra `PestanaAsistente`:
  - `fixed right-0 top-1/2 z-20 -translate-y-1/2`, `h-12 w-5 rounded-l-lg bg-boton/90 text-white`, ícono `izquierda` (o el que exista).
  - `aria-label="Abrir el asistente"`, `data-testid="pestana-asistente"`.
  - Se ve en todos los anchos. No se ve con el cajón abierto (`teclado:hidden`).
  - Un efecto suma "deslizar desde el borde derecho": toque que empieza a menos de 24 px del borde derecho, arrastre de más de 60 px a la izquierda y menos de 50 px en vertical. Abre el asistente.
- Modify: `client/src/components/PanelAsistente.jsx` (sale `BotonAsistente`) y `client/src/api/asistente.js` (mock del test).
- Test: `client/src/components/Marco.test.jsx`:
  - El orden de la barra queda `['Estancia', 'boton-tema', 'avatar-usuario', 'Menú']`.
  - La pestañita abre el cajón y desaparece mientras está abierto. Escape lo cierra.
  - Deslizar desde el borde derecho lo abre.
  - Sin `pecuaria:VER` no hay pestañita.

- [ ] **Step 1:** Escribir los tests que fallan.
- [ ] **Step 2:** Correr `npx vitest run src/components/Marco.test.jsx`. Tiene que fallar.
- [ ] **Step 3:** Escribir el código.
- [ ] **Step 4:** Correr la suite entera del front y `npx vite build`. En verde.
- [ ] **Step 5:** Anotar en CLAUDE.md el estado y que esto espera el OK de Diego. Sin commit.
