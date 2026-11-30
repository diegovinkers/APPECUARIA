# Operaciones y la Manga, fase 1: la Manga y el modelo

> **Para quien lo ejecute:** usar superpowers:subagent-driven-development (recomendado) o superpowers:executing-plans, tarea por tarea. Los pasos llevan casillas (`- [ ]`).

**Objetivo:** cada estancia y cada granja tienen su Manga, con su stock por lote y por operación, fuera de la carga por hectárea, del pasto y de la lluvia. La base ya tiene los campos de las operaciones que usan las fases siguientes.

**Arquitectura:**
- La Manga es un `Potrero` con `tipo = 'MANGA'`, uno por campo (índice único parcial). Su stock son las versiones de siempre.
- La operación es `EventoMovimiento` ampliado: estado, título, estancia de destino, cierre y si pasó por la Manga.
- `EventoRegistro` y `Lote` apuntan a la operación.
- **Esta fase es solo del servidor.** La Manga no aparece en ninguna lista ni se puede usar como destino. El Resumen la muestra solo si tiene animales, y en esta fase no puede tener.

**Tecnología:** Node 24, Express 5, Prisma 7.10.1 + PostgreSQL 18, zod 4, Vitest + supertest contra un PostgreSQL real.

**Diseño:** `docs/superpowers/specs/2026-11-30-operaciones-design.md` (§3, §4, §5.1, §5.2, §8 fase 1).

## Reglas de todo el plan

- **Sin commits:** Diego los pide aparte (`CLAUDE.md`). Donde el skill pondría "Commit", no se hace nada.
- **Datos ficticios** en los tests: la estancia "EJ" / "Estancia Ejemplo" de `test/pecuaria-helpers.js`, usuarios `@ejemplo.test`.
- **Mensajes** de error en voseo.
- **Tests del servidor:**
  - Se corren desde `C:\dev\sapsa-app\server` (C mayúscula), de a pocos archivos y nunca dos tandas a la vez.
  - Con `npx vitest run <archivos> --maxWorkers=1 --testTimeout=120000 --hookTimeout=120000`.
- **Prisma:** nunca `migrate reset`, `db push --force-reset` ni `--accept-data-loss`.
- **Nombre de la Manga:** exactamente `Manga`. Tipos que la tienen: `ESTANCIA` y `GRANJA`. `CONFINAMIENTO` nunca.
- **En el código, `EventoMovimiento` = operación.** No se renombra.

## Lo que más puede fallar (Review Focus)

1. **Una estancia que ya tiene un potrero llamado "Manga"**, que no es la Manga. No se puede crear la Manga ni romper el arranque en Render, que corre el seed. Se espera un aviso con la sigla y que no se cree nada. Test en la Tarea 2.
2. **Una planilla que trae una fila "Manga".** El importador no puede cargarle stock a la Manga. Se espera un error claro al confirmar. Test en la Tarea 3.
3. **Cambiar un campo de estancia a feedlot con animales en su Manga.** No puede quedar stock escondido. Se espera un error. Test en la Tarea 2.
4. **Mandar la Manga por la API como destino** de un movimiento, de una entrada o de una lluvia, antes de la fase 2. Se espera un error, sin cambios en el stock. Test en la Tarea 3.
5. **El Resumen con animales en la Manga.** Tienen que sumar al Total y al valor, no a la carga ni a la cantidad de potreros. Test en la Tarea 4.

---

## Archivos

