# Operaciones y la Manga, fase 2: operaciones en el servidor

> **Para quien lo ejecute:** usar superpowers:executing-plans (lo eligió Diego para la fase 1) o superpowers:subagent-driven-development, tarea por tarea. Los pasos llevan casillas (`- [ ]`).

**Objetivo:** que todo lo que se registra sea una operación, derecho (un paso, cerrada) o por la Manga (abierta hasta que la Manga queda sin animales de ella), con entre campos por las dos Mangas, salidas rápidas, revertir la operación entera o anular el último paso, y lo ya cargado envuelto en operaciones cerradas sin que cambie el stock.

**Arquitectura:**
- La operación es `EventoMovimiento` (fase 1). Toda alta pasa por un envoltorio, `enOperacion`, que:
  - decide la operación: la abierta que se pidió, la del lote que está en la Manga, una nueva por la Manga o una `SIMPLE`;
  - numera el paso;
  - corre el registro de siempre (`aplicar`, `aplicarEntradaSalida` o el de eventos);
  - actualiza el estado.
- **La Manga es un potrero.** Lo único nuevo en el stock es:
  - qué lote es de qué operación (`lote.operacionId`);
  - deshacer o anular **por lote** en la Manga, sin pisar lo de otras operaciones.
- **Esta fase es solo del servidor.** Las pantallas de hoy tienen que seguir andando igual: Historial, Mover, Mover entre campos, Registrar, Eventos, Procesos y el asistente.

**Tecnología:** Node 24, Express 5, Prisma 7.10.1 + PostgreSQL 18, zod 4, Vitest + supertest contra un PostgreSQL real.

**Diseño:** `docs/superpowers/specs/2026-11-30-operaciones-design.md` (§3, §5.2, §5.3, §6.1 a §6.6, §6.8 a §6.11). La fase 1 ya está hecha: `server/src/pecuaria/manga.js`, `manga.service.js` y el modelo.

## Reglas de todo el plan

- **Commit al terminar la fase** (pedido de Diego, 30/11), **sin push**: un push a `main` publica.
- **Datos ficticios** en los tests: "EJ" / "Estancia Ejemplo" de `test/pecuaria-helpers.js`, una segunda estancia "OT" / "Estancia Otra".
- **Mensajes** de error en voseo.
- **Tests del servidor:**
  - Desde `C:\dev\sapsa-app\server` (C mayúscula, con PowerShell).
  - `npx vitest run <archivos> --maxWorkers=1 --testTimeout=120000 --hookTimeout=120000`, de a pocos archivos y nunca dos tandas a la vez.
- **Prisma:** nunca `migrate reset`, `db push --force-reset` ni `--accept-data-loss`. **Esta fase no necesita migración**: el modelo ya está.
- **En el código, `EventoMovimiento` = operación.** "Paso" es el número en `movimiento.paso` y `evento_registro.paso`.
- **Las rutas de hoy no cambian de forma.** Las respuestas solo suman campos (`operacion`).
- **Lo que tiene que seguir igual:**
  - En `aItems` (`movimientos.service.js`), `evento` solo se llena para las operaciones `MULTIPLE`, `ENTRE_CAMPOS`, `PROCESO` y las `REVERSION` de esas. Para `SIMPLE` y `MANGA` va `null`: así el Historial de hoy no las muestra como grupos.
  - Las cargas de procesos siguen como hoy (`PROCESO`, sin `paso` ni Manga): son de la fase 5.

## Decisiones que toma este plan (dentro del diseño)

1. **`porManga` lo aceptan solo mover y las entradas.** Para un evento, una salida o un cambio de categoría por la Manga, las pantallas (fase 3) primero mueven a la Manga y después hacen lo suyo desde ahí.
2. **`operacionId` lo aceptan mover y las entradas:** sirve para llevar más animales a la Manga dentro de una operación abierta. Los pasos que salen de la Manga toman solos la operación del lote.
3. **Mover por la Manga elige solo el modo:** con todas las cabezas, `ENTERO`; con una parte, `NUEVO` con `mismoLote`. `destinoPotreroId` no se manda.
4. **Una reversión crea siempre una operación `REVERSION`,** también la de un movimiento suelto. Anular el último paso crea una `REVERSION` con `revierteAId = null` y la nota "Anulación del paso N de la operación #ID".
5. **El paso siguiente** es el máximo de los pasos vigentes más uno. No cuentan los movimientos revertidos ni los registros anulados.
6. **El aviso** ("En la Manga hay…") sale solo cuando la operación nueva usa la Manga: por la Manga o entre campos.
7. **Lo ya cargado** se envuelve con una función que se puede repetir (`envolverLoYaCargado`), que corre en `runSeed`, como `asegurarMangas`. Los anclas de procesos (`procesoId` no nulo) no se envuelven.
8. **Volver a su potrero:**
   - el potrero de origen del movimiento más nuevo que trajo ese lote a la Manga dentro de esa operación;
   - si ahí hay un lote activo de la misma familia (raíz), se suma a ese; si no, va el lote entero o una parte "sigue siendo el mismo lote".
9. **Desde un feedlot no hay Manga de origen;** a un feedlot no hay Manga de destino (diseño §6.4).

## Lo que más puede fallar (Review Focus)

