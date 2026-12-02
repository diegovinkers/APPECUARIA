# Mejoras de diseño · Fase 0: propuesta (02/12/2026)

Encargo: la lista de mejoras de Diego (recorrida de la app de prueba en Render, 01/12). Esta es la propuesta para aprobar antes de tocar código.
Tamaños: chica = celular (375 px), mediana = tablet (768 px), grande = compu (1280 px o más).

## 1. Potreros: columnas por tamaño

Hoy, en la tablet y en la compu, la tabla tiene 10 columnas con un ancho mínimo de 704 px. A 768 px, con los márgenes, no entra y aparece el scroll de costado. Además, en la compu el contenido queda en 1024 px como máximo y el panel de filtros fijo ocupa 288 px.

| Columna | Chica | Mediana | Grande |
|---|---|---|---|
| Potrero (con la sigla si es "Todas") | sí; debajo, el uso con la letra del pasto y lo que hay | sí; debajo, lo que hay | sí |
| Uso | debajo del nombre | columna | columna |
| ha | sí, sin decimales | sí | sí |
| Cab. | sí; si está vacío, los días de descanso | sí | sí |
| Categorías (y partidas) | debajo del nombre | debajo del nombre | columna |
| Pasto (letra y días, una sola columna) | letra al lado del uso | columna compacta | columna compacta |
| Peso prom. | sí | sí | sí |
| kg/ha | sí | sí | sí |
| cab/ha + barra | sí | sí | sí |

Orden de izquierda a derecha: Potrero · Uso · ha · Cab. · Categorías · Pasto · Peso · kg/ha · cab/ha.

Cuando falta lugar, se sacan en este orden:
1. Categorías: pasa debajo del nombre.
2. Uso: pasa debajo del nombre.
3. Pasto: queda solo la letra, al lado del uso, y el descanso va dentro de Cab.

Nunca se sacan Potrero, ha, Cab., Peso, kg/ha ni cab/ha.

Pasto compacto (fase 2): Pasto y Descanso pasan a ser una sola columna.
- La letra va en un cuadradito de color (B, M o A), con los días al lado: `M 12 d`, en verde si el potrero descansa, o `M en uso 4 d`.
- La fecha en que se anotó se ve al pasar el mouse y en la ficha.
- De 2 columnas (unos 190 px) pasa a 1 (unos 80 px).

## 2. Historial: columnas por tamaño y una fila por operación

### Columnas

| Columna | Chica | Mediana | Grande |
|---|---|---|---|
| Fecha (`01/12`; de otro año, `01/01/27`) | sí | sí | sí |
| Movimiento o Evento, con la categoría debajo (una sola vez) | sí | sí | sí |
| Dónde (el recorrido) | sí, en hasta 2 renglones | sí | sí |
| Cab. | sí | sí | sí |
| Peso prom. | no | sí | sí |
| Estancia (solo con "Todas") | sigla dentro de Dónde | sigla dentro de Dónde | columna |
| Lotes | no | no | sí |
| Quién | no | no | sí |
| Revertir | **se saca** | **se saca** | **se saca** |

Cuando falta lugar, se sacan en este orden: Quién → Lotes → Estancia (pasa a Dónde como sigla) → Peso. Nunca se sacan Fecha, Movimiento, Dónde ni Cab.

### Qué dice cada fila

Va una fila por operación o proceso. Los pasos se ven al abrirla.

**Columna Movimiento: qué se hizo**
- Una operación con eventos: los nombres de los eventos ("Vacuna aftosa · Pesada"). Si son más de 2: "Vacuna aftosa · Pesada · +1".
- Un movimiento sin eventos: lo que pasó.
  - "Cambio de potrero"; si el múltiple llevó varios lotes, "Cambio de potrero (2 lotes)".
  - "Cambio de categoría".
  - "Compra", "Nacimiento", "Venta", "Muerte".
  - "Traslado a La Seda".
- Un proceso: la etapa ("Ecografía", "Destete", "Parición") y, en chico, el nombre del proceso.
- Nunca aparecen "Lote entero", "Proceso" ni "· 2 pasos".

**Columna Dónde: el recorrido**
- Siempre tiene la forma `origen → destino`.
- La Manga aparece solo si los animales pasaron por ella.
- Muestra como máximo 3 lugares; lo del medio queda en el detalle.
- El recorrido nunca se corta con "…": si no entra, baja de renglón.

**Una operación revertida**
- No tiene una fila "Reversión" aparte.
- La fila original queda tachada, con "revertida" debajo.

### Ejemplos

Los dos primeros (múltiple y entre campos) son de la base local, que en esta fase son los únicos movimientos que hay. Los demás muestran cómo quedan los casos que se cargan en la app de prueba.

