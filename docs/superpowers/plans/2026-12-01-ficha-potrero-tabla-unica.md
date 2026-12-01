# Ficha del potrero con una sola tabla — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** La ficha del potrero se lee como planilla: arriba lo de hoy compacto, los lotes en tabla con sus días en el potrero, y un solo Historial con movimientos y eventos juntos, filtrable, con "Ver en Historial" y "Descargar Excel".

**Architecture:** El servidor suma a cada lote de la ficha desde cuándo está en el potrero, arma las filas del historial ya mezcladas (versiones de stock y eventos sin versión, incluidos los de la Manga) y sirve el Excel con `exceljs`. El front cambia la parte de arriba y los lotes de `PotreroPage.jsx`, y `HistorialPotrero.jsx` pasa a mostrar las filas mezcladas con filtros, enlace al Historial y el botón del Excel.

**Tech Stack:** Node 24, Express 5, Prisma 7, PostgreSQL 18, exceljs 4 (ya instalado en `server/`), React 19, React Router 7, Tailwind 4, Vitest + supertest.

**Spec:** `docs/superpowers/specs/2026-12-01-ficha-potrero-tabla-unica-design.md`

## Global Constraints

- Textos de la UI en español rioplatense (voseo).
- Colores con los tokens de la app (`superficie`, `boton`, `boton-hover`; modo oscuro), no `bg-white` ni `bg-campo-600`.
- Datos de los tests ficticios (Estancia Ejemplo, potreros 8.1, 12…). Sin nombres de personas.
- Las reversiones y lo revertido siguen sin verse en la ficha (decisión del 25/11).
- La cronología de usos de suelo y el área utilizable por período **no** entran (quedan para después).
- Tests del servidor desde `C:\dev\sapsa-app\server` con `--maxWorkers=1 --testTimeout=180000 --hookTimeout=180000`; nunca dos corridas a la vez.

## Review Focus

1. **Un potrero vacío o recién creado (sin versiones):** la tabla dice que no hay historial y el Excel sale igual, con los títulos. → test en Task 3 y en Task 5.
2. **Un lote que se fue y volvió:** sus días cuentan desde la última llegada, no desde la primera. → test en Task 1.
3. **Una pesada o un recuento con diferencia:** una sola fila (la de su versión), nunca también como evento. → test en Task 2.
4. **Un evento y un movimiento el mismo día:** en el orden en que se cargaron. → test en Task 2.
5. **Un evento anulado:** se ve tachado con "anulado", y en el Excel dice "(anulado)". → test en Task 2 (servidor) y Task 5 (front).

---

### Task 1: Días de cada lote en el potrero (servidor)

**Files:**
- Modify: `server/src/pecuaria/stock.service.js` (`detallePotrero`, nueva `llegadasDeLotes`)
- Test: `server/test/pecuaria-ficha-potrero.test.js`

**Interfaces:**
- Produces: en `GET /api/pecuaria/potreros/:id`, cada `stock.lineas[i]` suma `desde` (`'AAAA-MM-DD'`) y `dias` (entero ≥ 0, contados hasta `hoyISO()`).
- Produces: `llegadasDeLotes(potreroId: number, loteIds: number[]) → Promise<Map<loteId, 'AAAA-MM-DD'>>` en `stock.service.js`.

- [ ] **Step 1: Write the failing test** — `it('cada lote de hoy dice desde cuándo está en el potrero y cuántos días lleva')`: un lote cargado por planilla con fecha `hace(10)` → `desde === hace(10)`, `dias === 10`; un lote que llegó con un movimiento de fecha `hace(3)` → `dias === 3`; ese lote sale a otro potrero con fecha `hace(2)` y vuelve con fecha `hace(1)` → `dias === 1`. (`hace(n)`: la fecha de hoy menos n días, como string ISO, en el test.)
- [ ] **Step 2: Run it and see it fail** — `npx vitest run test/pecuaria-ficha-potrero.test.js -t "desde cuándo" --maxWorkers=1 --testTimeout=180000` → FAIL (`desde` undefined).
- [ ] **Step 3: Implement `llegadasDeLotes` and use it in `detallePotrero`** — Para cada lote, la fecha del último `movimiento` con `potreroDestinoId = potrero`, `loteDestinoId = lote`, `modo ≠ REVERSION` y sin `revertidoPor`; si no hay, la fecha de la primera `versionStock` del potrero que tiene una línea de ese lote. Dos consultas para todos los lotes juntos (no una por lote).
- [ ] **Step 4: Run the test and see it pass** — mismo comando → PASS; y `test/pecuaria-stock.test.js` sigue en verde (la lista de potreros no cambia: `desde`/`dias` van solo en la ficha).
- [ ] **Step 5: Commit** — `git commit -m "Ficha del potrero: días de cada lote en el potrero"`

### Task 2: Filas del historial con movimientos y eventos juntos (servidor)

