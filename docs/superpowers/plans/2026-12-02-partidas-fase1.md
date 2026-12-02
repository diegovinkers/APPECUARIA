# Partidas, fase 1: la base (02/12/2026)

Plan de la fase 1 del encargo de lotes, partidas y movimientos. Sale de la Fase 0:
diagnóstico y decisiones en `docs/DIAGNOSTICO_LOTES_PARTIDAS.md` ("Decisiones de Diego (02/12/2026)").

**No se empieza** hasta que Diego avise que la otra sesión (nombres de lote por zafra) se juntó y dé el OK
a este plan. Marcas: [C] confirmado en el código, [S] supuesto, [A] a averiguar.

## Qué logra la fase

- Cada lote sabe **de qué partidas** son sus animales ("30 del 26 y 10 del 27"), en cada foto del stock.
- Cada cambio de stock deja **el detalle**: qué partida, qué categoría, cuántas cabezas, si es exacto o
  estimado, y por qué (movimiento, evento, carga, corrección).
- Las invariantes se controlan con tests y con un script.
- La base queda lista para el sin conexión (código del celular) y para "corrige a" (G3).

## Qué NO cambia

- **Las pantallas siguen igual.** Lo nuevo va en la API; se ve recién en la fase 2. Excepciones chicas:
  la Corrección del "+" solo para el superadmin, con motivo obligatorio (decisión de Diego).
- Las fotos (`version_stock`) siguen siendo el stock (decisión G1, camino a). `fotoActual` y sus 17
  lecturas no cambian [C].
- Una categoría por lote; la regla de fechas; los nombres "26-07"; la Manga y las operaciones.

## Modelo (migración `partidas`)

**`partida`**: animales que entraron juntos. No cambia nunca (salvo completar lo que era "no sé").
- `origen`: NACIDO / COMPRADO / EXISTENCIA_INICIAL.
- `zafra_id` (de los animales, no del lote; null = no se sabe).
- `nacimiento_desde`, `nacimiento_hasta`, `certeza` (REAL / ESTIMADA), `fuente` (PARICION, SNIG,
  ESTIMACION_COMPRA, SIN_DATO).
- `fecha_compra` (si es comprada), `movimiento_id` (la entrada que la creó; null en existencia inicial).
- `uid`, `creado_en`, `usuario_id`.

**`version_stock_composicion`**: de qué partidas es cada línea de una foto.
- `linea_id` (borra en cascada con la línea), `partida_id`, `cabezas` (> 0), `estimado`.
- Único (`linea_id`, `partida_id`). La suma de una línea = sus cabezas (invariante 2).

**`cambio_stock`**: el detalle. Cada foto nueva guarda en qué se diferencia de la anterior del mismo potrero.
- `version_id`, `lote_id`, `partida_id`, `categoria_id`, `cabezas` (con signo, nunca 0), `estimado`.
- Un cambio de categoría son dos renglones (−N de la vieja, +N de la nueva, misma partida).
- El porqué sale de la foto: sus movimientos (`version_origen` / `version_destino`), su evento
  (`evento_registro.version_id`), la importación o la corrección (`origen` MANUAL + `nota` = motivo).
- Lo calcula `crearVersion` solo (comparando con la foto anterior): **los 9 lugares que escriben fotos
  no tienen que armar el detalle** [C: `crearVersion` es la única puerta, `lotes.js:141`].

**Columnas sueltas:**
- **Tabla `envio`** (`uid` del celular, ruta, respuesta): mandar dos veces lo mismo no lo carga dos veces;
  la segunda devuelve lo que ya se hizo. (Cambio al hacer el paso 1: en vez de un `uid` en cada tabla, porque
  un envío puede crear varios movimientos o registros. El `uid` del lote "pendiente" va en la fase 6.)
- `corrige_a_id` en `movimiento` y `evento_registro`: el ajuste de hoy que corrige algo viejo (G3).
  Sin pantalla todavía.

## El núcleo puro (`src/pecuaria/composicion.js`)

- `repartir(composicion, cabezas)`: cuántas de cada partida se van. Proporcional, resto mayor; los empates,
  a la partida más vieja. Si el lote tiene una sola partida, es exacto; si tiene varias, `estimado`.
- `sumar`, `restar`, `validar` (suma = cabezas, nada negativo).
- `diferencia(fotoAntes, fotoDespues)` → los renglones de `cambio_stock`.
- Se puede pasar el reparto a mano (`partidas: [{ partidaId, cabezas }]`) en la API; si suma distinto, error.

