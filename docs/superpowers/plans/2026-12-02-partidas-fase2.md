# Partidas, fase 2: ver las partidas, el aparte y los avisos (02/12/2026)

Plan de la fase 2 del encargo de lotes, partidas y movimientos. Sale de:
- las decisiones de Diego en `docs/DIAGNOSTICO_LOTES_PARTIDAS.md` ("Decisiones de Diego (02/12/2026)");
- lo que la fase 1 dejó para después (`2026-12-02-partidas-fase1.md`, "Fuera de la fase 1");
- cómo quedó la base (`docs/PECUARIA.md` §11).

Marcas: [C] confirmado en el código, [S] supuesto, [A] a averiguar.

**Estado: aprobado por Diego (02/12/2026): todo seguido, con una sola parada al final (paso 6).**

## Qué logra la fase

La fase 1 guardó de qué partidas es cada lote, pero en pantalla no se ve nada. Esta fase lo muestra y lo usa:

- **Cada lote dice de qué es:** "30 del 26 y 10 del 27", con "≈" si es estimado. Si el lote tiene una sola
  partida sin datos (lo cargado hasta hoy), no se ve nada.
- **La carga firme se puede hacer:** el día que se cuenta todo, se anota el origen y la zafra de cada lote,
  solo si se saben.
- **El aparte:** punta / medio / cola (tamaño), con su historial, y la etiqueta en el lote ("punta del 27").
- **Avisos de mezcla completos:** se tapan los huecos de hoy (sumar a otro lote, entradas, "Terneros/as") y
  cada categoría elige su grupo de manejo en Configuración.
- **Cada categoría elige su línea de DICOSE** (solo configuración, para la declaración del 30/6 de más adelante).

## Qué NO cambia

- Los pasos para cargar: mover, registrar, anotar un evento siguen igual. Lo nuevo es opcional o un dato de
  más en la vista previa.
- Una categoría por lote, la regla de fechas, los nombres "26-07", la Manga, los procesos.
- La planilla sigue como hoy hasta el día de la carga firme (decisión de Diego). Ese día se apaga para las
  estancias que ya están (ver "Fuera de la fase 2").

## Pasos

### 1. Ver las partidas

- **API:** la ficha del lote, la ficha del potrero (lotes de hoy), la lista de potreros y el "+" traen, por lote,
  `partidas`: [{ id, origen, zafra, cabezas, estimado }] y un texto corto armado en el servidor.
