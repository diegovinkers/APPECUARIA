# Prompt: Operaciones y la Manga

> Lo armó Claude Code a pedido de Diego, a partir de la charla del 30/11/2026, y lo revisó con las respuestas que Diego dio ese día. Lo ejecuta Claude Code en esta carpeta, por fases. Todavía no hay diseño ni código: el trabajo empieza por el diseño.

---

## Tu rol

Sos el desarrollador full-stack de `C:\dev\sapsa-app`. Tenés que cuidar que la app sea simple en el celular (375 px) y que el stock cuadre siempre.

Antes de tocar nada, leé:
- **`CLAUDE.md` entero**, sobre todo:
  - Paso 5: eventos de movimiento, múltiple y entre campos.
  - Eventos (20/11).
  - Procesos (fases 1 a 8) y las reglas del campo.
  - Lluvia (30/11).
- **`docs/PENDIENTES.md`**, §3b y §5 (la Manga).
- **`docs/LOGISTICA_MOVIMIENTOS.md`**: familia de lotes y bastón.

## La idea

Hoy **un movimiento es una foto**: "salieron 120 del 8.1 y llegaron al 12" se guarda en un solo paso, sin importar si se cargó en el momento o después. Diego quiere cambiar esa forma de trabajar:

1. **Los movimientos y los eventos pasan a ser operaciones.** Las cargas de un proceso también: la ecografía, la parición, etc. Los procesos en sí quedan **aparte** (ver más abajo).
2. **Una operación puede ser una sola foto o varias.** Se puede cargar entera de una vez, como hoy, o empezarla e **ir sumándole información de a poco** mientras sigue abierta.
3. **La Manga** es un área de cada estancia, fuera de los potreros numerados, por donde pasan los animales:
   - los que llegan al campo, también los que vienen de otro campo;
   - los del campo, antes de un movimiento, un evento o una carga de un proceso: primero se los lleva a la Manga y después se hace la tarea.
4. **Mientras haya animales en la Manga**, la app muestra que tal lote, de tal operación, está en la Manga, con su categoría, sus cabezas y su peso. Ese stock cuenta hasta que se cierra la operación o se saca a los animales de la Manga.

## Decisiones de Diego

### La Manga
- **Se llama "Manga".** En la app, "corral" es el feedlot (`TipoPotrero.CORRAL`, los campos FEG y FELS), y eso no se toca.
- **Hay una sola Manga por estancia.** Los feedlots no tienen Manga.
- **Los animales pueden quedarse varios días en la Manga.** La operación sigue abierta y se muestra como pendiente, por ejemplo: "En la Manga desde hace 3 días".
- **Carga:** las cabezas de la Manga suman al total de la estancia, pero no entran en cab/ha ni en kg/ha. La Manga no tiene hectáreas y no lleva pasto ni lluvia.
- **Lo normal es una operación a la vez.** Si se empieza otra en la misma estancia y la Manga tiene animales, la app **avisa sin bloquear**, igual que el aviso de mezcla de hoy. Por ejemplo: "En la Manga hay 120 Terneros (Operación #45)".

### Las operaciones
- **Se pueden cargar de las dos maneras:** paso a paso en el momento, o todo junto al terminar. Una operación que pasa por la Manga queda abierta y **se cierra sola cuando la Manga queda sin animales de ella**.
- **Todo puede pasar por la Manga o hacerse derecho**, como hoy: movimientos, eventos y cargas de procesos. Al empezar, la app pregunta "¿Por la Manga o derecho?".
- **Derecho al potrero** es una operación de un solo paso, que se cierra sola. Para el capataz no cambia nada respecto de hoy.
- **Los movimientos entre campos pasan siempre por las dos Mangas**, y la app no pregunta. Los pasos son estos:
  1. Del potrero a la **Manga de la estancia de origen**. Ahí se cuenta y se hace todo lo necesario: pesar, la guía, apartar…
  2. De la Manga de origen a la **Manga de la estancia de destino**: el viaje.
  3. En la Manga de destino se elige el **potrero de destino**.

  Los tres pasos son de la misma operación. Queda abierta mientras queden animales de ella en alguna de las dos Mangas.
