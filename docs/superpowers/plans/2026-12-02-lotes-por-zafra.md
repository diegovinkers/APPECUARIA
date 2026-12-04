# Lotes por zafra: "26-01" (02/12/2026)

Decidido por Diego (02/12/2026, reemplaza a "Lote N" / "Lote N-a" del 01/12):

- El nombre de un lote es la zafra en que se creó y un número: "26-01", "26-02"…
  La zafra va del 1/7 al 30/6 ("26" = 1/7/2026 a 30/6/2027). El número vuelve a 1 en cada zafra.
- Lo pone la app, nunca se repite (único por zafra, controlado en la base) y no cambia nunca:
  ni al mover, ni al cambiar de categoría, ni entre estancias.
- Sin letras ni agregados ("· vacías", "· IATF 10/11", "· sep-2027"). El estado reproductivo está en el proceso.
- La zafra sale de la fecha del hecho (no del día de carga).
- Lote nuevo = animales que entran (compra, nacimiento) o una parte que se separa. Al separar, el que
  se queda conserva su número y el que se va es un lote nuevo (también en la ecografía y en la Manga).
  La app sigue guardando de qué lote salió (`raiz_id`).
- Al juntar, como hoy: se suman al lote del destino, que conserva su número.
- Los apodos puestos a mano no se tocan. Un apodo no puede tener forma de "26-07".

## Pasos

1. Descartar el commit sin subir `55b51f7` (cambiaba una migración ya aplicada): los archivos vuelven a
   lo publicado; en las bases locales se corrige la huella de `lote_nombres`. Hecho.
2. Migración `lotes_por_zafra`, todo en un bloque `DO` (si falla, no cambia nada):
   - tabla `zafra` (nombre "26", inicio, fin, `ultimo_numero`);
   - `lote.zafra_id`; `lote.numero` deja de ser serial; único (`zafra_id`, `numero`);
   - lo cargado: zafra 26; las raíces numeradas por orden de creación y después las partes;
     los nombres automáticos ("Lote N…") pasan a "26-NN" (en dos pasadas); los apodos quedan.
3. Código: `lotes.js` (`zafraDe`, `nombreAuto`, número con `INSERT … ON CONFLICT … RETURNING`,
   vistas previas sin gastar números), mover, entradas y salidas, procesos (sin sufijos), importación,
   editar stock, ficha del lote, apodo.
4. Tests del servidor y del front; regresión por tandas.
5. Producción, con el OK de Diego: copia de seguridad, prueba de la migración sobre una copia, publicar.
