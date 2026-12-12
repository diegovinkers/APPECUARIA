**Prompt para Claude Code · Cambios de esta noche · 12/12/2026**

Leé CLAUDE.md antes de empezar. Guardá este prompt en docs/superpowers/prompts/2026-12-12-cambios-noche.md. La base es la revisión de pantallas de hoy (.superpowers/sdd/2026-12-11-revision-pantallas/). Mañana le muestro la app al capataz en Render.

**Cómo trabajar (gravedad alta)**
- Me voy a dormir y nadie te va a contestar. No me preguntes nada: decidí lo razonable y anotalo en el informe. Si algo no se puede deshacer, o puede ir para dos lados distintos, salteálo y anotalo.
- Andá bloque por bloque, en este orden. En cada bloque: los tests de lo que tocaste, un commit y push a main (Render). Si un bloque no pasa sus tests, no lo subas: deshacé ese bloque, anotalo y seguí con el siguiente. Así, si no llegás al final, lo que ya está arriba anda.
- Railway (producción) no se toca. Las migraciones solo pueden sumar, nunca borrar datos.
- No cambies permisos de roles por código. Si un cambio necesita marcar o desmarcar un permiso, anotalo y lo hago yo a la mañana en Roles y permisos.
- No agregues nada que no esté acá. Lo que se te ocurra va a una lista de ideas para después.
- El criterio de todo: que la app parezca hecha por alguien que conoce el campo, no por una IA.

**Bloque 1. Datos equivocados (gravedad alta)**
- Las ecografías dicen "NaN preñadas" en la lista y en el detalle del Historial. Corregí de dónde sale el número.
- En la operación #79, el paso 3 repite "Manga → 10.3 · 26-25 · Vacas · 10" y suma 20 cuando volvieron 10. Que no se repita ni sume de más.
- Cancelar una carga no borra su borrador: un destete cancelado reaparece en Pasto. Que Cancelar lo borre. El cartel del borrador va arriba y no tapa el botón de guardar.
- La Evolución del Resumen muestra una fecha de mañana, porque usa hora de Greenwich. Usá la fecha de Montevideo.
- Mover más cabezas de las que hay da un error doble y contradictorio. Que sea una sola línea: "El lote tiene 45 cabezas, pusiste 100".
- En Pasto, "con ganado hace 22 días" aparece en un potrero que hoy tiene ganado. Revisá si el dato está bien y escribilo como "con ganado desde hace 22 días".

**Bloque 2. Que no se confirme sin mirar (gravedad alta)**
- El recuento, la pesada (el peso y cuántas se pesaron) y el caravaneo arrancan con los casilleros vacíos y obligatorios. El número de la app va al lado, solo como referencia: "En la app: 45".
- En el recuento, antes de confirmar: "Contaste 43 de 45: faltan 2".
- En el cambio de categoría, Al feedlot y la venta, las cabezas arrancan vacías y son obligatorias, con "(hay 45)" al lado. En la venta, el casillero vacío ya no significa "todas".
- "¿Por la Manga o derecho?" arranca sin nada marcado y se pregunta una sola vez (en Al feedlot hoy se pregunta dos veces). Las opciones quedan "Derecho" y "Pasan por la Manga", sin texto que explique.

**Bloque 3. Lo que el capataz no hace (gravedad alta)**
- El destete, y cualquier evento que sea un paso de un proceso (también la parición, si aparece), solo para quien tiene pecuaria-procesos:CREAR. Se esconde en Eventos y el servidor lo rechaza.
- Cambiar el uso de suelo de un potrero pide el permiso de editar (EDITAR), como crear potreros.
- En el Historial, para quien no ve Procesos, el aviso "Es parte del proceso…" va sin enlace y dice "Lo corrige el jefe pecuario".
- La pregunta del clima la ve solo quien anota la lluvia en esa estancia, no el jefe. Sacá "Clima · de prueba" y la frase "la pregunta es de prueba y la respuesta queda solo en este teléfono". La pregunta sigue funcionando igual.

