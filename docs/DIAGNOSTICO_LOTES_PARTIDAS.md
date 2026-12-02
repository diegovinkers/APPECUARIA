# Diagnóstico: lotes, partidas y movimientos (Fase 0)

02/12/2026. Solo lectura: no se tocó código. Se leyó `schema.prisma` (con los cambios sin commitear de la sesión de nombres por zafra), `lotes.js`, `stock.service.js`, `movimientos.service.js`, `entradas-salidas.service.js`, `eventos.service.js`, `eventos.datos.js`, `importaciones.service.js`, `procesos.service.js` (parición y destete), el seed de tipos, `docs/DECISIONES.md` §10–11, `docs/PECUARIA.md`, `docs/LOGISTICA_MOVIMIENTOS.md` y la idea `docs/superpowers/prompts/2026-11-27-tandas-de-paricion.md`.

Marcas: **[C]** confirmado (código, archivo o dicho por la empresa) · **[S]** supuesto · **[A]** a averiguar.

---

## 0. Lo que duele, en 8 renglones

1. **El stock hoy no es un libro de movimientos: es una foto por potrero.** Hay 9 lugares que escriben fotos y 4 lo hacen sin movimiento (planilla, corrección a mano, pesada/recuento y su anulación). "El stock solo cambia por movimientos" hoy no se cumple. [C]
2. **Un lote tiene una sola categoría** (decisión del 17/11, y así está en el modelo). La composición "por partida y por categoría" la rompe. Además, al juntar, los animales toman la categoría del destino sin que quede un cambio de categoría. [C]
3. **No se puede cargar nada con fecha anterior al último dato del potrero**, y revertir restaura la foto anterior solo si nada cambió después. Eso choca con "editar = anular + corregir" de algo viejo y con la carga sin conexión. [C]
4. **"Operación" ya significa otra cosa en la app**: la página Operaciones y la Manga (`EventoMovimiento`). Todo movimiento está hoy dentro de una. [C]
5. **"Hoy todos pueden hacer lo mismo" contradice lo publicado**: hay roles con permisos distintos desde el 18/11, y desde el 01/12 el entre campos es solo para quien ve todas las estancias. [C]
6. **El destete decidido no coincide con el que corre hoy**, ni con la regla de separar (el que se queda conserva el número). [C]
7. **"La vaquillona pasa a vaca al parir" (recomendado) contradice la decisión del 23/11**: la categoría de la madre no cambia; el estado sale del proceso. [C]
8. **Reimportar la planilla pisa la foto y cierra los lotes que no vienen**: con partidas, borraría la composición. La fecha de corte de la planilla deja de ser una pregunta menor. [C]

---

## Decisiones de Diego (02/12/2026)

- **G1 se rebaja de grave a ajuste interno.** El número del stock está bien si se arranca de un conteo firme y todo se registra en la app; lo que falta es el rastro de qué partida cambió. Las fotos siguen siendo el stock (camino a), y cada cambio deja un movimiento con detalle.
- **Corrección de stock ("Editar stock" del "+"):** sale para todos y queda **solo para el superadmin**. Hoy pide `pecuaria:CREAR`, así que la puede usar cualquiera que registra, capataz incluido [C, `pecuaria.routes.js`]. Cuando se use, queda como ajuste con motivo.
- **Planilla:** antes de usar producción en firme se arregla bien el stock (carga inicial firme). Después, la planilla no se vuelve a importar. **La app es el stock; no se controla por otro lado.**
  - **Cuándo (decisión pendiente 3):** la carga firme va **después de publicar la base nueva (fase 1)**, un día con el ganado contado de verdad (lo elige Diego con los encargados). Hasta ese día la planilla sigue como hoy (son pruebas). Ese día todo entra como "existencia inicial".
  - **Después:** Importar planilla queda **solo para el superadmin y solo para una estancia nueva** (sin animales en la app). En una estancia que ya está, las diferencias van por recuento.
  - **El archivo del bastón es otra cosa:** no pisa el stock, **suma** caravanas dentro de un registro (compra, destete, recuento), siempre que haga falta. En una compra, cada caravana toma los datos de la compra (categoría, partida "Compra #12", llegada, potrero); lo de cada animal (sexo, nacimiento, raza) se completa después con "no sé" mientras tanto, o desde SNIG si se puede (pregunta 17). Si el archivo no coincide con las cabezas, avisa. Qué trae el archivo [S: solo caravana y hora]: pregunta 24. Fases 2 y 4.
- **Recuento:** puede ser **por la Manga** (con movimiento: los lotes van enteros a la Manga y el recuento se anota ahí; ya existe [C], y en la Manga también está "No está" con motivo [C]) **o derecho** en el potrero. En los dos casos, una diferencia queda como ajuste con motivo y con detalle por partida (si el lote tiene varias, reparto proporcional marcado estimado).
- **G2: una sola categoría por lote**, varios lotes por potrero (como hoy). Si un movimiento va a mezclar lo que no se debe (terneros con terneras, etc.), **la app avisa** antes de confirmar.
  - Hoy los avisos de mezcla existen (`mezcla.js`, 25/11) en la vista previa del "+" y de los procesos, sin bloquear [C]. La tabla de grupos de manejo sigue sin confirmar.
  - **Hueco [C]:** al **sumar a otro lote** (`avisosDeMezclaMover`, modo SUMAR) solo se mira la categoría del lote destino: 30 terneros sumados a un lote de terneras pasan a ser terneras **sin ningún aviso**. Tampoco avisan las entradas (una compra que se suma a un lote) ni "Terneros/as" (sin sexo) con terneros o terneras.
  - Con partidas: el aviso de nacidos con comprados (decidido: discreto, con confirmar o cancelar).