| Archivo | Qué |
|---|---|
| `server/prisma/schema.prisma` | `MANGA`, `SIMPLE`, `MANGA` en `TipoEvento`, `EstadoOperacion`, campos nuevos |
| `server/prisma/migrations/<ts>_manga_enums/` | Solo los valores nuevos de los enums |
| `server/prisma/migrations/<ts>_operaciones_y_manga/` | Columnas, FK, índices, índice único parcial |
| `server/src/pecuaria/manga.js` (nuevo) | Reglas de la Manga y su creación |
| `server/src/pecuaria/manga.service.js` (nuevo) | El stock de la Manga por operación y lote |
| `server/src/pecuaria/lugares.repository.js` | Crear o editar un campo crea la Manga; la Manga no se edita; las listas no la traen |
| `server/src/pecuaria/importaciones.service.js` | Un campo nuevo, con su Manga; una fila "Manga", error |
| `server/src/seed/seed.js` | `runSeed` llama a `asegurarMangas` |
| `server/src/pecuaria/pasto.js` | `llevaPasto` da false en la Manga (y con eso `llevaLluvia`) |
| `server/src/pecuaria/lluvia.service.js` | El mensaje de error según el tipo |
| `server/src/pecuaria/stock.service.js` | `guardarStock` y `cambiarUso` rechazan la Manga |
| `server/src/pecuaria/movimientos.service.js` | `planificar` rechaza la Manga como destino; `destinosEntreCampos` no la trae |
| `server/src/pecuaria/entradas-salidas.service.js` | `planEntrada` rechaza la Manga |
| `server/src/pecuaria/resumen.service.js` | Grupo y columna `MANGA` |
| `server/src/pecuaria/pecuaria.controller.js`, `pecuaria.routes.js` | `GET /campos/:campoId/manga`, `GET /manga` |
| `server/test/pecuaria-operaciones-modelo.test.js` (nuevo) | El modelo |
| `server/test/pecuaria-manga.test.js` (nuevo) | Todo lo demás de la Manga |

---

### Tarea 1: el modelo

**Archivos:**
- Modificar: `server/prisma/schema.prisma`
- Crear: las dos migraciones
- Test: `server/test/pecuaria-operaciones-modelo.test.js`

**Interfaces:**
- **Produce (Prisma):**
  - `TipoPotrero.MANGA`.
  - `TipoEvento.SIMPLE` y `TipoEvento.MANGA`.
  - `enum EstadoOperacion { ABIERTA CERRADA }`.
- **`EventoMovimiento`** suma:

  | Campo | Columna y tipo |
  |---|---|
  | `estado` | `EstadoOperacion @default(CERRADA)` |
  | `titulo` | `String? @db.VarChar(80)` |
  | `campoDestinoId` | `Int? @map("campo_destino_id")`, relación `campoDestino` con `Campo`, nombre `"OperacionCampoDestino"` |
  | `porManga` | `Boolean @default(false) @map("por_manga")` |
  | `cerradaEn` | `DateTime? @map("cerrada_en") @db.Timestamptz(3)` |
  | `cerradaPorId` | `Int? @map("cerrada_por_id")`, relación con `Usuario`, nombre `"OperacionCerradaPor"` |

  Más:
  - `registros EventoRegistro[]` y `lotesEnManga Lote[]`;
  - `@@index([estado, campoId])`.
- **`Movimiento`** suma `paso Int?`.
- **`EventoRegistro`** suma:
  - `eventoId Int? @map("evento_id")`, relación `evento` con `EventoMovimiento`;
  - `paso Int?`;
  - `@@index([eventoId])`.
- **`Lote`** suma:
  - `operacionId Int? @map("operacion_id")`, relación `operacion` con `EventoMovimiento`, nombre `"LoteOperacion"`;
  - `@@index([operacionId])`.
- **Índice único parcial:** `potrero_una_manga_por_campo ON potrero(campo_id) WHERE tipo = 'MANGA'`.
- Todas las FK con `onDelete: Restrict`, como el resto del schema.
- Sumar a `Campo` y `Usuario` las relaciones inversas que pida Prisma.

**Pasos:**

- [ ] **Paso 1: escribir el test que falla.** En `pecuaria-operaciones-modelo.test.js`, con `useTestDatabase()` y `prepararCampo()`:
  - `test('una operación abierta guarda título, destino y quién la cerró')`:
    - crea un `eventoMovimiento` `{ tipo: 'MANGA', campoId, fecha, estado: 'ABIERTA', titulo: 'Vacunación', porManga: true }`;
    - espera `estado === 'ABIERTA'`;
    - lo actualiza a `{ estado: 'CERRADA', cerradaEn: new Date(), campoDestinoId: <otro campo> }` y lo vuelve a leer.
  - `test('un registro y un lote apuntan a la operación')`:
    - crea un `eventoRegistro` con `eventoId` y `paso: 2`;
    - actualiza un lote con `operacionId`;
    - lee la operación con `include: { registros: true, lotesEnManga: true }` y espera 1 y 1.
  - `test('por defecto, una operación queda CERRADA y sin Manga')`: `estado === 'CERRADA'`, `porManga === false`.
  - `test('un campo no puede tener dos Mangas')`:
    - crea un `potrero` `{ tipo: 'MANGA', nombre: 'Manga' }`;
    - el segundo `{ tipo: 'MANGA', nombre: 'Manga 2' }` en el mismo campo tira el error de Prisma `P2002`;
    - en otro campo, se crea bien.