- **Revertir:** se puede revertir la operación entera, como hoy el movimiento múltiple: en orden inverso, y solo si después no hubo cambios en esos potreros. En una operación abierta, también se puede anular el último paso.
- **Lo ya cargado** (movimientos y eventos) pasa a ser operaciones cerradas: un paso por cada movimiento o evento, y los múltiples con todos sus pasos. **Los números de stock no cambian.** Hay que verificarlo con un test que compare el stock antes y después de la migración.

### Procesos
- **Los procesos y las operaciones van separados.** Un proceso (IATF, entore, embriones) **no** aparece en la lista de operaciones.
- **Las cargas de un proceso** (ecografía, parición…) pueden pasar por la Manga o hacerse derecho. Las que pasan por la Manga aparecen en Operaciones como "Ecografía · <nombre del proceso>".

### Pantallas
- **El "+"** mantiene sus dos pestañas de hoy, Movimientos y Eventos, con las mismas opciones. **Se suma una tercera pestaña, "Procesos"**, para iniciar uno de los 3 procesos: **Inseminación (IATF)**, **Entore** y **Transferencia de embriones**. Cada uno lleva a `NuevoProcesoPage` con la modalidad ya elegida.
  - Si hay una operación abierta en la estancia, el "+" ofrece sumar el paso a esa operación.
- **Barra de abajo:** el botón **"Procesos" pasa a llamarse "Operaciones"**. Esa página tiene:
  - Arriba de todo, la Manga de la estancia: "Manga: 120 Terneros · Op. #45" o "Manga vacía".
  - Dos pestañas:
    - **Operaciones**, a la izquierda. Es la que se abre por defecto: arriba las abiertas, abajo las cerradas.
    - **Procesos**, a la derecha. Es la página de procesos de hoy (Tablero / Todos), **sin el botón "+ Nuevo"**: los procesos se inician desde el "+".
- La Manga también aparece en Potreros, en la estancia.

### Ejemplos

```
Operación #45 · Vacunación · La Gateada            abierta
 1. 8.1 → Manga            120 Terneros    (8.1 queda vacío)
 2. Vacuna aftosa          120 cab         (en la Manga)
 3. Manga → 12             115 cab
    Manga → 8.1              5 cab
 Manga: 0 → operación cerrada

Operación #46 · Llegada (compra)                     abierta
 1. Entrada → Manga         80 cab   (esperan potrero)
 2. Manga → P 55            80 cab → cerrada

Operación #47 · Entre campos · EG → ER               abierta
 1. EG 8.1 → Manga EG       80 Novillos 1-2   (se cuentan: 79; 1 queda)
 2. Manga EG → Manga ER     79 cab            (guía 12345)
 3. Manga ER → ER P4        79 cab
 (abierta mientras quede 1 en la Manga EG)
```

## Lo que ya existe y conviene reutilizar

- **`EventoMovimiento`** (MULTIPLE, ENTRE_CAMPOS, REVERSION, PROCESO): ya agrupa varios movimientos como pasos y se revierte entero. Es lo más parecido a una operación. Evaluá si conviene extenderlo o crear un modelo nuevo.
- **`movimientos.service.js`:**
  - `aplicar()`: el paso común de mover, de entre campos y de cada paso de un múltiple.
  - `registrarMultiple`, `registrarEntreCampos` y `revertirEvento`.
  - Los avisos de mezcla: `avisosDeMezclaMover` y `mezcla.js`.
- **Entradas y salidas:** `entradas-salidas.service.js` (compras, nacimientos, ventas, muertes).
- **Eventos:** `eventos.service.js` y `evento_registro`, con un registro por lote y sin mover animales.
- **Procesos:** `procesos.service.js`. Las cargas cuelgan de un evento ancla, con sus movimientos.
- **Potreros:**
  - `TipoPotrero` (POTRERO, CORRAL).
  - `llevaPasto` y `llevaLluvia`: la Manga no lleva ninguno de los dos.
  - `ordenDeLaLista`: define dónde va la Manga en la lista.