- **G3: se mantiene la regla de fechas.** Corregir algo viejo = un ajuste con fecha de hoy que dice qué corrige ("corrige la venta del 20/11"), con la fecha del hecho original como dato. El pasado no se reescribe. Lo que llega tarde (sin señal) va a una bandeja para revisar antes de aplicarse.
- **Lo ya cargado (decisión pendiente 4): opción C.** Partida "existencia inicial" sin origen ni zafra por defecto. En la carga firme antes de producción, se anota origen y zafra de cada lote solo si se saben ("no sé" por defecto, sin paso obligatorio). La app no adivina por la categoría. Lo nacido o comprado en la app después del 13/11 toma su partida real (nacimiento, parición por mes, compra).
- **Sin conexión (decisión pendiente 1):** la base queda lista desde la fase 1: cada registro con un código propio generado en el celular (no se carga dos veces lo mismo) y lote "pendiente" hasta que el servidor le da su número. Fechas del hecho y de carga, y nada se borra: ya existen. Guardar y mandar sin conexión: fase 6, con la prioridad según la pregunta 23 (señal).
- **G5, permisos: se quedan como están publicados** (reemplaza el "hoy todos pueden hacer lo mismo" del encargo). "Todos pueden hacer lo mismo" se refería al dueño y los jefes pecuarios (Diego, 02/12). Vos: todo, y la corrección de stock solo vos. **Dirección (dueño): igual que el jefe pecuario** (hoy solo ve: se le dan los mismos permisos desde Roles, sin código). Jefe pecuario: todas las estancias, anota, deshace, importa, configura y hace el entre campos. Encargado: todo en su estancia (entre campos solo si tiene todas). Capataz/peón: ve y anota en su estancia; no deshace, no importa ni configura. Se cambia desde Usuarios y Roles.
- **Visto bueno de compras (decisión pendiente 2): no hay visto bueno.** Cualquiera que registra puede ingresar un lote comprado con todos los datos necesarios, y queda registrado todo (quién, cuándo, cada dato; auditoría). Ojo con la regla de CIGAM del encargo: la plata (precio, proveedor, factura) manda CIGAM; en la app va el número de documento, no el proveedor (además es dato sensible).
- **Datos de una compra.** Obligatorios: fecha de llegada, cabezas, categoría, potrero (o la Manga) y guía (ya lo es hoy). Con "no sé" y para completar después: peso, fecha de compra, zafra o nacimiento, caravanas (o archivo del bastón) y número de documento de CIGAM. Lo incompleto se ve marcado en la compra.
- **G4, nombres.** "Operación" sigue siendo lo que se hizo por la Manga (como hoy). Lo comercial se llama por lo que es: "Compra #12" (con sus llegadas), "Venta #8", "Faena #3". **"Tarea" queda reservada** para lo que hay que hacer: objetivos y lo que la app agrega sola al capataz (ej.: pronóstico de lluvia cerca → "medí la lluvia"; avisa que llueve, nunca muestra los mm del pronóstico, decisión del 30/11).
- **Categoría = qué animal es y su edad** (ternero, vaquillona 1-2, novillo 2-3, vaca de cría…). Preñada, parida o vacía lo dice el proceso; grande o chico, el aparte (punta, medio, cola). Así cada dato está en un solo lugar.
  - Trabajo que trae: (1) en la carga firme, las categorías que dicen estado o tamaño ("Vacas paridas", "Vaquillonas preñadas", "Terneros chicos") pasan a la base y el estado va al proceso; (2) el valor del ganado sale de categoría + estado del proceso (una preñada vale más) [S: cómo exactamente, a diseñar]; (3) si CIGAM usa categorías con estado, se traduce al leer [A].
- **G6, destete: un solo registro con 4 grupos.** El encargado anota cuántos de cada uno (lo mismo que separan en la manga; no suma pasos):
  - Terneros → lote nuevo, a otro potrero. Terneras → lote nuevo, a otro potrero (el sexo sale de estos dos números, no de las caravanas).
  - Vacas de cría (vuelven a criar) → se quedan en su lote, **con su número** (regla de separar: el que se queda conserva el número).
  - Vacas de invernada (no crían más) → lote nuevo, cambian de categoría, a otro potrero. Las que estaban marcadas CUT ("cría último ternero") salen propuestas acá.
  - Reemplaza el "las vacas en dos lotes nuevos" del encargo. Hoy [C] las madres quedan en su lote y las crías van enteras como "Terneros/as".
  - Nombres de las categorías [S]: "Vacas de cría", "Vacas de invernada", "Vacas CUT" (ya existen en la app). Confirmar con los encargados (pregunta 1).
