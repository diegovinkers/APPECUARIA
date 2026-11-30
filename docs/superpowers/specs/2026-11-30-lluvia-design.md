# Lluvia de los potreros: diseño

> Pedido de Diego el 30/11/2026. Es la parte de la lluvia del paso 3 del plan del pasto (`docs/superpowers/plans/2026-11-26-pasto.md`): los datos de afuera.

## Para qué

- La idea, desde el 26/11, es juntar datos de cada potrero para saber con el tiempo cuánto puede dar cada uno.
- La lluvia sirve para dos cosas:
  - **Comparar potreros de forma justa**: saber si un potrero rindió menos porque es peor o porque le llovió menos.
  - **Ver cómo responde el pasto**: cuánto descanso y cuánta lluvia necesita para pasar de Bajo a Alto.
- Por eso el dato tiene que ser **de cada potrero**.
- **Cualquier potrero puede tener su dato, tenga pluviómetro o no** (decisión de Diego). La app no sabe dónde hay pluviómetros: se pone un número para toda la estancia y se cambia el de los potreros que se quiera.

## Lo que decidió Diego

- **Se anota por estancia** y después se corrigen los potreros donde llovió distinto.
- **El dato bueno es el del pluviómetro.**
  - Un servicio de clima va a servir **solo para comparar** y para recordarle al capataz que revise.
  - Nunca va como sugerencia: si lo ve, lo copia.
- **Cada lluvia se anota con su fecha**, como en la libreta de lluvias del casco. La app suma por semana.
  - Se descartó un valor por semana que se actualiza ("total" o "sumar"): dos maneras de anotar llevan a contar la lluvia dos veces.
  - Se descartaron los períodos desde / hasta: son más difíciles de anotar.
- **El objetivo del capataz es semanal**: al menos un dato por semana. Si no llovió, se anota 0.

## Pasos

1. **La lluvia, anotada a mano**: este diseño.
2. **El estimado del clima.**
   - Open-Meteo, con la ubicación de cada estancia, guardado en una tabla aparte, día por día.
   - Su precisión: cuadrados de 9 km, unas 8.100 ha. Sirve por estancia, no por potrero.
   - El uso gratis no es para fines comerciales: hay que confirmar el precio del plan pago.
3. **Cargar la lluvia desde el asistente** y, quizás, por WhatsApp.
4. **Objetivos del capataz**:
   - "Esta semana todavía no anotaste la lluvia."
   - "Parece que llovió el fin de semana, ¿revisaste el pluviómetro?", sin mostrar el número del clima.

## Objetivos de este paso

- Anotar una lluvia para toda la estancia en pocos toques y corregir los potreros que dieron distinto.
- Que cada potrero tenga sus lluvias con fecha y que la app las sume por semana, mes, ejercicio y año.

## Fuera de este paso

- El clima, el asistente, WhatsApp y los objetivos (pasos 2 a 4).
- La lluvia en la tabla de Potreros y en el Resumen.
- El rendimiento de los potreros.

## Lo que no puede pasar

- Que una semana sin nada anotado se muestre como 0 mm. "Sin dato" no es "no llovió".
- Que el estimado del clima aparezca en la pantalla donde se anota, o que complete semanas vacías.
- Que un potrero vacío, o con arroz, quede sin lluvia por no tener animales.

## Enfoques

- **A. Como el Pasto (elegido por Diego).** Una tabla propia: cada lluvia es una fila por potrero, con su fecha. Una pantalla con todos los potreros de la estancia, un número para todos y cada potrero editable.
- **B. Un dato por estancia más las excepciones.** Si se corrigen muchos potreros, casi todo serían excepciones, y el análisis tendría que rearmar el dato de cada potrero. Descartado.
- **C. Como un evento de los animales** (`evento_registro`). Esos eventos van por lote, así que los potreros sin ganado quedarían afuera. Descartado.

Dentro de A, también se descartó guardar **un valor por semana** que se actualiza (ver "Lo que decidió Diego").

## Diseño

### Datos

Tabla nueva `LecturaLluvia`, igual que `LecturaPasto`:

- `potreroId` y `campoId`.
- `fecha`: el día de la lluvia, o el día en que se midió.
- `mm`: Decimal(5,1), de 0 a 500.
  - **El 0 es una respuesta:** "se miró y no llovió".
  - El tope es solo para frenar errores de tipeo: es lo de una sola medida.
- `grupoId`: la carga de la estancia.
- `nota`.
- `usuarioId` y `creadoEn`.
- `anulada`, `anuladaEn` y `anuladaPorId`.
- Índice por potrero y fecha.

