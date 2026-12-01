# Nombres de lote "Lote 12" y la ficha más prolija — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Los lotes se llaman "Lote 12" (número fijo, global), sus partes "Lote 12-a", sin potrero ni categoría en el nombre; lo ya cargado se renombra; el nombre a mano se cambia desde la ficha del lote; la ficha del potrero queda más compacta.

**Architecture:** `lote.numero` es una columna serial (la reinicia el TRUNCATE … RESTART IDENTITY de los tests). Las partes copian el número de la raíz y llevan letra. Todo nombre automático sale de `lotes.js` (`nombreAuto`, `nombreDeParte`); los que hoy arman nombres con el potrero (mover, entre campos, entradas, parición, procesos) pasan por ahí. La migración renombra lo ya cargado y guarda el nombre viejo.

**Tech Stack:** Node 24, Express 5, Prisma 7 (migraciones en `server/prisma/migrations/`), PostgreSQL 18, React 19, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-01-nombres-de-lote-y-ficha-design.md`

## Global Constraints

- Ningún nombre automático lleva el nombre de un potrero ni de la Manga. Los agregados que no son lugares se mantienen: "vacías", "engorde", "IATF dd/mm", "paridas <mes>", "preñadas <mes>", el mes de una parición ("sep-2027").
- El número es global y no cambia nunca (mover, cambiar de categoría, entre campos).
- El nombre sigue siendo único por estancia (`nombreOcupado`, sin distinguir mayúsculas).
- Textos en español rioplatense; tokens de color de la app.
- Tests del servidor desde `C:\dev\sapsa-app\server` con `--maxWorkers=1 --testTimeout=180000 --hookTimeout=180000`.

## Review Focus

1. **Un apodo igual a "Lote 7"** puesto a mano en otro lote: no puede chocar con el automático (el automático saltea un nombre ocupado). → test en Task 1.
2. **Una familia con más de 26 partes:** después de "z" sigue "aa". → test puro en Task 1.
3. **Volver al nombre automático** (apodo vacío) de una parte: vuelve a "Lote 12-a", no a "Lote 12". → test en Task 3.
4. **La migración corrida dos veces** (Render y Railway arrancan con `migrate deploy`; una migración corre una sola vez, pero la de los datos no debe pisar nombres ya nuevos). → test en Task 1.
5. **La vista previa** de un mover a lote nuevo no gasta números: dice "Lote nuevo" y el número se asigna al registrar. → test en Task 1.

---

### Task 1: El número y los nombres automáticos (servidor)

**Files:**
- Modify: `server/prisma/schema.prisma` (`Lote`: `numero Int @default(autoincrement())`, `nombreAnterior String? @map("nombre_anterior") @db.VarChar(80)`, `@@index([numero])`)
- Create: `server/prisma/migrations/<fecha>_lote_numero/migration.sql`
- Modify: `server/src/pecuaria/lotes.js`, `movimientos.service.js` (planificar NUEVO / mismoLote / parteFamilia, `nombreDelQueLlega` se borra), `entradas-salidas.service.js` (lote nuevo sin nombre), `procesos.service.js` (`nombreCrias` → agregado del mes)
- Test: `server/test/pecuaria-nombres-lote.test.js` (nuevo)

**Interfaces:**
- Produces (`lotes.js`): `letraDeParte(n: number) → 'a'…'z','aa'…`; `nombreAuto(numero, agregado?) → 'Lote 12' | 'Lote 12 · sep-2027'`; `nombreDeParte(db, raiz: { id, numero, campoId }, agregado?) → Promise<string>` ("Lote 12-a", "-b"… la primera letra libre en la estancia; con agregado "Lote 12-a · vacías"); `crearLote(db, { campoId, potrero, categoria, nombre?, raizId?, agregado? })`: sin `nombre`, el automático; con `raizId`, `numero` = el de la raíz.
- Produces: la vista previa de un lote nuevo sin nombre muestra `lote: 'Lote nuevo'`.

- [ ] **Step 1: Write the failing tests** — `it('un lote nuevo se llama "Lote N" y una parte "Lote N-a", sin el potrero')` (planilla → raíz; mover NUEVO sin nombre → "Lote 2"; mismoLote a otro potrero → "Lote 1-a"; otra parte → "Lote 1-b"; por la Manga, la parte que se aparta → letra, sin "· Manga"); `it('los agregados que no son lugares se mantienen')` (parteFamilia `sufijo: 'vacías'` → "Lote 1-a · vacías"); `it('entre campos el lote no cambia de nombre')`; `it('una entrada con lote nuevo sin nombre')` → "Lote N"; `it('un apodo "Lote 3" ocupado hace saltear')`; `it('la vista previa dice "Lote nuevo" y no gasta números')`; puro `letraDeParte(1)='a', (26)='z', (27)='aa', (28)='ab'`; `it('la migración renombra lo ya cargado y guarda el nombre viejo, y no vuelve a renombrar')` (lotes con nombres viejos y `numero` puesto por la migración; correr la parte de datos dos veces).
- [ ] **Step 2: Run and see them fail.**
- [ ] **Step 3: Migración y código** — Migración: columna serial, `nombre_anterior`; datos: raíces numeradas por `id`, partes con el número de su raíz y la letra por `id` dentro de la familia; `nombre_anterior = nombre` y `nombre = 'Lote N'` / `'Lote N-x'`; solo donde `nombre_anterior IS NULL`; `setval` de la secuencia al máximo. Código según las Interfaces.
- [ ] **Step 4: Run and see them pass.**
- [ ] **Step 5: Commit** — `"Lotes: el nombre es Lote N (número fijo y global), las partes Lote N-a; se renombra lo ya cargado"`

### Task 2: Los tests de antes con los nombres nuevos (servidor)

**Files:** los 16 archivos de `server/test/` que esperan nombres viejos (procesos-cria, -paricion, -diagnostico, -reglas-cargas, -embriones, -servicio, -ejemplo, -ajustes, -tablero, -reglas, operaciones-manga, -procesos, -mas, -entre-campos, seed y los que aparezcan).

- [ ] **Step 1:** correr esos archivos y anotar qué falla por nombre (no por otra cosa).
- [ ] **Step 2:** cambiar cada nombre esperado por el nuevo (con los números previsibles del test) o buscar el lote por `raizId`/rol. Ningún cambio de lógica en este task: si algo falla por otra razón, es un hallazgo del Task 1.
- [ ] **Step 3:** correr esos 16 archivos → verde.
- [ ] **Step 4: Commit** — `"Tests: los nombres de lote nuevos"`

### Task 3: Cambiar el nombre: apodo y volver al automático (servidor)

**Files:** Modify `server/src/pecuaria/stock.service.js` o donde esté el renombrar del lote (`PATCH /lotes/:id`), `server/src/pecuaria/pecuaria.schema.js`. Test: `server/test/pecuaria-nombres-lote.test.js`.

**Interfaces:**
- Produces: `PATCH /api/pecuaria/lotes/:id { nombre }`: vacío o solo espacios → el automático (`nombreAuto` o `nombreDeParte` con su letra actual); `GET /lotes/:id` y las líneas de stock traen `numero`.

- [ ] **Step 1: Write the failing tests** — `it('el apodo reemplaza al nombre y vacío vuelve al automático')` (raíz → "Vacas del bajo" → "" → "Lote 1"); `it('una parte vuelve a su letra')` ("Lote 1-a" → "Del bajo" → "" → "Lote 1-a").
- [ ] **Step 2: Run and see them fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run and see them pass.**
- [ ] **Step 5: Commit** — `"Lotes: apodo y volver al nombre automático"`

### Task 4: El nombre en las pantallas (front)

**Files:** Modify `client/src/pages/LotePage.jsx` (menú ⋯ → "Cambiar el nombre"; título "apodo · Lote N" o "Lote N", con la categoría), `client/src/pages/PotreroPage.jsx` (sin ✎ ni `LoteFila` editable), `client/src/components/pecuaria.jsx` (`nombreLote(l)` → "Lote 12 · Terneros chicos" donde el nombre va solo), las listas para elegir lote (`HojaRegistrar.jsx`, `EventoPage.jsx`, `MoverPage.jsx`) si muestran el nombre sin la categoría. Test: `LotePage.test.jsx`, `PotreroPage.test.jsx`, `pecuaria` helpers.

- [ ] **Step 1: Write the failing tests** — `it('la ficha del potrero no tiene ✎ en los lotes')`; `it('la ficha del lote: ⋯ → Cambiar el nombre (vacío = automático)')`; `nombreLote` puro; una lista de elección muestra "Lote 2 · Terneros".
- [ ] **Step 2: Run and see them fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run and see them pass.**
- [ ] **Step 5: Commit** — `"Lotes: cambiar el nombre desde la ficha del lote y la categoría al lado del nombre"`

### Task 5: La ficha del potrero más compacta (front)

**Files:** Modify `client/src/pages/PotreroPage.jsx` (`NumerosHoy`, renglón de pasto), `client/src/components/HistorialPotrero.jsx` (`FilaEvento`). Test: `PotreroPage.test.jsx`.

- [ ] **Step 1: Write the failing tests** — `it('los números de hoy en un renglón; sin precio, sin "valor"')` (`numeros-hoy` con clase `grid-cols-4`; con `valorUsd: 0` no está `valor-potrero`); `it('ya no dice "con ganado hace"')`; `it('el nombre del evento no se corta')` (el título del evento sin `truncate`; la marca de la Manga en el renglón de abajo).
- [ ] **Step 2: Run and see them fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run and see them pass; front completo y `vite build`.**
- [ ] **Step 5: Commit** — `"Ficha del potrero: números en un renglón, sin repetir los días con ganado y el evento entero"`

### Task 6: Revisión y cierre

- [ ] Regresión del servidor completa (la PC sola, en segundo plano) y front completo.
- [ ] Revisor aparte de todo el cambio; arreglos con test.
- [ ] Recorrida en Chrome sin ventana (base de TEST) a 375 y 1280 px: ficha del potrero, ficha del lote con "Cambiar el nombre", el "+" con nombres nuevos.
- [ ] `CLAUDE.md`; commit.