- **Tabla de mezclas (`mezcla.js`) aprobada como base** (se ajusta con lo que digan los encargados; solo avisa, nunca bloquea):
  - Grupos: Vientres (vacas de cría, vaquillonas para servir, vacas CUT y sus terneros al pie "Terneros/as"), Engorde de hembras (vacas y vaquillonas de invernada), Recría (vaquillonas sin servir), Destetados (terneros, terneras), Novillos, Toros.
  - Avisa: vientres con engorde de hembras, novillos, recría o destetados; engorde de hembras con novillos o destetados; recría con novillos o toros; terneros con terneras; novillos con cualquier hembra; estados distintos del mismo proceso. Toros con vientres no avisa (entore).
  - Cambios contra el código de hoy [C]: la CUT pasa de engorde a vientres; "Vacas paridas", "Vaquillonas paridas/preñadas" y "Terneros/as chicos" salen de la tabla (las cubre el aviso del proceso); "Terneros/as" con vientres no avisa. Arreglar el hueco de sumar y de las entradas.
  - Se suman (Diego, 02/12): **toros con cualquier hembra que no sea vientre** (como el novillo; hoy solo con la recría), y **cada categoría con su grupo de manejo** elegible en Configuración → Categorías (hoy una categoría que no está en la tabla no avisa nunca [C]).
- **El bastón no gana solo** (cambia el principio del encargo "si no coincide, gana el bastón"). Si el archivo no coincide con lo estimado, la app pregunta una vez: "Faltan 2: ¿no están o no se leyeron?". "No están" → ajuste con motivo. "No se leyeron" → el stock queda y la diferencia queda guardada. Si sobran caravanas, se suman con aviso. Un toque, solo con diferencia. (Relacionado: `LOGISTICA_MOVIMIENTOS.md` §9, pregunta 9.)
- **Compra sin "pactada" en la v1** (refuta esa parte de lo recomendado: agrega un paso). La compra nace con la primera llegada. Sí tiene **llegada parcial / completa**: al anotar la llegada, "¿Llega todo o falta algún camión?"; si falta, queda abierta y la próxima llegada se suma a la misma "Compra #12". Lo pactado se puede sumar después sin cambiar la base.
- **Categoría de manejo y de DICOSE por separado** (valida lo recomendado): en Configuración → Categorías, cada categoría elige su línea de DICOSE (como su grupo de mezcla). Si hace falta la edad, sale de la partida; sin dato, la línea de la categoría. Solo configuración, sin pasos en el campo. Sirve para que la app arme la declaración del 30/6. A averiguar: si DICOSE pide terneros y terneras por separado (hoy hay "Terneros/as" sin sexo hasta el destete).
- **Pantallas (lo que pide el encargo):**
  - **Tres tamaños** como regla para todas las pantallas: celular lo esencial, compu algo más, pantalla muy grande todo. Hoy ya hay celular y compu, más columnas extra en `2xl` [C]; falta escribir la regla y aplicarla pareja.
  - **Por rol, también los datos** (hoy el rol solo esconde botones [C]): **capataz y peón no ven el valor del ganado en USD** (Resumen, ficha del potrero, análisis del feedlot); ven cabezas, kilos y potreros. Dueño, jefe y encargado lo ven. Cómo se implementa (permiso o rol): a definir en su fase.
  - **En cada lote**, el nombre grande con la etiqueta de composición ("30 del 26 y 10 del 27") y el aparte ("punta del 27"): fase 2.
  - **Lo estimado se ve distinto**: el mismo "≈" que ya se usa en peso, kg/ha y valor [C], también para fechas y cabezas estimadas.
- **G15, palabras:** **cabeza / cuerpo / cola** = siempre **cuándo** (la preñez de la vaca en la ecografía y, después, el ternero que nace de esa tanda; la app ya separa terneros por mes de nacimiento). **Punta / medio / cola** = siempre **tamaño** al apartar. La idea de las tandas (`2026-11-27-tandas-de-paricion.md`) se reescribe con estas palabras. Confirmar uso con los encargados (preguntas 7 y 11).
- **Ajuste a la categoría:** dice qué animal es, su edad y **para qué está** (cría o invernada), como pide DICOSE [S]. Preñada o parida sigue en el proceso.
- **G7:** la vaquillona **no** pasa sola a vaca al parir (sigue la decisión del 23/11). Pasa en el cambio anual (antes del 30/6): la app lo propone y el encargado confirma. Preguntar a los encargados cómo lo hacen hoy (`PECUARIA.md` §9, "A averiguar" 3).

---

## 1. Cómo funciona hoy lo que importa acá