**Bloque 4. Botones flotantes, el "+" y el menú (gravedad alta)**
- En las pantallas con barra de acciones propia (pasos, cargas y formularios con Guardar), los botones flotantes se esconden. En las listas (Potreros, Historial), no tapan Filtros ni las pestañas.
- El "+" sale del menú de abajo y flota a la derecha, debajo del botón del asistente, que sube un poco. El "+" es un poco más grande, verde (el color principal), con el símbolo blanco, una sombra suave y el fondo apenas transparente; el símbolo siempre se ve fuerte. El asistente queda blanco con borde (en oscuro, un gris con borde), para que no se confunda con los botones verdes.
- Menú del capataz: Inicio, Tareas, Potreros e Historial. Menú del jefe: Inicio, Potreros, Procesos e Historial, sin Tareas. Si para eso alcanza con desmarcar tareas:VER del jefe, anotalo y lo hago yo.
- El menú de abajo se ve siempre y marca en qué sección estás. Las fichas de potrero y de lote marcan Potreros. Las cargas del "+" marcan la sección desde donde entraste, o Inicio si no hay. La ficha de la Manga marca Historial. En Configuración el menú puede no estar.
- Si en medio de una carga se toca otra sección: "La carga queda guardada para seguirla después".
- En el Inicio del capataz va primero el Resumen y después los Objetivos. Para que vea el Resumen hace falta pecuaria-resumen:VER en su rol: no lo hagas por código, lo marco yo. Verificá con un test que, sin pecuaria-valor:VER, el Resumen no trae plata.
- En Historial, las pestañas van arriba de la lista, no pegadas al menú.

**Bloque 5. Los pasos (gravedad alta)**
- Los pasos se llaman Evento, Animales, Datos y Confirmar, y se pueden tocar para ir a cualquiera que ya pasaste, hacia atrás o hacia adelante.
- El paso 1 tiene "Seguir" cuando hay un evento marcado. Volver nunca borra nada. Si cambiás de evento y ya había datos cargados, preguntá antes de borrar.
- Sacá "¿Qué les hiciste? Siguen donde estaban.".
- Los círculos de los pasos y "Cancelar" miden por lo menos 44 píxeles.
- En el Movimiento múltiple, volver no puede borrar sin avisar: que guarde borrador como las otras cargas.
- Nuevo proceso tiene "Cancelar" arriba, como los eventos, y el último botón dice lo que hace ("Empezar el entore").

**Bloque 6. Palabras y números internos (gravedad alta para el capataz)**
- La palabra "operación" no aparece en pantalla, para nadie. La Manga se nombra por lo que se hizo: "Pesada en la Manga del 11/12". La pestaña del Historial se llama "Manga" y el enlace "← Operaciones" deja de existir.
- Fuera los números internos: "#89", "#81", "Parte de la operación #73 · Reversión", y el número de lote en los errores.
- En la Manga: "LOS 3 PASOS" pasa a "Lo que se hizo", "Mover el lote entero" a "Entraron a la Manga", "Manga → —" a "En la Manga", y se saca el "cerrada" repetido. "Venta o muerte" y "Murió" quedan en un solo botón. "desde hoy" no se repite debajo de "desde el 11/12/2026".
- Anular y revertir (jefe): botones de 44 píxeles, separados, y "Revertir toda" dentro de "Más opciones".
- Las causas de muerte y de consumo se muestran sin el código de CIGAM ("Víbora", no "CA-001 · Cobra").
- El filtro Tipo del Historial usa los mismos nombres que la lista, y las pesadas van solo en Eventos.
- "diagnosticado" pasa a "Ecografiado". Cada etapa tiene un solo nombre ("Inicio de la inseminación" e "Inicio del servicio" son lo mismo).
- Las siglas viejas (FEG en lugar de FLG): si la receta de siglas se puede correr en Render sin mí, corréla; si no, anotala.
- Fuera "Parcelas · pronto" del menú ☰.
- "Todos" pasa a "Raza: Todas", y la opción se llama "Wagyu".
- El nombre del archivo "Planilla cargas ganado sapsa.xlsx…" pasa a "Carga inicial (13/11)".
- "Campo" en el filtro del historial del potrero pasa a "Lluvia y pasto".
- Un solo nombre para cada cosa: "Hechas" (no "Cumplidos"); "+ Nuevo" y "+ Nueva" iguales; "Venta" en el "+" y en el formulario; "Entraron" (no "Llegaron"); "Mover de potrero" en el "+" y en la pantalla. Donde dice "encargado", poné "jefe pecuario", o sacalo ("Cuando haya una, aparece acá").
- Los lotes se nombran con la categoría y el potrero, y el código al final: "Terneros chicos de 8.1 · 26-02". Eso va en títulos, selectores y frases.
- "Contadas (la app dice 45)" pasa a "Contadas · en la app: 45". "26-46 · 10 · Novillos" pasa a "26-46 · Potrero 10 · Novillos". "240 kg" pasa a "240 kg prom.".

