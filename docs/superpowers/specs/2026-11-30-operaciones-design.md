# Operaciones y la Manga: diseño

> 30/11/2026. Encargo: `docs/superpowers/prompts/2026-11-30-operaciones-y-manga.md` (las decisiones de Diego están ahí y no se repiten enteras). Este documento suma lo que se decidió en la charla de diseño y las decisiones que quedaron para quien lo construye, marcadas **[decisión de Claude]**.

## 1. Para qué

Hoy un movimiento es una foto: "salieron 120 del 8.1 y llegaron al 12", en un solo paso. En el campo no pasa así: los animales se juntan en la manga, ahí se cuentan, se vacunan, se pesan o se apartan, y recién después van a su potrero. A veces se quedan días.

Diego quiere que la app siga eso:
- Todo lo que se registra (movimientos, eventos, cargas de procesos que pasan por la Manga) es una **operación**.
- Una operación puede tener uno o varios **pasos**, y se carga de una vez o de a poco.
- Mientras una operación tiene animales en la **Manga**, la app muestra qué hay ahí, de qué operación y desde cuándo.

**Lo que sería un fracaso aunque funcione:**
- Que el stock deje de cuadrar.
- Que al capataz le cueste más que hoy registrar un movimiento derecho.

## 2. Qué entra y qué no

**Entra:** la Manga, las operaciones (abiertas y cerradas), el entre campos por las dos Mangas, entradas y salidas por la Manga, eventos en la Manga, cargas de procesos por la Manga, el "+" con la pestaña Procesos, la página Operaciones, y pasar lo ya cargado a operaciones.

**No entra:**
- El asistente (IA) sigue proponiendo todo "derecho". Lo de la Manga, más adelante.
- Una pantalla única para cargar una operación larga de una vez (ver §6.3).
- La Manga en los feedlots.
- Cambiar el nombre interno del modelo (ver §4).

## 3. Lo que se decidió en la charla (30/11)

1. **Cerrar con animales en la Manga no se puede.** Lo que quede en la Manga tiene tres salidas rápidas, cada una un paso de la operación:
   - **Volver a su potrero:** el potrero de donde entró a la Manga.
   - **No está (recuento):** baja las cabezas con un recuento con diferencia y motivo.
   - **Murió (baja):** una salida MUERTE, con su causa.

   Cuando la Manga queda sin animales de la operación, la operación se cierra sola.
2. **Revertir en la Manga** controla solo los lotes de esa operación. Que otra operación haya usado la Manga después no bloquea. En los potreros comunes, la regla de siempre: nada cambió después.
3. **Pasto:** que un potrero se vacíe para ir a la Manga y sus animales vuelvan dentro de la misma operación no cuenta como descanso.
4. **Mezcla:** las reglas de mezcla (los avisos de `mezcla.js` y las de procesos R1/R4: preñadas, vacías y sin ecografiar en potreros distintos) **no valen dentro de la Manga**, porque ahí es donde se aparta. Se controlan cuando salen de la Manga a un potrero.
5. **Modelo: enfoque A**, ver §4.

## 4. Enfoques considerados

**La Manga.** Hay una sola opción sensata: un **potrero de tipo `MANGA`**. El stock vive en versiones por potrero (`VersionStock`). Siendo potrero, mover a la Manga, revertir, el historial y los eventos funcionan con lo que ya existe. Como algo aparte, habría que llevar el stock en dos lugares.

**La operación.** Se pesaron tres caminos:
- **A. Ampliar `EventoMovimiento`** (elegido por Diego). Ya agrupa movimientos como pasos y los revierte en orden inverso; los procesos ya lo usan para sus cargas. Se le suma estado, título y lo demás de §5, y los eventos se cuelgan de él. Por dentro conserva el nombre: **en el código, `EventoMovimiento` = operación**; en las pantallas dice "Operación".
- **B. Un modelo `Operacion` nuevo encima.** Descartado: quedarían dos capas que agrupan lo mismo, con dos formas de revertir que hay que mantener iguales.
- **C. Un modelo nuevo que reemplace al de hoy.** Descartado por ahora: obliga a tocar todo `procesos.service.js` y cientos de tests solo por el nombre. Se puede hacer aparte si un día molesta.

## 5. Modelo

### 5.1 La Manga