- **Stock = foto por potrero** (`VersionStock` + `VersionStockLinea`). Cada línea es un lote con su categoría, cabezas y peso promedio. El stock actual es la última foto por fecha y, a igual fecha, la última cargada (`fotoActual`, `lotes.js`). Un potrero vacío es una foto sin líneas. [C]
- **Quién escribe fotos** (`crearVersion`): mover (`movimientos.service.js`, origen y destino), revertir (restaura la foto de antes), entradas y salidas, Manga, pesada y recuento (`eventos.service.js`), anular una pesada o un recuento, la corrección a mano (`guardarStock`, origen MANUAL) y la planilla (origen PLANILLA). La foto se lee en 17 lugares. [C]
- **Movimiento** (`movimiento`): lote y potrero de origen y destino (uno puede faltar en entradas y salidas), cabezas, peso, categoría de origen y de destino, tipo, causa, guía, lote de las madres, fecha del hecho (`fecha`) y de carga (`creadoEn`), usuario, `revierteAId`, operación y paso, proceso y ancla. Las cabezas no se desglosan: no hay detalle. [C]
- **Operación** (`EventoMovimiento`): agrupa los pasos (SIMPLE, MANGA, MULTIPLE, ENTRE_CAMPOS, REVERSION, PROCESO). Abierta mientras hay animales en la Manga. Se revierte entera. [C]
- **Lote**: una categoría, un potrero, nombre "26-07" (zafra de creación + número, otra sesión), `raiz_id` (de qué lote salió), fecha y peso de entrada al corral, `operacionId` si está en la Manga. [C]
- **Eventos** (`evento_registro`): uno por lote, con `datos` JSON validados por tipo, `grupoId` por carga, anulables. [C]

---

## 2. Tabla de encaje