**Files:**
- Modify: `server/src/pecuaria/stock.service.js` (`historialPotrero`)
- Test: `server/test/pecuaria-ficha-potrero.test.js`

**Interfaces:**
- Consumes: lo de hoy de `historialPotrero` (`versiones` con `cambio`, `eventos` con los de la Manga marcados `enLaManga`/`operacionId`).
- Produces: `historialPotrero(id)` suma `filas: Array<{ clase: 'VERSION', ...versión } | { clase: 'EVENTO', ...evento }>`, de la más nueva a la más vieja por `fecha` y, el mismo día, por `creadoEn` (las versiones ya traen `creadoEn`; los eventos también). Los eventos con `cambiaStock` (dejaron una versión en este potrero) no van como fila `EVENTO`. Se mantienen `versiones` y `eventos` (los usan el Excel y la ficha vieja hasta Task 5).

- [ ] **Step 1: Write the failing tests** — `it('las filas juntan versiones y eventos, del más nuevo al más viejo')`: planilla (día 1), vacuna derecho al lote (día 2), movimiento que saca 5 (día 2, cargado después) → `filas.map(f => f.clase)` es `['VERSION', 'EVENTO', 'VERSION']` y la primera es el movimiento. `it('una pesada va una sola vez, en su versión')`: una pesada → hay una fila `VERSION` con título de pesada y ninguna fila `EVENTO` de esa pesada. `it('un evento anulado sigue en las filas, marcado')`: vacuna anulada → su fila `EVENTO` tiene `anulado: true`.
- [ ] **Step 2: Run them and see them fail** — `npx vitest run test/pecuaria-ficha-potrero.test.js -t "filas|pesada va una sola|anulado sigue" ...` → FAIL (`filas` undefined).
- [ ] **Step 3: Implement `filas` in `historialPotrero`** — juntar las versiones que ya se ven (sin ocultas) y los eventos sin `cambiaStock`; ordenar por (`fecha` desc, `creadoEn` desc).
- [ ] **Step 4: Run them and see them pass** — mismo comando → PASS; `test/pecuaria-manga-historial.test.js` sigue en verde.
- [ ] **Step 5: Commit** — `git commit -m "Ficha del potrero: filas del historial con movimientos y eventos juntos"`

### Task 3: El Excel de la ficha (servidor)

**Files:**
- Create: `server/src/pecuaria/excel.js`
- Modify: `server/src/pecuaria/pecuaria.controller.js`, `server/src/pecuaria/pecuaria.routes.js`
- Test: `server/test/pecuaria-excel.test.js`

**Interfaces:**
- Consumes: `detallePotrero(id)` (con `desde`/`dias` de Task 1) y `historialPotrero(id)` (`filas` de Task 2).
- Produces: `libroFichaPotrero({ potrero, historial, ver }) → Promise<Buffer>` en `excel.js` (`ver`: `'todo' | 'movimientos' | 'eventos'`; `todo` si viene otra cosa).
- Produces: `GET /api/pecuaria/potreros/:id/historial.xlsx?ver=` con `ver` (permiso VER) y `alcance('potrero')`; responde `Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet` y `Content-Disposition: attachment; filename="potrero-<nombre>-<AAAA-MM-DD>.xlsx"` (nombre sin caracteres raros).

- [ ] **Step 1: Write the failing tests** — `it('el Excel trae las hojas Historial y Lotes hoy, con sus títulos')`: leer el buffer con `exceljs` → hojas `['Historial', 'Lotes hoy']`; fila 1 de Historial: `Fecha | Qué pasó | Detalle | Cabezas | Variación | Peso prom. | kg/ha | cab/ha`; fila 1 de Lotes hoy: `Lote | Categoría | Cabezas | Peso prom. | Días`; una fila por fila del historial. `it('ver=eventos trae solo los eventos; un anulado dice (anulado)')`. `it('un potrero sin historial sale con los títulos y sin filas')`. `it('de otra estancia, 404')`.
- [ ] **Step 2: Run them and see them fail** — `npx vitest run test/pecuaria-excel.test.js ...` → FAIL (404 de la ruta).
- [ ] **Step 3: Implement `libroFichaPotrero`, the controller `getHistorialExcel` and the route** — fila 1 en negrita y fija (`views: [{ state: 'frozen', ySplit: 1 }]`), fechas como dd/mm/aaaa, números como números (no texto), el evento con "—" en las columnas del potrero. La ruta va antes de `/potreros/:id/historial` si hiciera falta para que no choque.
- [ ] **Step 4: Run them and see them pass** — mismo comando → PASS.
- [ ] **Step 5: Commit** — `git commit -m "Ficha del potrero: Descargar Excel del historial y los lotes de hoy"`

### Task 4: Arriba compacto y los lotes en tabla (front)