- `TipoPotrero` suma `MANGA`.
- **Una por estancia:** índice único parcial `potrero(campo_id) WHERE tipo = 'MANGA'`.
- **Nombre "Manga"**, sin hectáreas, sin uso de suelo, sin comedero.
- **Quiénes tienen Manga:** los campos `ESTANCIA` y `GRANJA`. Los `CONFINAMIENTO` no. **[decisión de Claude]** La granja está en el grupo "estancias" de la app.
- **Se crea sola:**
  - para los campos que ya existen, en la migración;
  - para los nuevos, al crear el campo (`lugares.repository.js`) y al importar una estancia nueva (`importaciones.service.js`), en la misma transacción.
- **No se puede** renombrar, dar de baja, cambiar de uso ni corregirle las hectáreas. La API contesta con un error claro.
- **El importador de la planilla la ignora:** no la compara, no la reporta como faltante y no la toca.
- **Orden:** en la base, `orden` = -1, primera de su estancia. `ordenDeLaLista` la deja primera.
- **Fuera de:**
  - la carga por hectárea (cab/ha, kg/ha, UG/ha, la barra y la carga por grupo);
  - la suma de hectáreas;
  - el pasto: `llevaPasto` da false;
  - la lluvia: el equivalente de lluvia da false;
  - el área utilizable;
  - el feedlot.
- **Resumen:** columna nueva **Manga**, que aparece solo si hay animales (como Corral). Suma al Total, no a CN ni a Verdeos.

### 5.2 La operación (`EventoMovimiento` ampliado)

Campos nuevos:

| Campo | Qué es |
|---|---|
| `estado` (enum `EstadoOperacion`: `ABIERTA`, `CERRADA`) | Por defecto `CERRADA`. |
| `titulo` (varchar 80) | Lo que se ve: "Vacunación", "Llegada (compra)", "Entre campos · EG → ER", "Ecografía · Entore 2026-27 P8". Ver §6.5. |
| `campoDestinoId` (nullable) | Entre campos: la estancia de destino, para que la operación se vea en las dos. |
| `cerradaEn`, `cerradaPorId` (nullable) | Cuándo se cerró y quién. Si se cerró sola, el usuario del paso que vació la Manga. |
| `porManga` (bool) | Si pasó por la Manga. |

`TipoEvento` suma:
- `SIMPLE`: un movimiento o un evento derecho, de un solo paso;
- `MANGA`: una operación que pasa por la Manga.

Quedan como están `MULTIPLE`, `ENTRE_CAMPOS`, `REVERSION` y `PROCESO`. Un entre campos es siempre `ENTRE_CAMPOS` con `porManga = true`. Una carga de proceso por la Manga es `MANGA` con `procesoId`.

**Los pasos:**
- `EventoRegistro` suma `eventoId` (FK a la operación). Así un evento es paso de una operación.
- Los movimientos ya tienen `eventoId`.
- Los pasos de una operación son sus movimientos y sus registros, en el orden en que se crearon.
- Los registros del mismo `grupoId` son **un** paso: un evento a varios lotes.
- Varios movimientos creados en la misma llamada también son un paso: "Manga → 12 115 · Manga → 8.1 5" es un paso con dos renglones. Para eso, `Movimiento` y `EventoRegistro` suman **`paso` (int)**, el número de paso dentro de la operación. **[decisión de Claude]**

**Qué lote es de qué operación en la Manga:**
- `Lote` suma `operacionId` (nullable, FK a la operación). Se llena cuando el lote está en una Manga y se borra cuando sale de ella o se cierra.
- **En la Manga, un lote es de una sola operación.** Un movimiento que entra a la Manga desde otra operación nunca se suma a un lote ajeno: forma su propio lote (el entero o una parte "sigue siendo el mismo lote").
- **Stock de la Manga por operación:** los lotes activos en la Manga, agrupados por `operacionId`.

### 5.3 Lo ya cargado

Una migración de datos, más un script que se puede repetir, envuelven lo que ya hay:
- Cada `Movimiento` sin `eventoId` pasa a una operación `SIMPLE` cerrada.
- Cada `grupoId` de `EventoRegistro` sin operación pasa a una operación `SIMPLE` cerrada.
- Los `EventoMovimiento` existentes quedan `CERRADA`.
- **Reversiones viejas de un movimiento suelto** (`modo REVERSION` sin evento): su propia operación `REVERSION`, con `revierteAId` a la operación del movimiento original.

