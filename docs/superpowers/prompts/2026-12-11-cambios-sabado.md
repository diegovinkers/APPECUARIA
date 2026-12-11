# Prompt para Claude Code · Cambios para el sábado · 11/12/2026

Leé CLAUDE.md antes de empezar. Guardá este prompt en docs/superpowers/prompts/2026-12-11-cambios-sabado.md.

El sábado conozco al capataz en el campo y le muestro la app en Render. Hoy ve cosas que no quiero que vea. Hacé todo de corrido, sin pararme entre partes: en cada parte, los tests de lo que tocás y un commit. Al final, la suite completa del servidor y push a main (Render). Si una parte se traba, anotala y seguí con la siguiente. Railway (producción) no se toca sin mi OK. No agregues nada que no esté acá: lo que se te ocurra va a una lista de ideas para después. Si quedó algo empezado de la sección Preguntas (prompt del 10/12), dejalo en su rama y no lo mezcles con esto.

Las partes van por prioridad. Si no llegás a todo, que lo de arriba quede terminado.

## 1. El capataz no recibe nada de plata (gravedad alta)

- Hoy el permiso pecuaria-valor:VER solo esconde el valor en la pantalla, y la API lo sigue mandando (lo dice menu.js). Cambialo en el servidor: a quien no tiene ese permiso, ninguna respuesta le manda plata. Eso es el valor del rodeo en USD, los precios por kilo o por cabeza (INAC y los propios) y los montos de compras y ventas. Revisá todas las rutas, no solo el Resumen.
- Le quedan a la vista cabezas, kilos, potreros, categorías y lluvia.
- Tests: con un usuario capataz, ninguna respuesta trae esos campos.

## 2. Inicio para el capataz (gravedad alta)

- El capataz vuelve a tener Inicio, con dos pestañas arriba: primero "Objetivos" y después "Resumen", sin plata.
- Cada pestaña aparece según los permisos: Objetivos con tareas:VER y Resumen con pecuaria-resumen:VER. Si para el capataz alcanza con marcar pecuaria-resumen:VER en Roles y permisos, no lo hagas por código: avisame y lo marco yo en Render y en Railway.
- Arriba de las pestañas, si hay una operación abierta en la Manga de su estancia: "Manga abierta: N lotes, desde tal hora · Seguir".

## 3. Menú de abajo nuevo, para todos (gravedad alta)

- Capataz: Inicio, Tareas, Potreros, Historial y el "+" aparte, flotando a la derecha, bien visible.
- Jefe pecuario: lo mismo, más Procesos entre Potreros e Historial.
- Los demás roles: lo que les den sus permisos, con la misma regla (el dueño, sin Tareas).
- Sale el botón Operaciones para todos. Nadie empieza una operación desde ahí: ya la abre la app cuando el "+" pregunta "¿Por la Manga o derecho?". Las abiertas van a Inicio (parte 2), la lista de operaciones pasa a Historial y /pecuaria/operaciones redirige.
- Procesos deja de ser una pestaña de Operaciones y pasa a tener su propia página (/pecuaria/procesos). Ahí se empieza un proceso nuevo.
- Tareas queda con las tareas sueltas y la pregunta del clima. Los objetivos pasan a Inicio.

## 4. Procesos: el capataz mira, no carga (gravedad alta)

- Sale la pestaña Procesos del "+", para todos.
- El capataz no crea procesos ni carga sus pasos: eso lo hace el jefe, que está en esos momentos. Protegelo en el servidor con un permiso que el capataz no tenga, como hicimos con crear potreros. Esto incluye los eventos de reproducción que se cuelgan solos de un proceso abierto (entore, inseminación, transferencia de embriones, fin del servicio, ecografía y aborto): el capataz no los ve en Eventos.
- El capataz sí ve los procesos, solo para mirar, en la ficha de cada potrero y de cada lote: en qué proceso está y en qué etapa. Si ya se ven, dejalo como está.

## 5. Objetivo de pasto que se mide solo (gravedad media)

- Hoy los objetivos son un tipo de tarea que se marca a mano. Sumá uno que se mide solo: "Pasto en N potreros por semana", por estancia.
- Cuenta los potreros distintos de esa estancia con pasto cargado de lunes a domingo (hora de Montevideo), lo haya cargado quien sea. Se renueva solo cada semana.
- Se muestra como avance, "3 de 5", sin rojo, sin "vencido" y sin castigo.
- La meta N la pone quien tiene tareas:CREAR, al crear el objetivo. No cargues ninguno en el seed: el número lo acuerdo con el capataz el sábado.

