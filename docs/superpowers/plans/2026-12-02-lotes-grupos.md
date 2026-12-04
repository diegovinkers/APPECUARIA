# Lotes con número fijo, repartidos en grupos (02/12/2026)

Encargo: "Lotes: número fijo, una categoría por lote y sin lotes nuevos en cada movimiento" (02/12), con la
respuesta de Diego a la fase 0. Reemplaza la regla del 02/12 "separar = lote nuevo con su número"
(`docs/PECUARIA.md` §10) y las reglas 2c y 4 del encargo.

Marcas: [C] confirmado en el código, [S] supuesto, [A] a averiguar.

**Estado: plan para aprobar. No se empieza la fase 1 sin el OK de Diego.**

## Las reglas (decididas por Diego, 02/12)

1. **El número del lote no cambia nunca.** "26-122": la zafra en que nació el lote (1/7 al 30/6) y su número.
   El lote es el **origen** de esos animales: después se va a comparar cómo salió cada lote según sus madres
   y sus padres.
2. **Un lote nace solo con una entrada:** una compra o un traslado desde afuera, o un **nacimiento**. Mover,
   llevar a la Manga, apartar, cambiar la categoría, destetar o anotar un evento **no** crean lotes.
3. **El lote está repartido en grupos.** Un grupo es **lote + lugar + estado en el proceso + categoría**. Dos
   grupos se juntan solos solo si coinciden las cuatro cosas. Ejemplos: "26-122 · Novillos · 300" y
   "26-122 · Terneros · 200"; "26-122 · Preñadas · 80" y "26-122 · Vacías · 20" en la Manga.
4. **La categoría es del grupo, no del lote.** Si cambia la categoría de una parte, esa parte pasa a ser otro
   grupo del mismo lote. Si cambia todo el grupo, el grupo cambia de categoría. Con o sin bastón (opcional):
   sin bastón, por cantidad de cabezas.
5. **Dos lotes distintos nunca se juntan**, aunque estén en el mismo potrero: quedan como dos grupos.
6. **Separar animales de lotes distintos que estaban mezclados:** solo en la Manga y con el bastón
   (obligatorio). Ver la pregunta P1: el bastón todavía no existe.
7. **Estado reproductivo:** lo dice el proceso (parida, preñada, vacía), no la categoría (23/11 y 02/12).
   No hay categoría "Vacas con cría". Los terneros son cabezas, como hoy (DICOSE los cuenta).
8. **Lote de terneros:** nace al parir, con el número de la zafra en que nacen. Un lote de terneros por
   potrero de parición. Guarda de qué lotes de madres viene: si en el potrero había un solo lote de vacas,
   el vínculo es exacto; si había más, queda vinculado a todos y marcado "origen mixto" (no se inventa un
   reparto).
9. **Destete:** las vacas siguen con su número. Los terneros ya tienen el suyo desde que nacieron: se separan
   en la Manga, se caravanean, se pasa el bastón y quedan como grupos de su lote con su categoría
   (Terneros, Terneras).
10. **Etiquetas al lado del número**, nunca dentro: "26-122 · Novillos · punta · Cría propia". Hasta que se
    conteste la tarjeta de Trello "Tandas de parición": categoría, estado del proceso, aparte (punta / medio /
    cola) y origen de la partida. La tanda (cabeza / cuerpo / cola) llega con esa tarjeta.

## Cómo se hace (opción A, aprobada)

- **El renglón de la tabla `lote` pasa a ser el grupo.** Ya tiene un lugar (potrero o Manga con su
  operación), una categoría, sus roles en los procesos (`proceso_lote`), su peso, sus días en el potrero, su
  entrada al corral y su aparte [C]. Los 9 lugares que escriben fotos y los 17 que las leen no cambian.
- **El lote es la raíz** (`raiz_id` null): guarda la zafra, el número y el apodo. Un grupo nuevo apunta a su
  lote con `raiz_id`, **no gasta número** y se muestra con el del lote. La raíz sigue siendo el lote aunque
  su propio renglón quede sin animales (cerrado).
- **En la base:** `zafra_id` y `numero` quedan solo en los lotes (los grupos, en null); el nombre único por
  estancia y el (zafra, número) único pasan a valer solo para los lotes (índices parciales). La regla y los
  avisos de mezcla siguen por grupo.
- **Juntar solo:** al llegar a un lugar donde ya hay un grupo del mismo lote, con la misma categoría y el
  mismo estado en los procesos (y en la Manga, de la misma operación), se suma a ese grupo. Peso: el promedio
  ponderado (como hoy al sumar). Días en el potrero: los del que estaba antes. Aparte distinto: el grupo
  queda sin aparte (el historial lo conserva) [S].