- [ ] **Paso 2: correrlo y ver que falla.** `npx vitest run test/pecuaria-operaciones-modelo.test.js --maxWorkers=1 --testTimeout=120000 --hookTimeout=120000`. Falla porque no existen los campos ni el enum.

- [ ] **Paso 3: editar `schema.prisma`** con las interfaces de arriba.
  - `TipoPotrero`: un comentario de una línea, "MANGA: el área común de cada estancia (fuera de la carga, el pasto y la lluvia)".
  - `EventoMovimiento`: actualizar el comentario, "Una operación (diseño 2026-11-30-operaciones)".

- [ ] **Paso 4: la migración de los enums.**
  - `npx prisma migrate dev --create-only --name manga_enums`.
  - Dejar en `migration.sql` **solo** los `ALTER TYPE ... ADD VALUE` (`TipoPotrero` MANGA; `TipoEvento` SIMPLE y MANGA).
  - Va aparte porque PostgreSQL no deja usar un valor nuevo de un enum en la misma transacción que lo crea. El índice parcial de la próxima migración lo usa.

- [ ] **Paso 5: la migración del resto.**
  - `npx prisma migrate dev --create-only --name operaciones_y_manga`.
  - Revisar el SQL generado: `CREATE TYPE "EstadoOperacion"`, columnas, FK e índices.
  - Agregar al final, a mano:
    ```sql
    -- Una sola Manga por campo (diseño 2026-11-30-operaciones §5.1).
    CREATE UNIQUE INDEX "potrero_una_manga_por_campo" ON "potrero" ("campo_id") WHERE "tipo" = 'MANGA';
    ```
  - Las Mangas de los campos que ya existen **no** se crean acá, sino en el seed (Tarea 2). Así se pueden probar y no rompen si hay un choque de nombre.

- [ ] **Paso 6: aplicar y generar.**
  - `npx prisma migrate dev`: aplica las dos migraciones en la base local y regenera el cliente.
  - Si Prisma propone borrar el índice parcial (`evento_registro_proceso_etapa_unica`, `importacion_precio_una_en_curso` o el nuevo), **no aceptar**: así lo hicieron las migraciones `procesos` y `precios_mercado`.
  - Se espera "Your database is now in sync".

- [ ] **Paso 7: correr el test y ver que pasa.** El mismo comando del paso 2. Se esperan 4 en verde.

---

### Tarea 2: la Manga se crea sola

**Archivos:**
- Crear: `server/src/pecuaria/manga.js`
- Modificar:
  - `server/src/pecuaria/lugares.repository.js` (`createCampo`, `updateCampo`)
  - `server/src/pecuaria/importaciones.service.js` (donde hace `tx.campo.create`)
  - `server/src/seed/seed.js` (`runSeed`, después de `seedPecuaria`)
- Test: `server/test/pecuaria-manga.test.js`, `describe('creación')`