No se crean ni se tocan versiones de stock. **Test obligatorio:** el stock de cada potrero y cada lote (cabezas, peso, categoría, activo), igual antes y después.

**[decisión de Claude]** Esto se hace en la **fase 2**, no en la 5 como dice el encargo: desde que el servidor crea operaciones para todo, conviene que no queden movimientos sueltos. Así la lista y la reversión no necesitan dos caminos.

## 6. Cómo funciona

### 6.1 Derecho

Como hoy. Cada registro (mover, categoría, múltiple, entrada, salida, evento, corrección) crea su operación de un paso y la cierra en la misma transacción. Para el capataz no cambia nada. Las respuestas de la API suman `operacion: { id, titulo }`.

### 6.2 Por la Manga

"Por la Manga" quiere decir que **el primer paso lleva los animales a la Manga** y la operación queda abierta. Después, todo es lo de siempre, con la Manga como un potrero más:

| Para empezar | Primer paso |
|---|---|
| Mover, cambio de categoría, un evento, una salida (venta, muerte) | lote → Manga: el lote entero o una parte "sigue siendo el mismo lote" |
| Entrada (compra, nacimiento) | Entrada → Manga |
| Entre campos | potrero → Manga de origen (siempre, sin preguntar) |

Desde la Manga, cada paso es de la operación del lote (automático, por `lote.operacionId`):
- **Anotar un evento** a lotes de la Manga.
- **Apartar en la Manga:** una parte del lote a un lote nuevo dentro de la Manga, o cambiarle la categoría. Hoy mover al mismo potrero solo admite el cambio de categoría: en la Manga se habilita apartar a un lote nuevo. **[decisión de Claude]**
- **Sacar a un potrero** de la estancia, de a una o varias partes en un paso.
- **Salida:** venta o muerte desde la Manga.
- **Viaje** a otra estancia (§6.4).
- **Las tres salidas rápidas** (§3.1).

**Cierre automático:**
- Después de cada paso, si ningún lote activo de la operación sigue en una Manga, la operación pasa a `CERRADA`.
- Una operación por la Manga que todavía no movió nada no existe: se crea con su primer paso.

**Sumar a una operación abierta:**
- Llevar más animales de otro potrero a la Manga puede ser un paso de una operación abierta: "Sumar a la Op. #45".
- El "+" lo ofrece si la estancia tiene una operación abierta (§7.1).

**Aviso sin bloquear:** al empezar una operación nueva en una estancia cuya Manga tiene animales de otra operación, la vista previa avisa: "En la Manga hay 120 Terneros (Operación #45)". Va junto con los avisos de mezcla de hoy.

**Fechas:**
- Cada paso tiene su fecha (por defecto, hoy).
- No puede ser anterior al último paso de la operación ni al último dato de los potreros que toca (la regla de hoy).

**Concurrencia:** cada paso bloquea la operación con `FOR UPDATE`, como los procesos.

### 6.3 De a poco o todo junto

**Decidido por Diego (30/11):** paso tras paso. No hay una pantalla nueva para "todo junto":
- Cada paso se registra con las pantallas de siempre.
- Al confirmar un paso de una operación abierta, la pantalla ofrece **"Siguiente paso"**: vuelve a la ficha de la operación con sus acciones.
- Cargar todo al terminar es hacer los pasos uno detrás de otro con la fecha que corresponde.

Si en la práctica resulta lento, una pantalla que arme varios pasos en una transacción (como el múltiple) viene después.

### 6.4 Entre campos

Siempre por las dos Mangas, sin preguntar. Son tres pasos de la misma operación `ENTRE_CAMPOS`:

1. **Al corral de origen:** potrero → Manga de origen. Ahí se cuenta, se pesa, se aparta: pasos normales en la Manga.
2. **Viaje:** Manga de origen → Manga de destino. Lleva la guía. El lote cambia de estancia (como hoy el lote entero). Se fija `campoDestinoId`.
3. **Al potrero:** Manga de destino → un potrero de destino.