| Qué pide el diseño | Qué existe hoy | Qué se reutiliza | Qué cambia o falta |
|---|---|---|---|
| **Zafra** (1/7–30/6, tabla) | Tabla `zafra` con `ultimo_numero` [C]. Los procesos usan otra forma: `proceso.campania` = "2026-27" (texto) [C]. | La tabla `zafra`. | Las partidas necesitan zafras **anteriores** ("25", "24"…) para animales nacidos antes de 1/7/2026. Unificar `campania` con la tabla (después, no bloquea). |
| **Lote: nombre fijo, contenido que cambia** | "26-07", único, no cambia (otra sesión) [C]. | Todo. | Nada en esta sesión. Sin conexión, el número lo asigna el servidor (ver decisión pendiente 1). |
| **Separar / juntar** | Mover en modos SUMAR, NUEVO y ENTERO; `raiz_id` en la parte que se va [C]. Al **sumar**, los animales toman la categoría del lote destino [C]. | Los tres modos, `raiz_id`, las vistas previas. | El detalle del movimiento tiene que llevar qué partidas pasaron. Al juntar categorías distintas, queda un cambio de categoría implícito sin registrar (grieta G2). |
| **Partida** (origen, zafra, nacimiento desde/hasta, certeza, fuente, compra) | No existe [C]. Lo más parecido: el lote del mes de la parición en un proceso ("terneros de oct-2027", ya anotado por `loteDelMes`) [C] y la fecha/peso de entrada del corral [C]. | La parición de Procesos ya sabe origen (nacido), mes y proceso: es una partida natural. Las entradas COMPRA saben fecha y guía. | Tabla nueva. Lo cargado desde la planilla no tiene ninguno de estos datos. |
| **Composición** (lote × partida × categoría × cabezas) | No existe. La línea de la foto tiene **una** categoría y **un** total por lote [C]. | La línea de la foto. | Un nivel más debajo de cada línea (o de cada lote). Choca con "un lote = una categoría" (G2). |
| **Movimiento con detalle** | Movimiento sin detalle [C]. | El movimiento como cabecera: tipo, fecha del hecho y de carga, usuario, lotes, operación. | Tabla de detalle (partida, categoría origen/destino, cabezas, certeza). Que cada escritura de foto tenga su movimiento (G1). |
| **Anular / "editar" = anular + corregido** | Movimientos: reversión con movimiento inverso, solo si nada cambió después en esos potreros [C]. Eventos: `anulado`, `anuladoPorId`, `anuladoEn` [C]. Operaciones: revertir entera o "anular el último paso" [C]. Editar no existe. | La reversión, la anulación de eventos y la regla "nada cambió después". | "Editar" algo que no es lo último no es posible con fotos (G3). Falta el enlace "corrige a" entre el anulado y el corregido. |
| **Fecha del hecho y de carga** | `fecha` + `creadoEn` en movimiento, foto, evento, operación [C]. Regla: la fecha no puede ser anterior al último dato del potrero [C]. Las reversiones y anulaciones van con fecha de hoy [C]. | Los dos campos. | La regla de fecha (G3). |
| **Real o estimado, y de dónde salió** | No hay campo genérico [C]. Solo marcas puntuales: peso "≈" (de la categoría), hectáreas "a confirmar" [C]. | La idea de mostrar "≈". | Certeza y fuente en partida (nacimiento) y en el detalle del movimiento (cabezas por partida). |
| **Stock por categoría, estancia y potrero** | Resumen (categorías × CN/Verdeos/Corral/Otro/Manga), tabla de Potreros, ficha del potrero, "Todas las estancias", feedlots [C]. | Todo. Es la pantalla que más tiene que cuidar la base. | Sumar la etiqueta de composición ("30 del 26 y 10 del 27"). Si la foto sigue siendo la fuente, estas pantallas no cambian. |
| **Recuento** | Evento RECUENTO: con diferencia, motivo obligatorio y foto nueva con las contadas; en 0 cierra el lote [C]. | Todo. | Con partidas: ¿de qué partida faltan o sobran? Necesita el reparto proporcional estimado (ver G14). |
| **Muerte, venta, consumo, pérdida** | Salidas con tipo, causa (si la pide), guía, precio de venta [C]. | Todo. | Detalle por partida (reparto proporcional si el lote está mezclado). |
| **Compra** | Entrada COMPRA: a un lote que ya está o a uno nuevo, con guía, peso opcional, por la Manga o derecho [C]. **Puede sumarse a un lote de nacidos sin aviso** [C]. | La entrada, la Manga, la guía. | Partida "comprado" con fecha de compra, peso y fecha de compra/llegada; aviso de mezcla nacidos/comprados (decidido); caravanas y pesada en la misma pantalla (decidido). |
| **Operación comercial** (compra, venta, faena, traslado; varias llegadas; estados físico y de documento; CIGAM) | No existe. La palabra "operación" ya es `EventoMovimiento` [C]. | Cada llegada puede ser una operación de hoy (SIMPLE o por la Manga). | Entidad nueva **por encima** de las operaciones de hoy, con otro nombre (G4). |
| **Traslado entre estancias** | ENTRE_CAMPOS: 3 pasos por las dos Mangas, varias estancias de destino, solo para quien ve todas [C]. | Todo. | Nada de base; el papeleo iría en la entidad nueva. |
| **Eventos que existen de verdad** | 30 tipos en el seed [C]. **Mueven:** SUMAR_LOTE, LOTE_NUEVO, LOTE_ENTERO, CAMBIO_CATEGORIA, REVERSION, ENTRE_CAMPOS, DESTETE. **Entran:** NACIMIENTO, COMPRA, TRASLADO_ENTRADA. **Salen:** MUERTE, CONSUMO, VENTA (venta o faena), TRASLADO_SALIDA, PERDIDA. **Registro:** PESADA, ECOGRAFIA, INSEMINACION, TRANSFERENCIA_EMBRIONES, ENTORE, ABORTO, CASTRACION, IDENTIFICACION ("Caravaneo o señalada"), VACUNA_CARBUNCLO, VACUNA_AFTOSA, TRATAMIENTO, ALIMENTACION, RECUENTO, FIN_SERVICIO, PARICION. Con datos propios: PESADA (peso), RECUENTO (contadas, motivo), ECOGRAFIA (preñadas, vacías), vacunas/tratamiento (producto), alimentación (ración, kg) [C]. El resto solo cuenta cabezas [C]. | El catálogo y el camino de 4 pasos. | **El caravaneo existe solo de nombre**: no guarda caravanas. Faltan aparte, recaravaneo, corrección como evento (hoy es "Editar stock"). |
| **Caravaneo y recaravaneo** | IDENTIFICACION sin caravanas [C]. Parición: `linea.caravanas` como texto libre opcional (hoy la pantalla no lo pide) [C]. | El tipo IDENTIFICACION. | Tabla de caravanas por animal, historial, "caravana vieja → nueva". |
| **Animal** (preparada, puede quedar vacía) | No existe. Existe **`toro`** uno por uno (identificación, raza, genética, lote) [C]. | El concepto del toro. | Tabla `animal`. El toro debería ser un animal (no dos registros del mismo bicho) [S]. |
| **Bastón** | Tablas `importacion` (tipo BASTON, huella), `sesion_baston`, `lectura_baston` **sin código** [C]. Formato del .txt confirmado: caravana, fecha, hora y 11 campos vacíos, sin peso [C]. Plan del bastón en `LOGISTICA_MOVIMIENTOS.md` §5–8 [C]. | Las tres tablas y el plan. | El código entero. La huella **no es única** en la base (solo índice) y la lectura no se repite solo dentro de una sesión [C]: el invariante "subir dos veces no duplica" no está garantizado. |
| **Estado reproductivo** (vacía, entorada, preñada, parida, destetada) | Rol del lote en el proceso (`proceso_lote.rol`: VIENTRES, SIN_SERVIR, PRENADAS, VACIAS, PARIDAS, CRIAS, LIBRES), con nombres editables (`estado_reproductivo`) [C]. **Una vaca puede estar en dos procesos** (parida en uno, entorada en otro) [C]. | Todo. Coincide con lo recomendado. | Por lote, no por vaca. Por animal, recién con la tabla `animal`. No es "un estado": puede ser dos a la vez (G19). |
| **Posición de preñez** (cabeza/cuerpo/cola por la ecografía) | La ecografía de un proceso separa preñadas **por mes esperado de parto** [C]. | El mes esperado ya alcanza para deducir la posición por lote. | Guardarla con nombre y por vaca (con `animal`). Ojo: la idea del 27/11 usa "cabeza/cuerpo/cola" para **terneros** por fecha de nacimiento, que con el glosario nuevo es otra cosa (G15). |
| **Aparte** (punta/medio/cola de una zafra, con historial) | No existe [C]. | — | Tabla `lote_aparte`. |
| **Destete** | Dentro de un proceso: el lote de crías entero a otro potrero, con categoría al llegar y peso; las madres **se quedan en su lote** y salen del proceso (LIBRES) cuando no les quedan crías [C]. Fuera de un proceso: mover con `destete: true` [C]. Los terneros nacen en "Terneros/as" **sin sexo** [C]. | El camino del destete, el control de que terneros y vacas no queden juntos. | Partir vacas en dos y terneros por sexo (decidido). El sexo no se sabe hoy hasta el destete (G6). |
| **Parición** | Por mes, un lote por mes y potrero, terneros sin sexo, embriones a "Terneros/as Wagyu" [C]. | Es la mejor fuente de partidas reales. | Que cada lote del mes cree su partida (nacido, zafra, mes, certeza). |
| **Categoría: no se edita, cambia por evento, por edad o por efecto** | Cambia por: CAMBIO_CATEGORIA [C], lote entero con categoría nueva [C], **sumar a otro lote** [C], **corrección a mano** (`guardarStock` cambia `lote.categoriaId`) [C], **planilla** [C]. La madre no cambia al parir (23/11) [C]. | El movimiento CAMBIO_CATEGORIA. | Cerrar los tres caminos que la cambian sin registro. Por edad: no hay fechas de nacimiento [C]. |
| **Categoría de manejo vs DICOSE** | `categoria.idCategoriaCigam` (25 de 33 vinculadas) [C]. DICOSE usa franjas de edad (Nov 1-2, 2-3, +3; Vaq 1-2, +2) [C]. | El catálogo. | La equivalencia no es categoría → DICOSE: es **categoría + edad** → DICOSE. Necesita la partida (nacimiento). |
| **CIGAM** | Solo lectura, sin conexión; TEA4 vacío [C]. Claves `id_*_cigam` en campo, potrero, categoría, lote, tipo [C]. | Las claves. | Número de documento en la entidad comercial nueva. |
| **Auditoría** | `registrar(req, { accion, entidad, entidadId, detalle })`, con antes/después [C]. | Todo. | Nada. |
| **Roles** | Roles con permisos por módulo y acción, alcance por estancia; capataz sin revertir ni importar ni configurar; entre campos solo con "todas las estancias" [C]. | Todo. | Contradice "hoy todos pueden hacer lo mismo" (G5). |
| **Visto bueno de gerencia** | No existe. | Auditoría y usuarios. | Campo "revisado por" en la entidad comercial. |
| **Asistente (IA)** | 9 consultas + 5 propuestas (`proponer_*`: movimiento, entre campos, entrada/salida, evento, pasto) que llaman a las rutas de siempre y se confirman [C]. | Todo: completa los mismos formularios. | Las propuestas nuevas (compra completa, caravaneo) cuando existan. |
| **Sin conexión** | La PWA nunca toca `/api` sin red: no guarda nada [C]. Ids `Int autoincrement` en todo; `grupoId` ya es UUID texto [C]. | El `grupoId`. | Identificador generado en el celular (clave de idempotencia) y la regla de fecha (G3). |
| **Objetivos por rol, indicadores, productividad** | Embudo por proceso (servidas, preñadas, paridas, destetadas, bajas) [C]. Pasto y lluvia ya se anotan [C]. | El embudo, pasto, lluvia. | Kilos destetados por vaca entorada (no hay pesada obligatoria al destete), "no leída", objetivos. |
| **Volumen** | En la app: 10.934 en estancias + 2.418 en feedlots = **13.352** (carga del 13/11 y 12/11) [C]. DICOSE 30/06/2026: **14.900 vacunos** + 436 ovinos [C]. | — | "Unas 15.000" cierra con el DICOSE. Ninguna tabla tiene problema con ese volumen. |