**Interfaces:**
- **Usa:** `TipoPotrero.MANGA` y el índice de la Tarea 1.
- **Produce (`manga.js`)**, lo usan las tareas siguientes y las fases 2 a 5:
  - `export const NOMBRE_MANGA = 'Manga'`
  - `export const llevaManga = (campo) => boolean`: `campo.tipo` es `ESTANCIA` o `GRANJA`.
  - `export const esManga = (potrero) => boolean`: `potrero?.tipo === 'MANGA'`.
  - `export async function crearManga(db, campo): Promise<Potrero | null>`.
    - null si `!llevaManga(campo)` o si ya tiene Manga.
    - Crea `{ campoId, nombre: 'Manga', tipo: 'MANGA', orden: -1, hectareas: null, hectareasAConfirmar: false }`.
    - Si el campo tiene un potrero llamado "Manga" que no es la Manga, tira `conflict('<sigla> ya tiene un potrero llamado "Manga": cambiale el nombre para que la estancia tenga su Manga')`.
  - `export async function mangaDe(db, campoId): Promise<Potrero>`.
    - Busca la Manga; si no hay, la crea con `crearManga`.
    - Si el campo es `CONFINAMIENTO`, tira `badRequest('<nombre> es un feedlot: no tiene Manga')`.
    - Si el campo no existe, `notFound('Campo no encontrado')`.
  - `export async function asegurarMangas(db, log = console.log): Promise<{ creadas: number, conflictos: string[] }>`.
    - Para cada campo `ESTANCIA` o `GRANJA` sin Manga, intenta `crearManga`.
    - Si hay conflicto, no tira: anota la sigla en `conflictos` y hace `log(...)` con el mensaje.

**Pasos:**

- [ ] **Paso 1: escribir los tests que fallan,** en `describe('creación')`:
  - `test('asegurarMangas crea una Manga por estancia y granja, no en los feedlots')`.
    - Campos EJ (ESTANCIA), GR (GRANJA) y FE (CONFINAMIENTO).
    - Espera `{ creadas: 2, conflictos: [] }`.
    - La Manga de EJ: `{ nombre: 'Manga', tipo: 'MANGA', orden: -1, hectareas: null }`.
    - FE sin potrero MANGA.
    - Una segunda llamada da `{ creadas: 0, conflictos: [] }`.
  - `test('asegurarMangas no rompe si ya hay un potrero llamado Manga')`.
    - EJ con un `POTRERO` llamado "Manga".
    - Espera `conflictos: ['EJ']` y que no tire.
    - Ese potrero sigue siendo `POTRERO`.
  - `test('crear un campo por la API crea su Manga')`.
    - `POST /api/pecuaria/campos` `{ sigla: 'NU', nombre: 'Estancia Nueva' }` con el superadmin.
    - El campo nuevo tiene una Manga.
    - Con `tipo: 'CONFINAMIENTO'`, no tiene.
  - `test('pasar un feedlot a estancia le crea la Manga; al revés, con animales en la Manga, da error')`.
    - `PATCH /api/pecuaria/campos/:id` de CONFINAMIENTO a ESTANCIA: se crea la Manga.
    - Después, con una versión de stock en la Manga con 5 cabezas, el PATCH a CONFINAMIENTO da 400 con `'La Manga de <sigla> tiene 5 cabezas: sacalas antes de pasarlo a feedlot'`.
  - `test('mangaDe la busca o la crea, y en un feedlot da error')`.
  - `test('runSeed asegura las Mangas')`: con un campo EJ ya creado, después de `runSeed(prisma, env, () => {})` EJ tiene Manga. Copiar el `env` de prueba de `test/seed.test.js`.

- [ ] **Paso 2: correrlos y ver que fallan.** `npx vitest run test/pecuaria-manga.test.js --maxWorkers=1 --testTimeout=120000 --hookTimeout=120000`.

- [ ] **Paso 3: escribir `manga.js`** con las interfaces de arriba. Los errores salen de `../errors.js` (`badRequest`, `conflict`, `notFound`).

- [ ] **Paso 4: conectarla.**
  - `createCampo`: crear el campo y su Manga en una `prisma.$transaction`.
  - `updateCampo`:
    - si `tipo` pasa a ESTANCIA o GRANJA, `crearManga`;
    - si pasa a CONFINAMIENTO y la última versión de la Manga suma más de 0 cabezas, el error del test, antes de actualizar.
  - Importador: después de `tx.campo.create(...)`, `await crearManga(tx, campo)`.
  - `runSeed`: después de `seedPecuaria`, `await asegurarMangas(prisma, log)`.

- [ ] **Paso 5: correr los tests y ver que pasan.** El mismo comando. Correr también `test/seed.test.js` y `test/pecuaria-importacion.test.js`: no tienen que cambiar.

---

### Tarea 3: la Manga queda protegida y fuera de lo que no le toca