**La pantalla de Mover entre campos:**
- Sigue siendo una sola pantalla: lote, cabezas, estancia de destino, guía y, opcional, el potrero de destino.
- Al confirmar hace los pasos 1 y 2, y el 3 si se eligió potrero. Si no, quedan en la Manga de destino esperando.
- Desde una operación abierta, el viaje y el "al potrero" se pueden hacer por separado.
- Si el lote ya está en la Manga de origen, empieza en el paso 2.

**Feedlots (no tienen Manga):** el lado del feedlot no tiene paso de Manga. **[decisión de Claude]**
- Estancia → feedlot: potrero → Manga de origen → corral.
- Feedlot → estancia: corral → Manga de destino → potrero.

La operación queda abierta mientras queden animales suyos en cualquiera de las dos Mangas, y se ve en las dos estancias.

### 6.5 Título de la operación

**[decisión de Claude]** Se arma solo:
- es lo primero que no sea entrar o salir de la Manga: el evento ("Vacunación"), la entrada o salida ("Llegada (compra)", "Venta"), el viaje ("Entre campos · EG → ER") o la carga del proceso ("Ecografía · <proceso>");
- mientras no haya nada de eso, "En la Manga";
- los derechos usan el nombre del tipo, como hoy en Historial.

No se edita a mano en esta versión.

### 6.6 Revertir y anular

**Revertir la operación entera:**
- Deshace todos los pasos en orden inverso: los movimientos con `deshacer`, los eventos con anular.
- Crea una operación `REVERSION` y deja la operación cerrada.
- Condiciones: en los potreros comunes, la última versión tiene que ser de la operación (la regla de hoy). En la Manga, los lotes de la operación no pueden tener movimientos ni eventos de otra operación después.
- Una operación de un proceso solo se revierte desde el proceso (como hoy).

**Anular el último paso:**
- Deshace solo ese paso, con las mismas condiciones.
- Se puede en una operación abierta, y también en una cerrada si la cerró ese paso. En ese caso, la operación vuelve a abrirse. **[decisión de Claude]** Si no, un error en el último "Manga → potrero" obligaría a revertir todo.

**`deshacer` en la Manga:**
- Hoy `deshacer` vuelve el potrero entero a la versión anterior. En la Manga eso pisaría a otras operaciones.
- Para la Manga, la versión nueva se arma con lo que hay hoy en la Manga y cambia solo los lotes de ese movimiento: los deja como estaban en la versión anterior al paso.
- En los potreros comunes, sigue como hoy.

### 6.7 Procesos

- Los procesos (IATF, entore, embriones) **no** aparecen en Operaciones. Siguen en su pestaña.
- **Una carga de proceso derecha** sigue como hoy: un `EventoMovimiento` `PROCESO` cerrado, con su `grupoId`. No aparece en la lista de Operaciones, porque el encargo lo pide solo para las que pasan por la Manga. Se ve en Historial y en el proceso.
- **Por la Manga:**
  - Los lotes van a la Manga.
  - La carga (ecografía, parición, destete…) se hace **con la Manga como destino**: preñadas, vacías y sin ecografiar quedan en partes separadas dentro de la Manga, con su rol.
  - Después salen a sus potreros con pasos de la operación.
  - La operación es `MANGA` con `procesoId` y el `grupoId` de la carga, y en Operaciones se ve "Ecografía · <proceso>".
- **Reglas R1/R4 al salir:** una parte de un proceso no puede ir a un potrero donde haya otro estado del mismo proceso (`exigirSinMezcla`), como hoy al ecografiar derecho.
- **Anular la carga:** se hace desde el proceso, como hoy. Si sus animales ya salieron de la Manga, se pide primero anular esos pasos (o revertir la operación).

### 6.8 Pasto

`descanso()` no cuenta un vacío del potrero cuando:
- lo causó un paso que llevó los animales a la Manga, y
- un paso de la misma operación los devolvió al mismo potrero.

Para eso, la lista de versiones que recibe `descanso` marca esos tramos.

Las lecturas de pasto al mover siguen como hoy, y no hay lectura del lado de la Manga.

### 6.9 Auditoría

| Acción | Cuándo |
|---|---|
| `OPERACION_ABIERTA` | Primer paso por la Manga. |
| `OPERACION_CERRADA` | Con `{ sola: true }` si se cerró al vaciarse la Manga. |
| `OPERACION_REVERTIDA` | Al revertir la operación entera. |
| `OPERACION_PASO_ANULADO` | Al anular el último paso. |