## 6. Historial: "Lo mío" y "Todo" (gravedad media)

- Un filtro arriba en Historial: lo que cargué yo o lo de todos. Arranca en "Todo".

## 7. Lo que se está cargando se guarda en el celular (gravedad media)

- Cada carga del "+" (mover, entradas, salidas, eventos, pasto y lluvia) guarda un borrador en el celular mientras se completa, antes de confirmar.
- Si se cierra la app o sale de la pantalla, al volver le pregunta "Tenés una carga sin terminar, ¿seguís?", con Seguir y Descartar.
- Cancelar antes de confirmar borra el borrador. Al confirmar, se manda al servidor como hoy y el borrador se borra.
- Lo confirmado, el capataz no lo revierte (ya no tiene ANULAR). Si se equivoca, lo arregla con un paso nuevo, por ejemplo otro movimiento.
- Trabajar sin señal NO entra en esta tanda.

## 8. Anular, con motivo y aviso (gravedad media)

- El jefe mantiene ANULAR. Toda anulación o reversión pide el motivo, también en los procesos: si alguna no lo pide, que lo pida. Nunca se borra nada, como hoy.
- Cada vez que alguien anula o revierte, me llega un aviso dentro de la app (solo al superadmin) con qué fue, quién, cuándo y el motivo, y un botón "Visto". Dejalo listo para sumarlo a un resumen semanal que todavía no existe.

## 9. Clima con MET Norway (gravedad media)

- Latitud y longitud por estancia (los feedlots no), editables en Configuración. Hoy no hay ninguna coordenada: las cargo yo.
- Una vez por día, para cada estancia con coordenadas, el servidor pide el pronóstico a la API Locationforecast de MET Norway (api.met.no) y guarda la lluvia prevista para ese día. Es gratis también para empresas. Pide un User-Agent con un contacto y que se dé crédito a la fuente (CC BY 4.0).
- El User-Agent va en una variable de entorno (CLIMA_USER_AGENT) que cargo yo. Ningún dato de contacto va en el código.
- La lluvia prevista solo decide cuándo se hace la pregunta del clima que ya existe en Tareas (components/clima.js, debePreguntar): si lo previsto para ayer pasó el umbral, se pregunta. No se muestran milímetros: lo decidí el 30/11, para que no copien el estimado. El umbral se edita en Configuración y arranca en 2 mm (supuesto).
- Sin coordenadas, o si la API falla, sigue como hoy: pregunta todos los días.
- Guardá lo previsto al lado de lo que carga el capataz, para compararlos más adelante.
- En Configuración, una línea chica: "Datos del clima: MET Norway".
- No actives las consultas hasta que te diga que acepté los términos de MET Norway: que queden detrás de una variable CLIMA_ACTIVO. En los tests, la API va simulada.

## Al terminar

- Suite completa del servidor, tests del front y push a main.
- PARÁ y mandame un informe en Markdown, ordenado por prioridad y con su gravedad: qué se hizo, qué quedó afuera y por qué, qué migraciones hay, y los pasos exactos para probarlo en Render con el usuario capataz y con el jefe.
- Railway, solo con mi OK: copia de seguridad, migraciones probadas sobre una copia y merge a railway, como dice CLAUDE.md. En esa misma pasada va lo de crear potreros, que ya está en main.

## Supuestos (reemplazarlos cuando se confirmen)

- El capataz ve una sola estancia.
- El umbral de 2 mm para preguntar por la lluvia.
- "Por semana" es de lunes a domingo.

## Confidencialidad

La de CLAUDE.md. Nada de nombres de personas en el código, el seed ni los tests.

## Notas de Claude Desktop (contexto, 11/12)

- La pregunta "¿Por la Manga o derecho?" ya existe en mover, entradas, salidas, feedlot y eventos.
- La operación ya se cierra sola cuando los animales salen de la Manga.
- Los objetivos ya existen, pero se marcan a mano. Lo nuevo es que el de pasto se cuente solo.
- La pregunta del clima ya existe, simulada. No se muestran milímetros (decisión del 30/11).
- Open-Meteo es gratis solo para fines no comerciales: por eso MET Norway. Sus términos los tiene que aceptar una persona; el clima queda apagado (CLIMA_ACTIVO) hasta que Diego los acepte.