**Bloque 7. Textos que explican de más (gravedad media)**
- Regla: en pantalla, como mucho una línea. Lo que haga falta explicar va en un "ⓘ" que se abre. Fuera los paréntesis que explican la lógica, como "(si no hay, se forma)" o "(otros lotes: no se juntan)".
- Antes de confirmar, una sola frase con lo que va a pasar, como ya hace Nuevo proceso. Por ejemplo: "Vas a pesar 100 Terneros chicos de 8.1 en la Manga" o "Vas a mover 45 Vacas invernar de 46 a 46.1".
- Errores de una línea, que digan qué falta: "Falta el número de guía" o "Falta la causa", no "Compra lo pide".
- Botones con verbo: "Guardar recuento", "Mandar al feedlot", "Guardar cambio de categoría".
- Cambio de categoría: "¿Cuántas cambian?", sin "salen" ni "a dónde van".
- Nacimiento: arranca con el tipo que ya se eligió en el "+".
- Resumen: una línea ("≈ = estimado · 71 cabezas sin peso") y el resto en el "ⓘ". Los avisos repetidos quedan en uno solo, se esconden los grupos sin ganado y sale el título "Resumen La Gateada".
- Ficha del lote: "Se anotan con el +"; "Falta el origen…" una sola vez; la flecha de volver lleva a la pantalla anterior.
- Lluvia: "Lo que marcó el pluviómetro" y "62 potreros".
- Historial: "58 eventos", la categoría una sola vez, "Dónde" una sola vez, "0 salieron" sin signo ni rojo, y "cerrada" solo como título.
- Potreros: "Pasto: M = medio" en el encabezado, "64 potreros" en el total, y que la flecha de filtros no tape cab/ha.
- Procesos: los nombres y los plazos no se cortan ("265 d"). Las secciones vacías dicen qué hacer. Los procesos nuevos se nombran por potrero y fecha ("Entore P 3 · 11/12"). En la ficha: "83 preñadas (paren en setiembre)", y fuera las repeticiones.
- Nuevo proceso: fuera "Más adelante, otros tipos de proceso." y los paréntesis. En "A quién", solo vientres.
- Configuración: un título y una línea por sección, y el resto en el "ⓘ". El nombre de cada etapa se muestra como texto, con "Cambiar nombre".

**Bloque 8. "Datos al día", para el jefe (gravedad media)**
- En el Inicio del jefe, en lugar de Objetivos, va una pestaña "Datos al día" de cada estancia: el pasto (potreros con pasto esta semana y este mes), la lluvia (hace cuántos días se anotó la última) y el recuento (lotes contados este mes).
- Se cuenta por estancia, no por persona. Si un dato falta varias semanas seguidas, se marca en gris, sin rojo. El capataz no lo ve: usá un permiso que tenga el jefe y no el capataz.

**Bloque 9. Contraste y tamaños (gravedad baja)**
- Contraste de 4,5 como mínimo en modo claro: las etiquetas de la barra de abajo, las pestañas sin elegir, los títulos del Resumen, las flechas, "Manga" en ocre y las ayudas grises.
- 44 píxeles como mínimo: ☰, el filtro de raza, los títulos de columna, las pestañas, "Derecho / Pasan por la Manga", los enlaces "←", la casilla de filtros y "Quitar".
- Que no se corte ningún texto ("Festuca…", "Peso promedio (", "520 (promedio del l"). Revisalo a 393 y a 360 píxeles de ancho.

**No lo toques (lo decide el jefe)**
- Las categorías con el sexo o el grupo de manejo mal cargados (por eso la castración ofrece novillos).
- "Registrar repaso" en la IATF.
- "Paridas" o "con cría al pie".
- La agenda del jefe, la cabeza, el cuerpo y la cola de la preñez, trabajar sin señal y prender el clima.

**Al final**
- Corré la suite completa del servidor y los tests del front.
- Si podés entrar a Render sin mí, revisá las pantallas tocadas a 393 y a 360; si no, lo reviso yo a la mañana.
- Dejame un informe en Markdown, ordenado por bloque: qué se hizo, qué no y por qué, las decisiones que tomaste sola, las migraciones, los permisos que tengo que marcar yo y los pasos exactos para probarlo en Render con el capataz y con el jefe.

**Confidencialidad:** la de CLAUDE.md. Nada de nombres de personas en el código, el seed ni los tests.
