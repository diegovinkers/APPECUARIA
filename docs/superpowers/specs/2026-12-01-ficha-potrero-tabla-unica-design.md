# Ficha del potrero: una sola tabla, para leer como planilla

> 01/12/2026. Pedido de Diego (tarjeta "POTRERO-DETAILS-PAGE"): unificar y mejorar la información de la ficha del potrero, juntar eventos y movimientos en la misma tabla, que el dueño la entienda fácil y la pueda ver "más en Excel". Diseño corto, aprobado en el chat con la recomendación de Claude.

## Para qué

El dueño entra a un potrero y quiere ver, de un vistazo y como en una planilla, qué hay hoy y qué le pasó. Hoy está repartido: la tabla Movimientos arriba y, plegados abajo, Eventos, Pasto, Lluvia y Usos de suelo. Una vacuna no se ve sin abrir otra sección. En el celular la última columna (cab/ha) queda tapada por la pestañita IA y los textos se cortan con "…".

## Qué se hace

```
8.1 · La Gateada                          [⋯]
Festuca nueva · 85,47 ha
┌ 122 cab │ 238 kg │ 1,43 cab/ha │ USD 119.523 ┐
Pasto Bajo (hace 4 d) · con ganado 18 d · Lluvia: sin dato

LOTES HOY
Lote            Categoría        Cab.  Peso  Días
8.1             Terneros chicos   122   238    18

HISTORIAL   [Todo] [Movimientos] [Eventos]   ⬇ Excel
Fecha  Qué pasó              Cab.     Peso  cab/ha
28/11  ↗ Salieron 50 a 8.2   122 −50  238   1,43
27/11  💉 Vacuna aftosa      (122)    —     —
27/11  ↗ Salieron 100 a 44   172 −100 238   2,01
13/11  📄 Planilla            272     250   3,18
```

1. **Arriba, compacto:** nombre y estancia; uso · hectáreas (con el área utilizable si hay); una fila de números (cabezas, peso promedio, cab/ha, valor); un renglón con pasto, días con ganado y lluvia (lo de hoy, más corto). El menú ⋯ sigue igual.
2. **Lotes hoy en tabla:** Lote | Categoría | Cab. | Peso | **Días** (desde cuándo está ese lote en este potrero; pedido de Trello "días de estancia por lote"). El enlace al lote y el ✎ para renombrar siguen.
3. **Historial, una sola tabla** con movimientos y eventos juntos, del más nuevo al más viejo:
   - Las filas de hoy (versiones de stock: movimientos, planilla, correcciones, pesadas y recuentos) con sus números y la variación debajo, como ahora.
   - **Una fila por evento** que no cambió el stock (vacuna, tratamiento, ecografía suelta…): ícono, nombre, a qué lote/categoría y cuántas cabezas (entre paréntesis, en gris); los números del potrero van "—". Incluye los hechos **en la Manga** a animales de este potrero (marca "en la Manga · Op. #N", del 01/12). Un evento que ya dejó su versión (pesada, recuento con diferencia) no se repite: va en su fila de versión.
   - **Filtros:** Todo (por defecto) · Movimientos · Eventos.
   - **Tocar una fila** la despliega (como ahora) y suma **"Ver en Historial"**, que abre el Historial general en ese potrero y esa fecha.
   - **Celular:** Fecha + Qué pasó | Cab. | Peso | cab/ha (kg/ha solo en la compu). Sin la columna tapada por la pestañita IA (la tabla deja lugar a la derecha). El texto largo va en el detalle.
   - **"Descargar Excel"**: la tabla (con el filtro elegido) y los lotes de hoy, en un .xlsx.
   - Las reversiones y lo revertido siguen sin verse acá (decisión del 25/11); en el Historial general sí.
4. **Pasto, Lluvia y Usos de suelo** siguen abajo, plegados, como hoy (su resumen ya está arriba). La sección plegada **Eventos se va**: sus eventos están en la tabla.

## No entra

- Pasto, lluvias y cambios de uso como filas de la tabla (opción descartada: llenan de renglones; Diego eligió la recomendación).
- El Excel de la tabla de Potreros y del Historial general (es el pendiente "Descargar Excel"; acá solo el de la ficha, pero hecho de forma que después sirva para los otros).
- Cambios en el Historial general, salvo abrirlo filtrado desde la ficha.
- **Para después (Diego, 01/12):** la cronología de los usos de suelo como tabla (Desde | Hasta | Uso | Días; tarjeta de Trello) y el área utilizable de cada período de uso (hoy la base guarda solo la de hoy: haría falta guardarla en `potrero_uso`). Los Usos de suelo siguen como hoy, plegados.

## Enfoques considerados

- **A. Una tabla con movimientos y eventos; pasto, lluvia y usos plegados abajo (elegido).** Limpia, se lee como planilla; los resúmenes de arriba cubren lo de hoy.
- **B. Todo en la misma tabla (movimientos, eventos, pasto, lluvia, usos).** Historia completa, pero las lluvias de toda la estancia llenan de renglones y obliga a filtrar siempre.
- **C. Dejar las secciones separadas y solo ordenar la página.** No cumple el pedido de juntar eventos y movimientos.

## Decisiones de Claude (para revisar)

- **Días de cada lote:** desde el último movimiento que trajo ese lote a este potrero; si no hay (llegó con la planilla o la corrección a mano), desde la primera versión de este potrero en la que aparece. Lo calcula el servidor (en el detalle del potrero) y se ve como "18" (días).
- **El Excel lo arma el servidor** con `exceljs`, que ya está instalado (`GET /pecuaria/potreros/:id/historial.xlsx?ver=todo|movimientos|eventos`), así el mismo código sirve después para Potreros e Historial. Hojas: "Historial" y "Lotes hoy". Respeta el alcance por estancia.
- **Orden dentro del mismo día:** por la hora en que se cargó.
- **"Ver en Historial":** `/pecuaria/historial` con el potrero y la fecha de la fila (pestaña Eventos si la fila es un evento).
- **Filtro de la tabla:** queda en la URL (`?h=movimientos|eventos`), como los otros filtros de la app.
- Colores y tokens de siempre (`superficie`, `boton`, modo oscuro).

## Lo que decide quien lo construye

- La forma exacta de las filas de evento que manda el servidor (o si el front junta `versiones` y `eventos`).
- Los íconos de cada tipo (los de `Icono.jsx`).
- Cómo deja lugar a la pestañita IA en el celular.
- Tests: servidor (días por lote, eventos en el historial, el Excel) y front (filtros, fila de evento, Ver en Historial, el botón de Excel).
