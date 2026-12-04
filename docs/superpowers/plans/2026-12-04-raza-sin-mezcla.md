# Wagyu y General nunca juntos, y el filtro de raza en toda la app (04/12/2026)

Pedido de Diego (04/12): los Wagyu están siempre aislados de lo General. Juntarlos
está **prohibido**, en las dos direcciones. El filtro T / G / R de la barra de
arriba vale en toda la app: **lo que no se ve no se toca**. Con T se ve todo y lo
Wagyu lleva una marca chica [W], sin exagerar.

## La regla

Un potrero vacío está libre. Cuando entra ganado, queda de esa raza hasta que
se vacía. Lo controla el servidor en `crearVersion` (`lotes.js`), el único lugar
por donde pasa toda foto de stock: mover (todas las formas, también el múltiple
paso por paso, entre campos y la Manga), entradas, cambio de categoría,
correcciones, procesos, planilla y asistente. Las vistas previas simulan con
`crearVersion`, así que el error sale antes de confirmar.

Mensaje: "En 8.1 hay General: no se pueden juntar con Wagyu" (código
`RAZAS_JUNTAS`).

## Decisiones de Diego (04/12)

1. **Embriones:** los terneros Wagyu pueden estar al pie de su madre General
   hasta el destete (única excepción). En el destete se separan.
2. **Cruzas:** en SAPSA no se usan toros ni semen Wagyu en vacas General. Sin
   excepción para los toros.
3. **La Manga:** misma regla. Una operación es toda Wagyu o toda General, y en
   la Manga nunca están las dos a la vez.
4. **Configuración:** se puede cambiar la raza de una categoría, salvo que algún
   potrero quede mezclado.
5. Los avisos de mezcla de razas no existen: es una prohibición.
6. Que el asistente y los Excel respeten el filtro: para después (Trello, IDEAS).

## Fases

### Fase 1: la regla en el servidor
- `razas.js`: `controlarRazas(db, { potreroId, lineas })`, que se llama desde
  `crearVersion`. Si las líneas con cabezas tienen las dos razas, da 400, salvo
  la excepción 1: los lotes Wagyu son crías al pie de madres que están en esa
  misma foto (`lote_madres` o el rol CRIAS de un proceso abierto).
- `PATCH /categorias/:id` con `raza`: 400 si con la raza nueva algún potrero
  queda mezclado ("Cambiar la raza mezclaría 8.1 y 12").
- `scripts/invariantes.mjs`: control nuevo "potrero con Wagyu y General".
  Correrlo en Render y en Railway antes de publicar.
- Tests: mover, parte, sumar, múltiple, entre campos, Manga, compra, cambio de
  categoría, parición de embriones (permitida), destete (separa), Configuración
  y planilla.

### Fase 2: elegir potreros y lotes (pantallas para hacer)
- Cada selector de potrero dice lo que tiene: la categoría, la cantidad y [W].
- Con G o R: solo los potreros de esa raza y los vacíos (origen y destino).
  Con T: todos. Los destinos de la otra raza van en gris, con el motivo
  ("tiene Wagyu").
- El "+", Mover, Movimiento múltiple, Entre campos, Registrar (categorías de esa
  raza), Anotar evento (los lotes de esa raza) y Nuevo proceso (vientres de esa
  raza).

### Fase 3: pantallas para ver
- Operaciones (la lista y la Manga de arriba), Procesos (tablero y lista: un
  proceso aparece si tiene lotes de esa raza y cuenta solo esas cabezas),
  Corrales del feedlot (el servidor ya acepta `?raza=`) y la ficha del lote
  (aviso si no es de la raza elegida).

Hecha (04/12). Cambios sobre el plan: con el filtro puesto y sin procesos de
esa raza, la lista dice "No hay procesos con ganado Wagyu." (antes decía
"Todavía no hay procesos abiertos", que no era cierto). Los corrales se filtran
en la pantalla (un corral nunca tiene las dos razas).

## Publicar

Railway no tiene todavía la raza (lo comprobé el 04/12 con la app publicada).
Antes de subir: suite completa del servidor, `scripts/razas-juntas.mjs` en
Render y Railway (que no haya potreros mezclados), `invariantes.mjs` en Railway
y el OK de Diego.