## Los que escriben fotos (9 [C]) y qué cambia en cada uno

| Dónde | Qué hace hoy | Qué cambia |
|---|---|---|
| `movimientos.service.js` origen y destino (`aplicar`) | Saca de un lote y pone en otro | La línea del destino recibe la composición repartida del origen |
| `movimientos.service.js` revertir (`copiar(antes)`) | Copia la foto de antes | Copia también la composición |
| `manga.js` | Foto de la Manga | Igual que mover |
| `entradas-salidas.service.js` | Entradas y salidas | Entrada: **partida nueva** (nacimiento → NACIDO, fecha real, PARICION; compra → COMPRADO, fecha de compra, nacimiento "no sé"; traslado de otra estancia → la composición que traía). Salida: reparto |
| `eventos.service.js` pesada / recuento | Foto con el peso o las cabezas contadas | Recuento con diferencia: reparto proporcional marcado estimado (decisión de Diego) |
| `eventos.service.js` anular | Vuelve a la foto de antes | Copia la composición |
| `stock.service.js` `guardarStock` (Corrección) | Foto MANUAL, cambia categoría, cierra lotes | Solo superadmin; motivo obligatorio; lote nuevo = partida "existencia inicial" |
| `importaciones.service.js` (planilla) | Foto PLANILLA, cierra lotes | Lote nuevo = partida "existencia inicial" (una por lote). Ver "La planilla" |

Procesos (parición, destete, ecografía) usan `aplicar` y `aplicarEntradaSalida` [C]: quedan cubiertos.
La parición crea la partida NACIDO del mes.

**La regla que cuida todo:** si `crearVersion` recibe una línea sin composición:
- el lote ya estaba en la foto anterior con las mismas cabezas → copia;
- cambió de cabezas → reparto (estimado si hay varias partidas);
- lote nuevo sin composición → error (salvo planilla y corrección, que crean la existencia inicial).

## Lo ya cargado (migración de datos)

- Se recorren todas las fotos de todos los potreros **en orden** (fecha, id) y se arma la composición de
  cada una con sus movimientos: la primera aparición de un lote (planilla, corrección) = partida
  "existencia inicial" de ese lote; nacimientos y compras = su partida real; lo demás se reparte.
- Se llenan `version_stock_composicion` y `cambio_stock` de toda la historia (para que revertir algo viejo
  siga andando). No se crea ni se cambia ninguna foto.
- En un bloque (si falla, no cambia nada) y que se pueda correr dos veces sin repetir.
- Al final, el script de invariantes tiene que dar 0 errores. Si no, no se publica.

## La planilla y la Corrección

- Hasta la carga firme, la planilla sigue como hoy. Sus lotes nuevos nacen con "existencia inicial".
- Importar: solo superadmin y solo para una estancia nueva (sin animales en la app). **Queda para cuando se
  haga la carga firme** (sigue andando para las pruebas hasta ese día) [decisión de Diego].
- Corrección: `PUT /potreros/:id/stock` pasa de `pecuaria:CREAR` a solo superadmin (`user.esSuperadmin` [C]);
  pide motivo. En el front, el botón solo para el superadmin.

## Invariantes (cada una con su test)

| Invariante | Cómo se controla en la fase 1 |
|---|---|
| El stock nunca es negativo | CHECK `cabezas > 0` en líneas y composición + `validar` |
| La composición suma las cabezas del lote | `validar` al crear la foto + script |
| Cada movimiento cuadra | Test: lo que suman los cambios de las fotos de un movimiento = 0 (adentro) o ± sus cabezas (entrada / salida) |
| Nada se borra y toda corrección deja rastro | Test: anular / revertir / corregir dejan renglones nuevos, ninguno borrado |
| Ninguna caravana en dos animales | Fase 3 (tabla `animal`) |
| El mismo archivo del bastón no se carga dos veces | Fase 2 (único por huella + tipo, G12) |

Más una prueba de punta a punta: **sumar todos los `cambio_stock` de un potrero da su foto actual**, por lote,
partida y categoría. Se corre al final de los tests de ejemplo de procesos y operaciones (los que más mueven).

Script `scripts/invariantes.mjs` (solo lee): para la base local y para la copia de producción.

## Pasos (con parada en cada uno)

1. **Modelo y núcleo puro.** Migración `partidas` (solo estructura) y `composicion.js` con sus tests.
   PARADA: Diego mira el modelo.
