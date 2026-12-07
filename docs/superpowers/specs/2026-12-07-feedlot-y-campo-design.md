# Del campo al feedlot y del feedlot al campo

Propuesta del 07/12/2026. Fase 0: diseño, sin código.

## 1. El problema

Hoy cada feedlot es un campo aparte (CONFINAMIENTO: FEG y FELS), sin ningún vínculo con la estancia donde está. Por eso:
- Sacar terneros de un corral de FEG a un potrero de La Gateada solo se puede hacer con **Mover entre campos**. Ese camino está pensado para mandar ganado a otra estancia (con guía) y lo usan solo los encargados de todas las estancias. El capataz no lo ve.
- En el Historial y en las fichas queda como un "viaje EG ↔ FEG", igual que un traslado a El Rincón. No dice para qué entraron ni para qué salieron.
- Al salir no se cierra nada: no queda cuántos días estuvieron, con cuánto entraron, con cuánto salieron ni cuánto ganaron. Ese es justamente el resultado del corral.
- Si un lote vuelve a entrar al feedlot, conserva la fecha de entrada de la vez anterior (`entradaAlCorral` solo la carga si estaba vacía). Los días de encierre salen mal.

Mover de un potrero a otro no es lo mismo que mover de un potrero a un corral, o al revés. Entrar al corral es empezar un encierre, con un objetivo. Salir es terminarlo, con un resultado.

## 2. La idea

**El feedlot es de una estancia**, aunque se siga mostrando aparte (Resumen, Corrales y "Todos los feedlots" quedan como están). Con ese vínculo, la app ofrece dos acciones propias, distintas de "Mover de potrero":

- **Al feedlot**: de un potrero de la estancia a un corral de su feedlot.
- **Sacar a campo**: de un corral a un potrero de la estancia del feedlot.

Cada una pide su **motivo**, pide el **peso** (es lo que hace andar los números del corral) y muestra lo que cambia: al entrar, la salida probable; al salir, el **resultado del encierre**.

## 3. Todas las situaciones

| De | A | Cómo se hace | ¿Cambia? |
|---|---|---|---|
| Potrero de EG | Potrero de EG | Mover de potrero | No |
| Corral de FEG | Corral de FEG | Mover de potrero (en un feedlot dice "Mover de corral") | Solo el texto |
| **Potrero de EG** | **Corral de FEG** | **Al feedlot** (nuevo) | Antes: entre campos |
| **Corral de FEG** | **Potrero de EG** | **Sacar a campo** (nuevo) | Antes: entre campos |
| Corral de FEG | Manga de EG (pesar, vacunar) y después potrero | Sacar a campo **por la Manga** | Nuevo |
| Potrero de EG | Manga de EG y después corral | Al feedlot **por la Manga** | Nuevo |
| Corral de FEG | Venta, frigorífico | Salida → Venta (como hoy) | No |
| Corral de FEG | Muerte | Salida → Muerte (como hoy) | No |
| Corral de FEG | Potrero de otra estancia (ER) | Mover entre campos (como hoy) | No |
| Potrero de ER | Corral de FEG | Mover entre campos (como hoy) | No |
| Potrero de EG | Corral de FELS (feedlot de otra estancia) | Mover entre campos (como hoy) | No |

Para no tener dos caminos para lo mismo, **Mover entre campos deja de ofrecer el feedlot de la propia estancia** (y la estancia del propio feedlot) y avisa: "Para el feedlot de La Gateada usá *Al feedlot*".

## 4. Al feedlot, paso a paso

Se abre desde el "+" (en una estancia que tiene feedlot), desde la ficha del potrero o desde la del lote.

1. **¿De qué potrero salen?** y **¿qué lote?**: como en Mover. Solo los potreros de la estancia.
2. **¿Por la Manga o derecho?**: la misma pregunta de siempre (la Manga de la estancia). Por la Manga es lo normal si al entrar los pesan, vacunan o desparasitan: el evento se anota ahí, como en cualquier operación.
3. **La pantalla** (de arriba a abajo):
   - **¿Para qué entran?** (botones, obligatorio): Engorde / terminación · Recría · Suplementación (falta de pasto) · Cuarentena / sanidad · Otro (con texto).
   - **¿Cuántos?** (por defecto, todos).
   - **¿A qué corral?**: los corrales del feedlot con lo que tienen hoy ("C 3 · 98 Novillos 1-2 · día 64 · 31 cm/cab"). Los vacíos primero. Si en el corral hay otro lote, avisa: "Cada lote sigue con su fecha de entrada". Las reglas de raza (Wagyu y General nunca juntos) valen igual.
   - **Peso de entrada**: obligatorio para Engorde; en los demás motivos se recomienda, con el aviso "Sin peso, el corral no puede calcular cuánto ganan".
   - **Fecha** (hoy) y **pasto al salir** del potrero (opcional, como en Mover).