Reglas:

- **Se puede anotar más de una lluvia en un potrero el mismo día.** Por ejemplo, una a la mañana y otra a la noche.
  - Para frenar el doble clic, la pantalla avisa si ese día ya hay algo anotado: "El 30/11 ya se anotaron 20 mm en 8.1. ¿Es otra lluvia?".
  - El servidor no lo bloquea.
- Nada se edita: si hubo un error, se anula y se vuelve a anotar.

### Lo que se guarda y lo que se calcula

- **Solo se guarda cada lectura**: fecha, potrero y mm.
- Todo lo demás (acumulados, medias, comparaciones) se calcula a partir de las lecturas. Así nunca queda desactualizado.
- Ejemplo de Diego: a las 12 se leen 50 mm y se vacía el pluviómetro; a la noche se leen 20 mm más. Son dos lecturas, y el día da 70 mm.

### Períodos

- **Día:** la suma de sus lecturas.
- **Semana:** de lunes a domingo. Es la unidad del objetivo del capataz.
- **Mes.**
- **Ejercicio:** del 1 de julio al 30 de junio, por ejemplo "Ejercicio 2026-27".
  - Es el año de DICOSE (30/06) y el de las campañas de la app.
  - Cubre una temporada de pasto entera.
  - Lo eligió Diego por recomendación de Claude.
- **Año:** del 1 de enero al 31 de diciembre. Diego pidió poder ver los dos.
  - En la ficha, tocar el total anual lo cambia entre Ejercicio y Año.
  - Arranca en Ejercicio, y lo que se elige queda guardado en ese teléfono (`localStorage`).
  - El servidor manda los dos totales.
- **Un período tiene dato si hay al menos una lectura, aunque sea de 0.** Una semana sin lecturas es "sin dato" y nunca suma como 0.

### Medidas

**Por potrero:**

- **Acumulado** de la semana, del mes y del ejercicio o el año. (Los últimos 30 días se sacaron: Diego, 30/11.)
- **Días con lluvia** en el mes: días con más de 0 mm.
- **Días desde la última lluvia** (más de 0 mm).
- **Comparación con la media de la estancia** en el mismo período, por ejemplo "120 mm, un 15 % menos que el promedio de La Gateada".
  - Solo cuenta los potreros con dato en ese período.
  - Si este potrero no tiene dato, no se compara.
- **Agua caída aproximada:** mm × hectáreas × 10 = m³. 1 mm sobre 1 ha son 10 m³, o sea 10.000 litros.
  - Usa las hectáreas del potrero, no el área utilizable: la lluvia cae sobre todo el potrero.

**Por estancia** (en este paso, la usa la comparación de la ficha; una pantalla propia viene después):

- **Lámina media:** el promedio de los potreros con dato, ponderado por hectáreas.
- **Mínimo y máximo** entre potreros.
- **Agua caída aproximada:** la suma de la de cada potrero con dato.

**Media histórica** ("llovió 30 % menos de lo normal"): llega en el paso 2, con los registros del clima desde 1950. No se muestra al anotar.

### Qué potreros entran

- Los potreros activos de una estancia o de una granja.
- Los corrales y los feedlots quedan afuera, igual que en el pasto (decisión de Claude).
- Con "Todas las estancias" elegido, primero se pide cuál.

### Pantalla "Anotar lluvia" (`/pecuaria/lluvia/nueva?potrero=`)

```
Anotar lluvia · La Gateada
¿Cuándo?  [Hoy] [Ayer] [Otro día…]
¿Cuánto llovió?
mm para todos: [ 20 ]
Anotá lo que marcó y vacialo.
───────────────────────────────
8.1        [ 20 ]
8.2        [ 12 ]   corregido
12         [ 20 ]   ya tiene 15 mm el 30/11
P 55       [    ]   sin dato
───────────────────────────────
Nota (opcional)
Se anotan 54 · 3 corregidos · 4 sin dato    [Guardar]
```

- Se entra desde dos lugares:
  - "+ → Eventos", arriba y al lado de "Pasto de los potreros".
  - El ⋯ de la ficha del potrero: "Anotar lluvia". Si se abrió desde ahí, ese potrero va primero.
- **"mm para todos"** llena los renglones que no se tocaron a mano.
- Un renglón que se cambia a mano queda marcado como "corregido", y el número para todos ya no lo pisa.
- **Un renglón vacío queda sin dato** y no se guarda.
- Si ese día un potrero ya tiene una lluvia anotada, lo dice al lado ("ya tiene 15 mm el 30/11"). Al guardar, la pantalla pregunta una vez: "¿Es otra lluvia?".
- La fecha no puede ser futura.
- **Nunca se muestra un estimado del clima.**