| Fecha | Movimiento (categoría debajo) | Dónde | Cab. |
|---|---|---|---|
| 18/11 | ~~Cambio de potrero (2 lotes)~~ · Terneros, Terneras · *revertida* | 10.3 → 42 · 42 → 44 | 563 |
| 18/11 | ~~Traslado a La Seda~~ · Terneros · *revertida* | EG 10.3 → ELS 1 | 350 |
| 02/12 | Vacuna aftosa · Pesada · Terneros | P 9 → Manga → P 9 | 120 |
| 02/12 | Vacuna aftosa · Vacas de cría | P 55 → Manga → Frente A | 85 |
| 01/12 | Cambio de potrero · Terneros | 10.3 → 42 | 350 |
| 28/11 | Venta · Novillos 2-3 | 72.1/2 → | −40 |
| 25/11 | Ecografía · Vacas de cría (*IATF 26-27 · P 15*) | P 15 → Manga → P 15 y P 9 | 103 |
| 20/11 | Destete · Terneros/as | P 53 → 76.1/2 | 39 |

Hoy, la operación de la tercera fila se ve así:
- En Movimientos, como dos filas "Lote entero": P 9 → Manga y Manga → P 9.
- En Eventos, como dos filas sueltas.

En la pestaña Eventos van los mismos criterios: una fila por carga, o por operación si se hizo en la Manga. La columna Dónde muestra el recorrido: `P 9 → Manga → P 9`.

## 3. "+" → Eventos: boceto

Hoy conviven cuatro estilos:
1. Pasto y Lluvia: tarjetas con borde y una línea de ayuda.
2. Pesada y Recuento: cuadros grandes verdes.
3. Los demás eventos: botones redondeados chicos, solo texto.
4. La operación abierta: una tarjeta amarilla.

La propuesta: un solo formato. Todos los botones son cuadros iguales, con el ícono arriba y el nombre abajo. Van 3 por renglón en el celular y 4 en la tablet y la compu. La operación abierta no es un evento: queda como aviso arriba, igual que hoy.

```
┌──────────────────────────────────────────┐
│ Registrar                              ✕ │
│ [ Movimientos ][  Eventos  ][ Procesos ] │
│ Pesar, vacunar, contar, anotar pasto o   │
│ lluvia. Los animales no cambian de lugar.│
│                                          │
│ (Operación abierta #45 · Seguir →)       │  ← solo si hay
│                                          │
│ DEL POTRERO                              │
│ ┌────────┐ ┌────────┐                    │
│ │ [ico]  │ │ [ico]  │                    │
│ │ Pasto  │ │ Lluvia │                    │
│ └────────┘ └────────┘                    │
│                                          │
│ DE LOS ANIMALES                          │
│ Control                                  │
│ ┌────────┐ ┌────────┐                    │
│ │ Pesada │ │Recuento│                    │
│ └────────┘ └────────┘                    │
│ Sanidad                                  │
│ ┌────────┐ ┌────────┐ ┌────────┐         │
│ │ Aftosa │ │Carbunc.│ │  Otro  │         │
│ └────────┘ └────────┘ └────────┘         │
│ Reproducción                             │
│ ┌────────┐ ┌────────┐ ┌────────┐         │
│ │Ecograf.│ │ Aborto │ │Destete │  …      │
│ └────────┘ └────────┘ └────────┘         │
│ Manejo                                   │
│ ┌────────┐ ┌────────┐ ┌────────┐         │
│ │Caravan.│ │Castrac.│ │Aliment.│         │
│ └────────┘ └────────┘ └────────┘         │
└──────────────────────────────────────────┘
```

El texto de arriba cambia: de "Les hiciste algo y siguen donde estaban." a "Pesar, vacunar, contar, anotar pasto o lluvia. Los animales no cambian de lugar."

Faltan íconos para Ecografía, Aborto, Fin del servicio, Caravaneo, Castración, Alimentación, Entore, Inseminación, Embriones y Otro tratamiento. Se dibujan con el mismo trazo que los de hoy.

Duplicados con Procesos (no se saca nada sin el OK):
- **Entore, Inseminación y Embriones** están en Eventos → Reproducción, y también en la pestaña Procesos del "+". En Eventos, se pueden anotar sueltos o empezar un proceso.
- **Destete**: en Eventos pregunta "¿De qué proceso?" y, si no hay, hace un destete suelto. En la pestaña Procesos del "+" no está; dentro de cada proceso es una etapa.
- **Caravaneo** está solo en Eventos → Manejo. No está duplicado.

## 4. Preguntas

Ver el mensaje del 02/12 (mismas preguntas).

## Ideas para después (no van en estas fases)

- Un "nombre para mostrar" por potrero, además del de la planilla.
- Un ícono propio para la Manga en el recorrido.
- En el Historial, un filtro "por operación abierta".