4. **Vista previa**: el potrero antes → después; en el corral, "Llegan 120 Terneros · entrada 07/12 · 180 kg · salida probable 06/04/2027".
5. **Confirmar**: va a la ficha del corral (o a la operación, si fue por la Manga).

Al llegar, el lote toma **siempre** la fecha y el peso de esta entrada (hoy los conserva si ya tenía).

## 5. Sacar a campo, paso a paso

Se abre desde el "+" (en un feedlot), desde la ficha del corral, desde la del lote o desde la tabla de Corrales (botón **Sacar** en los que están "Para salir" o atrasados).

1. **¿De qué corral?** y **¿qué lote?**: con los días, el peso de hoy (≈) y la etapa.
2. **¿Por la Manga o derecho?**: por la Manga si los pesan al salir.
3. **La pantalla**:
   - **¿Por qué salen?** (obligatorio): Terminó la recría · Vuelven a campo (no se adaptaron, cola) · Recuperación (enfermo, rengo) · Falta de lugar o de comida · Para reproducción (entore) · Otro.
   - Si eligen "Terminado para venta", la app lleva a **Salida → Venta** (no es un movimiento a campo).
   - **¿Cuántos?** Todos, o una parte. Con una parte, opcional: los más pesados (punta) o los más livianos (cola), con el aparte que ya existe.
   - **¿A qué potrero?**: los potreros de la estancia del feedlot, con pasto y descanso, como en Mover.
   - **Peso de salida**: recomendado. Con él se cierra el resultado.
   - **¿Cambian de categoría?** (plegado, opcional): por ejemplo, terneros de recría que salen como Novillos 1-2. Solo categorías de la misma raza.
   - **Fecha** y **pasto al entrar** al potrero (opcional).
4. **Vista previa**: el corral antes → después, el potrero después, y el **resultado del encierre**:
   > 85 días en el corral · entraron con 180 kg, salen con 290 kg · +110 kg por cabeza · GMD 1,29 kg/día (esperada 1,5)
   Sin peso de salida, el resultado sale estimado (≈) y lo dice.
5. **Confirmar**: va a la ficha del potrero (o a la operación).

Al salir, el resultado queda guardado en el movimiento, y la fecha y el peso de entrada del lote se borran. Así, si vuelve a entrar, empieza de cero.

## 6. Dónde aparece

- **El "+"** (sección Mover): en una estancia con feedlot, **Al feedlot**; en un feedlot, **Sacar a campo** y "Mover de corral". Con "Todas las estancias" o "Todos los feedlots", pide primero la estancia o el feedlot, como hoy. No le pregunta "¿Por la Manga?" antes: lo pregunta en el paso 2.
- **Ficha del potrero**: en el ⋯, "Mandar al feedlot". En su historial: "Al feedlot (Engorde) · 120 → FEG C 3", con su color e ícono.
- **Ficha del corral y del lote en el corral**: botón "Sacar a campo". En el historial: "Entraron 120 de EG 8.1 (Engorde)" y "Salieron 118 a EG 12 (Terminó la recría) · +110 kg · GMD 1,29".
- **Tabla de Corrales**: botón Sacar en los que están para salir o atrasados.
- **Historial**: una sola fila por movimiento ("EG 8.1 → FEG C 3"), con el motivo debajo. Filtro Tipo: "Al feedlot" y "Sacar a campo".
- **Operaciones**: si pasó por la Manga, es una operación más, con el título "Al feedlot · Engorde".
- **Análisis del feedlot**: una sección "Últimas salidas a campo" (como "Últimas ventas"), con el resultado de cada una.
- **Asistente**: "pasá los terneros del 8.1 al corral 3" propone Al feedlot (fase posterior).

## 7. Reglas

- **Quién lo hace**: quien tiene asignadas la estancia **y** su feedlot (Usuarios → estancias). No hace falta "Todas las estancias". Al asignarle a alguien La Gateada, la pantalla ofrece sumar su feedlot.
- **Sin guía**: es el mismo establecimiento (a confirmar: pregunta 1).
- **Manga**: la de la estancia. El feedlot sigue sin Manga propia (a confirmar: pregunta 3).
- **Valen todas las reglas de siempre**: raza, mezcla de categorías y de estados de procesos, grupos de lotes, P1 (separar lotes juntos, solo por la Manga).
- **Revertir**: como cualquier movimiento u operación. Revertir una salida le devuelve al lote su fecha y su peso de entrada.

## 8. Lo que no cambia

- El Resumen sigue separando estancias y feedlots (no se suman).
- Corrales, etapas, GMD, ventas y el análisis del feedlot siguen igual.
- Mover entre campos sigue para todo lo que va a otra estancia o al feedlot de otra estancia.

