# Idea: tandas de parición (cabeza, cuerpo y cola) para ubicar a los terneros grandes

> **Estado: IDEA, sin decidir.** Charlada entre Diego y Claude Code el 27/11/2026. **Reescrita el 02/12/2026** con las palabras que decidió Diego en la Fase 0 de partidas (G15, `docs/DIAGNOSTICO_LOTES_PARTIDAS.md`) y con lo que ya trae la fase 1 de partidas. Todavía no hay plan ni código. Antes de hacer nada, Diego contesta las preguntas de abajo; después se arma un plan por fases y se espera su OK.

---

## Lo que quiere Diego (en sus palabras)

> Tener bien identificados a los terneros. A medida que nacen, los primeros en nacer en promedio son los primeros en quedar grandes al año que viene; los segundos estarán en la media, y los últimos serán los chicos. Quiero poder poner una opción "ternero grande" y que figuren los potreros que tienen terneros grandes.

## Las palabras (decisión de Diego, 02/12, G15)

Son dos cosas distintas y cada una tiene sus palabras:

| Palabras | Quieren decir | Se sabe por |
|---|---|---|
| **Cabeza / cuerpo / cola** | **Cuándo:** la preñez de la vaca en la ecografía y, después, la tanda de terneros que nace de ella | La ecografía (mes esperado de parto) y la fecha de nacimiento |
| **Punta / medio / cola** | **Tamaño:** cómo se apartan los animales de una zafra (grandes, medianos, chicos) | El aparte, a ojo o por peso |

En general la cabeza de parición termina siendo la punta al año siguiente, pero no siempre: por eso son dos datos y no uno. Lo que pidió Diego ("dónde están los terneros grandes") se contesta con los dos: primero por **cuándo nacieron** (sale solo) y, después del aparte, por **tamaño** (lo anota el encargado).

## Lo que ya existe (o trae la fase 1 de partidas)

- **Partidas** (fase 1, 02/12): cada lote sabe de qué partidas son sus animales. Un nacimiento crea una partida **NACIDO** con su zafra y su **fecha real de nacimiento**. Con eso, la tanda (cabeza / cuerpo / cola) de los terneros nacidos en la app **se puede calcular sola**, sin marcar nada en el lote.
- **Parición dentro de un proceso:** los terneros van a un lote por mes ("Terneros/as sep-2027"), en la categoría Terneros/as. La ecografía ya separa las preñadas por mes esperado de parto: de ahí sale la cabeza / cuerpo / cola de la vaca.
- **Lo ya cargado** (la planilla): no tiene fecha de nacimiento. Es "existencia inicial"; la carga firme puede anotar la zafra si se sabe. Lo único parecido a un tamaño son las categorías Terneros chicos y Terneras chicas (de CIGAM).
- **Aparte** (punta / medio / cola): decidido para la fase 2 de partidas (tabla de apartes con su historial). Ahí se anota el tamaño.
- **Filtros de Potreros y buscador del "+":** el lugar natural para "mostrame dónde están los grandes".

## Cómo lo pensamos ahora

1. **Cuándo (cabeza / cuerpo / cola) no se marca: se calcula.** Sale de la fecha de nacimiento de cada partida.
   - Corte propuesto: ciclos de 21 días (un celo) desde el primer nacimiento de la zafra en esa estancia. Los primeros 21 días son cabeza, los 21 siguientes cuerpo, el resto cola. Los días, configurables (como los plazos de Procesos).
   - Un lote con animales de varias tandas muestra las cabezas de cada una ("30 cabeza y 10 cuerpo"), igual que la etiqueta de partidas ("30 del 26 y 10 del 27").
   - Como va con la partida, acompaña al animal: si el ternero pasa a vaquillona o a novillo, sigue siendo "cabeza del 26".
2. **Tamaño (punta / medio / cola) se anota en el aparte** (fase 2 de partidas), por lote, con fecha. Al repartir un lote, cada parte se lleva lo suyo.
3. **Para encontrarlos:**
   - un filtro en Potreros ("Tanda: cabeza / cuerpo / cola" y, después del aparte, "Tamaño: punta / medio / cola");
   - lo mismo al elegir qué mover en el "+";
   - en la tabla, una etiqueta chica en cada potrero.

## Preguntas para Diego (antes de empezar)

1. **El corte de la tanda:** ¿21 días (un celo) está bien, o se usa el mes de nacimiento (como ya separa la parición)?
2. **Lo ya cargado** (sin fecha): ¿queda "sin tanda" hasta el aparte, o los "Terneros chicos" de la planilla pasan a ser "cola"?
3. **¿Hasta cuándo importa?** ¿Hasta el destete, hasta el primer entore de las vaquillonas, o hasta la venta? (Como va con la partida, se puede ver siempre; la pregunta es dónde mostrarla.)
4. **¿Dónde se quiere ver?** ¿Alcanza con el filtro en Potreros y en el "+", o también en el Resumen (cuántos de cabeza, cuerpo y cola hay de cada categoría)?
5. **¿Tres grupos o dos** en el tamaño? Punta / medio / cola, o solo punta / cola.

(Ya contestadas por las decisiones del 02/12: los nombres en pantalla son "cabeza / cuerpo / cola" para cuándo y "punta / medio / cola" para tamaño; la mezcla de tandas en un lote no se bloquea, se muestra.)

## Cuando se retome

1. Leer `CLAUDE.md`, `docs/PECUARIA.md` §11 (partidas) y esta nota.
2. Con las respuestas de Diego, escribir un diseño corto en `docs/superpowers/specs/` y un plan por fases en `docs/superpowers/plans/`.
3. Esperar el OK de Diego antes de escribir código.

Probablemente, las fases serían:
- la tanda calculada desde la partida (puro, con sus tests) y el plazo configurable;
- el filtro en Potreros y en el "+";
- el tamaño, cuando esté el aparte (fase 2 de partidas);
- el Resumen, si Diego lo pide.

Solo datos ficticios en código, seed y tests (regla de confidencialidad).
