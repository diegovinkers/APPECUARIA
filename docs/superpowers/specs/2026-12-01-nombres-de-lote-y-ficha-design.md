# Nombres de lote sin potrero ("Lote 12") y la ficha del potrero más prolija

> 01/12/2026. Pedido de Diego después de probar la ficha nueva en el celular. Diseño corto, decidido en el chat.

## Para qué

Hoy el nombre de un lote lleva el potrero donde nació ("8.1 · Terneros chicos", "Terneros 8.1 · P2", "P 9 · Vacas · vacías"). Cuando el lote se mueve, el nombre sigue diciendo el potrero viejo y confunde. Lo mismo pasaría con la categoría si fuera en el nombre (los terneros se destetan y pasan a novillos). Además, cambiar el nombre desde la tabla de la ficha del potrero desarma la tabla en el celular.

## Qué se hace

### 1. El nombre del lote es un número: "Lote 12" (opción A, elegida por Diego)

- Cada lote tiene un **número** que no cambia nunca: ni al moverse, ni al cambiar de categoría, ni al pasar a otra estancia. Es **único en toda la app** (no por estancia), así un viaje entre estancias no lo renombra.
- El nombre automático es **"Lote 12"**. Las partes de un lote (familia): **"Lote 12-a"**, **"Lote 12-b"**… (antes "· P2", "· Manga").
- Lo que no es un lugar se queda como agregado, porque sirve: "Lote 12-a · vacías", "Lote 12-a · engorde", "Lote 12-a · IATF 01/08", y los terneros de un mes de parición "Lote 15 · sep-2027". Nunca el nombre de un potrero ni de la Manga.
- En las pantallas se muestra **junto con la categoría de hoy** donde no esté ya al lado: "Lote 12 · Terneros chicos". La categoría sale del dato del lote, así que nunca queda vieja.
- **Apodo:** se puede cambiar el nombre a mano ("Vacas del bajo"). Se muestra en lugar de "Lote 12", y el número sigue a la vista chico ("Vacas del bajo · Lote 12").
- **Lo ya cargado se renombra de una vez** (también en producción, con la migración al arrancar): los lotes raíz reciben su número en el orden en que se crearon; las partes, la letra en el orden en que se crearon dentro de su familia. El nombre de antes queda guardado (`nombre_anterior`) para buscar o volver atrás. Las partes viejas pierden su agregado ("· vacías"): el estado lo sigue diciendo el proceso.

### 2. Cambiar el nombre: en la ficha del lote, no en la tabla

- Se va el ✎ de la tabla "Lotes hoy" de la ficha del potrero (tocar el nombre sigue llevando a la ficha del lote).
- En la ficha del lote, menú ⋯ → "Cambiar el nombre", con un formulario como los de la ficha del potrero. Pide `pecuaria:CREAR` (como hoy). Vacío = vuelve a "Lote 12".

### 3. La ficha del potrero, más prolija

- Los números de hoy (cab, kg, cab/ha, valor) en **un solo renglón**, más chicos. "Valor" no aparece si no hay precio.
- Se va el renglón "con ganado hace N días" (lo dicen los Días de los lotes). El pasto y la lluvia quedan en un renglón corto.
- En la tabla Historial, el **nombre del evento entero** (no se corta); la marca "en la Manga · Op. #N" va en el renglón de abajo.
- Todo lo de arriba más compacto, para que la tabla Historial quede más arriba.

## No entra

- Cambiar cómo se llaman las categorías o los procesos.
- La cronología de usos de suelo y el área por período (siguen para después).
- Pasto y lluvia como filas del Historial (tarjeta de Trello aparte, a decidir).

## Enfoques considerados

- **A. Solo el número ("Lote 12"), la categoría al lado tomada del dato (elegido).** El nombre no puede quedar viejo.
- **B. Categoría y número, actualizado solo ("Terneros 12" → "Novillos 12").** Se reescribe en cada cambio de categoría; un mismo lote cambia de nombre con el tiempo.
- **C. Categoría y fecha ("Terneros nov-2026").** Útil para la edad, pero para lo cargado de la planilla la fecha es la de la carga.
- **D. Sin nombre, "categoría en potrero" calculado.** Dos lotes iguales en el mismo potrero no se distinguen.
- **E. Potrero en el nombre, actualizado al mover.** El historial se vuelve difícil de seguir.

## Decisiones de Claude (para revisar)

- Número **global** con una secuencia de PostgreSQL (`lote.numero`), no por estancia: dos altas a la vez no chocan y un viaje entre estancias no renombra.
- Las partes comparten el número de la raíz y llevan letra (a…z, después aa, ab…).
- Nada en la app busca lotes por el nombre (la importación busca por potrero y categoría; los procesos por rol y mes): renombrar no rompe nada. El nombre sigue siendo único por estancia (`nombreOcupado`).
- Dónde se agrega la categoría al lado del nombre: donde hoy el nombre se ve solo (título de la ficha del lote, listas para elegir lote en el "+", en Anotar evento y en los procesos, la Manga en Operaciones). Donde ya hay columna o texto de categoría, no se repite.

## Lo que decide quien lo construye

- La forma exacta de la migración (SQL o un paso en `runSeed` como `envolverLoYaCargado`) mientras sea de una sola vez y no toque lotes ya renombrados.
- Los textos del formulario de nombre.
- Tests: servidor (nombres nuevos al crear, al partir, al entrar por la Manga y entre campos; la migración; apodo y volver al automático) y front (la ficha sin ✎, el menú del lote, los números en un renglón, el evento sin cortar).