## 9. Lo que se descartó

- **Meter los corrales dentro de la estancia** (que FEG desaparezca y sus corrales sean potreros de EG): rompe la separación del Resumen, "Todos los feedlots", la tabla de Corrales y los permisos, y además convierte el ir al corral en un "mover" más, que es lo que no se quiere.
- **Dejarlo en Mover entre campos con un motivo**: sigue mezclado con los traslados a otra estancia, con guía y solo para encargados de todas las estancias.

## 10. Técnico (resumen)

- Migración: `campo.estancia_id` (el feedlot apunta a su estancia; FEG → EG, FELS → ELS), un valor nuevo de `TipoEvento` (`FEEDLOT`), y el resultado del encierre en el movimiento de salida (fecha y peso de entrada, días, kilos ganados, GMD). El enum va en una migración aparte (trampa conocida).
- Seed: tipos de movimiento `ENTRADA_FEEDLOT` ("Al feedlot") y `SALIDA_FEEDLOT` ("Sacar a campo"), con `pideCausa`, y sus causas.
- Servidor: la misma cadena de entre campos (`cadenaEntreCampos`, potrero → Manga → corral, o corral → Manga → potrero), con su propio tipo de operación, su control de alcance (las dos puntas) y sin el control de "solo todas". `destinosEntreCampos` saca el feedlot propio.
- Tests de todo lo nuevo: las dos acciones, por la Manga y derecho, el resultado del encierre, revertir, alcance, raza, y que entre campos ya no ofrezca el feedlot propio.

## 11. Plan

1. **Servidor**: el vínculo, los tipos y causas, las dos acciones con su vista previa, el resultado, revertir y alcance.
2. **Pantallas**: el "+", la pantalla de cada acción, los botones en las fichas y en Corrales, Historial, y la recorrida a 375 y 1280 px.
3. **Revisión y publicación**: primero en Render; Railway después del OK.

## 12. Decisiones (07/12, Diego aprobó las recomendaciones)

1. Sin guía: el feedlot es el mismo establecimiento que su estancia.
2. Los motivos de la propuesta, a confirmar con el jefe (se editan en Configuración → Causas).
3. Se usa la Manga de la estancia; el feedlot sigue sin Manga propia.
4. Peso: obligatorio al entrar por **Engorde / terminación**; en lo demás y al salir, recomendado (la vista previa avisa).
5. Recría con su propio plazo: **pendiente**, lo tiene que decir el jefe. Hasta entonces, todo usa el ciclo del feedlot (120 días).

## 13. Cómo quedó la fase 1 (servidor, 07/12)

- **Migraciones** `feedlot_enum` (`TipoEvento.FEEDLOT`, aparte por la trampa de los enums) y `feedlot_de_la_estancia` (`campo.estancia_id`, `movimiento.encierre`). Lo ya cargado: "Feedlot X" queda de la estancia "X" si hay una sola (en la base local, FEG → La Gateada, FELS → La Seda). `POST/PATCH /campos` aceptan `estanciaId` (solo un feedlot, de una estancia o granja activa; un campo que deja de ser feedlot la pierde; una estancia con feedlots no pasa a feedlot); `GET /campos` la trae.
- **Seed**: tipos `ENTRADA_FEEDLOT` ("Al feedlot") y `SALIDA_FEEDLOT` ("Sacar a campo"), con causa; causas FE-001…FE-004 y FE-009 (Otro), FS-001…FS-005 y FS-009 (Otro). 32 tipos y 16 causas.
- **`feedlot.pareja.js`**: `direccionEntre`, `mismaFamilia`, `parejaDe`, `controlarEstanciaDelFeedlot`, `usarFeedlot` (el mensaje para quien va por el camino equivocado).
- **`feedlot.movimientos.js`**: `resultadoEncierre` y `textoEncierre` (puras), la cadena (derecho o por la Manga, con o sin el último lugar), `vistaPreviaFeedlot`, `registrarFeedlot`, `destinosFeedlot`.
- **`aplicar` / `planificar`** aceptan `feedlot: { direccion, causaId, encierre }`: el paso que cruza lleva el tipo, la causa, `campoOtroId` y `encierre`. Al entrar, el lote toma siempre la entrada de hoy (la de antes queda en `encierre.antes`); al salir el lote entero, su entrada se borra (queda en `encierre`). Revertir la devuelve (`deshacer`).
- **Rutas**: `GET /movimientos/feedlot/destinos?lote=` (dirección, el otro lado con sus corrales o potreros, si va por la Manga, los motivos con `pidePeso` / `pideNota`, `sinAcceso`), `POST /movimientos/feedlot(/vista-previa)` con `{ direccion, loteOrigenId, cabezas, destinoPotreroId?, causaId, porManga?, pesoPromedioKg?, categoriaId?, pastoOrigen?, pastoDestino?, fecha?, nota? }`. Auditoría `MOVIMIENTO_FEEDLOT`.
- **Alcance**: `alcanceFeedlot` (el lote y el destino; sin destino, la estancia de la Manga). No pide "todas". Deshacer una operación de dos estancias: quien ve todas, o quien tiene la estancia y su feedlot (`exigirDeshacer`).
- **Los otros caminos**: Mover de potrero y Mover entre campos no cruzan a la pareja (lo dicen: 'usá "Al feedlot"'); `destinosEntreCampos` ya no la ofrece. Al feedlot de otra estancia sigue por entre campos.
- **Historial y Operaciones**: el paso se llama "Al feedlot" / "Sacar a campo"; la operación FEEDLOT se agrupa en una fila y se lista entre las cerradas; `claseDe` da AL_FEEDLOT / DEL_FEEDLOT. Cada movimiento trae `encierre`.
- **Análisis del feedlot**: `salidasACampo` (últimos 90 días, sin las revertidas, con el motivo y el resultado).
- **Tests**: `pecuaria-feedlot-campo.test.js` (18); ajustados `seed` y `pecuaria-tipos` (32 tipos, 16 causas).

