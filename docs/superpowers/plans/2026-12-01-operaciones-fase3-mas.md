# Operaciones, fase 3: el "+"

> 01/12/2026. Diseño: `docs/superpowers/specs/2026-11-30-operaciones-design.md` §6.2, §6.3 y §7.1. Fases 1 y 2 hechas (servidor).
> Se hace de corrido con las fases 4 a 6 (Diego, 30/11): commit al terminar, sin push.

## Qué entra

1. **La pregunta "¿Por la Manga o derecho?"** en el "+":
   - **Mover, cambio de categoría y las salidas** (venta, muerte…): después de elegir el lote. Si el lote ya está en la Manga, no pregunta.
   - **Entradas** (compra, nacimiento, traslado): antes del potrero. "Por la Manga" no pide potrero.
   - **Entre campos, múltiple y corrección**: no preguntan (§6.4, §6.11).
   - **Feedlots**: no preguntan (no tienen Manga).
   - Arranca marcada la última respuesta de ese celular (`localStorage` `por-manga`).
   - Si la estancia tiene operaciones abiertas, "Por la Manga" ofrece "Operación nueva" o "Sumar a la #45 · Vacunación".
2. **Operaciones abiertas arriba del "+"**: una tarjeta por operación con animales en la Manga ("#45 Vacunación · en la Manga hace 3 d · 120 Terneros"). Tocarla abre la ficha de la operación (`/pecuaria/operaciones/:id`, la arma la fase 4).
3. **El primer paso por la Manga** (`MoverPage` con `?manga=1`, `&operacion=` y `&sigue=`): cuántos, peso, fecha, pasto al salir. Sin "A dónde van": van a la Manga. Al confirmar sigue solo con lo que se eligió en el "+", ya en la Manga:
   - mover → Mover desde la Manga (sacar a un potrero o apartar ahí);
   - cambio de categoría → Cambiar categoría en la Manga;
   - venta, muerte… → esa salida desde la Manga.
4. **Desde la Manga**: la Manga va primera en la lista de potreros del "+" (mover, categoría, salidas) y de Anotar evento cuando tiene animales. Mover desde la Manga ofrece "apartar acá" (un lote nuevo en la Manga). Al terminar un paso con la operación todavía abierta, el aviso dice cuántos quedan en la Manga.
5. **Entradas por la Manga** (`RegistrarPage` con `?manga=1&campo=`): las líneas forman lotes nuevos en la Manga.
6. **Eventos por la Manga**: en Anotar evento, al revisar, "¿Por la Manga o derecho?" (no si los lotes ya están en la Manga, ni en un feedlot, ni en un evento de un proceso). Por la Manga, el servidor lleva los lotes elegidos enteros a la Manga (un paso) y anota el evento ahí (otro paso), en una sola transacción.
7. **Pestaña Procesos** en el "+": Inseminación (IATF), Entore y Transferencia de embriones → `/pecuaria/procesos/nuevo?modalidad=IATF|TOROS|TE`; `NuevoProcesoPage` arranca con esa modalidad.

## Servidor (lo que falta para las pantallas)

- `GET /campos/:id/potreros?conManga=1` y `GET /potreros?conManga=1`: la Manga primera de su estancia, solo si tiene animales. Cada lote de la lista suma `operacionId`.
- `POST /eventos-registro(/vista-previa)` con `porManga` (y `operacionId` para sumar a una abierta): `eventoPorManga` en `operaciones.service.js`. La vista previa suma `manga: { lotes, cabezas }`, el aviso de la Manga ocupada y los errores (ya en la Manga, de un proceso, feedlot).
- La respuesta de mover suma `loteDestinoId`, `potreroDestinoId` y `enManga` (cabezas de la operación que quedan en la Manga).

## Tests

- Servidor: `pecuaria-operaciones-mas.test.js` (lista con la Manga, evento por la Manga con el stock que cuadra, sumar a una abierta, errores, respuesta de mover).
- Front: `manga.test.js` (puro), más en `Marco.test.jsx` (la hoja), `MoverPage.test.jsx`, `EventoPage.test.jsx`, `NuevoProcesoPage.test.jsx`.

## Qué no entra (fase 4)

La página Operaciones, la ficha de la operación, la Manga en Potreros, Historial con el entre campos en una fila, sacar "Procesos" de la barra de abajo y "+ Nuevo" de Procesos.
