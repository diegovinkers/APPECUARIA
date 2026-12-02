# Revertir: cómo funciona hoy y qué cambia (fase 4 de las mejoras de diseño)

Escrito el 02/12/2026, antes de programar la fase 4.

## Cómo funciona hoy

Hay cinco maneras de deshacer algo. Cada una tiene su botón y su regla.

| Qué se deshace | Desde dónde | Regla de hoy |
|---|---|---|
| Un movimiento suelto (derecho, un paso) | Historial: ícono en la fila o botón "Revertir" del cuadro | Solo si en el potrero de origen y en el de destino no pasó nada después. |
| Un movimiento múltiple o un entre campos | Historial (la fila del evento) | Entero, nunca un paso. Lo mismo: nada después en sus potreros. |
| Una operación por la Manga | Ficha de la operación: "Revertir toda la operación" y "Anular el último paso" | Revertir = entera. Anular el último paso = solo el último. Nada después en los potreros ni en los lotes de la Manga. |
| Un evento (pesada, vacuna, recuento) | Historial → Eventos: "Anular" (de un lote o de toda la carga) | Lo que no cambió el stock, siempre. Una pesada o un recuento, solo si el potrero no cambió después. |
| Una carga de un proceso | La ficha del proceso: "Anular" en "Lo que se cargó" | Solo desde el proceso, nunca desde Historial ni la operación. |

Lo que ya se cumple:

- **No se borra nada.** Revertir crea una operación "Reversión" con los movimientos al revés. El original queda marcado como revertido. Un evento anulado queda con `anulado`, quién y cuándo.
- **No se revierte un paso suelto** de un múltiple, un entre campos o una operación por la Manga: va la operación entera. La excepción es "Anular el último paso" de la Manga.
- **Si pasó algo después, no deja.** El mensaje dice el potrero ("Después de este movimiento hubo otros cambios en P 9: no se puede revertir. Corregilo con un movimiento nuevo"), pero no dice qué operación fue ni deja ir a ella.

Lo que falta o confunde:

1. **No se pide motivo.** La confirmación es el cartel del navegador ("¿Revertir?"). No queda escrito por qué se revirtió.
2. **La reversión es una fila aparte en Historial** ("Reversión"), además de la original tachada a medias con la marca "revertido". Son dos filas para un mismo hecho.
3. **El revertir está en la tabla** (ícono en cada fila): un toque de más en el celular y sale el cartel.
4. **Cuando no se puede, no dice cuál va primero.** Dice el potrero, no la operación que hay que revertir antes.
5. **Corregir un número chico** (un peso, un conteo) obliga a revertir todo y volver a cargar, o a hacer una corrección de stock. Esa corrección es solo del superadmin, va con motivo y desde la ficha. El servidor ya sabe decir "esto corrige a aquello" (`corrigeAId`, desde la fase 1 de Partidas), pero no tiene pantalla.

## Qué cambia

Tocar una fila de Historial abre una **página de detalle**, como la ficha del potrero, no el cuadro de ahora. Al volver, Historial queda donde estaba: mismos filtros y mismo scroll. El revertir sale de la tabla y va solo en esa página.

| Regla | Hoy | Después |
|---|---|---|
| a) Se revierte la operación entera, nunca un paso | Ya es así (salvo "Anular el último paso" de la Manga, que queda). | Igual. La página muestra todos los pasos que se van a deshacer antes de confirmar. |
| b) Solo la última operación de esos lotes | Ya controla, pero solo dice el potrero. | Si no es la última, avisa cuál va primero, con su fecha y un enlace: "Primero revertí la #52 (Cambio de potrero, 30/11), que movió estos animales después". |
| c) No se borra: queda tachada "revertida", con quién, cuándo y por qué | No se borra, pero no hay "por qué" y la reversión es otra fila. | **Motivo obligatorio** al revertir. La fila original queda tachada con "revertida". En el detalle: quién, cuándo y el motivo. La reversión ya no es una fila aparte. |
| d) Errores chicos se corrigen sin revertir, y la corrección queda | Solo con la corrección de stock del superadmin. | En la página: "Corregir el peso" (una pesada, el peso de un movimiento) y "Corregir el conteo" (un recuento). Queda una corrección que dice qué corrige, quién, cuándo y por qué. El dato original se sigue viendo, tachado. |

Confirmación: una ventana de la app (no el cartel del navegador). Dice qué se deshace ("Vuelven 120 Terneros de P 9 a la Manga y de la Manga a P 9") y pide el motivo.

Permisos: sin cambios. Revertir pide ANULAR. Una operación de varias estancias, solo quien ve todas.

## Preguntas antes de programar (contestadas por Diego el 02/12/2026: las tres, lo recomendado)

1. **Corregir sin revertir (d):** ¿lo puede hacer quien tiene CREAR (el capataz) o solo quien tiene ANULAR? Recomiendo ANULAR, igual que revertir.
2. **Qué se corrige:** propongo solo el peso y el conteo de cabezas de un evento, y el peso de un movimiento. Corregir las cabezas de un movimiento cambia dos potreros: eso sigue siendo revertir.
3. **"Anular el último paso" de la Manga:** ¿queda como está, en la ficha de la operación? Recomiendo que sí: sirve mientras la operación está abierta.

## Una prueba por regla

- **a)** Revertir una operación de 3 pasos deshace los 3, y no hay ruta para revertir un paso solo.
- **b)** Con una operación posterior sobre los mismos lotes, revertir la anterior da error y el error trae la operación que va primero (id, título, fecha).
- **c)** Sin motivo, da error. Con motivo, la original queda con revertida = sí, quién, cuándo y el motivo; la lista no trae la reversión como fila aparte.
- **d)** Corregir el peso de una pesada deja una corrección vinculada (`corrigeAId`), el stock con el peso nuevo, la original visible y la auditoría con el motivo.
