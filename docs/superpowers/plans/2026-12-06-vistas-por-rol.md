# Vistas por rol (fase 3 del encargo del 05/12)

Encargo: dueño → el Resumen; encargado → lo del dueño y lo del capataz;
capataz → una página propia con Objetivos y Tareas y una pregunta de clima
simulada. Quién ve el valor en USD, configurable por rol (oculto para el
capataz mientras no se confirme). Con el sistema de roles y permisos de hoy.

## Decisiones (supuestos; Diego los puede cambiar)

1. **Nada nuevo en el sistema de permisos:** se suman tres módulos al catálogo,
   que se marcan en Roles y permisos como los demás.
   - `pecuaria-resumen` "Pecuaria: Resumen del dueño" — solo VER.
   - `pecuaria-valor` "Pecuaria: valor en USD" — solo VER.
   - `tareas` "Objetivos y tareas" — VER (ver), CREAR (crear y editar),
     EDITAR (marcar hecha / pendiente), ANULAR (borrar).
   Un módulo puede tener solo algunas acciones (`acciones` en `MODULOS`; la
   matriz muestra solo esas).
2. **La migración no cambia lo que ve cada uno hoy:** el Resumen y el valor se
   dan a los roles que hoy ven el valor (la regla provisoria del 06/12: EDITAR
   de Pecuaria, o VER sin CREAR). Tareas: VER y EDITAR a quien registra
   (CREAR de Pecuaria); CREAR y ANULAR a quien además configura (EDITAR).
   Con los roles del seed: Dirección = dueño (Resumen y valor), Jefe pecuario
   y Encargado de estancia = encargado (todo), Capataz = tareas (ver y marcar).
3. **La barra de abajo no crece:** el primer lugar es el inicio de cada uno.
   Solo Resumen → "Resumen"; solo Tareas → "Tareas"; los dos → "Inicio", y las
   dos páginas llevan arriba las pestañas Resumen / Tareas.
4. **Tareas por estancia:** cada una es de una estancia (y, si se quiere, un
   potrero); la ve quien tiene esa estancia. Tipo Objetivo o Tarea, título,
   fecha, estado Pendiente / Hecha (quién y cuándo).
5. **Clima simulado:** una tarjeta "¿Está lloviendo en <estancia>?" Sí / No,
   marcada "simulado". La respuesta se guarda en el navegador (una vez por día
   y estancia), no en la base. Sí → "Anotar la lluvia" (la pantalla de
   siempre, si puede registrar). No muestra milímetros ni pronósticos.
6. **El valor sigue siendo visual:** la API lo manda igual (como hasta hoy);
   ocultarlo en la API queda anotado en PENDIENTES.

## Pasos

1. Servidor: catálogo, seed, matriz por módulo, migración `vistas_por_rol`
   (tabla `tarea` + módulos + permisos), `src/tareas/` (lista, crear, editar,
   estado, borrar; alcance por estancia; auditoría). Tests.
2. Front: `veValor` y el Resumen con permiso, barra y `inicioPara`,
   `TareasPage` (clima + objetivos + tareas), pestañas Resumen / Tareas,
   etiquetas de la matriz. Tests.
3. Recorrida con un usuario ficticio de cada rol (base de TEST, 375 px).