---

## 3. Grietas, de la más grave a la menos

### G1. El stock es una foto, no un libro (ya no es grave: ver "Decisiones de Diego")
**[C]** El stock actual es la última `VersionStock` del potrero. Planilla, corrección a mano, pesada, recuento y anulaciones escriben fotos **sin** movimiento. Revertir restaura la foto vieja (no aplica el inverso). La foto se lee en 17 lugares (Resumen, Potreros, fichas, Manga, procesos, feedlot, asistente, vistas previas).

Dos caminos:
- **(a) Foto con composición + libro con detalle.** La foto sigue siendo lo que se lee (las pantallas no cambian) y cada línea suma su composición por partida. **Toda** foto nueva nace de un movimiento con detalle: la planilla, la corrección y el recuento pasan a ser movimientos de ajuste ("+5 / −3 de tal partida", con motivo). Un test reconstruye el stock sumando movimientos y lo compara con la foto: así el invariante se controla.
- **(b) Libro puro, stock calculado.** Reescribir los 9 escritores, las 17 lecturas, las reversiones, la Manga y los procesos. Es otra app.

**Recomendación: (a).** Cumple "el stock solo cambia por movimientos" sin tirar lo que anda.

### G2. Un lote, una categoría (bloquea la base)
**[C]** Decisión del 17/11 (DECISIONES §10) y modelo: `lote.categoria_id` y una categoría por línea de foto. El glosario dice "composición: cuántas cabezas de cada partida **y de cada categoría** tiene un lote".
- Si un lote puede tener varias categorías: cambian el Resumen, los filtros, la mezcla (`mezcla.js`), los procesos (filtran por sexo de la categoría del lote), el feedlot, los precios y el sexo para el destete. Es grande.
- **Recomendación:** el lote sigue con **una** categoría de manejo; la composición es **por partida** (dentro de esa categoría). El detalle del movimiento lleva categoría de origen y de destino, así que juntar dos categorías deja registrado el cambio (hoy se pierde: SUMAR los recategoriza en silencio [C]). No agrega pasos: la pantalla ya hace eso.

