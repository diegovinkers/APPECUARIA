# Asistente: modo voz y respuestas en voz alta (30/11/2026)

## Para qué

Diego quiere poder hablarle al asistente y escuchar la respuesta, como en el modo voz de Claude. Sirve para usarlo con las manos ocupadas o en el campo.

## Lo que decidió Diego

**El botón ⦀ (rayitas)**
- Va a la derecha de la caja de escribir, solo cuando la caja está vacía. Cuando hay texto, el botón es Enviar ➤ (como Claude).
- Tocarlo prende el **modo voz**:
  1. Arriba de la caja dice "Te escucho…" con las rayitas moviéndose.
  2. Lo que se dice se va escribiendo en la caja.
  3. **La pregunta se manda con Enter o ➤, no sola** ("de momento").
  4. La respuesta sale escrita y además se lee en voz alta.
  5. Cuando termina de leer, vuelve a escuchar.
- Se sale tocando ⦀ otra vez o cerrando el asistente.

**Fuera del modo voz:** cada respuesta tiene un 🔊 para escucharla. Tocarlo mientras suena la para.

**Qué se lee:** el texto de la respuesta, sin enlaces, marcas ni tablas, y el título de cada propuesta. Confirmar sigue siendo con el dedo.

**Voz:**
- Microsoft Azure Speech, voz uruguaya (`es-UY-ValentinaNeural`; `AZURE_VOZ` la cambia). Es gratis hasta 500.000 letras por mes.
- La clave va en el servidor (`AZURE_SPEECH_KEY`, `AZURE_SPEECH_REGION`).
- Sin clave, o si Azure falla o pasó el límite, se usa la voz del celular (`speechSynthesis`), en español y prefiriendo es-UY, es-AR o es-419.

**Escuchar:** lo hace el navegador (`SpeechRecognition` / `webkitSpeechRecognition`, `es-UY`). Donde no existe, el botón ⦀ no aparece y se dicta con el micrófono del teclado.

## No se hace (por ahora)

- Mandar la pregunta sola al callarse.
- Confirmar propuestas por voz.
- Elegir la voz desde la pantalla.

## Approaches

1. **Elegido: Azure detrás del servidor, con la voz del celular de respaldo.** Es la voz más natural gratis y con acento uruguayo, y la clave nunca llega al navegador.
2. **Descartado: solo la voz del celular.** Suena más robótica y no tiene acento rioplatense. Queda como respaldo.
3. **Descartado: Azure llamado desde el navegador.** Expondría la clave.

## Cómo

**Servidor:**
- `POST /api/asistente/voz` con `{ texto }` (1 a 3000 letras). Contesta `audio/mpeg`.
  - Pide `pecuaria:VER`.
  - Límite: 60 cada 10 minutos por persona.
- Arma el SSML con la voz y el texto escapado y llama a `https://<region>.tts.speech.microsoft.com/cognitiveservices/v1`, con salida `audio-24khz-48kbitrate-mono-mp3`.
- Errores:
  - Sin clave: 503 `SIN_VOZ`.
  - Azure falla o pasó el límite: 503 `VOZ_NO_DISPONIBLE`.
- `GET /estado` suma `voz: 'azure' | 'celular'`.
- Helmet: `media-src 'self' blob:`. Sin esto, el audio no suena en producción.
- `.env.example` documenta las tres variables.

**Front:**
- `components/voz.js` (puro): `textoParaLeer(texto, propuestas)`, `elegirVoz(voces)`, `hayReconocimiento()`.
- `hooks/useVoz.js`: `leer(texto)` (promesa que termina al terminar de sonar), `callar()`, `desbloquear()` (en el toque, para el iPhone), `hablando`.
- `hooks/useEscuchar.js`: `empezar()`, `parar()`, `escuchando` y `onTexto(texto)`. Si se corta por silencio mientras está prendido, vuelve a empezar.
- `PanelAsistente.jsx`: el botón ⦀ / ➤, el aviso "Te escucho…", la lectura al terminar cada respuesta en modo voz y el 🔊 en cada respuesta.

## Lo que queda para quien lo construye

- Los dibujos del ícono de las rayitas y del parlante.
- Los textos de error cortos ("No te escuché bien", "El micrófono está bloqueado").