## 14. Cómo quedó la fase 2 (pantallas, 07/12)

- **El "+"** (`HojaRegistrar`, `accionesPara` en `components/feedlotCampo.js`): en una estancia con feedlot aparece **Al feedlot**; en su feedlot, **Sacar a campo**, y "Mover de potrero" pasa a llamarse **Mover de corral** ("¿De qué corral salen?"). En una estancia sin feedlot, o en un feedlot sin estancia (o con una estancia que el usuario no tiene), ninguna de las dos. Con "Todas", Al feedlot si alguna estancia del grupo tiene feedlot, y la lista de estancias se filtra a esas.
- **La pantalla** `/pecuaria/al-feedlot?lote=` y `/pecuaria/sacar-a-campo?lote=` (`pages/pecuaria/FeedlotCampoPage.jsx`): el lote (al salir: "Entraron el … con … kg · N días en el corral"), "¿Por la Manga o derecho?" (si la estancia tiene Manga; recuerda `por-manga`), el motivo (chips; "Otro" pide escribirlo; al salir, un enlace a Venta), cuántas y a qué corral / potrero (al entrar, los corrales vacíos primero; los de la otra raza, en gris; por la Manga, "Quedan en la Manga"), peso (obligatorio por Engorde), fecha, categoría al salir (de la misma raza), pasto al salir / al entrar y nota. "Ver cómo queda" muestra la vista previa (antes → después, la entrada al corral con la salida probable, o el resultado del encierre, los pasos y los avisos). Al confirmar: derecho, a la ficha del destino; por la Manga, a la operación.
- **Botones**: en la ficha del potrero, cada lote lleva "Al feedlot →" / "Sacar a campo →" (no en la Manga). En la ficha del lote, el mismo botón (desde la Manga, solo Al feedlot). En Corrales, un botón **Sacar** en los corrales atrasados o "Para salir" (un lote: directo; varios: la ficha del corral). En la ficha de la operación, los lotes de la Manga suman "Al feedlot".
- **Historial**: el movimiento lleva su nombre y color (Al feedlot en ámbar, Sacar a campo en verde lima), "Motivo: …" y el resultado del encierre en el detalle; la operación se llama "Al feedlot · Engorde / terminación". En la ficha de la operación, el tipo es "Estancia ↔ feedlot".
- **Resumen del feedlot**: sección **Últimas salidas a campo** (fecha, corral, motivo, cabezas, a dónde y el resultado corto "+110 kg · GMD 1,29").
- **Configuración → Feedlot**: de qué estancia es cada feedlot (un selector por feedlot; `PATCH /campos/:id`).
- **Lo que quedó distinto del diseño**: en lugar de "Mandar al feedlot" en el ⋯ de la ficha, un botón por lote (se ve sin abrir nada). El aparte punta / cola al sacar una parte y la propuesta desde el asistente, para después.
- **Tests** del front: `feedlotCampo.test.js`, `FeedlotCampoPage.test.jsx`, `FeedlotsDeEstancia.test.jsx` y más en menu, CorralesLista, PotreroPage, LotePage, historial, FeedlotAnalisis y OperacionesPage. Front completo 736 en verde; `vite build` anda. Recorrida a 375 y 1280 px contra la base de TEST con un escenario ficticio (`.superpowers/sdd/2026-12-07-feedlot-campo/`, fuera de git): sin scroll de costado.