**Archivos:**
- Modificar:
  - `lugares.repository.js` (`listarPotreros`, `updatePotrero`)
  - `movimientos.service.js` (`planificar`, `destinosEntreCampos`)
  - `entradas-salidas.service.js` (`planEntrada`)
  - `stock.service.js` (`guardarStock`, `cambiarUso`)
  - `pasto.js` (`llevaPasto`)
  - `lluvia.service.js` (el mensaje de la línea con `es un corral: no lleva lluvia`)
  - `importaciones.service.js` (confirmar)
- Test: `pecuaria-manga.test.js`, `describe('protegida')`

**Interfaces:**
- **Usa:** `esManga`, `mangaDe` (Tarea 2).
- **Produce:**
  - `listarPotreros` (y con él `listPotreros`, `listPotrerosTodas`, los destinos entre campos, el asistente y todas las pantallas que eligen potrero) **no trae la Manga**: `where: { ..., tipo: { not: 'MANGA' } }`. La fase 4 suma la opción de traerla.
  - Constante de error, en `manga.js`: `export const MANGA_TODAVIA_NO = 'La Manga se usa con las operaciones, que todavía no están: elegí otro potrero'`. La fase 2 la borra.

**Pasos:**

- [ ] **Paso 1: escribir los tests que fallan.** Antes de cada uno, `asegurarMangas`, más los potreros de `prepararCampo`.
  - `test('la lista de potreros y los destinos entre campos no traen la Manga')`: `GET /campos/:id/potreros`, `GET /potreros` y `GET /movimientos/entre-campos/destinos?origen=` sin ningún potrero `tipo === 'MANGA'`.
  - `test('la Manga no se edita')`: `PATCH /potreros/:mangaId` con `{ nombre: 'Corral' }`, `{ activo: false }` y `{ hectareas: 3 }`. Cada uno da 400 `'La Manga no se edita'`.
  - `test('no se le cambia el uso ni se le corrige el stock a mano')`: `PUT /potreros/:mangaId/uso` y el editar stock de esa Manga (la ruta que usa `guardarStock`) dan 400. Mensajes: `'La Manga no tiene uso de suelo'` y `'El stock de la Manga no se corrige a mano'`.
  - `test('no se crea un potrero de tipo MANGA por la API')`: `POST /campos/:id/potreros` `{ nombre: 'Otra', tipo: 'MANGA' }` da 400 (el `z.enum` ya lo rechaza; el test lo fija).
  - `test('mover o entrar a la Manga da error y no cambia el stock')`:
    - `POST /movimientos/vista-previa` y `POST /movimientos` con `destinoPotreroId: manga.id`;
    - `POST /entradas-salidas` (una compra) con `potreroId: manga.id`.
    - Los tres dan 400 `MANGA_TODAVIA_NO`. La Manga sigue sin versiones.
  - `test('la Manga no lleva pasto ni lluvia')`:
    - `llevaPasto({ tipo: 'MANGA', campo: { tipo: 'ESTANCIA' } }) === false`;
    - `POST /lluvia` con un renglón para la Manga da 400 `'La Manga no lleva lluvia'`;
    - `POST /pasto` para la Manga da 400.
  - `test('una planilla con una fila "Manga" no se confirma')`:
    - Arma la planilla con el fixture de `test/planilla-fixture.js`, con un potrero llamado "Manga" en EJ, que ya tiene su Manga.
    - Confirmar da 400 `'La planilla trae un potrero llamado "Manga" en EJ: en la app, la Manga es el área común y no se carga desde la planilla. Cambiale el nombre en la planilla'`.
    - Sin versiones nuevas.

- [ ] **Paso 2: correrlos y ver que fallan.**

- [ ] **Paso 3: escribir las protecciones.**
  - Cada servicio busca el potrero como ya hace, suma `tipo` al `select` si no lo tiene, y llama a `esManga`.
  - El mensaje de lluvia sale del tipo: CORRAL, "es un corral"; MANGA, "La Manga no lleva lluvia".
  - En el importador, al encontrar un potrero existente con ese nombre, si `esManga(potrero)`, tirar el error.