- **Pantallas:**
  - El "+": `HojaRegistrar.jsx` y `navegacion/menu.js`.
  - La barra de abajo: `Marco.jsx` y `menu.js`.
  - Procesos: `ProcesosPage.jsx`, `TableroProcesos.jsx` y `NuevoProcesoPage.jsx`.

## Cómo trabajar

- Seguí las reglas de `CLAUDE.md`:
  - Por fases: al terminar cada una, parar, mostrar qué se hizo y cómo probarlo, y esperar el OK.
  - Sin commits hasta que Diego los pida.
  - Tests de todo lo que se agrega.
  - Datos ficticios en el código, el seed y los tests.
  - Textos en voseo.
- Diego prefiere ir de a un paso y respuestas cortas. **No asumas su nivel técnico.**
- **La PC de Diego anda lenta:**
  - Corré los tests del servidor con `--maxWorkers=1 --testTimeout=120000 --hookTimeout=120000`, de a pocos archivos.
  - Nunca corras dos tandas a la vez.
  - Corrélos desde `C:\dev\sapsa-app\server`, con la C en mayúscula.

## Fases

0. **Diseño** (con el skill de brainstorming).
   - Las decisiones de arriba ya están tomadas: preguntá solo lo que haya quedado sin resolver.
   - Proponé 2 o 3 enfoques para el modelo:
     - extender `EventoMovimiento` o crear un modelo `Operacion` nuevo;
     - la Manga como `TipoPotrero.MANGA` o como algo aparte.
   - Escribí el diseño en `docs/superpowers/specs/AAAA-MM-DD-operaciones-design.md` y el plan con el skill de planes.
   - **Pará y esperá el OK.**
1. **La Manga y el modelo.**
   - La migración.
   - Una Manga por estancia, que se crea sola para las estancias que ya existen y para las nuevas. Los feedlots no tienen.
   - El stock de la Manga, por lote y por operación.
   - La Manga queda fuera de la carga por hectárea, del pasto y de la lluvia.
2. **Operaciones en el servidor.**
   - Empezar una operación, sumarle pasos y cerrarla: sola, cuando la Manga queda sin animales de ella, o a mano.
   - Derecho (un solo paso) o por la Manga.
   - Entre campos, siempre: potrero → Manga de origen → Manga de destino → potrero.
   - Entradas (compras, nacimientos) y salidas (ventas, muertes) por la Manga o derecho.
   - Aviso sin bloquear si la Manga tiene animales de otra operación.
   - Revertir la operación entera o anular el último paso.
   - Auditoría.
3. **El "+".**
   - En Movimientos y Eventos, las mismas opciones con la pregunta "¿Por la Manga o derecho?". Entre campos no pregunta.
   - Si hay una operación abierta, ofrecer sumar el paso a esa.
   - Eventos sobre los animales que están en la Manga.
   - La pestaña nueva **Procesos**: Inseminación (IATF), Entore y Transferencia de embriones, cada uno a `NuevoProcesoPage` con la modalidad elegida.
4. **La página "Operaciones"** en la barra de abajo, en el lugar de "Procesos".
   - La Manga arriba de todo.
   - Las pestañas Operaciones (por defecto) y Procesos (Tablero / Todos, sin "+ Nuevo").
   - La Manga también en Potreros.
5. **Las cargas de un proceso por la Manga, y lo ya cargado.**
   - Ecografía, parición, destete… por la Manga o derecho. Las que pasan por la Manga se ven en Operaciones como "Ecografía · <proceso>".
   - Lo ya cargado pasa a ser operaciones cerradas, con el test de que el stock no cambia.
6. **Pruebas completas y revisión.**
   - Las de esta tarea.
   - Las que quedaron **pendientes de la lluvia** (`docs/PENDIENTES.md` §3b): la suite completa del servidor, la revisión en el navegador (scripts en `.superpowers/sdd/2026-11-30-lluvia/`) y la revisión final del código. Diego pidió dejarlas para después de este cambio.
   - Revisión a 375 y a 1280 px.