### Servidor

- `POST /pecuaria/lluvia` con `{ campoId, fecha, nota?, lecturas: [{ potreroId, mm }] }`.
  - Guarda todo o nada, con un `grupoId` para toda la carga.
  - Da error con una fecha futura, con un potrero de otra estancia o que no lleva lluvia, y con mm fuera de rango.
- `GET /pecuaria/campos/:id/lluvia?fecha=` devuelve lo anotado ese día en la estancia, para el aviso de "ya tiene".
- `GET /pecuaria/potreros/:id/lluvia` devuelve las lluvias del potrero.
- Anular:
  - `POST /pecuaria/lluvia/:id/anular` anula la lluvia de un potrero.
  - `POST /pecuaria/lluvia/grupo/:grupoId/anular` anula toda la carga.
- Permisos:

  | Acción | Permiso |
  |---|---|
  | Ver | VER |
  | Anotar | CREAR |
  | Anular | ANULAR |

- Alcance: lo de otra estancia contesta 404.
- Auditoría:
  - `LLUVIA_REGISTRADA`: estancia, fecha, cuántos potreros, cuántos corregidos y los mm para todos.
  - `LLUVIA_ANULADA`.

### Dónde se ve

- **Ficha del potrero**, cuadrito "Lluvia" arriba:

  ```
  Lluvia                         última: hace 2 días (30/11, 70 mm)
  Semana 35 mm · Mes 120 mm · Ejercicio 2026-27: 410 mm
  Mes: 6 días con lluvia · 15 % menos que La Gateada (141 mm)
  Agua caída en el mes ≈ 60.000 m³
  ```

  - Si el período tiene semanas sin dato, se aclara: "Mes 120 mm (1 semana sin dato)".
  - Si no hay ninguna lectura: "Lluvia: sin dato · Anotar lluvia".
- **Sección plegada "Lluvia"**, con cada lectura ("30/11 · 50 mm · capataz") agrupada por mes, con el total del mes.
  - Las anuladas se tachan.
  - Cada lectura tiene "Anular", que pide ANULAR. Si era parte de una carga de toda la estancia, también ofrece "Anular la de toda la estancia".
- El servidor manda en la ficha el resumen ya calculado (`lluvia`): el del potrero y la media de la estancia en los mismos períodos.
- **Historial único del potrero** (movimientos, eventos, pasto, lluvia y usos, todo junto por fecha): es lo que va a pedir el jefe. Queda como pedido aparte, porque cambia toda la ficha.
- Funciones puras (`lluvia.js`, en el servidor; en el front, solo lo que haga falta para mostrar):
  - `lunesDe(fecha)`, `ejercicioDe(fecha)` (que devuelve `{ desde, hasta, nombre: '2026-27' }`) y `anioDe(fecha)`.
  - `lluviaEntre(lecturas, desde, hasta)`, que devuelve `{ mm, conDato, semanas, semanasConDato, diasConLluvia, ultima }`.
  - `mediaEstancia(porPotrero)`, ponderada por hectáreas, que devuelve `{ mm, min, max, potrerosConDato }`.
  - `aguaCaidaM3(mm, hectareas)`.

### Tests

- Servidor: `pecuaria-lluvia.test.js`. Cubre:
  - Anotar con correcciones y renglones sin dato.
  - Dos lluvias el mismo día.
  - El 0 cuenta como dato.
  - La suma por día, semana, mes, ejercicio y año, con semanas sin dato.
  - El ejercicio de julio a junio y el año de enero a diciembre.
  - Front: tocar el total anual cambia entre Ejercicio y Año, y lo recuerda.
  - Los días con lluvia y la última lluvia.
  - La media de la estancia ponderada por hectáreas.
  - El agua caída.
  - Rechaza una fecha futura, corrales, feedlots, mm fuera de rango y un potrero de otra estancia.
  - Anular una lluvia y una carga entera.
  - Permisos y auditoría.
- Front:
  - `lluvia.test.js` (lo puro).
  - `LluviaPage.test.jsx`: mm para todos, lo corregido no se pisa, renglón vacío, "ya tiene", Hoy / Ayer, resumen.
  - Más tests en `PotreroPage.test.jsx`.

## Lo que queda a criterio de quien lo arma

- Los nombres de los archivos y de los componentes, siguiendo el patrón del pasto.
- Cómo se ve la marca de "corregido".