### G3. Fechas hacia atrás, "editar" y sin conexión (bloquea la base)
**[C]** `fechaValida`: no se registra nada con fecha anterior al último dato del potrero. Revertir solo si nada cambió después.
- "Editar = anular + corregido" solo funciona para el último hecho del potrero. Corregir una venta de hace 10 días con movimientos después exige rehacer todas las fotos siguientes (camino b de G1).
- Sin conexión: un movimiento cargado en el campo el lunes que llega el miércoles, con fotos más nuevas en ese potrero, hoy se rechaza.
- **Recomendación para la base:** mantener la regla de fecha; corregir algo viejo = un movimiento de ajuste **de hoy**, enlazado al hecho que corrige ("corrige a #123"), con la fecha del hecho original guardada como dato. Para la sincronización (fase 6), lo que llega tarde y choca va a una bandeja con vista previa, no se aplica solo (es lo que ya proponía `LOGISTICA_MOVIMIENTOS.md`, riesgo "Trabajo sin señal").

### G4. "Operación" ya es otra cosa (bloquea la fase 4, no la base)
**[C]** `EventoMovimiento` se llama "operación" en el código y en la pantalla (página Operaciones, "Op. #45", la Manga). Toda carga está en una.
- La "operación" del glosario (compra con varias llegadas en días distintos, papeleo, documento CIGAM, visto bueno) **agrupa varias operaciones de hoy**: cada llegada es una operación por la Manga o derecha.
- **Refuto** "extender `EventoMovimiento`": mezclaría lo físico (pasos, Manga, revertir entera) con lo comercial (estados de documento, pactadas). **Recomendación:** entidad nueva por encima, con otro nombre en pantalla. Hay que elegir la palabra (pregunta para Diego).

### G5. Permisos: lo que dice el encargo contra lo publicado
**[C]** El encargo dice "hoy todos pueden hacer lo mismo (decidido)". Eso era la v1 (DECISIONES §10, 17/11). Después se publicaron roles con permisos distintos (paso 3, 18/11) y la regla del 01/12: el entre campos es solo para quien ve todas las estancias; el capataz no revierte, no importa ni configura. Para la base da igual; para el visto bueno de compras y para las pantallas por rol, no. **Hay que confirmar cuál vale.**

### G6. Destete decidido contra el de hoy (bloquea la fase 3)
**[C]** Decidido: las vacas en dos lotes **nuevos** y los terneros en dos (machos y hembras). Hoy: las madres se quedan en su lote; las crías van enteras, sin sexo ("Terneros/as").
- Choca con la regla de separar de la otra sesión: "el que se queda conserva su número". Si las vacas van a dos lotes nuevos, el lote de las madres se cierra. ¿Uno de los dos grupos conserva el número?
- Partir terneros por sexo necesita saber el sexo de cada cabeza en el destete: del caravaneo (bastón por tandas o un toque) [S].
- No bloquea la base si el detalle del movimiento ya tiene la partida y la categoría.

### G7. La categoría de la madre (contradicción con una decisión)
**[C]** 23/11 (PECUARIA §9): "la madre queda en su categoría y no cambia; el estado sale del rol". El encargo recomienda "la vaquillona pasa a vaca al parir" como ejemplo de cambio por efecto. **Refuto el ejemplo** mientras siga la decisión del 23/11. El mecanismo "cambio de categoría como efecto de otro evento" sirve igual para otros casos, pero no hay ninguno confirmado [A].

### G8. La planilla pisa todo (bloquea la base)
**[C]** Confirmar una planilla crea una foto PLANILLA por potrero y **cierra los lotes que no vienen**. Con partidas, una reimportación borraría la composición y las fechas. Antes de la fase 1 hay que decidir qué hace la planilla: (a) se apaga después de la fecha de corte, o (b) pasa a ser un recuento masivo que genera ajustes por diferencia. **Recomendación:** (b) mientras no haya fecha de corte; (a) después.

### G9. La corrección a mano cambia la categoría y cierra lotes sin movimiento
**[C]** `guardarStock` (el "Corrección" del "+") cambia `lote.categoriaId`, cierra los lotes que no vienen y crea una foto MANUAL. Tiene que pasar a ser movimientos de ajuste con detalle; si no se sabe de qué partida, la app reparte y lo marca estimado.

