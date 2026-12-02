# Preguntas para los encargados (lotes, partidas y movimientos)

02/12/2026. Salen del encargo de lotes y partidas (Fase 0). El diagnóstico está en `docs/DIAGNOSTICO_LOTES_PARTIDAS.md`.

**Qué bloquea qué:** ninguna de estas preguntas bloquea la **base** (fase 1). La base la bloquean decisiones de Diego (cómo se guarda el stock, una categoría por lote, la regla de fechas y qué hace la planilla: diagnóstico G1, G2, G3 y G8); **ya están todas tomadas (02/12/2026)**, ver "Decisiones de Diego" en el diagnóstico. Las respuestas de abajo definen fases posteriores; la columna "Bloquea" dice cuál.

Hay preguntas que ya estaban en otras listas sin respuesta: se marcan con "(también en …)" para no preguntarlas dos veces.

## Destete y caravaneo

| # | Pregunta | Bloquea |
|---|---|---|
| 1 | ¿Cómo les dicen a las vacas que no vuelven a criar? ¿Y a las que sí? | Fase 3 |
| 2 | En el destete, ¿siempre se separan en esos dos grupos? | Fase 3 |
| 3 | ¿Los terneros se caravanean en el destete o antes? (también en `LOGISTICA_MOVIMIENTOS.md` §9, pregunta 5) | Fase 3 |
| 4 | ¿Qué fecha de nacimiento cargan en SNIG: la exacta, una aproximada o la estación? | Fase 3 (la base ya guarda "desde–hasta" y la certeza) |
| 5 | ¿Terneros y terneras siempre quedan en lotes separados después del destete? | Fase 3 |
| 6 | ¿Leen las caravanas con el bastón en el destete, en los apartes y al entrar a confinamiento? | Fase 2 y 3 |

## Lotes y apartes

| # | Pregunta | Bloquea |
|---|---|---|
| 7 | ¿Usan punta y cola por tamaño, por fecha de nacimiento o para las dos cosas? ¿Cómo le dicen al grupo del medio? | Fase 2 (el aparte) |
| 8 | ¿Se juntan terneros de dos zafras? ¿Por qué? | — (la base lo soporta; dice cuánto se va a ver la etiqueta) |
| 9 | ¿Se juntan animales nacidos en el campo con comprados? | — (ídem; define cuántas veces salta el aviso) |
| 10 | ¿Cuántas veces por año separan partes de un lote o juntan lotes? (también en `LOGISTICA_MOVIMIENTOS.md` §9, pregunta 6) | — |

## Reproducción

| # | Pregunta | Bloquea |
|---|---|---|
| 11 | ¿El veterinario informa cabeza, cuerpo y cola en la ecografía? ¿Separan las vacas así? | Fase 3 |
| 12 | ¿Cuántas pariciones hay por zafra y por estancia? ¿Hay parición de otoño? | Fase 5 |
| 13 | ¿Cómo usan los términos vaca parida, vaca en cría y vaca dando teta? (también en `PECUARIA.md` §9, "A averiguar" 1) | Fase 3 |
| 14 | ¿Cuánto dura la lactancia hasta el destete? (hoy la app supone 6 meses, editable) | Fase 3 |
| 15 | ¿Pueden leer las vacas por tandas en la ecografía (preñadas / vacías) y en el destete (con ternero / sin ternero)? | Fase 3 y 5 |

## Compras

| # | Pregunta | Bloquea |
|---|---|---|
| 16 | ¿Quién pacta las compras de ganado y quién las recibe (el puesto, no el nombre)? ¿Llegan en uno o en varios camiones? | Fase 4 |
| 17 | ¿El ganado llega con guía y lista de caravanas? ¿Se puede bajar de SNIG con sexo y fecha de nacimiento? | Fase 4 |
| 18 | ¿Al ingresar ganado comprado hay baños o tratamientos con días de por medio (garrapata)? | Fase 4 (y sanidad, que está fuera) |

## Planilla y campo

| # | Pregunta | Bloquea |
|---|---|---|
| 19 | ¿1 UG equivale a 380 kg de peso vivo? (también en `PECUARIA.md` §8, pregunta 3) | — Nota: la UG ya no se muestra en ninguna pantalla (decisión de Diego, 24/11), y en Render el parámetro vale 250. Sirve solo si vuelve. |
| 20 | ¿Qué es ESP? ¿Cómo se llama esa estancia? (también en `PECUARIA.md` §8, pregunta 2) | — |
| 21 | ¿Nos pasan la hoja "Moviminetos"? (también en `PECUARIA.md` §8, pregunta 5) | Fase 1 conviene tenerla: muestra qué movimientos registran hoy y con qué detalle |
| 22 | La fórmula de UG/ha de la planilla del 13/11 está rota: ¿cuál es la correcta? | — Igual que la 19: la app ya no muestra UG/ha. Se puede sacar de la lista. |
| 23 | ¿Hay señal de celular en los potreros y en la manga? (también en `LOGISTICA_MOVIMIENTOS.md` §9, pregunta 3) | Fase 6 (y su prioridad) |

## Bastón y balanza

| # | Pregunta | Bloquea |
|---|---|---|
| 24 | ¿Qué modelo de bastón usan? ¿Pesa o solo lee? (el encargo dice True Test XR2; confirmar. También en `PECUARIA.md` §8, pregunta 4) | Fase 2 |
| 25 | ¿Hay balanza? ¿En qué estancia y con qué indicador? | Fase 2 y 5 |
| 26 | ¿Pesan al destete o al entrar a confinamiento? | Fase 5 (kilos destetados por vaca entorada) |

## Preguntas que siguen abiertas de antes (no repetidas arriba)

- `LOGISTICA_MOVIMIENTOS.md` §9: número DICOSE por estancia (1), cómo baja hoy el archivo del bastón (2), cómo declaran al SNIG (4), aftosa como ancla del recuento anual (7), cada cuánto cuentan y qué diferencia aceptan (8), qué hacen si el bastón falla en un embarque (9), si les sirve el dato por animal (10).
- `PECUARIA.md` §9 "A averiguar": protocolo previo y toro de repaso en la IATF (2), cambios de categoría de la vaquillona que pare y de los terneros al destete (3), quién carga los toros (5).
- `docs/superpowers/prompts/2026-11-27-tandas-de-paricion.md`: 7 preguntas para Diego, pero con palabras que el glosario nuevo usa para otra cosa (diagnóstico G15; decidido el 02/12: cabeza/cuerpo/cola = cuándo, punta/medio/cola = tamaño; hay que reescribirla).
- DICOSE (decidido el 02/12: cada categoría con su línea de DICOSE): ¿en la declaración van terneros y terneras por separado? Hoy los terneros quedan "Terneros/as" sin sexo hasta el destete.
- Destete con 4 grupos (decidido el 02/12): confirmar con la pregunta 1 los nombres "Vacas de cría", "Vacas de invernada" y "Vacas CUT" (cría último ternero) y si así se usan en el campo.