**Files:**
- Modify: `client/src/pages/PotreroPage.jsx` (parte de arriba, sección `lotes-hoy`, `LoteFila`)
- Test: `client/src/pages/PotreroPage.test.jsx`

**Interfaces:**
- Consumes: `stock.lineas[i].dias` (Task 1).

- [ ] **Step 1: Write the failing tests** — `it('arriba, una fila con cabezas, peso, cab/ha y valor')` (`data-testid="numeros-hoy"` con "122 cab", "238 kg", "1,43 cab/ha", "USD 119.523" del mock); `it('los lotes de hoy en tabla con sus días')` (`[data-testid="lotes-hoy"] table` con títulos `Lote · Categoría · Cab. · Peso · Días` y "18" en la fila del lote; el enlace al lote y el ✎ siguen).
- [ ] **Step 2: Run them and see them fail** — `npx vitest run src/pages/PotreroPage.test.jsx` (desde `client/`) → FAIL.
- [ ] **Step 3: Implement** — la fila de números va debajo de "uso · ha"; el renglón de pasto / con ganado / lluvia queda como está; `LoteFila` pasa a ser una fila de tabla. En un corral, "Días" usa la misma regla.
- [ ] **Step 4: Run them and see them pass** — mismo comando → PASS (los tests viejos de la ficha que miraban la lista de lotes se ajustan a la tabla).
- [ ] **Step 5: Commit** — `git commit -m "Ficha del potrero: lo de hoy compacto y los lotes en tabla con sus días"`

### Task 5: Un solo Historial con filtros, Ver en Historial y el Excel (front)

**Files:**
- Modify: `client/src/components/HistorialPotrero.jsx`, `client/src/pages/PotreroPage.jsx` (`Historial`: se va la sección plegada Eventos)
- Test: `client/src/pages/PotreroPage.test.jsx`

**Interfaces:**
- Consumes: `historial.filas` (Task 2), la ruta del Excel (Task 3), `EventoItem` y la marca "en la Manga" de `components/movimientos.jsx`.

- [ ] **Step 1: Write the failing tests** — `it('una sola tabla: la fila de un evento tiene su nombre y los números del potrero en "—"')`; `it('los filtros Todo / Movimientos / Eventos cambian las filas y quedan en la URL (?h=)')`; `it('ya no está la sección plegada Eventos')`; `it('al desplegar una fila, "Ver en Historial" lleva al Historial con el potrero y la fecha')` → href `/pecuaria/historial?mpotrero=1&periodo=rango&desde=2026-11-19&hasta=2026-11-19` (con `&ver=eventos` si la fila es un evento); `it('Descargar Excel apunta al Excel del potrero con el filtro elegido')` → `/api/pecuaria/potreros/1/historial.xlsx?ver=eventos`; `it('un evento anulado se ve tachado con "anulado"')`; `it('sin historial dice que no hay movimientos ni eventos')`.
- [ ] **Step 2: Run them and see them fail** — `npx vitest run src/pages/PotreroPage.test.jsx` → FAIL.
- [ ] **Step 3: Implement** — `HistorialPotrero` recibe `filas` y `potreroId`; la fila `EVENTO` usa el ícono del tipo (`vacuna`, `pesada`, `recuento`, `eventos` por defecto), el lote y la categoría, "(N)" en gris en Cab. y "—" en los números; "15 filas y Ver más" sigue, sobre lo filtrado. En el celular: Fecha+Qué pasó | Cab. | Peso | cab/ha (kg/ha `hidden md:table-cell`) y lugar a la derecha para la pestañita IA (`pr-8 md:pr-0` en la caja de la tabla). El botón del Excel es un `<a download>` con `buttonClass` chico.
- [ ] **Step 4: Run them and see them pass** — mismo comando → PASS; después el front completo (`npx vitest run --maxWorkers=2`) y `npx vite build`.
- [ ] **Step 5: Commit** — `git commit -m "Ficha del potrero: un solo historial con filtros, Ver en Historial y Descargar Excel"`

### Task 6: Revisión y cierre

- [ ] **Step 1:** Regresión del servidor por tandas: `npx vitest run test/pecuaria-ficha-potrero test/pecuaria-stock test/pecuaria-manga-historial test/pecuaria-excel test/pecuaria-eventos test/pecuaria-lluvia test/pecuaria-pasto --maxWorkers=1 --testTimeout=180000 --hookTimeout=180000` → todo en verde.
- [ ] **Step 2:** Recorrida en Chrome sin ventana contra la base de TEST (escenario ficticio, como `.superpowers/sdd/2026-12-01-operaciones-fase6/`), a 375 y 1280 px: ficha con movimientos, una vacuna y un evento de la Manga; sin scroll de costado; la última columna no queda tapada por la pestañita IA; el Excel baja. Cerrar todo al terminar.
- [ ] **Step 3:** `CLAUDE.md` y la tarjeta de Trello (si Diego lo pide); commit.
