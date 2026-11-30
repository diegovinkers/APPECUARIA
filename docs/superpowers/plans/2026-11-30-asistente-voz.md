# Asistente: modo voz. Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Hablarle al asistente con el botón ⦀ y escuchar las respuestas (Azure, con la voz del celular de respaldo).

**Architecture:**
- El servidor transforma el texto en audio con Azure (`POST /api/asistente/voz`).
- El navegador escucha con `SpeechRecognition` y reproduce el audio, o usa `speechSynthesis` si no hay audio de Azure.

**Tech Stack:** Express 5, zod 4, fetch nativo de Node 24, React 19, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-30-asistente-voz-design.md`

## Global Constraints

- La clave de Azure nunca va al navegador ni a los logs.
- Textos en voseo.
- Sin commit hasta que Diego lo pida.
- Tests del servidor desde `C:\dev\sapsa-app\server`, con `--maxWorkers=1 --testTimeout=120000`.

## Review Focus

1. Si Azure falla, se escucha igual (voz del celular). No queda en silencio ni da error.
2. En el iPhone, el audio que llega después de esperar la respuesta tiene que sonar. Por eso `desbloquear()` va en el toque de ⦀ o de 🔊.
3. Al salir del modo voz o cerrar el asistente se deja de escuchar y de hablar.
4. Mientras habla no escucha: si no, se escucha a sí mismo.
5. CSP en producción: `media-src blob:`.

---

### Task 1: Servidor

**Files:**
- Create: `server/src/asistente/voz.js`
- Modify: `asistente.routes.js`, `src/app.js` (helmet) y `.env.example`
- Test: `server/test/asistente-voz.test.js`

**Interfaces:**
- `vozConfigurada(env = process.env): boolean`
- `armarSsml(texto, voz): string` (escapa `& < > " '`)
- `sintetizar(texto, { fetch = dependenciasVoz.fetch, env = process.env }) → Promise<Buffer>`. Lanza `HttpError(503, …, 'SIN_VOZ' | 'VOZ_NO_DISPONIBLE')`.
- `dependenciasVoz = { fetch: globalThis.fetch }`

- [ ] **Tests:**
  - `armarSsml` escapa y lleva la voz.
  - Sin clave: 503 `SIN_VOZ`.
  - Con clave y fetch simulado: 200 `audio/mpeg` con los bytes, y la llamada lleva la región, la clave en `Ocp-Apim-Subscription-Key` y el formato mp3.
  - Azure 429: 503 `VOZ_NO_DISPONIBLE`.
  - Texto vacío o de más de 3000 letras: 400.
  - Sin sesión: 401. Sin `pecuaria:VER`: 403.
  - `/estado` trae `voz`.
  - La CSP tiene `media-src 'self' blob:`.
  - En "las rutas declaran su permiso" pasan a ser 9 rutas.
- [ ] Ver que fallan, escribir el código, ver que pasan (con `asistente.test.js`).

### Task 2: Front, lo puro y los hooks

**Files:**
- Create: `client/src/components/voz.js`, `client/src/hooks/useVoz.js` y `client/src/hooks/useEscuchar.js`
- Modify: `client/src/api/asistente.js` (`vozDeAzure(texto) → Promise<Blob>`, con axios y `responseType: 'blob'`)
- Test: `client/src/components/voz.test.js`, `client/src/hooks/useVoz.test.jsx` y `client/src/hooks/useEscuchar.test.jsx`

- [ ] **Tests:**
  - `textoParaLeer`:
    - Los enlaces quedan como texto ("Mirá [EG 8.1](/x)" → "Mirá EG 8.1").
    - Saca `**`, `#` y las viñetas.
    - Saltea las filas de tablas y separadores.
    - Suma "Propuesta: <título>." por cada propuesta.
  - `elegirVoz` prefiere es-UY, después es-AR, después es-419/es-US/es-MX, después cualquier es. Sin voces, null.
  - `useVoz`:
    - Con `voz: 'azure'`, reproduce el blob en un `Audio`.
    - Si la API falla, usa `speechSynthesis` con la voz elegida.
    - `callar()` para los dos.
  - `useEscuchar`:
    - Arma el texto con los resultados (finales + el parcial).
    - Si se corta (`onend`) estando prendido, vuelve a empezar.
    - `parar()` no vuelve a empezar.
- [ ] Ver que fallan, escribir el código, ver que pasan.

### Task 3: Front, el cajón

**Files:**
- Modify: `client/src/components/PanelAsistente.jsx` y `client/src/components/Icono.jsx` (íconos `ondas` y `parlante`)
- Test: `client/src/components/PanelAsistente.test.jsx`

- [ ] **Tests (se simulan `useVoz` y `useEscuchar`):**
  - Con la caja vacía y el reconocimiento disponible, está ⦀ ("Hablar") y no ➤. Al escribir, vuelve ➤.
  - Sin reconocimiento, no hay ⦀.
  - Tocar ⦀ prende el modo voz ("Te escucho…") y empieza a escuchar.
  - Lo escuchado va a la caja. Enter lo manda y para de escuchar.
  - Al terminar la respuesta, la lee y vuelve a escuchar.
  - Tocar ⦀ otra vez o cerrar el cajón para y calla.
  - 🔊 en cada respuesta terminada lee esa respuesta. Mientras suena, el botón dice "Parar" y la para.
- [ ] Ver que fallan, escribir el código, ver que pasan.
- [ ] Correr la suite entera del front y `npx vite build`.
- [ ] Anotar en CLAUDE.md lo hecho y los pasos de Azure para Diego.