Los registros de siempre (`MOVIMIENTO_REGISTRADO`, `EVENTO_REGISTRADO`…) suman `operacionId` y `paso` al detalle. Una operación derecha no audita la apertura ni el cierre: sería ruido.

### 6.10 API

**Nuevas:**
- `GET /pecuaria/operaciones?grupo=&campoId=&estado=&desde=&hasta=&pagina=`: abiertas primero, después cerradas, de a 50.
- `GET /pecuaria/operaciones/:id`: la ficha, con pasos, stock en la Manga y acciones posibles.
- `GET /pecuaria/campos/:id/manga` y `GET /pecuaria/manga?grupo=`: el stock de la Manga por operación y lote, con "desde".
- `POST /pecuaria/operaciones/:id/revertir` (ANULAR).
- `POST /pecuaria/operaciones/:id/anular-ultimo` (ANULAR).
- `POST /pecuaria/operaciones/:id/salidas-rapidas` (CREAR), con `{ loteId, como: 'VOLVER' | 'NO_ESTA' | 'MURIO', cabezas, causaId?, motivo? }`.

**Las de registrar que ya existen** (mover, múltiple, entre campos, entradas-salidas, eventos, etapas de proceso) aceptan:
- `porManga: true`: empieza una operación por la Manga; el destino es la Manga de la estancia;
- `operacionId`: suma el paso a esa operación abierta.

Sin ninguno de los dos, derecho. Los pasos desde la Manga toman la operación del lote solos.

**Rutas viejas:** `POST /eventos/:id/revertir` sigue andando (es lo mismo). La lista de Historial suma `operacion { id, titulo, estado }` en cada fila.

**Alcance:** una operación se ve si el usuario ve alguna de sus estancias, igual que hoy entre campos.

### 6.11 Casos sueltos [decisiones de Claude]

- **Corregir el stock a mano e importar la planilla no son operaciones.** No son movimientos ni eventos. El stock de la Manga **no** se corrige a mano: para eso están las salidas rápidas o un recuento.
- **Movimiento múltiple y Destete nuevo** no preguntan "¿Por la Manga o derecho?": van derecho, como hoy. El múltiple ya es una cadena de pasos.
- **"Volver a su potrero"** aparece solo si el lote entró a la Manga desde un potrero de la misma estancia. Una compra o un lote que llegó de otra estancia no tienen adónde volver: para ellos quedan "No está" y "Murió", o sacarlos a un potrero.
- **El valor del ganado** cuenta a los animales de la Manga, porque son stock de la estancia.
- **Entrada a un corral del feedlot** (fecha y peso de entrada) sigue igual: se anota en el paso que llega al corral.
- **La pregunta "¿Por la Manga o derecho?"** arranca con la última respuesta elegida en ese celular, guardada en `localStorage` (decidido por Diego, 30/11).

## 7. Pantallas

### 7.1 El "+"

Tres pestañas: **Movimientos · Eventos · Procesos**.

Movimientos y Eventos tienen las mismas opciones de hoy. Después de elegir qué y, si hace falta, el potrero o el lote, la pregunta:

```
¿Por la Manga o derecho?
[ Por la Manga ]   [ Derecho ]
```

Entre campos no pregunta: siempre va por la Manga.

Si la estancia tiene una operación abierta, arriba de las opciones:

```
┌ Operación abierta ──────────────────────┐
│ #45 Vacunación · en la Manga hace 3 d   │
│ 120 Terneros                            │
│ [ Seguir con esta operación ]           │
└─────────────────────────────────────────┘
```

Tocarla abre la ficha de la operación. Al elegir "Por la Manga" para un potrero, se ofrece "Sumar a la #45" o "Operación nueva".

En Eventos, la Manga aparece primera en la lista de potreros cuando tiene animales.

La pestaña **Procesos** tiene tres botones grandes:
- Inseminación (IATF)
- Entore
- Transferencia de embriones

Cada uno va a `/pecuaria/procesos/nuevo?modalidad=IATF|TOROS|TE`, y `NuevoProcesoPage` arranca con esa modalidad elegida.

### 7.2 La página Operaciones (barra de abajo, en lugar de Procesos)

Ruta `/pecuaria/operaciones`. `/pecuaria/procesos` redirige a `?ver=procesos`. Las fichas de los procesos siguen en `/pecuaria/procesos/:id`.