- [ ] **Paso 4: correr los tests y ver que pasan.** Después, la regresión de lo tocado: `test/pecuaria-lugares.test.js test/pecuaria-movimientos.test.js`, después `test/pecuaria-entradas-salidas.test.js test/pecuaria-pasto.test.js`, después `test/pecuaria-lluvia.test.js test/pecuaria-stock.test.js test/pecuaria-todas.test.js`. De a una tanda.

---

### Tarea 4: la Manga en el Resumen

**Archivos:**
- Modificar: `server/src/pecuaria/resumen.service.js`
- Test: `pecuaria-manga.test.js`, `describe('resumen')`

**Interfaces:**
- **Usa:** `esManga`.
- **Produce:**
  - `GRUPOS = ['CN', 'VERDEO', 'CORRAL', 'OTRO', 'MANGA']`, y `vacio()` con `MANGA: 0`.
  - `COLUMNAS_ESTANCIA` suma al final `{ clave: 'MANGA', nombre: 'Manga', detalle: 'el área común, antes y después de cada tarea', soloSiHay: true, grupo: false }`.
  - `grupo: false`: no es link a Potreros. El front ya trata `soloSiHay`.
  - `porGrupo` **no** trae `MANGA`: no es carga.
  - En `porCampo`, la Manga suma cabezas y valor, pero no `potreros` ni `hectareas`.

**Pasos:**

- [ ] **Paso 1: escribir el test que falla.** `test('las cabezas de la Manga suman al Total y al valor, no a la carga ni a los potreros')`:
  - Prepara un potrero CN de 100 ha con 50 Novillos 1-2.
  - Pone 20 Terneros en la Manga, con una versión de stock creada a mano (como `prepararCampo().potrero`).
  - Con `GET /campos/:id/resumen`, espera:
    - `totales.MANGA === 20`, `totales.total === 70`, `totales.CN === 50`;
    - que la fila de Terneros tenga `MANGA: 20`;
    - que `columnas` incluya `MANGA`;
    - que `porGrupo` no tenga `MANGA` y que la carga CN siga en `cabHa === 0.5`;
    - que `valor.usd` incluya a los terneros (comparar contra el mismo resumen sin la versión de la Manga).
  - Con `GET /resumen`, espera en la fila de EJ `potreros: 1`, `cabezas: 70`, `hectareas: 100`.

- [ ] **Paso 2: correrlo y ver que falla.**

- [ ] **Paso 3: cambiar `resumen()`.**
  - `const grupo = esManga(p) ? 'MANGA' : p.tipo === 'CORRAL' ? 'CORRAL' : …`.
  - Saltear `c.potreros++` y las hectáreas para la Manga.
  - Filtrar `MANGA` de `porGrupo`.

- [ ] **Paso 4: correr los tests y ver que pasan,** más `test/pecuaria-resumen.test.js`.

---

### Tarea 5: el stock de la Manga

**Archivos:**
- Crear: `server/src/pecuaria/manga.service.js`
- Modificar: `pecuaria.controller.js`, `pecuaria.routes.js`
- Test: `pecuaria-manga.test.js`, `describe('stock')`

**Interfaces:**
- **Usa:** `mangaDe`, `esManga`, `fotoActual` (de donde lo importa `movimientos.service.js`), `filtroGrupo` y `alcance` (los mismos que `/resumen`).
- **Produce:**
  - `export async function stockManga(campoId): Promise<MangaStock>`.
  - `export async function stockMangas(filtroCampos): Promise<MangaStock[]>`: las estancias y granjas del usuario, en el orden de las estancias, incluidas las Mangas vacías.

  ```
  MangaStock = {
    campo: { id, sigla, nombre },
    mangaId: number,
    cabezas: number,
    operaciones: [{
      operacion: { id, titulo, estado } | null,   // null: lote sin operación (no debería pasar; se muestra igual)
      desde: 'AAAA-MM-DD' | null,                 // la fecha más vieja en que entró a la Manga un lote de esa operación
      cabezas: number,
      lotes: [{ loteId, lote, categoriaId, categoria, cabezas, pesoPromedioKg }],
    }],
  }
  ```

  - `desde` de un lote: la `fecha` del movimiento más nuevo con `loteDestinoId = lote` y `potreroDestinoId = mangaId`. Si no hay, la `fecha` de la versión de la Manga más vieja en la que aparece el lote sin cortes hasta hoy.
  - Las operaciones van ordenadas por `desde` (la más vieja primero); los lotes, por el orden de su categoría.
