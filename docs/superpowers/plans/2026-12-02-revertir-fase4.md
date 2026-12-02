# Fase 4 de las mejoras de diseño: el detalle de Historial y revertir con motivo

Escrito el 02/12/2026. Diseño: `docs/superpowers/specs/2026-12-02-revertir-hoy-y-despues.md`. Diego contestó las tres preguntas con lo recomendado:

- Corregir pide el permiso ANULAR.
- Se corrigen el peso y el conteo.
- "Anular el último paso" de la Manga queda.

## Servidor

1. **Migración `revertir_con_motivo`** (SQL escrito a mano; en el worktree no se usa `migrate dev`):
   - `evento_movimiento.motivo`: va en la operación REVERSION. Dice por qué se revirtió o por qué se anuló el último paso.
   - `evento_registro.motivo_anulacion`.
2. **Motivo obligatorio** (3 a 255 letras) en estas rutas. Pasto, lluvia y procesos no cambian.
   - `POST /movimientos/:id/revertir`
   - `POST /eventos/:id/revertir`
   - `POST /operaciones/:id/revertir`
   - `POST /operaciones/:id/anular-ultimo`
   - `POST /eventos-registro/:id/anular` y `/eventos-registro/grupo/:grupoId/anular`
   - El motivo queda guardado y en la auditoría.
3. **Regla b: cuál va primero.** Cuando no se puede deshacer, el error trae `code: 'HAY_UNA_POSTERIOR'` y `primero: { id, fecha, nombre }`, la operación de la foto (o del movimiento o evento) que vino después. Si esa es una reversión o una corrección de stock, no hay enlace. `HttpError` suma `extra`.
4. **Regla d: corregir sin revertir.** Una corrección es un registro nuevo con fecha de hoy, `corrigeAId` y el motivo en `nota`.
   - `POST /eventos-registro/:id/corregir`, con `{ motivo, pesoPromedioKg }` (pesada) o `{ motivo, contadas }` (recuento).
     - Pesada: una pesada nueva del lote. Si después hubo otra pesada del lote, error: se corrige esa.
     - Recuento: un recuento nuevo con las cabezas de hoy más la diferencia (`contadas` nuevas − las de antes).
   - `POST /movimientos/:id/corregir-peso`, con `{ motivo, pesoPromedioKg }`: una pesada del lote que llegó, con `datos.corrigeMovimientoId`.
   - Pide ANULAR. Auditoría: `REGISTRO_CORREGIDO`.
5. **El detalle.**
   - `GET /historial/operaciones/:id`: los movimientos y eventos de la operación, con la misma forma que la lista, más su resumen. Trae `reversion: { usuario, creadoEn, motivo }` y las correcciones de cada movimiento o registro.
   - `GET /historial/cargas/:grupoId`: lo mismo para los anclas de un proceso, que no tienen operación.

## Pantallas

1. **`HistorialDetallePage`** en `/pecuaria/historial/operacion/:id` y `/pecuaria/historial/carga/:grupoId`.
   - Arma la fila con `armarFilas` y muestra lo que mostraba el cuadro.
   - Suma quién, cuándo y por qué se revirtió, y las correcciones (el dato original tachado).
   - "Volver" vuelve a Historial como estaba.
2. **`ConfirmarConMotivo`**: una ventana de la app.
   - Dice qué se deshace ("Vuelven 120 Terneros de la Manga a P 9…").
   - Pide el motivo.
   - Si hay otra operación después, la muestra con el enlace.
   - La usan el detalle y la ficha de la operación (revertir y anular el último paso).
3. **Corregir el peso o el conteo** en el detalle, con su ventana (el número nuevo y el motivo).
4. **Historial:** tocar una fila abre la página. El orden, la página y el scroll se guardan en `sessionStorage` y vuelven al volver. Los filtros ya van en la dirección.

## Una prueba por regla (`server/test/pecuaria-revertir-reglas.test.js`)

- **a)** Una operación de 3 pasos se revierte entera; un paso suelto, no.
- **b)** Con una operación después sobre los mismos animales, el error dice cuál va primero.
- **c)** Sin motivo da error. Con motivo, el detalle trae quién, cuándo y por qué, y la reversión no es una fila aparte.
- **d)** Corregir el peso de una pesada: la corrección queda vinculada, el stock tiene el peso nuevo, la original se sigue viendo y la auditoría guarda el motivo.