- **Sumar a otro lote se va** del "+", de la Manga y del asistente: dos lotes nunca se juntan. Lo ya cargado
  con "sumar" queda como está en el Historial.

## Qué cambia en cada lugar (fase 1, servidor)

| Lugar | Hoy | Con la regla |
|---|---|---|
| Mover una parte (`movimientos.service.js`) | lote nuevo con número, o sumar a otro lote | grupo del mismo lote (o se suma al grupo igual del destino) |
| Mover con otra categoría (lote nuevo) | lote nuevo | grupo del mismo lote con la categoría nueva |
| Cambio de categoría de todo el lote | el lote cambia de categoría [C] | el grupo cambia de categoría (si hay un grupo igual en el lugar, se suma) |
| Manga: llevar, sacar, apartar (`operaciones.service.js`) | lote nuevo con número | grupos del mismo lote |
| Entre campos | lote nuevo si va una parte | grupo del mismo lote en la otra estancia |
| Procesos: reparto, tandas, ecografía, paridas, engorde (`procesos.service.js`, `parteFamilia`) | lote nuevo con número | grupo del mismo lote con su estado |
| Parición: terneros | un lote por proceso, mes y potrero ("Terneros/as \<mes\>") | **un lote por potrero de parición** (zafra del nacimiento); un grupo por mes y estado; vínculo con los lotes de madres (regla 8) |
| Destete | los terneros a otro potrero; en algunos casos, lote nuevo | los grupos de terneros cambian de lugar y de categoría (Terneros / Terneras), sin lote nuevo; las vacas siguen con su número |
| Entradas: compra, traslado desde afuera | lote nuevo o sumarse a uno que ya está | siempre lote nuevo (P3) |
| Nacimiento suelto (desde el "+") | lote nuevo o sumarse | al lote de terneros de ese potrero en la zafra, o uno nuevo |
| Planilla y corrección de stock | lote nuevo si no existe | igual (son cargas y ajustes) |
| Asistente (`acciones.js`) | "lote_nuevo" y "sumar" | sin esas opciones; elige el grupo por lote + potrero |

**Vínculo de los terneros con sus madres** (regla 8): tabla nueva `lote_madres` (lote de terneros, lote de
madres, `mixto`), que se llena en cada nacimiento con los lotes de vacas que había en el potrero ese día.

**Tests** (en todos, las cabezas por potrero y por categoría tienen que dar igual que antes, y se corre
`invariantes`):
- llevar 100 de 500 a la Manga y volver (vuelven a ser un solo grupo);
- llevar 100 a otro potrero (mismo número, dos grupos);
- juntar dos grupos (iguales: uno solo; con otra categoría o estado: dos);
- cambio de categoría de todo un grupo y de una parte (sin lote nuevo);
- dos lotes distintos en el mismo potrero no se juntan;
- parición en un potrero con un lote de vacas (exacto) y con dos (mixto);
- destete de los terneros de un proceso (grupos Terneros / Terneras del mismo lote, vacas con su número);
- revertir cada una de las anteriores (vuelve exacto, sin gastar números).

Tests que cambian: `pecuaria-nombres-lote`, `pecuaria-familia`, los de procesos y operaciones que esperan
un número nuevo en cada parte.

## Fase 2: pantallas

- **Potreros:** el lote en cada potrero con sus cabezas ("26-122 · 100 cab").
- **Ficha del potrero:** "Lotes hoy" por grupo, con sus etiquetas.
- **Ficha del lote:** el total, dónde está cada grupo (potrero, categoría, estado, cabezas, peso, días) y,
  en un lote de terneros, de qué lotes de madres viene ("origen mixto" si corresponde).
- **Historial:** "26-122: 100 de P8 a P12". Los movimientos viejos de una parte muestran el número del lote.
- **El "+" (Mover):** sin "lote nuevo" ni "sumar a otro lote"; "cambiar la categoría de los que van" como
  opción. Se va el cartel "forman un lote nuevo".
- Recorrida a 375 y 1280 px, con capturas.

## Fase 3: pasar lo ya cargado (Render primero)

1. Cada parte (`raiz_id` no null) pasa a ser un grupo de su lote: deja su número y muestra el del lote.
2. P4: los lotes creados al mover "como lote nuevo" (sin `raiz_id`) también se cuelgan del lote del que
   salieron (sale del movimiento que los creó).