- **Texto:** por zafra de los animales ("30 del 26 y 10 del 27"). Sin zafra: "40 sin dato". Una sola
  partida sin datos: nada. Comprados y nacidos se distinguen solo en la ficha del lote ("12 nacidos acá el
  15/09 · 30 comprados (Compra del 10/11)").
- **"≈" en lo estimado**, igual que en el peso y el valor [C].
- **Dónde se ve:**
  - ficha del lote: la lista completa, con de dónde vino cada partida;
  - ficha del potrero, "Lotes hoy": la etiqueta debajo del nombre;
  - tabla de Potreros: en la compu, columna "Partidas"; en el celular, nada (no entra);
  - el "+": al elegir el lote.
- **Al mover un lote con varias partidas:** en la vista previa, "Salen ≈24 del 26 y ≈6 del 27" con "Elegir
  de cuáles" (la API ya lo acepta: `partidas`) [C]. Si no se toca, reparto proporcional como hoy.
- Tests: la etiqueta (pura), las rutas, la vista previa, las pantallas a 375 y 1280 px.

### 2. La carga firme: completar lo que es "no sé"

- En la ficha del lote, "Completar origen y zafra" de su existencia inicial: origen (nacido acá / comprado /
  no sé), zafra o fecha de nacimiento (desde–hasta), con "no sé" por defecto. Ningún campo obligatorio.
- Lo mismo para una partida comprada o nacida en la app a la que le falta algo (fecha de compra, nacimiento).
- Una partida no cambia nunca, salvo completar lo que era "no sé" (fase 1). Corregir un dato ya cargado:
  solo el superadmin, con motivo.
- Auditoría: `PARTIDA_COMPLETADA` con lo de antes y lo de después.
- Permiso: `pecuaria:EDITAR` [S] (el encargado lo hace en su estancia).

### 3. Categorías: grupo de manejo y línea de DICOSE

- Migración: `categoria.grupo_manejo` (enum con los grupos de `mezcla.js`) y `categoria.linea_dicose`.
- La primera vez, el grupo sale de la tabla de hoy (por nombre, como ahora [C]), con los cambios aprobados el 02/12:
  - la CUT pasa a vientres;
  - "Vacas paridas", "Vaquillonas paridas/preñadas" y "Terneros/as chicos" salen de la tabla (los cubre el
    aviso del proceso).
  Desde ahí, se edita en Configuración → Categorías (un selector más al tocar "Editar").
- **Líneas de DICOSE** [A]: la lista de la declaración jurada (toros, vacas de cría, vacas de invernada,
  novillos por edad, vaquillonas por edad, terneros y terneras). La saco de `docs/PECUARIA.md` §7c (TEA4 de
  CIGAM) y de la planilla de la declaración. Si falta algo, queda "sin línea" y no frena nada.
- Tests: la siembra, el selector, la auditoría (`CATEGORIA_EDITADA` [C]).

### 4. Avisos de mezcla completos

`mezcla.js` lee el grupo de la categoría desde la base (ya no por nombre). Avisos nuevos:
- **Sumar a otro lote:** "30 Terneros se suman a un lote de Terneras: pasan a ser Terneras". Hoy cambia la
  categoría sin avisar [C].
- **Entradas** (una compra o un nacimiento que se suma a un lote): el mismo control que mover.
- **Toros con cualquier hembra que no sea vientre** (hoy solo con la recría).
- **"Terneros/as" con vientres no avisa** (es la cría al pie).
- **Nacidos con comprados** en el mismo lote: aviso discreto, con confirmar o cancelar (decidido el 02/12).
- Siguen siendo avisos: nunca bloquean [C].
- Tests: cada aviso nuevo, en la vista previa del "+", de las entradas y de los procesos.

### 5. El aparte: punta / medio / cola

- Migración: tabla `aparte`: lote, tamaño (PUNTA / MEDIO / COLA), fecha, quién, la operación o el
  movimiento donde se hizo. Con historial: nada se borra.
- **Dónde se anota:**
  - al separar un lote (mover una parte, sacar de la Manga): "¿Es un aparte?" con los tres botones, opcional,
    para lo que sale y lo que queda;
  - como evento sobre un lote ya armado ("Anotar evento → Aparte").
- **Al partir un lote,** cada parte se lleva el último aparte del lote, salvo que se anote otro.
- **Etiqueta:** "punta del 27" (el aparte + la zafra de la partida más grande). En la ficha del lote, el
  historial de apartes.
- **Filtro** "Tamaño: punta / medio / cola" en Potreros.
- Tests: anotar, heredar al partir, anular, el filtro.
- [A] Pregunta 7 a los encargados: cómo le dicen al grupo del medio. Mientras tanto, "medio" (se cambia en
  un solo lugar).

### 6. Revisión y pruebas

- Un revisor aparte, la suite completa del servidor (sola) y la del front.
- Recorrida a 375 y 1280 px contra la base de TEST con un escenario ficticio.
- **PARADA:** Diego lo prueba en la base local o en Render.

### 7. Publicar, con el OK de Diego

- Render (push a `main`).
- Railway con copia de seguridad y prueba sobre una copia, como la fase 1. Si la fase 1 todavía no está en
  Railway, van juntas.

## Paradas

Al final de los pasos 1 y 5, porque son los que se ven, y en el 6. Si Diego prefiere, todo seguido y se para
solo en el 6, como en la fase 1.

## Fuera de la fase 2

- **El bastón** (importar el archivo, sumar caravanas a un registro, "faltan 2: ¿no están o no se leyeron?",
  G12). Pasa a la fase 3 junto con la tabla `animal`. Motivo: sin un archivo de ejemplo y sin las respuestas
  24 (modelo del bastón) y LOGISTICA §9 pregunta 2 (cómo baja hoy el archivo), se programaría a ciegas.
  Las tablas `sesion_baston` y `lectura_baston` ya existen y no se usan [C].
- **Planilla solo para el superadmin y solo para una estancia nueva:** se hace el día de la carga firme (es un
  cambio chico en las rutas). Hasta ese día sigue como hoy.
- **Cabeza / cuerpo / cola** (tandas de parición): espera las 5 respuestas de Diego en
  `docs/superpowers/prompts/2026-11-27-tandas-de-paricion.md`. Con la partida ya se puede calcular.
- **Valor del ganado por estado** (una preñada vale más) y **capataz sin USD**: fase 5.
- Destete con 4 grupos, caravaneo y categorías por edad: fase 3. Compras con llegadas: fase 4. Sin conexión:
  fase 6.

## Preguntas abiertas (no frenan el arranque)

1. **Pregunta 7 a los encargados:** el nombre del grupo del medio en el aparte. Va "medio" hasta que contesten.
2. **La lista de líneas de DICOSE:** se arma desde CIGAM y la declaración. Si Diego tiene la última declaración
   jurada, ayuda (solo la estructura, sin números de DICOSE).
3. **Quién completa el origen y la zafra:** se propone `EDITAR` (encargado en su estancia y jefe).

Solo datos ficticios en código, seed y tests (regla de confidencialidad).

## Avance (02/12/2026)

Pasos 1 a 5 hechos, sin commitear (detalle en `docs/PECUARIA.md` §11, "Cómo quedó la fase 2"). Quedaron para
después: el aparte en las partes que se sacan de la Manga (pantalla) y el filtro "Tamaño" en Potreros. Paso 6:
tests de las partes tocadas en verde; faltan la suite completa del servidor, el revisor aparte y la recorrida en
el navegador.