2. **`crearVersion` y los 9 lugares.** La regla, la partida en las entradas, el reparto, `uid` y
   `corrige_a_id` en la API (los 4 POST principales devuelven lo ya hecho si el `uid` se repite).
   Tests por cada lugar + la prueba de punta a punta.
3. **Lo ya cargado.** La migración de datos, probada en una transacción que se deshace y en la base local
   (invariantes en 0).
4. **Corrección solo superadmin** y el front manda `uid` (invisible).
5. **Revisión** con un revisor aparte, suite completa del servidor (sola, sin otra sesión corriendo) y del front.
   PARADA: Diego prueba que todo sigue igual en el celular.
6. **Producción, con el OK de Diego:** copia de seguridad, migración sobre una copia, script de invariantes
   en la copia, recién ahí publicar (Render y Railway). La copia se borra al terminar.

Al empezar el paso 1: pasar las decisiones del diagnóstico a `docs/DECISIONES.md` y `docs/PECUARIA.md`.

## Fuera de la fase 1 (va después)

- Etiqueta de composición, aparte, avisos de mezcla nuevos (sumar, entradas, toros), grupo de manejo y línea
  de DICOSE en Categorías, bastón: fase 2.
- Destete con 4 grupos, caravaneo, tabla `animal`, categorías por edad: fase 3.
- Compra completa (llegadas), venta, faena: fase 4. Indicadores y valor por rol: fase 5. Sin conexión: fase 6.

## Decidido antes de empezar (Diego, 02/12)

1. **Lo cargado hasta hoy se conserva** (Diego, 02/12): se migra con su historia (la composición de todas las
   fotos); los procesos y revertir algo viejo siguen andando. La carga firme después corrige las cabezas.
2. **"Existencia inicial": una partida por lote** (Diego, 02/12): en la carga firme se anota el origen y la
   zafra de cada lote por separado, solo si se saben. Si el lote tiene una sola partida, no se ve.

Las dos están decididas. **Plan aprobado por Diego (02/12/2026).** Se empieza cuando la otra sesión (lotes por
zafra) esté commiteada.

## Avance (02/12/2026)

Diego pidió hacer los pasos 2 a 5 seguidos y parar al final.

- **Paso 1 hecho:** modelo y `composicion.js`.
- **Paso 2 hecho:** `crearVersion` + `partidas.js`; mover, entradas y salidas, revertir, anular y la Manga. `uid` en
  `envio.js` (tabla `envio`) y `corrigeAId`. Cambios sobre el plan: (1) origen nuevo **TRASLADO** para "Traslado desde
  otro campo" (migración `partidas_traslado`: no es compra ni nacimiento); (2) en un reparto proporcional también lo que
  queda se marca estimado; (3) **ninguna foto va antes del último dato de su potrero** (la corrección y la planilla
  antes podían: rompía el detalle). Tests `pecuaria-partidas.test.js` (14) y la prueba de punta a punta al final de los
  tests grandes de procesos y operaciones (los datos de prueba ahora entran por `crearVersion`).
- **Paso 3 hecho:** `partidas.historia.js` + `partidas.migracion.js` (en runSeed). Test
  `pecuaria-partidas-historia.test.js`: se arma una historia con la app, se borran las partidas y la migración deja
  exactamente lo mismo. Base local: 170 fotos, 96 partidas, 0 avisos, invariantes en 0.
- **Paso 4 hecho:** Corrección solo superadmin con motivo (servidor y front); el front manda `uid`.
- **Paso 5 hecho:** revisión con un revisor aparte, 7 hallazgos arreglados: (1) la migración no deja detalle de una
  foto con fecha vieja (no fue el stock); (2) el front repite el mismo `uid` si se cortó la señal antes de la respuesta
  (`enviarConUid`, `client/src/api/pecuaria.test.js`); (3) `envio.js`: un 5xx deja el código marcado ("no se sabe si
  quedó cargado: revisá el Historial") en vez de borrarlo, y un envío trabado más de 2 min avisa lo mismo; (4)
  `crearVersion` bloquea el potrero; (6) una salida entera respeta las partidas elegidas a mano; (7) la migración no
  arranca a medias (avisa), saltea las líneas en 0 y un error no frena el arranque. Límite que queda: la respuesta del
  `uid` se anota fuera de la transacción de la carga (lo cierra la fase 6).