### G10. El número de lote sin conexión
**[C]** `zafraYNumero` asigna el número en el servidor (`INSERT … ON CONFLICT`). Sin conexión, un lote nuevo necesita un identificador del celular y un nombre "pendiente" hasta sincronizar. No bloquea la base si se suma ya un `uid` (UUID) a lote, movimiento y evento.

### G11. Lo cargado no tiene origen ni zafra
**[C]** La planilla no trae lotes, ni fechas, ni origen. Lo creado después sí tiene algo: nacimientos (NACIMIENTO, parición por mes), compras (COMPRA), entradas al corral (fecha y peso). **Recomendación:** partida "existencia inicial" para lo de la planilla, y partidas reales para lo que nació o se compró en la app.

### G12. El invariante del bastón no está en la base
**[C]** `importacion.hash_archivo` tiene índice, no unique; la planilla controla duplicados por código (archivo + hoja + estancia). `lectura_baston` no se repite solo dentro de la sesión. Para "subir dos veces no duplica nada" hace falta una restricción en la base (huella + tipo).

### G13. Estado reproductivo: no es uno solo
**[C]** Una vaca parida en un proceso puede estar entorada en otro (decisión del 23/11). La lista "vacía, entorada, preñada, parida, destetada" como **un** campo no alcanza: el estado es por (lote, proceso), como hoy. Por animal, lo mismo.

### G14. Reparto proporcional
**[S]** Con partidas, cada salida, recuento o corrección de un lote mezclado necesita repartir. Proporcional con redondeo (resto mayor), marcado estimado, editable. No agrega pasos si se acepta lo propuesto. Hay que fijar la regla de redondeo y que el usuario nunca vea partidas si el lote tiene una sola.

### G15. Cabeza/cuerpo/cola: tres palabras para dos cosas
**[C]** La idea del 27/11 (`2026-11-27-tandas-de-paricion.md`, sin decidir) usa "cabeza/cuerpo/cola" para **terneros** según cuándo nacieron. El glosario nuevo usa cabeza/cuerpo/cola para la **posición de preñez de la vaca** y punta/medio/cola para el **aparte por tamaño**. Esa idea queda reemplazada o hay que reescribirla con las palabras nuevas.

### G16. El toro ya es un animal individual
**[C]** `toro` existe con identificación, raza, genética y lote. Con la tabla `animal`, habría dos registros para el mismo toro. **Recomendación:** que `toro` apunte a un `animal` (o pase a serlo) cuando exista la tabla; no bloquea.

### G17. DICOSE necesita la edad
**[C]** Las categorías DICOSE van por franja de edad. La equivalencia necesita la partida (nacimiento), no solo la categoría. Sin partida: "existencia inicial" cae en la categoría DICOSE por defecto de su categoría de manejo [S].

### G18. Kilos destetados por vaca entorada
**[C]** El destete hoy pide peso opcional. El indicador necesita peso al destete; si no se pesa, se estima (y se marca). Pregunta 26 para los encargados.

---

## 4. Las fases nuevas y el plan que ya existe

| Fase nueva | Encaja con | Comentario |
|---|---|---|
| 1. Base (partida, composición, detalle, ajustes, invariantes, migración) | Nada de lo publicado la tiene. | La más delicada: toca los 9 escritores de fotos. Necesita G1, G2, G3, G8 y G9 decididas. |
| 2. Eventos sobre la base + bastón + stock en el celular | `LOGISTICA_MOVIMIENTOS.md` fases 3–5 (bandeja del bastón, lecturas en el registro, pendientes) [C]. El stock por categoría/estancia/potrero en el celular **ya existe** [C]. | Separar, juntar, recuento, muerte y venta ya existen: se adaptan al detalle. Lo nuevo: aparte, corrección como evento, bastón. |
| 3. Destete, caravaneo, categorías, estado | Procesos (publicado) y `LOGISTICA` fase 6 (última vez visto). | Reescribe el destete de Procesos. |
| 4. Operación comercial y CIGAM | `LOGISTICA` fase 8 (DICOSE al 30/06). | Necesita el nombre (G4). |
| 5. Indicadores y productividad | Embudo de Procesos [C]. | |
| 6. Sin conexión | `LOGISTICA` "Después". | La base deja `uid` y la regla de fecha decidida. |

**Fuera:** sanidad y ovinos (coincide con la v1).

---

## 5. Invariantes: cómo están hoy

| Invariante | Hoy |
|---|---|
| El stock nunca queda negativo | Controlado en cada servicio (no se sacan más cabezas que las del lote) [C]. Sin restricción en la base. |
| La composición suma las cabezas del lote | No existe composición. |
| Cada movimiento cuadra | Mover: sí (lo que sale entra) [C]. Entradas y salidas: tienen tipo; la causa solo si el tipo la pide [C]. Las fotos sin movimiento no cuadran con nada (G1). |
| Ninguna caravana en dos animales activos | No hay animales. |
| Subir dos veces el mismo archivo no duplica | Planilla: por código [C]. Bastón: no hay código ni restricción (G12). |
| Nada se borra; toda corrección deja rastro | Movimientos, eventos y operaciones: sí [C]. La corrección a mano y la planilla cierran lotes y pisan la foto: el rastro es la foto vieja, sin el porqué de cada diferencia (G8, G9). |
