# Asistente: conversaciones separadas y pestañita en el borde (30/11/2026)

## Para qué

Diego quiere que el asistente se use como Claude:
- Cada persona tiene varias conversaciones, puede empezar una nueva y volver a una vieja.
- Para abrirlo, una pestañita en el borde, como la de los filtros, en vez del botón "IA" de la barra de arriba.

## Objetivos

- Lista de **mis** conversaciones dentro del cajón del asistente:
  - Botón ☰ "Conversaciones" arriba del cajón.
  - Las conversaciones van agrupadas por día (Hoy, Ayer, fecha), de la más nueva a la más vieja.
  - Arriba de la lista, "+ Nueva conversación".
- **Título automático**: sale de la primera pregunta, recortada. No llama a Claude.
- **Renombrar** y **borrar** una conversación. Borrar pide confirmación.
- **Cada conversación tiene su propia memoria**: al volver a una vieja, Claude se acuerda de lo que se habló ahí. Se va la regla de "las últimas 12 horas" (`HORAS_DE_CONTEXTO`).
- Siguen igual:
  - El límite de 30 preguntas por conversación. Pasado el límite, el aviso ofrece "Nueva conversación".
  - El borrado a los 90 días.
  - Las propuestas con Confirmar.
- **La pestañita de IA:**
  - Va en el borde derecho, a media altura, igual a la flechita de los filtros pero del otro lado.
  - Está en el celular y en la compu.
  - Se esconde con el teclado abierto y con el cajón abierto.
  - Deslizar desde el borde derecho abre el asistente (en el celular).
  - Sale de la barra de arriba el botón "IA" (`BotonAsistente`).

## No se hace

- Ver las conversaciones de otros usuarios: son privadas (decisión de Diego).
- Buscar dentro de las conversaciones y fijar o archivar conversaciones.

## Restricciones

- Cada ruta controla que la conversación sea de quien la pide. Si es de otro, contesta 404.
- Una conversación armada con instrucciones viejas (`versión` distinta) se puede leer, pero no seguir. Muestra "Esta conversación es de una versión anterior: seguí en una nueva" (decisión mía).
- Textos en voseo. Colores con nombre de uso (`superficie`, `boton`).
- Tests de todo lo nuevo.

## Approaches

1. **Elegido: la conversación es la unidad.**
   - La lista sale de `asistente_conversacion`. Las preguntas de cada una salen de `asistente_consulta` (por `conversacionId`), con sus propuestas.
   - Migración chica: `asistente_conversacion.titulo`.
   - Es lo que Diego describió y la base ya guarda las conversaciones separadas.
2. **Descartado:** seguir con un solo chat y separarlo por día. No deja volver a una conversación con su memoria, que es lo que pidió.

## Cómo (lo decidido)

**Servidor** (`server/src/asistente/`):
- `GET /api/asistente/conversaciones`: mis conversaciones (`id`, `titulo`, `actualizadaEn`, `preguntas`), las más nuevas primero.
- `GET /api/asistente/conversaciones/:id`: sus consultas, con la misma forma que hoy trae el historial, y `sePuedeSeguir`.
- `PATCH /api/asistente/conversaciones/:id` (`{ titulo }`) y `DELETE /api/asistente/conversaciones/:id`. Las dos piden `pecuaria:VER`, porque es lo propio.
- `POST /api/asistente`:
  - Sin `conversacionId`, empieza una **nueva**. Ya no sigue "la actual".
  - Con `conversacionId`, sigue esa.
  - El título se pone con la primera pregunta.
- `GET /historial` se reemplaza por las rutas nuevas.
- Auditoría: no hace falta (es contenido privado de la persona, como hoy).

**Front:**
- `PanelAsistente.jsx`:
  - Guarda la conversación abierta.
  - Al abrir el cajón, arranca en la más nueva (o en una vacía, si no hay ninguna).
  - Tiene la vista "Conversaciones" (lista) y la vista del chat.
- `Marco.jsx`:
  - Saca `BotonAsistente` de la barra.
  - Suma la pestañita del borde derecho y el deslizar desde ese borde.

## Lo que queda para quien lo construye

- El largo del título recortado. El ícono y el texto de la pestañita (el ícono `asistente`, o "IA" en vertical).
- Si en la compu la lista va al costado del chat o como vista aparte. Por defecto, vista aparte: el cajón es angosto.