- **Rutas** (las dos con `ver`):
  - `GET /api/pecuaria/campos/:campoId/manga`, con `alcance('campo', 'campoId')`;
  - `GET /api/pecuaria/manga`, que usa `filtroGrupo(req.user, 'estancias')`.
  - Un feedlot por la primera da 400, que es el error de `mangaDe`.

**Pasos:**

- [ ] **Paso 1: escribir los tests que fallan.**
  - `test('agrupa los lotes de la Manga por operación, con desde')`.
    - Dos operaciones ABIERTAS (#A "Vacunación", #B "En la Manga").
    - En la Manga, una versión con 3 lotes: 2 de #A (`lote.operacionId`), 1 de #B.
    - Un movimiento a mano hacia la Manga, con fecha 2026-11-27, para un lote de #A.
    - Espera `cabezas` total, dos grupos con sus lotes, `desde` de #A `'2026-11-27'`, y el orden.
  - `test('una Manga vacía da cabezas 0 y sin operaciones')`.
  - `test('GET /manga trae las Mangas de las estancias que el usuario ve, no las de los feedlots')`:
    - con un usuario de `usuarioCon` que ve solo EJ, de dos estancias recibe una;
    - con un feedlot, ninguna Manga del feedlot.
  - `test('GET /campos/:id/manga de una estancia que no ve da 404, y de un feedlot 400')`.

- [ ] **Paso 2: correrlos y ver que fallan.**

- [ ] **Paso 3: escribir `manga.service.js`,** el controlador (`getManga`, `getMangas`) y las rutas, al lado de las de `/resumen`.

- [ ] **Paso 4: correr los tests y ver que pasan.**

---

### Tarea 6: la base local y los papeles

**Archivos:**
- Modificar: `CLAUDE.md` (Estado, una entrada nueva bajo Pecuaria), `docs/PENDIENTES.md` (§5, la Manga: "fase 1 hecha")

**Pasos:**

- [ ] **Paso 1: la base de desarrollo.**
  - Antes del seed, ver si alguna estancia ya tiene un potrero que se llame "Manga":
    ```
    psql -U sapsa_app -d sapsa_dev -c "SELECT c.sigla, p.nombre FROM potrero p JOIN campo c ON c.id = p.campo_id WHERE p.nombre ILIKE 'manga%'"
    ```
    Se espera 0 filas. Si aparece alguno, **parar y preguntarle a Diego** antes de seguir.
  - Después, `npm run db:seed`. Se esperan 6 Mangas: EG, ES, ER, ESP, ELS y LA PALMA; FEG y FELS no.
  - La conexión sale de `server/.env` por el script de siempre, sin mostrar la clave.

- [ ] **Paso 2: el stock no cambió.** Antes y después del seed, `GET /api/pecuaria/resumen` con la API levantada: `totales.total` tiene que seguir en 10.934 en la base local, y `estancias[].potreros` y `hectareas` iguales. Cerrar la API al terminar y revisar que el puerto quede libre.

- [ ] **Paso 3: la regresión del servidor**, de a una tanda:
  - `test/pecuaria-operaciones-modelo.test.js test/pecuaria-manga.test.js`
  - `test/pecuaria-eventos.test.js test/pecuaria-eventos-registro.test.js`
  - `test/pecuaria-procesos.test.js test/pecuaria-procesos-ejemplo.test.js`
  - `test/pecuaria-feedlot.test.js test/pecuaria-corrales.test.js`
  - `test/asistente-acciones.test.js`

  Todas en verde. La suite completa queda para la fase 6, como pidió Diego.

- [ ] **Paso 4: los papeles.**
  - `CLAUDE.md`: qué se hizo, los archivos nuevos, las rutas y la trampa de los dos archivos de migración por el enum.
  - `docs/PENDIENTES.md`: marcar la fase 1.

- [ ] **Paso 5: parar y mostrarle a Diego** qué se hizo y cómo verlo. En esta fase no hay nada nuevo en pantalla: se ve en la API (`/api/pecuaria/manga`) y en que todo lo demás sigue igual. Esperar el OK.