3. Los grupos del mismo lote que hoy están juntos con la misma categoría y el mismo estado se suman en una
   foto de hoy. Las fotos viejas no se tocan: el historial queda igual.
4. El número de antes queda en la auditoría. Los números que quedan libres no se vuelven a usar.
5. Control antes y después: cabezas por potrero y por categoría, e `invariantes`.
6. Primero el conteo en Render y en producción (pendiente, lo hacemos con Diego). Railway no se toca sin su OK.

## Entore: diagnóstico (no se construye sin el OK)

Lo que ya se guarda [C]:
- **Qué lotes de vacas entraron:** `proceso_lote` (cada lote o parte, con su rol y desde cuándo) y el ancla
  del inicio o de cada tanda. Con la opción A, cada grupo apunta a su lote: alcanza.
- **Toros de un entore:** la tabla `toro` (identificación libre: caravana, número o nombre) y
  `proceso_toro` (en qué potrero estuvo cada toro, desde y hasta).
- **Embriones:** `embriones { usados, detalle }` en el ancla; "detalle" es texto libre.
- **Terneros → proceso:** cada nacimiento guarda el proceso (`movimiento.proceso_id`) y el lote de las madres
  que se eligió (`lote_madres_id`, uno solo por movimiento). El lote del mes queda en el proceso con rol CRIAS.

Lo que falta:
1. **`raiz_id` no sirve para la genealogía:** dice de qué lote es un grupo, no quién es la madre. El vínculo
   madres → terneros va en `lote_madres` (fase 1, regla 8).
2. **Toros por grupo de vacas:** no hay un vínculo directo. Se puede deducir (el toro estuvo en el potrero X
   del 1/11 al 30/1, y ahí estaban estos grupos), pero un toro que se mueve a mitad del entore lo complica.
   Propuesta: guardarlo al asignar el toro, con los lotes de vacas que había en su potrero.
3. **Los toros son opcionales:** hoy un entore se puede cargar solo con "3 toros", sin identificar cuáles
   [C]. Para guardar la caravana de cada toro, hay que pedirla. ¿Obligatoria?
4. **Inseminación (IATF):** no se guarda el toro ni la pajuela usada. Falta el dato.
5. **Embriones:** "de cuáles" es texto libre; para comparar, tendría que ser un dato con forma (padre, madre,
   partida) [S].
6. **Terneros → entore:** se puede deducir del proceso del nacimiento. En un potrero con dos procesos, el
   lote de terneros del potrero es uno solo (regla 8): queda vinculado a los dos, como el "origen mixto".

## Preguntas para Diego (antes de la fase 1)

- **P1. Separar lotes mezclados sin bastón.** El bastón todavía no tiene código y no hay caravanas por
  animal [C]: hoy la app no puede saber de qué lote es cada animal. Mientras no exista, ¿qué hace la app
  cuando querés sacar un lote (o una parte) de un potrero donde hay otro lote?
  - (a) Recomendado: solo por la Manga, con un aviso "26-122 está con 26-130 en P8". El bastón
    obligatorio se suma cuando exista.
  - (b) Lo deja hacer derecho, solo con el aviso.
  ¿Vale solo cuando los dos lotes son de la misma categoría (si son vacas y novillos se separan a ojo)?
- **P2. Terneros por mes.** Un lote por potrero de parición, pero las sugerencias del proceso (nuevo entore,
  destete) van por mes de parto [C]. Recomiendo: un lote por potrero, con un grupo por mes (el mes es parte
  del estado en el proceso). ¿Va?
- **P3. Entradas.** ¿Una compra o un traslado siempre forman un lote nuevo, o una segunda llegada de la
  misma compra puede sumarse al lote de la primera? Recomiendo: siempre nuevo por ahora; lo de los camiones
  queda para la compra con varias llegadas.
- **P4. Lo ya cargado "como lote nuevo".** Los lotes que nacieron al mover con otra categoría no tienen
  `raiz_id`, pero el movimiento dice de qué lote salieron. ¿También pasan a ser grupos de ese lote
  (pierden su número)? Recomiendo que sí: el lote es el origen.

## Ideas para después (no se construyen)

- Comparar los resultados por lote de vacas y grupo de toros: peso al destete, % de destete y tanda de
  nacimiento ("este entore destetó 20 kg más").
- Con inseminación, separar los hijos de la inseminación de los del repaso por la fecha de nacimiento
  (unos 280 días después).
- Una compra con varias llegadas en el mismo lote (P3).
- Un "deshacer junta" para separar grupos que se juntaron por error.