1. **Dos operaciones a la vez en la Manga** (la #A con Terneros y la #B con Terneros). Sacar o revertir una no puede tocar los lotes de la otra, y nunca se suman entre sí. Test en las Tareas 5 y 8.
2. **Revertir la #A después de que la #B usó la Manga.** Tiene que poder (solo se miran los lotes de la #A), y el stock de la #B queda igual. Test en la Tarea 8.
3. **La regresión:** las pantallas y tests de hoy (mover, múltiple, entre campos, entradas, eventos, revertir y anular desde Historial, procesos, asistente) siguen andando con la misma forma de respuesta. Tandas en la Tarea 11.
4. **Lo ya cargado con datos reales.** Ninguna versión de stock nueva, mismas cabezas por potrero y por lote, y la segunda corrida no hace nada. Test en la Tarea 3, y en la base local en la Tarea 11.
5. **Una operación que queda abierta para siempre:** un lote de la Manga que se cierra por un recuento en 0, una muerte de todas o un `SUMAR`. La operación se tiene que cerrar sola. Test en las Tareas 5 y 6.

---

## Archivos

| Archivo | Qué |
|---|---|
| `server/src/pecuaria/operaciones.js` (nuevo, puro) | Títulos, textos del aviso y de los pasos |
| `server/src/pecuaria/operaciones.service.js` (nuevo) | Abrir, bloquear, paso siguiente, estado, `enOperacion`, sacar de la Manga, salidas rápidas, revertir, anular el último paso, lista y ficha |
| `server/src/pecuaria/operaciones.migracion.js` (nuevo) | `envolverLoYaCargado` |
| `server/src/pecuaria/manga.js` | Borrar `MANGA_TODAVIA_NO`; sumar `restaurarEnManga` |
| `server/src/pecuaria/movimientos.service.js` | `aplicar` con paso y reglas de la Manga; mover y múltiple dentro de una operación; entre campos por las Mangas; `deshacer` por lote en la Manga; `aItems` con `operacion` |
| `server/src/pecuaria/entradas-salidas.service.js` | Dentro de una operación; Manga |
| `server/src/pecuaria/eventos.service.js` | Dentro de una operación; anular por lote en la Manga; `aItems` con `operacion` |
| `server/src/pecuaria/pasto.js`, `pasto.service.js` | El descanso no cuenta la ida y vuelta a la Manga |
| `server/src/pecuaria/pecuaria.schema.js`, `pecuaria.controller.js`, `pecuaria.routes.js`, `alcance.js` | Campos nuevos en los cuerpos; rutas de operaciones; `alcance('operacion')` |
| `server/src/audit/audit.js` | `OPERACION_ABIERTA`, `OPERACION_CERRADA`, `OPERACION_REVERTIDA`, `OPERACION_PASO_ANULADO` |
| `server/src/seed/seed.js` | `envolverLoYaCargado` después de `asegurarMangas` |
| `server/test/operaciones-helpers.js` (nuevo) | Escenario: EJ con 8.1 (120 Terneros), 12 vacío, P 55 vacío y su Manga; OT con su Manga y P4 |
| `server/test/pecuaria-operaciones*.test.js` (nuevos) | Uno por tarea, como dice cada una |

---

### Tarea 1: el núcleo de las operaciones

**Archivos:**
- Crear: `operaciones.js`, `operaciones.service.js`, `test/operaciones-helpers.js`
- Test: `test/pecuaria-operaciones-nucleo.test.js`

**Interfaces que produce:**

`operaciones.js` (puro):
- `tituloDe({ tipo, pasos })`: `pasos` son `[{ clase, nombre }]` en orden, con `clase` `'A_MANGA' | 'DE_MANGA' | 'VIAJE' | 'EVENTO' | 'ENTRADA' | 'SALIDA' | 'MOVIMIENTO' | 'PROCESO'`. Devuelve el `nombre` del primero que no sea `A_MANGA` ni `DE_MANGA`; si no hay, `'En la Manga'`.
  - El `nombre`: de un evento, el del tipo ("Vacuna aftosa"); de una entrada, "Llegada (compra)" (`Llegada (${tipo.nombre.toLowerCase()})`); de una salida, el del tipo; de un viaje, "Entre campos · EG → ER".
- `textoAvisoManga([{ operacionId, lotes: [{ cabezas, categoria }] }])`: `'En la Manga hay 120 Terneros (Operación #45)'`. Con varias categorías, "120 Terneros y 10 Vacas"; con varias operaciones, una oración por operación, unidas por `'. '`.

`operaciones.service.js`:
- `abrirOperacion(tx, { tipo, campoId, fecha, usuarioId, porManga = false, estado = 'CERRADA', titulo = null, nota = null, campoDestinoId = null })` devuelve la operación (`EventoMovimiento`).
- `bloquearOperacion(tx, id)`:
  - hace `SELECT … FROM evento_movimiento WHERE id = $1 FOR UPDATE` (`$queryRaw`) y devuelve la fila;
  - si no existe, `notFound('Operación no encontrada')`;
  - si no está ABIERTA, `conflict('La operación #<id> ya está cerrada')`.
- `siguientePaso(tx, operacionId)`: el máximo de `paso` de sus movimientos (`modo <> 'REVERSION'`, sin `revertidoPor`) y de sus registros (`anulado = false`), más 1. Si no hay ninguno, 1.
- `lotesEnManga(tx, operacionId)`: los lotes activos con `operacionId` cuyo potrero es `MANGA` y que tienen más de 0 cabezas en la última versión de su potrero.
- `actualizarEstado(tx, operacionId, usuarioId)`:
  - si es `porManga` y `lotesEnManga` no está vacío, `ABIERTA` (con `cerradaEn` y `cerradaPorId` en null);
  - si no, `CERRADA` (`cerradaEn = now`, `cerradaPorId = usuarioId`).
  - Devuelve `{ antes, despues }` (los estados), para la auditoría.
- `enOperacion(tx, { campoId, fecha, usuarioId, operacionId, porManga, tipoNuevo = 'SIMPLE', loteEnManga = null, campoDestinoId }, fn)`. Elige la operación en este orden:
  1. `operacionId` → `bloquearOperacion`;
  2. `loteEnManga?.operacionId` → `bloquearOperacion` de esa;
  3. `porManga` → `abrirOperacion` `{ tipo: 'MANGA', porManga: true, estado: 'ABIERTA' }`;
  4. si no, `abrirOperacion` `{ tipo: tipoNuevo }` (cerrada).

  Después:
  - `paso = siguientePaso`;
  - `const r = await fn({ operacion, paso })`;
  - actualiza el título con `tituloDe` (la clase y el nombre los devuelve `fn` en `r.paso = { clase, nombre }`);
  - `actualizarEstado`.

  Devuelve `{ ...r, operacion: { id, tipo, titulo, estado, porManga, abrio, cerro } }`. `abrio` es si se creó por la Manga en esta llamada; `cerro` es si pasó de `ABIERTA` a `CERRADA`.

`test/operaciones-helpers.js`:
- `prepararOperaciones()`. Sobre `prepararCampo()` crea:
  - EJ: 8.1 (50 ha, Campo natural, 120 Terneros en "Terneros 8.1", 180 kg), 12 (30 ha), P 55 (40 ha), y `asegurarMangas`;
  - OT: "Estancia Otra", con P4 (60 ha) y su Manga.
- Devuelve `{ agent, campo, otro, cat, P81, P12, P55, P4, A, mangaEJ, mangaOT }`.
- `stock(potreroId)`: las líneas de la última versión, `[[lote, categoria, cabezas]]` ordenadas.

**Pasos:**

- [ ] **Paso 1: tests que fallan.**
  - `tituloDe`:
    - `[{clase:'A_MANGA'},{clase:'EVENTO',nombre:'Vacuna aftosa'},{clase:'DE_MANGA'}]` → `'Vacuna aftosa'`;
    - `[{clase:'A_MANGA'}]` → `'En la Manga'`.
  - `textoAvisoManga`: el ejemplo de 120 Terneros #45; y "120 Terneros y 10 Vacas (Operación #45). En la Manga hay 5 Toros (Operación #46)".
  - `abrirOperacion` + `siguientePaso`: sin pasos da 1. Con un movimiento con `paso: 2` y uno revertido con `paso: 3`, da 3.
  - `actualizarEstado`:
    - una operación `porManga` con un lote suyo con cabezas en la Manga queda `ABIERTA`;
    - sin cabezas (una versión de la Manga sin el lote) pasa a `CERRADA`, con `cerradaPorId`.
  - `bloquearOperacion` de una cerrada da 409 con el texto de arriba.
  - `enOperacion`:
    - sin nada abre una `SIMPLE` cerrada;
    - con `porManga`, una `MANGA` `ABIERTA` con `abrio: true`;
    - con `operacionId`, usa esa y numera el paso siguiente.
- [ ] **Paso 2: correr y ver que fallan** (no existen los módulos).
- [ ] **Paso 3: escribir los dos módulos y el helper** con las interfaces de arriba.
- [ ] **Paso 4: correr y ver que pasan.**

---

### Tarea 2: derecho, todo es una operación de un paso

**Archivos:**
- Modificar: `movimientos.service.js` (`aplicar`, `registrar`, `registrarMultiple`, `revertir`, `aItems`, `estadoEventos`), `entradas-salidas.service.js` (`registrar`), `eventos.service.js` (`registrar`, `aItems`, `anularDonde`), `pecuaria.controller.js` (las respuestas suman `operacion`)
- Test: `test/pecuaria-operaciones-derecho.test.js`; ajustar los tests de hoy que comparen formas exactas

**Interfaces:**
- **Usa:** `enOperacion`, `abrirOperacion` (Tarea 1).
- **Produce:**
  - `aplicar(tx, body, usuarioId, { entreCampos, eventoId, procesoId, registroId, paso = null })`: guarda `paso` en el movimiento. Las reglas de la Manga van en la Tarea 4.
  - `aplicarEntradaSalida(tx, body, usuarioId, { eventoId, procesoId, registroId, paso = null })`: igual.
  - `registrarEventoEn(tx, body, usuarioId, { operacionDe })`: el cuerpo de `registrar` de eventos dentro de una transacción.
    - `operacionDe(registro)` devuelve `{ id, paso }`, o null para dejarlo sin operación (los anclas de procesos).
    - Devuelve `{ plan, grupoId }`.
  - En las respuestas de `registrar` (mover), `registrarMultiple`, entradas-salidas y eventos se suma `operacion: { id, tipo, titulo, estado }`.
  - `aItems` (movimientos y eventos) suma en cada fila `operacion: { id, tipo, titulo, estado, porManga } | null`. `evento` queda null para `SIMPLE` y `MANGA` (regla global).
- **Múltiple:** sigue siendo `MULTIPLE`, con paso 1, 2… en el orden de los pasos y `titulo: 'Movimiento múltiple'`.
- **Revertir un movimiento suelto** (`POST /movimientos/:id/revertir`):
  - Se puede si su operación es `SIMPLE`. Crea una `REVERSION` con `revierteAId` = esa operación, y la reversión es su paso 1.
  - Para cualquier otro tipo: `badRequest('Este movimiento es parte de la operación #<id>: revertí la operación entera')`.
  - Los mensajes de hoy para procesos quedan igual.
  - `puedeRevertir` en `aItems`: operación `SIMPLE` y la regla de hoy.
- **Anular eventos** (`/eventos-registro/:id/anular` y `/grupo/:grupoId/anular`):
  - Igual que hoy para los de una operación `SIMPLE`.
  - Si alguno es de otra operación: `badRequest('Es parte de la operación #<id>: anulá el último paso desde la operación')`.

**Pasos:**

- [ ] **Paso 1: tests que fallan.**
  - `test('mover derecho deja una operación SIMPLE cerrada con un paso')`. Mover 20 de 8.1 a 12 (`NUEVO` con `mismoLote`):
    - la respuesta trae `operacion: { tipo: 'SIMPLE', estado: 'CERRADA' }`;
    - el movimiento tiene `eventoId` y `paso: 1`;
    - en `GET /campos/:id/movimientos`, la fila trae `evento: null` y `operacion.tipo 'SIMPLE'`.
  - `test('el múltiple numera sus pasos')`: dos pasos, `paso` 1 y 2, título "Movimiento múltiple".
  - `test('una entrada y un evento derecho también son operaciones')`:
    - una compra a P 55: SIMPLE, paso 1, título "Llegada (compra)";
    - una pesada a "Terneros 8.1": los registros con `eventoId`, `paso: 1`, título "Pesada".
  - `test('revertir un movimiento suelto crea una operación REVERSION')`: el stock vuelve como estaba; existe un `eventoMovimiento` `REVERSION` con `revierteAId` = la operación del movimiento.
  - `test('los anclas de procesos no quedan en una operación')`: crear un proceso por la API como en `pecuaria-procesos.test.js`. Sus `eventoRegistro` tienen `eventoId: null`.
- [ ] **Paso 2: correrlos y ver que fallan.**
- [ ] **Paso 3: escribir el código.**
  - Cada `registrar` envuelve su `aplicar` con `enOperacion(tx, {...}, ({ operacion, paso }) => aplicar(tx, body, usuarioId, { eventoId: operacion.id, paso }))`.
  - `fn` devuelve `paso: { clase, nombre }` para el título.
  - Eventos: con `operacionDe`, todos los registros de la carga van a una sola `SIMPLE` (en esta tarea; la Tarea 5 suma los de la Manga).
- [ ] **Paso 4: correr los tests nuevos y ver que pasan.**
- [ ] **Paso 5: regresión,** de a una tanda, y ajustar **solo** lo que compare formas exactas (por ejemplo `eventoId: null` o `evento: null` en un `toEqual`). Si un test cambia de comportamiento, es un error del código, no del test:
  - `pecuaria-movimientos.test.js pecuaria-familia.test.js`
  - `pecuaria-eventos.test.js pecuaria-eventos-registro.test.js`
  - `pecuaria-entradas-salidas.test.js pecuaria-movimientos-pagina.test.js`
  - `pecuaria-todas.test.js pecuaria-ficha-potrero.test.js`

---

### Tarea 3: lo ya cargado pasa a operaciones cerradas

**Archivos:**
- Crear: `operaciones.migracion.js`
- Modificar: `seed.js`
- Test: `test/pecuaria-operaciones-migracion.test.js`

**Interfaces:**
- **Produce:** `envolverLoYaCargado(db, log = console.log)` devuelve `Promise<{ movimientos, reversiones, eventos, pasos }>`, cuántos envolvió de cada cosa.
- **Reglas** (diseño §5.3), en tandas de 200 por transacción y en este orden:
  1. **Cada `movimiento` sin `eventoId` y con `modo <> 'REVERSION'`** pasa a una operación `SIMPLE` `CERRADA`:
     - `campoId`, `fecha`, `usuarioId` y `creadoEn` del movimiento, y `cerradaEn = creadoEn`;
     - título: el nombre de su tipo; si es entrada, "Llegada (…)";
     - el movimiento queda con `eventoId` y `paso = 1`.
  2. **Cada reversión sin `eventoId`** (`modo = 'REVERSION'`) pasa a una operación `REVERSION` con `revierteAId` = la operación del movimiento que revierte. Si esa operación ya tiene su reversión, va sin `revierteAId`. Queda con `paso = 1`.
  3. **Cada `grupoId` de `evento_registro`** con `eventoId` null y `procesoId` null pasa a una `SIMPLE` `CERRADA` (fecha, campo y usuario del primer registro; título: el nombre del tipo). Todos sus registros quedan con `paso = 1`.
  4. **En los `EventoMovimiento` que ya existían** (`MULTIPLE`, `ENTRE_CAMPOS`, `REVERSION`), los movimientos sin `paso` se numeran por `id` (1, 2…). Las que no tienen título reciben "Movimiento múltiple" o "Entre campos · <sigla origen> → <sigla destino>" (el destino sale del `campoOtroId` del primer movimiento).
- **No crea ni toca** versiones de stock, lotes ni registros que no sean `eventoId` o `paso`.

**Pasos:**

- [ ] **Paso 1: test que falla.** `test('envuelve lo ya cargado sin cambiar el stock y se puede repetir')`:
  - **Arma "lo viejo" con la API:** un mover, un mover revertido, un múltiple de 2 pasos, una compra y una pesada a dos lotes. Después lo deja como antes de la fase 2, en SQL:
    - `UPDATE movimiento SET evento_id = NULL, paso = NULL` en los de operaciones `SIMPLE` o `REVERSION` de un movimiento suelto;
    - lo mismo en `evento_registro`;
    - `DELETE` de esas operaciones;
    - `paso = NULL` en los del múltiple.
  - **Saca una foto** de cada potrero (su última versión: lote, categoría, cabezas, peso) y de cada lote (`activo`, `potreroId`, `categoriaId`, `campoId`), y cuenta las versiones.
  - Corre `envolverLoYaCargado(prisma, quiet)` y espera `{ movimientos: 2, reversiones: 1, eventos: 1 }`. Después:
    - la foto queda **igual** y la cantidad de versiones también;
    - ningún movimiento ni registro sin proceso queda sin `eventoId`;
    - los del múltiple tienen `paso` 1 y 2;
    - la reversión tiene `revierteAId` a la operación del movimiento.
  - Una segunda corrida da todo en 0.
- [ ] **Paso 2: correrlo y ver que falla.**
- [ ] **Paso 3: escribir `envolverLoYaCargado`** y llamarla en `runSeed` después de `asegurarMangas`. No cambia el resumen que devuelve `runSeed`: `seed.test.js` lo compara con `toEqual`.
- [ ] **Paso 4: correr el test, más `seed.test.js`, y ver que pasan.**

---

### Tarea 4: por la Manga, entrar

**Archivos:**
- Modificar:
  - `movimientos.service.js` (`planificar`, `aplicar`, `vistaPrevia`, `registrar`)
  - `entradas-salidas.service.js` (`planEntrada`, `aplicarEntradaSalida`, `vistaPrevia`, `registrar`)
  - `manga.js` (borrar `MANGA_TODAVIA_NO`)
  - `pecuaria.schema.js` (`movimientoSchema` y `entradaSalidaSchema` suman `porManga: z.boolean().optional()` y `operacionId: idPositivo(...).optional()`; en `movimientoSchema`, `destinoPotreroId` pasa a ser opcional, con un `refine`: obligatorio si no hay `porManga`)
  - `pecuaria.controller.js` (auditoría `OPERACION_ABIERTA`)
  - `audit.js`
- Test: `test/pecuaria-operaciones-manga.test.js`, `describe('entrar')`. En `pecuaria-manga.test.js`, cambiar el test "mover o entrar a la Manga da error" por el nuevo mensaje de abajo.

**Interfaces:**
- **Usa:** `enOperacion`, `mangaDe`, `esManga`, `textoAvisoManga`.
- **Reglas en `planificar` y `aplicar`** (también llegan a múltiple, entre campos y procesos):
  - **Destino Manga** solo con una operación (`eventoId`) que sea `porManga`. Si no: `badRequest('A la Manga se llega con una operación: elegí "Por la Manga"')`. Así los procesos y el múltiple siguen sin poder usarla.
  - **`SUMAR` a un lote de la Manga** solo si ese lote es de la misma operación. Si no: `badRequest('Ese lote de la Manga es de otra operación (#<id>)')`.
  - **Después de aplicar:**
    - si el destino es una Manga, el lote que quedó allá (el entero, el nuevo o el que recibió) queda con `operacionId = eventoId`;
    - si el origen es una Manga y el destino no, el lote que se fue entero queda con `operacionId = null`. Un lote nuevo nace con null. Un lote que quedó en 0 se cierra y queda con null.
- **Mover con `porManga: true`:**
  - el destino es `mangaDe(tx, lote.campoId)`;
  - el modo lo elige el servidor (decisión 3): con todas las cabezas, `ENTERO`; si no, `NUEVO` con `mismoLote`;
  - sin `operacionId` abre una operación `MANGA`; con `operacionId`, suma el paso a esa (tiene que ser de la misma estancia; si no, `badRequest('La operación #<id> es de otra estancia')`).
- **Entrada con `porManga: true`:** el potrero es la Manga de la estancia que se manda en el cuerpo (`campoId` nuevo en `entradaSalidaSchema`, obligatorio si `porManga` y no hay `potreroId`). El lote nuevo queda de la operación. La clase del paso es `ENTRADA`.
- **Aviso** en `vistaPrevia` de mover y de entradas, con `porManga`: `avisos` suma `textoAvisoManga` de **las otras** operaciones que tienen lotes en esa Manga. Esto viene de `stockManga` de la fase 1, sacando la operación actual.
- **Auditoría:** si `operacion.abrio`, el controlador registra `OPERACION_ABIERTA` `{ operacionId, titulo, campo }`. `MOVIMIENTO_REGISTRADO` y los demás suman `operacionId` y `paso` al detalle.

**Pasos:**

- [ ] **Paso 1: tests que fallan** (`describe('entrar')`, con `prepararOperaciones`).
  - `test('mover por la Manga lleva el lote entero y abre la operación')`:
    - `POST /movimientos` `{ loteOrigenId: A.id, cabezas: 120, porManga: true }`;
    - `stock(P81)` queda vacío y `stock(mangaEJ)` = `[['Terneros 8.1','Terneros',120]]`;
    - `A.operacionId` = la operación, que está `ABIERTA`, `porManga`, `MANGA`, con paso 1;
    - la auditoría tiene `OPERACION_ABIERTA`.
  - `test('una parte va como el mismo lote')`: 40 de 120 dejan en la Manga un lote "Terneros 8.1 · Manga" de la familia de A, de la operación; en 8.1 quedan 80.
  - `test('sumar más animales a la operación abierta')`: otro lote de 12 con `operacionId`. Misma operación, paso 2, dos lotes en la Manga.
  - `test('una compra por la Manga')`: `POST /entradas-salidas` `{ tipoId: COMPRA, campoId, porManga: true, lineas: [{ cabezas: 80, nuevoLote: { categoriaId: cat.Terneros } }] }` abre una operación titulada "Llegada (compra)" con 80 en la Manga.
  - `test('sin operación, la Manga no es destino')`:
    - mover con `destinoPotreroId: mangaEJ.id` sin `porManga` da 400 con el mensaje de arriba;
    - un múltiple con un paso a la Manga da 400 "Paso 1: …".
  - `test('no se suma a un lote de la Manga de otra operación')`.
  - `test('la vista previa avisa si la Manga tiene animales de otra operación')`: con la #A abierta (120 Terneros), la vista previa de otro mover por la Manga trae en `avisos` `En la Manga hay 120 Terneros (Operación #A)`.
- [ ] **Paso 2: correr y ver que fallan.**
- [ ] **Paso 3: escribir el código.**
- [ ] **Paso 4: correr los tests nuevos y `pecuaria-manga.test.js`, y ver que pasan.**

---

### Tarea 5: desde la Manga, los pasos siguientes y el cierre solo

**Archivos:**
- Modificar: `movimientos.service.js`, `entradas-salidas.service.js`, `eventos.service.js`, `operaciones.service.js`, `pecuaria.schema.js`, `pecuaria.controller.js`, `pecuaria.routes.js`, `alcance.js`
- Test: `test/pecuaria-operaciones-manga.test.js`, `describe('desde la Manga')`

**Interfaces:**
- **Mover, cambio de categoría y salida desde un lote que está en la Manga:** `enOperacion` recibe `loteEnManga` (el lote de origen si su potrero es `MANGA`) y usa la operación del lote. Si viene un `operacionId` distinto: `badRequest('Ese lote es de la operación #<id>')`.
- **Apartar en la Manga:**
  - en `planificar`, `NUEVO` con `mismoLote` se permite con el mismo potrero **si es una Manga**: la parte queda en la Manga, de la misma operación;
  - `NUEVO` con `nuevoLote` en el mismo potrero ya anda hoy;
  - la clase del paso es `MOVIMIENTO` y el nombre, "Aparte".
- **Sacar de la Manga en un paso:** `sacarDeLaManga(operacionId, { fecha, nota, partes: [{ loteId, cabezas, destinoPotreroId, modo?, loteDestinoId?, nuevoLote?, categoriaId? }] }, usuarioId)`.
  - Cada parte es un `aplicar` desde la Manga con **el mismo paso**. Si no se manda `modo`, se elige: con todas las cabezas del lote, `ENTERO`; si no, `NUEVO` con `mismoLote`.
  - Los errores llevan "Parte N: …".
  - Clase del paso: `DE_MANGA`.
  - Ruta `POST /api/pecuaria/operaciones/:id/sacar` (CREAR, `alcance('operacion')`), con el esquema `sacarSchema` (1 a 30 partes).
- **Eventos a lotes de la Manga:** en `registrarEventoEn`, `operacionDe(registro)`:
  - si el lote está en la Manga, la operación del lote con su paso siguiente. Varios registros de la misma operación comparten paso; la operación se bloquea una vez;
  - los demás, a una `SIMPLE`;
  - después, `actualizarEstado` de cada operación tocada. Un recuento en 0 en la Manga cierra el lote y puede cerrar la operación.
- **Cierre:** después de cada paso, `actualizarEstado`. Si `cerro`, el controlador audita `OPERACION_CERRADA` `{ operacionId, sola: true }`.
- **`alcance.js`:**
  - `alcance('operacion')`: la estancia de la operación o la de destino;
  - el buscador `operacion: async (id) => …` devuelve `campoId` y, si el usuario no ve esa pero sí `campoDestinoId`, la de destino. Hacerlo como `alcanceEvento`, con una función propia `alcanceOperacion(req, res, next)`.

**Pasos:**

- [ ] **Paso 1: tests que fallan.**
  - `test('el ejemplo #45: 8.1 → Manga, vacuna, 115 a 12 y 5 a 8.1 cierra la operación')`:
    1. mover por la Manga los 120;
    2. vacuna aftosa a "Terneros 8.1" en la Manga: el registro con la operación y paso 2;
    3. `POST /operaciones/:id/sacar` con `partes: [{ loteId: A, cabezas: 115, destinoPotreroId: P12 }, { loteId: A, cabezas: 5, destinoPotreroId: P81 }]`. En ese orden, la primera parte es `NUEVO` con `mismoLote` (115 de 120) y la segunda, `ENTERO` (los 5 que quedan; A vuelve a 8.1).

    Al final: stock 12 = 115, 8.1 = 5, la Manga vacía, la operación `CERRADA`, título "Vacuna aftosa", pasos 1, 2 y 3 (los dos movimientos del 3 comparten paso), y la auditoría `OPERACION_CERRADA`.
  - `test('dos operaciones en la Manga no se mezclan')`:
    - #A con los 120 de 8.1; #B con una compra de 30 Terneros por la Manga;
    - sacar los 30 de #B a P 55 cierra #B;
    - #A sigue `ABIERTA` con sus 120, y los lotes de la Manga siguen separados.
  - `test('apartar en la Manga deja las dos partes en la operación')`: 79 + 1. Las dos de la operación, la Manga con 2 lotes y 80 cabezas.
  - `test('una venta desde la Manga y un recuento a 0 cierran la operación')`:
    - #A con 10 en la Manga, `SALIDA` VENTA de 10: `CERRADA`;
    - otra operación con 5, recuento `contadas: 0`: el lote se cierra y la operación también.
  - `test('pasar otra operacionId para un lote de la Manga da error')`.
  - `test('sacar sin ver la estancia da 404')`: un usuario con solo OT, sobre una operación de EJ.
- [ ] **Paso 2: correr y ver que fallan.**
- [ ] **Paso 3: escribir el código.**
- [ ] **Paso 4: correr y ver que pasan.**

---

### Tarea 6: las salidas rápidas

**Archivos:**
- Modificar: `operaciones.service.js`, `eventos.service.js` (si hace falta exportar el tipo RECUENTO), `pecuaria.schema.js`, controlador y rutas
- Test: `test/pecuaria-operaciones-manga.test.js`, `describe('salidas rápidas')`

**Interfaces:**
- `salidaRapida(operacionId, { loteId, como, cabezas, causaId, motivo, fecha }, usuarioId)`, con `como` `'VOLVER' | 'NO_ESTA' | 'MURIO'`. El lote tiene que estar en la Manga y ser de esa operación; si no: `badRequest('Ese lote no está en la Manga de esta operación')`.
  - **`VOLVER`** (decisión 8): el potrero de origen.
    - Si no hay, o es de otra estancia, o es una Manga: `badRequest('Este lote no tiene a dónde volver: sacalo a un potrero, o usá "No está" o "Murió"')`.
    - Clase `DE_MANGA`.
  - **`NO_ESTA`:** un evento RECUENTO al lote con `contadas = cabezas del lote − cabezas` y `motivo` (obligatorio: `badRequest('Escribí por qué no están')`). Clase `EVENTO`.
  - **`MURIO`:** una `SALIDA` MUERTE de `cabezas`, con `causaId` (obligatoria, como hoy). Clase `SALIDA`.
- **Ruta:** `POST /api/pecuaria/operaciones/:id/salidas-rapidas` (CREAR, `alcanceOperacion`), con `salidaRapidaSchema`.
- **`volverA(tx, operacionId, loteId)`** devuelve `{ potreroId, nombre } | null`. Lo usa también la ficha (Tarea 9).

**Pasos:**

- [ ] **Paso 1: tests que fallan.**
  - `test('VOLVER suma al lote que quedó en su potrero')`: #A con 40 de 120 (parte "· Manga"). VOLVER 40 deja 8.1 con 120 en "Terneros 8.1" (un solo lote) y cierra #A.
  - `test('VOLVER lleva el lote entero si el potrero quedó vacío')`.
  - `test('una compra no tiene a dónde volver')`.
  - `test('NO_ESTA pide motivo y baja las cabezas con un recuento')`: de 80 en la Manga, NO_ESTA 1 sin motivo da 400; con motivo `'No apareció'`, el lote queda con 79 y hay un registro RECUENTO `{ contadas: 79 }` de la operación.
  - `test('MURIO pide la causa y es una salida MUERTE')`.
- [ ] **Paso 2: correr y ver que fallan.**
- [ ] **Paso 3: escribir el código.**
- [ ] **Paso 4: correr y ver que pasan.**

---

### Tarea 7: entre campos, por las dos Mangas

**Archivos:**
- Modificar: `movimientos.service.js` (`vistaPreviaEntreCampos`, `registrarEntreCampos`), `pecuaria.schema.js` (`entreCamposSchema`), `alcance.js` (`alcanceEntreCampos`, si mira el destino)
- Test: `test/pecuaria-operaciones-entre-campos.test.js`

**Interfaces:**
- **Cuerpo:** el de hoy (`loteOrigenId`, `cabezas`, `modo` `NUEVO`/`ENTERO`, `nuevoLote`, `categoriaId`, `guia`, `pesoPromedioKg`, `fecha`, `nota`, `pastoOrigen`, `pastoDestino`), más:
  - `destinoPotreroId` **opcional**;
  - `campoDestinoId` opcional, obligatorio si no hay `destinoPotreroId` (`refine`: `'Elegí la estancia de destino'`).
- **Pasos**, todos de la misma operación:
  - **Paso "al corral de origen"** (si el lote no está ya en la Manga de origen y su estancia tiene Manga):
    - potrero → Manga de origen;
    - con todas las cabezas, `ENTERO`; si no, `NUEVO` con `mismoLote`;
    - lleva `pastoOrigen`. Clase `A_MANGA`.
  - **Paso "viaje":** del lote en la Manga de origen (o del corral, si el origen es un feedlot) a la Manga de destino, o al corral si el destino es un feedlot.
    - Con `aplicar(..., { entreCampos: true })` y `body.modo` / `nuevoLote` / `categoriaId` / `guia` / `pesoPromedioKg`.
    - Si se mueve una parte de lo que hay en la Manga: `NUEVO` con `mismoLote`.
    - Clase `VIAJE`, nombre "Entre campos · <sigla> → <sigla>".
    - Fija `campoDestinoId` en la operación.
  - **Paso "al potrero"** (si `destinoPotreroId` es de una estancia): Manga de destino → potrero, `ENTERO`, con `pastoDestino`. Clase `DE_MANGA`.
- **La operación:**
  - nueva, de tipo `ENTRE_CAMPOS`, `porManga: true`, `ABIERTA`;
  - si el lote ya estaba en la Manga de origen con una operación, se usa esa;
  - el título lo pone el viaje;
  - se cierra cuando no le quedan lotes en ninguna Manga.
- **Respuesta:** la de hoy (`evento: { id, tipo }`, `movimiento: { id, cabezas, loteOrigen, potreroOrigen, campoDestino, potreroDestino, loteDestino }`, `origen`, `auditoria`), más:
  - `operacion`;
  - `pasos: [{ paso, desde, hasta, cabezas }]`.

  `movimiento.id` es el del viaje; `potreroDestino` es el potrero final, o "Manga" si quedaron esperando.
- **`vistaPreviaEntreCampos`:**
  - simula toda la cadena en una transacción que se deshace (como `vistaPreviaMultiple`, con `Simulacion`);
  - devuelve la forma de hoy (`origen` antes/después del potrero de origen; `destino` con campo, potrero final, lote, categoría, cabezas, `loteEntero`), más `pasos` y `avisos` (`textoAvisoManga` de las dos Mangas).

**Pasos:**

- [ ] **Paso 1: tests que fallan.**
  - `test('el ejemplo #47: EG 8.1 → Manga EG → Manga OT → P4, todo de una vez')`, con EJ → OT:
    - `POST /movimientos/entre-campos` `{ loteOrigenId: A.id, cabezas: 120, modo: 'ENTERO', destinoPotreroId: P4.id, guia: '12345' }`;
    - 3 pasos, la operación `CERRADA`, título "Entre campos · EJ → OT", `campoDestinoId` OT;
    - stock P4 = 120, las dos Mangas vacías;
    - la operación aparece en `GET /movimientos?…` de las dos estancias.
  - `test('sin potrero de destino quedan esperando en la Manga de destino')`:
    - con `campoDestinoId: OT`: 2 pasos, la operación `ABIERTA`, la Manga de OT con 120;
    - después `POST /operaciones/:id/sacar` a P4 la cierra.
  - `test('se cuentan 79 de 80: el que queda deja la operación abierta en la Manga de origen')`:
    1. mover por la Manga 80;
    2. entre campos de 79 del lote de la Manga, a P4: es la misma operación (la `MANGA` del paso 1), el viaje es `NUEVO` con `mismoLote`;
    3. queda 1 en la Manga EJ, la operación `ABIERTA`.
  - `test('a un feedlot no hay Manga de destino')`: un campo `CONFINAMIENTO` "FE" con un corral. Los pasos son potrero → Manga EJ → corral (2), y la operación queda `CERRADA`.
  - `test('la vista previa muestra los pasos y la forma de siempre')`.
- [ ] **Paso 2: correr y ver que fallan.**
- [ ] **Paso 3: escribir el código.**
- [ ] **Paso 4: correr y ver que pasan.** Después, la regresión: `pecuaria-eventos.test.js` (tiene entre campos de hoy) y `pecuaria-feedlot.test.js` (llegada al corral por entre campos). Ajustar solo formas exactas (cantidad de movimientos del evento: ahora son 2 o 3).

---

### Tarea 8: revertir la operación entera y anular el último paso

**Archivos:**
- Modificar:
  - `manga.js` (`restaurarEnManga`)
  - `movimientos.service.js` (`deshacer`, `revertirEventoEn`)
  - `eventos.service.js` (`anularVarios`)
  - `operaciones.service.js` (`revertirOperacion`, `anularUltimoPaso`)
  - controlador, rutas y `audit.js`
- Test: `test/pecuaria-operaciones-revertir.test.js`

**Interfaces:**
- **`restaurarEnManga(tx, { mangaId, loteIds, versionDelPaso, fecha, origen, usuarioId, nota })`** devuelve la versión nueva. Toma la foto actual de la Manga y, para los `loteIds`:
  - pone la línea que tenían en la versión de la Manga **anterior** a `versionDelPaso`;
  - si ahí no estaban, los saca.

  Los demás lotes quedan como están.
- **`deshacer`:** del lado que es una Manga, usa `restaurarEnManga` en lugar de copiar la versión anterior entera. Al lote que vuelve le pone `operacionId = m.eventoId` si su potrero restaurado es una Manga; si no, null.
- **`anularVarios`:** si el potrero del registro es una Manga, igual (`restaurarEnManga` con los lotes de esos registros).
- **Condiciones para deshacer un conjunto de pasos:**
  - **potreros comunes:** como hoy (`ultimasDelEvento`, con los registros que cambiaron el stock);
  - **la Manga:** ningún movimiento ni registro vigente con esos lotes, con `id` posterior al primer paso que se deshace, que no sea de esos pasos.
  - Si no se cumple: `conflict('Después de este paso hubo otros cambios en <potrero o lote>: no se puede deshacer. Corregilo con un movimiento nuevo.')`.
- **`revertirOperacion(id, usuarioId)`:**
  - todos los pasos vigentes en orden inverso: los movimientos con `deshacer` (dentro de una `REVERSION` con `revierteAId = id`) y los registros con `anularVarios`;
  - después, `actualizarEstado` (queda `CERRADA`);
  - las de `PROCESO`: el error de hoy;
  - una ya revertida: `conflict('Esta operación ya fue revertida')`.
- **`anularUltimoPaso(id, usuarioId)`:**
  - solo el paso más alto vigente, en una `REVERSION` con `revierteAId: null` y la nota de la decisión 4;
  - se puede en una `ABIERTA`, y en una `CERRADA` si ese paso la cerró (su movimiento o registro es posterior a todo lo demás de la operación) y no hubo cambios después;
  - después, `actualizarEstado` (puede volver a `ABIERTA`).
- **`revertirEventoEn` de hoy** (`POST /eventos/:id/revertir`) llama a `revertirOperacion` para los tipos que no son `PROCESO`. La respuesta queda igual.
- **Rutas:** `POST /api/pecuaria/operaciones/:id/revertir` y `/anular-ultimo` (ANULAR, `alcanceOperacion`).
- **Auditoría:** `OPERACION_REVERTIDA` `{ operacionId, pasos }` y `OPERACION_PASO_ANULADO` `{ operacionId, paso, reabierta }`.

**Pasos:**

- [ ] **Paso 1: tests que fallan.**
  - `test('revertir el #45 entero deja todo como antes')`: después del ejemplo de la Tarea 5, revertir:
    - 8.1 vuelve a 120 en "Terneros 8.1", 12 queda vacío, la Manga vacía;
    - el registro de la vacuna queda anulado y la operación `CERRADA`.
  - `test('revertir la #A no toca lo que la #B tiene en la Manga')`:
    - #A mete 120 de 8.1 a la Manga; después #B, una compra de 30 por la Manga;
    - revertir #A: 8.1 120, la Manga solo con los 30 de #B, #B sigue `ABIERTA`.
  - `test('no se revierte si después hubo cambios en un potrero común')`: #A deja 115 en 12 y otro mover derecho saca 10 de 12. Revertir #A da 409.
  - `test('anular el último paso reabre la operación que había cerrado')`: después del ejemplo #45, anular el último paso:
    - los 115 y los 5 vuelven a la Manga y la operación vuelve a `ABIERTA`;
    - anular de nuevo anula la vacuna (el paso 2).
  - `test('anular un recuento en la Manga no pisa a otra operación')`: con #A y #B en la Manga, un NO_ESTA de #A y anular el último paso. #A recupera su cabeza y #B no cambia.
- [ ] **Paso 2: correr y ver que fallan.**
- [ ] **Paso 3: escribir el código.**
- [ ] **Paso 4: correr y ver que pasan.** Después, la regresión: `pecuaria-eventos.test.js` y `pecuaria-movimientos.test.js` (revertir de hoy), `pecuaria-procesos.test.js` (anular cargas de procesos usa `revertirEventoEn`).

---

### Tarea 9: la lista y la ficha de las operaciones

**Archivos:**
- Modificar: `operaciones.service.js`, controlador y rutas
- Test: `test/pecuaria-operaciones-api.test.js`

**Interfaces:**
- **`listarOperaciones(filtroCampos, { campoId, estado, desde, hasta, pagina = 1 })`** devuelve `{ abiertas: Item[], cerradas: Item[], pagina, paginas, total }`.
  - **Abiertas:** todas las `ABIERTA` de esas estancias, de origen o de destino, de la más vieja a la más nueva.
  - **Cerradas:** solo de tipo `MANGA`, `ENTRE_CAMPOS` y `MULTIPLE` (decidido por Diego), de la más nueva a la más vieja, de a 50.
  - **Filtros:** `desde` y `hasta` sobre la `fecha`.
  - **`Item`:** `{ id, tipo, titulo, estado, porManga, fecha, campo: { id, sigla, nombre }, campoDestino | null, pasos: número, cabezasEnManga, desde: 'AAAA-MM-DD' | null, usuario, procesoId }`.
- **`fichaOperacion(id, usuario)`:** `Item`, más:
  - `pasos: [{ paso, fecha, clase, texto, cabezas, anulado, renglones: [{ desde, hasta, lote, categoria, cabezas }] }]`. `texto` usa `describirMovimiento` (stock.service.js) para los movimientos, y `oracion` de eventos para los registros.
  - `enManga: MangaStock.operaciones[]` (fase 1), solo los de esta operación, de las dos Mangas.
  - `acciones: { puedeRevertir, puedeAnularUltimo, salidas: [{ loteId, volverA: { potreroId, nombre } | null }] }`.
- **Rutas:**
  - `GET /api/pecuaria/operaciones` (VER; con `?grupo=estancias` por defecto, `filtroGrupo`, como `/resumen`);
  - `GET /api/pecuaria/operaciones/:id` (VER, `alcanceOperacion`).

**Pasos:**

- [ ] **Paso 1: tests que fallan.**
  - `test('la lista: abiertas arriba; cerradas solo las de varios pasos')`. Con una `SIMPLE` cerrada, una `MANGA` abierta, una `MANGA` cerrada y un múltiple:
    - `abiertas` tiene 1;
    - `cerradas` tiene la `MANGA` cerrada y el múltiple, no la `SIMPLE`.
  - `test('paginado de a 50')`: 55 múltiples dan `paginas: 2`.
  - `test('entre campos se ve desde las dos estancias, y nada de una estancia que no se ve')`.
  - `test('la ficha del #45 abierto: pasos, la Manga y las acciones')`: después de los pasos 1 y 2:
    - `pasos` tiene 2;
    - `enManga[0].cabezas` es 120;
    - `acciones.salidas[0].volverA.nombre` es `'8.1'`;
    - `puedeAnularUltimo` es true.
- [ ] **Paso 2: correr y ver que fallan.**
- [ ] **Paso 3: escribir el código.**
- [ ] **Paso 4: correr y ver que pasan.**

---

### Tarea 10: el descanso no cuenta la ida y vuelta a la Manga

**Archivos:**
- Modificar: `pasto.js` (`descanso`), `pasto.service.js` (donde arma las versiones para `descanso`)
- Test: `test/pasto-descanso.test.js` (puro) y uno en `pecuaria-operaciones-manga.test.js`

**Interfaces:**
- **`descanso(versiones, hoy)`:** cada versión puede traer `manga: { operacionId, sentido: 'IDA' | 'VUELTA' }`.
  - Antes de buscar el tramo, un tramo vacío que empieza en una versión `IDA` de la operación X y termina en una `VUELTA` de la misma X cuenta como **con ganado**.
  - Un tramo vacío que empieza en una `IDA` y no tiene vuelta (los animales siguen en la Manga) sigue contando como vacío. Igual que hoy: el potrero está vacío.
- **`pasto.service.js`:**
  - `IDA`: la versión es la de origen (`versionOrigenId`) de un movimiento cuyo destino es una Manga;
  - `VUELTA`: la versión es la de destino (`versionDestinoId`) de un movimiento cuyo origen es una Manga, con su `eventoId`.

**Pasos:**

- [ ] **Paso 1: tests que fallan.**
  - **Puro:** versiones 01/11 120 (PLANILLA), 20/11 0 (IDA de 7), 22/11 115 (VUELTA de 7). `descanso(…, '2026-11-30')` da `{ conGanado: true, desde: '2026-11-01', masDe: true }`.
  - **Sin la marca de IDA:** `{ conGanado: true, desde: '2026-11-22' }`, como hoy.
  - **Con la API:** el ejemplo #45 deja 8.1 con 5. El `descanso` de 8.1 en la lista de potreros no arranca en la fecha de la vuelta: tiene la de su versión de antes de la operación.
- [ ] **Paso 2: correr y ver que fallan.**
- [ ] **Paso 3: escribir el código.**
- [ ] **Paso 4: correr y ver que pasan,** más `pecuaria-pasto.test.js`.

---

### Tarea 11: base local, regresión, papeles y commit

**Archivos:**
- Modificar: `CLAUDE.md` (entrada "Fase 2" bajo Operaciones), `docs/PENDIENTES.md`

**Pasos:**

- [ ] **Paso 1: lo ya cargado en la base local.**
  - Foto del resumen y de cada lote antes (un script como el de la fase 1, en el scratchpad: `resumenTodas(undefined)` + `lote.findMany`).
  - `npm run db:seed`: tiene que decir cuántos movimientos, reversiones y eventos envolvió.
  - Foto después: **igual**.
  - Contar los movimientos y registros sin proceso que quedaron sin `eventoId`: tiene que dar 0.
- [ ] **Paso 2: la regresión del servidor,** de a una tanda, todas en verde:
  - `pecuaria-operaciones-nucleo.test.js pecuaria-operaciones-derecho.test.js pecuaria-operaciones-migracion.test.js`
  - `pecuaria-operaciones-manga.test.js pecuaria-operaciones-entre-campos.test.js`
  - `pecuaria-operaciones-revertir.test.js pecuaria-operaciones-api.test.js pasto-descanso.test.js`
  - `pecuaria-manga.test.js pecuaria-operaciones-modelo.test.js`
  - `pecuaria-movimientos.test.js pecuaria-familia.test.js pecuaria-movimientos-pagina.test.js`
  - `pecuaria-eventos.test.js pecuaria-eventos-registro.test.js pecuaria-entradas-salidas.test.js`
  - `pecuaria-procesos.test.js pecuaria-procesos-ejemplo.test.js pecuaria-procesos-diagnostico.test.js`
  - `pecuaria-procesos-paricion.test.js pecuaria-procesos-destete.test.js pecuaria-procesos-cria.test.js`
  - `pecuaria-procesos-servicio.test.js pecuaria-procesos-embriones.test.js pecuaria-procesos-reglas-cargas.test.js pecuaria-procesos-ajustes.test.js`
  - `pecuaria-feedlot.test.js pecuaria-feedlot-etapas.test.js pecuaria-corrales.test.js`
  - `pecuaria-pasto.test.js pecuaria-lluvia.test.js pecuaria-stock.test.js pecuaria-todas.test.js pecuaria-ficha-potrero.test.js`
  - `asistente-acciones.test.js asistente.test.js seed.test.js`
- [ ] **Paso 3: el front no se rompe.** En `client/`: `npx vitest run src/pages src/components --maxWorkers=1`. Esta fase no lo toca; es un control de que las formas no cambiaron para él (sus tests usan respuestas de ejemplo, así que es de sanidad).
- [ ] **Paso 4: revisión final** con un revisor aparte (como en la fase 1). Lo importante se arregla con un test que falle primero; lo menor se anota.
- [ ] **Paso 5: los papeles.** `CLAUDE.md`: qué se hizo, las rutas nuevas, las reglas de la Manga en `aplicar` y lo que sigue igual para el front. `PENDIENTES.md`: fase 2 hecha.
- [ ] **Paso 6: commit** "Operaciones, fase 2: …", sin push.
- [ ] **Paso 7: parar y mostrarle a Diego** qué se hizo y cómo verlo. En pantalla no cambia nada. Se ve en la API y en que todo lo de hoy sigue igual. Esperar el OK.