```
┌──────────────────────────────────────┐
│ Manga: 120 Terneros · Op. #45 · 3 d  │  ← o "Manga vacía"
├──────────────────────────────────────┤
│ Abiertas                             │
│ #45 Vacunación      120 en la Manga  │
│ #47 Entre campos EG→ER  1 en Manga EG│
│ Cerradas                             │
│ 29/11 #44 Movimiento  8.1 → 12   80  │
│ ...                     (de a 50)    │
├──────────────────────────────────────┤
│ [ Operaciones ]  [ Procesos ]        │  ← barra de abajo (BarraAbajo)
└──────────────────────────────────────┘
```

- **La Manga arriba.** Con "Todas las estancias", un renglón por estancia con animales en la Manga, o "Mangas vacías".
- **Dos pestañas:** Operaciones (por defecto) y Procesos. Van abajo, como las de Historial.
- **Procesos** es la página de hoy (Tablero / Todos), sin "+ Nuevo".
- **Lista de operaciones:** abiertas arriba, cerradas abajo, con filtros como Historial (período, potrero, tipo).
- **Cerradas: solo las de varios pasos** (decidido por Diego, 30/11): por la Manga, entre campos y múltiples. Las `SIMPLE` derechas, de un paso, y las reversiones se ven en Historial, no acá. La API filtra por defecto `tipo IN (MANGA, ENTRE_CAMPOS, MULTIPLE)`.

**La ficha de una operación** (`/pecuaria/operaciones/:id`):

```
Operación #45 · Vacunación · La Gateada      abierta
1. 8.1 → Manga        120 Terneros  (8.1 queda vacío)
2. Vacuna aftosa      120 cab       (en la Manga)
En la Manga: 120 Terneros · desde hace 3 días

[ Anotar evento ] [ Sacar a un potrero ] [ Apartar ]
[ Venta o muerte ] [ Viaje a otra estancia ]
Lo que quede: [ Volver a 8.1 ] [ No está ] [ Murió ]
⋯ Anular el último paso · Revertir toda la operación
```

Cada acción lleva a la pantalla de siempre, con el lote de la Manga ya elegido y `operacionId`.

### 7.3 Potreros

- La Manga va como primera fila de la estancia, con sus lotes y cabezas, sin hectáreas ni carga. Si está vacía, dice "vacía".
- Con "Todas las estancias", la Manga de cada estancia que tenga animales.
- El Total suma sus cabezas, no sus hectáreas.
- Tocarla abre la ficha de la Manga, que es la del potrero sin uso, pasto, lluvia ni "Corregir hectáreas". Su historial muestra la operación de cada paso.

### 7.4 Historial

Sigue igual. Cada fila lleva su operación en el detalle ("Parte de la Operación #45"). Se reemplaza "Parte de un movimiento múltiple (#N)" por eso.

## 8. Fases

Las del encargo, con un cambio: lo ya cargado pasa a la fase 2.

1. **La Manga y el modelo:** migración (`MANGA`, campos de operación, `paso`, `lote.operacionId`, `eventoRegistro.eventoId`), Manga creada para lo que existe y para lo nuevo, fuera de carga, pasto, lluvia y planilla, columna Manga del Resumen.
2. **Operaciones en el servidor:** derecho = operación de un paso; por la Manga; cierre automático; salidas rápidas; entre campos por las dos Mangas; entradas y salidas; aviso; revertir y anular el último paso (con `deshacer` por lote en la Manga); auditoría; **lo ya cargado, con el test del stock**.
3. **El "+":** la pregunta, la operación abierta, eventos en la Manga, la pestaña Procesos.
4. **La página Operaciones**, la ficha de la operación, y la Manga en Potreros.
5. **Cargas de procesos por la Manga.**
6. **Pruebas completas y revisión,** con lo pendiente de la lluvia.

## 9. Lo que queda para quien lo construye

- La forma exacta de las respuestas de la API y los nombres de las funciones.
- Cómo se marcan los tramos de la Manga para `descanso()`.
- El texto exacto de los avisos y los títulos.
- Si `lote.operacionId` se limpia en `aplicar` o en un paso aparte, mientras quede en la misma transacción.
- Los tests que hay que ajustar: muchos de movimientos y eventos van a ver `operacion` en las respuestas.
