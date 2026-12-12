// El asistente (docs/superpowers/specs/2026-11-27-asistente-design.md), como un
// cajón que se abre desde la derecha con la pestañita del borde (Marco).
// Varias conversaciones por persona, como Claude (30/11,
// docs/superpowers/specs/2026-11-30-asistente-conversaciones-design.md): al
// abrirlo sigue en la más nueva; "Conversaciones" muestra la lista. Queda
// armado aunque se cierre o se cambie de pantalla (vive en el Marco).
// Voz (30/11, docs/superpowers/specs/2026-11-30-asistente-voz-design.md): con
// la caja vacía, el botón ⦀ prende el modo voz (lo dicho va a la caja, se manda
// con Enter o ➤, la respuesta se lee en voz alta y vuelve a escuchar); cada
// respuesta tiene su 🔊.
import { useCallback, useEffect, useRef, useState } from 'react';
import Icono from './Icono';
import { TextoAsistente } from './asistenteFormato';
import { EsqueletoLista } from './Esqueleto';
import ListaConversaciones, { etiquetaDia } from './ListaConversaciones';
import TarjetaPropuesta from './TarjetaPropuesta';
import { textoParaLeer } from './voz';
import useEscuchar from '../hooks/useEscuchar';
import useVoz from '../hooks/useVoz';
import {
  borrarConversacion,
  estadoAsistente,
  listarConversaciones,
  preguntarAlAsistente,
  renombrarConversacion,
  verConversacion,
} from '../api/asistente';

export { etiquetaDia };

export const EJEMPLOS = [
  '¿Cuántas cabezas hay en cada estancia?',
  '¿Qué potreros están vacíos y hace cuánto?',
  '¿Qué se movió en los últimos 7 días?',
  '¿Qué procesos tienen algo atrasado?',
];
// Para quien puede registrar (fase 2): uno de acción.
export const EJEMPLO_ACCION = 'Anotá el pasto del 8.1: medio';

// Las consultas guardadas, como mensajes del chat.
export function mensajesDeHistorial(consultas) {
  return consultas.flatMap((c) => [
    { clave: `p${c.id}`, rol: 'persona', texto: c.pregunta, fecha: c.creadaEn },
    { clave: `r${c.id}`, rol: 'asistente', texto: c.respuesta ?? '', error: c.error ?? undefined, propuestas: c.propuestas ?? [] },
  ]);
}

// Por qué una conversación no se puede seguir (motivo de la API).
export const NO_SE_SIGUE = {
  VIEJA: 'Esta conversación es de una versión anterior del asistente.',
  LARGA: 'Esta conversación ya es muy larga.',
  BORRADA: 'Esta conversación ya no existe.',
};
const MOTIVO_DEL_ERROR = { CONVERSACION_VIEJA: 'VIEJA', CONVERSACION_LARGA: 'LARGA' };
const SE_SIGUE = { sePuedeSeguir: true, motivo: null };

function mensajeDeError(error) {
  if (error.status === 401) return 'Tu sesión venció. Volvé a entrar para seguir.';
  return error.message;
}

// Cambia una propuesta (después de Confirmar o Cancelar) en los mensajes.
export function conPropuesta(mensajes, propuesta) {
  return mensajes.map((m) =>
    m.propuestas?.some((p) => p.id === propuesta.id) ? { ...m, propuestas: m.propuestas.map((p) => (p.id === propuesta.id ? { ...p, ...propuesta } : p)) } : m,
  );
}

function Burbuja({ mensaje, onPropuesta, sonando, onEscuchar }) {
  if (mensaje.rol === 'persona') {
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] whitespace-pre-line rounded-2xl rounded-br-sm bg-boton px-4 py-2 text-white">{mensaje.texto}</div>
      </div>
    );
  }
  return (
    <div className="flex justify-start" data-testid="respuesta">
      <div className="max-w-[95%] rounded-2xl rounded-bl-sm border border-suelo-200 bg-superficie px-4 py-3 text-suelo-900">
        {mensaje.texto && <TextoAsistente texto={mensaje.texto} />}
        {mensaje.enCurso && (
          <p className={`flex items-center gap-2 text-sm text-suelo-500 ${mensaje.texto ? 'mt-2' : ''}`} role="status">
            <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-campo-500 motion-reduce:animate-none" />
            {mensaje.buscando ?? 'Pensando…'}
          </p>
        )}
        {mensaje.error && <p className={`text-sm text-red-700 ${mensaje.texto ? 'mt-1' : ''}`}>{mensaje.error}</p>}
        {mensaje.propuestas?.map((p) => (
          <TarjetaPropuesta key={p.id} propuesta={p} onCambio={onPropuesta} />
        ))}
        {onEscuchar && !mensaje.enCurso && (mensaje.texto || mensaje.propuestas?.length > 0) && (
          <div className="-mb-1 mt-1 flex justify-end">
            <button
              type="button"
              onClick={() => onEscuchar(mensaje)}
              aria-label={sonando ? 'Parar' : 'Escuchar'}
              title={sonando ? 'Parar' : 'Escuchar'}
              className={`rounded-md p-1 hover:bg-suelo-200/70 ${sonando ? 'text-campo-700' : 'text-suelo-400 hover:text-suelo-700'}`}
            >
              <Icono nombre={sonando ? 'parar' : 'parlante'} className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export default function PanelAsistente({ abierto, onCerrar }) {
  const [estado, setEstado] = useState(null);
  const [mensajes, setMensajes] = useState(null); // null = todavía no se cargó
  // La conversación abierta (null = una nueva, todavía sin guardar).
  const [conversacionId, setConversacionId] = useState(null);
  const [titulo, setTitulo] = useState(null);
  const [seguir, setSeguir] = useState(SE_SIGUE);
  const [vista, setVista] = useState('chat'); // 'chat' | 'lista'
  const [conversaciones, setConversaciones] = useState(null); // null = sin pedir
  // La voz: el modo voz (escucha y lee las respuestas) y qué respuesta suena (🔊).
  const [modoVoz, setModoVoz] = useState(false);
  const enModoVoz = useRef(false);
  const [sonando, setSonando] = useState(null);
  const [texto, setTexto] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [errorCarga, setErrorCarga] = useState(null);
  const voz = useVoz(estado?.voz ?? 'celular');
  const oido = useEscuchar({ onTexto: setTexto });
  const corte = useRef(null);
  const lista = useRef(null);
  const campo = useRef(null);
  const alFondo = useRef(true);
  const panel = useRef(null);
  // Cuánto faltaba para el final de la lista (para el teclado, abajo).
  const hastaElFondo = useRef(0);

  const mostrar = (c) => {
    setConversacionId(c.id);
    setTitulo(c.titulo);
    setSeguir({ sePuedeSeguir: c.sePuedeSeguir, motivo: c.motivo });
    setMensajes(mensajesDeHistorial(c.consultas));
    alFondo.current = true;
  };

  // La primera vez: el estado, la lista y la conversación más nueva.
  const cargar = useCallback(async () => {
    setErrorCarga(null);
    try {
      const [e, lista] = await Promise.all([estadoAsistente(), listarConversaciones()]);
      setEstado(e);
      setConversaciones(lista);
      if (lista.length > 0) mostrar(await verConversacion(lista[0].id));
      else setMensajes([]);
    } catch (error) {
      setErrorCarga(error.response?.status === 401 ? 'Tu sesión venció. Volvé a entrar para seguir.' : 'No se pudo abrir el asistente. Probá de nuevo.');
    }
  }, []);

  // La primera vez que se abre (una sola: después, `mensajes` vuelve a null
  // mientras se trae otra conversación, y eso no es empezar de nuevo).
  const iniciado = useRef(false);
  useEffect(() => {
    if (abierto && !iniciado.current) {
      iniciado.current = true;
      cargar();
    }
  }, [abierto, cargar]);

  useEffect(() => () => corte.current?.abort(), []);

  // Al llegar algo nuevo, abajo de todo (no al traer las anteriores).
  useEffect(() => {
    if (alFondo.current && lista.current) lista.current.scrollTop = lista.current.scrollHeight;
  }, [mensajes, abierto]);

  // Al abrirlo, el cursor en la caja de escribir solo en la compu: en el
  // celular abriría el teclado sin que lo pidan (como WhatsApp, se abre al
  // tocar la caja).
  useEffect(() => {
    if (abierto && estado?.configurado && window.matchMedia?.('(pointer: fine)').matches) campo.current?.focus({ preventScroll: true });
  }, [abierto, estado]);

  // Al cerrarlo, se cierra el teclado (si no, queda abierto sobre la pantalla).
  useEffect(() => {
    if (!abierto && panel.current?.contains(document.activeElement)) document.activeElement.blur();
  }, [abierto]);

  // Como WhatsApp (27/11): cuando el teclado achica la lista, lo que se veía
  // abajo sigue abajo (el último mensaje sube con el teclado, no queda tapado).
  useEffect(() => {
    const caja = lista.current;
    if (!caja || typeof ResizeObserver === 'undefined') return undefined;
    const observador = new ResizeObserver(() => {
      caja.scrollTop = caja.scrollHeight - caja.clientHeight - hastaElFondo.current;
    });
    observador.observe(caja);
    return () => observador.disconnect();
  }, []);
  const alScrollear = (e) => {
    const c = e.currentTarget;
    hastaElFondo.current = Math.max(0, c.scrollHeight - c.scrollTop - c.clientHeight);
  };

  // Una conversación nueva, vacía (todavía no existe: la crea la primera pregunta).
  function nueva() {
    corte.current?.abort();
    setConversacionId(null);
    setTitulo(null);
    setSeguir(SE_SIGUE);
    setMensajes([]);
    setVista('chat');
  }

  async function elegir(id) {
    setVista('chat');
    if (id === conversacionId) return;
    corte.current?.abort();
    setMensajes(null);
    try {
      mostrar(await verConversacion(id));
    } catch {
      setConversaciones(null);
      nueva();
    }
  }

  async function verLista() {
    setVista('lista');
    if (conversaciones === null) {
      try {
        setConversaciones(await listarConversaciones());
      } catch {
        setConversaciones([]);
      }
    }
  }

  async function renombrar(id, nuevoTitulo) {
    const c = await renombrarConversacion(id, nuevoTitulo);
    setConversaciones((cs) => cs?.map((x) => (x.id === id ? { ...x, titulo: c.titulo } : x)) ?? cs);
    if (id === conversacionId) setTitulo(c.titulo);
  }

  async function borrar(id) {
    await borrarConversacion(id);
    setConversaciones((cs) => cs?.filter((x) => x.id !== id) ?? cs);
    if (id === conversacionId) {
      nueva();
      setVista('lista');
    }
  }

  function prenderVoz() {
    voz.desbloquear(); // en el toque: si no, el iPhone no deja sonar la respuesta
    voz.callar();
    setSonando(null);
    enModoVoz.current = true;
    setModoVoz(true);
    oido.empezar(texto);
  }

  function salirVoz() {
    enModoVoz.current = false;
    setModoVoz(false);
    oido.parar();
    voz.callar();
    setSonando(null);
  }

  // Al cerrar el cajón: deja de escuchar y de hablar.
  useEffect(() => {
    if (abierto) return;
    if (enModoVoz.current) salirVoz();
    else {
      voz.callar();
      setSonando(null);
    }
  }, [abierto]);

  // 🔊 de una respuesta: la lee, o la para si ya está sonando.
  function escucharRespuesta(m) {
    if (sonando === m.clave) {
      voz.callar();
      setSonando(null);
      return;
    }
    voz.desbloquear();
    setSonando(m.clave);
    voz.leer(textoParaLeer(m.texto, m.propuestas)).finally(() => setSonando((s) => (s === m.clave ? null : s)));
  }

  // Cambia el último mensaje (la respuesta en curso).
  const cambiarUltimo = (cambio) => setMensajes((ms) => [...ms.slice(0, -1), { ...ms.at(-1), ...cambio(ms.at(-1)) }]);

  async function enviar(pregunta) {
    const limpia = pregunta.trim();
    if (!limpia || enviando) return;
    // Mientras piensa y habla no escucha (si no, se escucha a sí mismo).
    if (enModoVoz.current) oido.parar();
    voz.callar();
    setSonando(null);
    setTexto('');
    setEnviando(true);
    alFondo.current = true;
    const n = Date.now();
    setMensajes((ms) => [
      ...(ms ?? []),
      { clave: `np${n}`, rol: 'persona', texto: limpia, fecha: new Date().toISOString() },
      { clave: `nr${n}`, rol: 'asistente', texto: '', enCurso: true },
    ]);
    corte.current = new AbortController();
    const eraNueva = !conversacionId;
    let idDeLaRespuesta = null;
    let fallo = false;
    let paraLeer = '';
    const propuestasNuevas = [];
    try {
      await preguntarAlAsistente({
        ...(conversacionId && { conversacionId }),
        pregunta: limpia,
        signal: corte.current.signal,
        alEvento(e) {
          if (e.tipo === 'conversacion') idDeLaRespuesta = e.id;
          else if (e.tipo === 'buscando') cambiarUltimo(() => ({ buscando: e.texto }));
          else if (e.tipo === 'texto') {
            paraLeer += e.texto;
            cambiarUltimo((m) => ({ texto: m.texto + e.texto, buscando: undefined }));
          } else if (e.tipo === 'error') {
            fallo = true;
            paraLeer += `\n${e.mensaje}`;
            cambiarUltimo(() => ({ error: e.mensaje }));
          } else if (e.tipo === 'propuesta') {
            propuestasNuevas.push(e.propuesta);
            cambiarUltimo((m) => ({ propuestas: [...(m.propuestas ?? []), e.propuesta] }));
          }
        },
      });
      cambiarUltimo(() => ({ enCurso: false, buscando: undefined }));
      // Una nueva solo queda guardada si la primera respuesta salió bien: si
      // no, la pregunta siguiente empieza otra.
      if (eraNueva && idDeLaRespuesta && !fallo) {
        setConversacionId(idDeLaRespuesta);
        setTitulo((t) => t ?? limpia);
      }
      setConversaciones(null); // la lista cambió: se vuelve a pedir al abrirla
    } catch (error) {
      if (error.name === 'AbortError') return;
      paraLeer = mensajeDeError(error);
      // 404: se borró (en otro aparato, o a los 90 días).
      const motivo = MOTIVO_DEL_ERROR[error.code] ?? (error.status === 404 && conversacionId ? 'BORRADA' : null);
      cambiarUltimo(() => ({ enCurso: false, buscando: undefined, error: mensajeDeError(error) }));
      if (motivo) setSeguir({ sePuedeSeguir: false, motivo });
    } finally {
      setEnviando(false);
      corte.current = null;
    }
    // Modo voz: lee la respuesta y vuelve a escuchar.
    if (enModoVoz.current) {
      await voz.leer(textoParaLeer(paraLeer, propuestasNuevas));
      if (enModoVoz.current) oido.empezar('');
    }
  }

  const alCambiarPropuesta = (propuesta) => setMensajes((ms) => conPropuesta(ms ?? [], propuesta));

  const alTeclear = (e) => {
    // Enter manda; Shift+Enter, renglón nuevo.
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      enviar(texto);
    }
  };

  // En el celular, tocar un enlace (un potrero, un lote) cierra el cajón para ver la ficha.
  const alTocar = (e) => {
    if (!e.target.closest?.('a')) return;
    if (!window.matchMedia?.('(min-width: 1024px)').matches) onCerrar();
  };

  // Separador de día antes de la primera pregunta de cada día.
  let ultimoDia = null;
  const conDias = (mensajes ?? []).map((m) => {
    if (m.rol !== 'persona' || !m.fecha) return { m };
    const dia = etiquetaDia(m.fecha);
    const separador = dia !== ultimoDia ? dia : null;
    ultimoDia = dia;
    return { m, separador };
  });

  return (
    <>
      {abierto && (
        <button type="button" aria-label="Cerrar el asistente" onClick={onCerrar} className="fixed inset-0 z-40 bg-black/40 lg:hidden" data-testid="fondo-asistente" />
      )}
      <aside
        ref={panel}
        aria-label="Asistente"
        aria-hidden={!abierto}
        inert={!abierto}
        data-sin-tirar
        className={`sigue-teclado fixed inset-y-0 right-0 z-40 flex w-full max-w-md flex-col bg-suelo-50 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] teclado:pb-0 shadow-2xl transition-transform sm:w-[92%] lg:w-[28rem] lg:border-l lg:border-suelo-200 ${
          abierto ? 'translate-x-0' : 'translate-x-full'
        }`}
        data-testid="panel-asistente"
      >
        <div className="flex shrink-0 items-center justify-between gap-1 border-b border-suelo-200 bg-superficie px-2 py-2">
          <button
            type="button"
            onClick={() => (vista === 'lista' ? setVista('chat') : verLista())}
            aria-label={vista === 'lista' ? 'Volver al chat' : 'Conversaciones'}
            title={vista === 'lista' ? 'Volver al chat' : 'Conversaciones'}
            aria-expanded={vista === 'lista'}
            className="shrink-0 rounded-md p-2 text-suelo-700 hover:bg-suelo-200/70"
            data-testid="boton-conversaciones"
          >
            <Icono nombre={vista === 'lista' ? 'atras' : 'menu'} className="h-5 w-5" />
          </button>
          <div className="min-w-0 flex-1 px-1">
            <p className="flex items-center gap-1.5 text-xs font-medium text-suelo-500">
              <Icono nombre="asistente" className="h-3.5 w-3.5 text-campo-600" />
              Asistente
            </p>
            <p className="truncate font-semibold text-suelo-900" data-testid="titulo-conversacion">
              {vista === 'lista' ? 'Conversaciones' : (titulo ?? 'Nueva conversación')}
            </p>
          </div>
          <button type="button" onClick={onCerrar} aria-label="Cerrar" className="flex h-11 w-11 items-center justify-center rounded-md text-suelo-600 hover:bg-suelo-200/70">
            <Icono nombre="cerrar" className="h-6 w-6" />
          </button>
        </div>

        <div ref={lista} onClick={alTocar} onScroll={alScrollear} className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3" aria-live="polite" data-testid="lista-asistente">
          {vista === 'lista' ? (
            <ListaConversaciones
              conversaciones={conversaciones}
              actualId={conversacionId}
              onElegir={elegir}
              onNueva={nueva}
              onRenombrar={renombrar}
              onBorrar={borrar}
            />
          ) : errorCarga ? (
            <div className="space-y-2 pt-4 text-center text-suelo-600">
              <p>{errorCarga}</p>
              <button type="button" onClick={cargar} className="text-sm text-campo-700 underline">
                Probar de nuevo
              </button>
            </div>
          ) : mensajes === null ? (
            <EsqueletoLista filas={4} testId="esqueleto-asistente" />
          ) : (
            <>
              {mensajes.length === 0 && (
                <div className="space-y-3 pt-1">
                  <p className="text-suelo-700">
                    {estado?.puedeRegistrar
                      ? 'Preguntame por los potreros, el ganado, los movimientos, los procesos o los feedlots. También te armo movimientos, ventas, pesadas o el pasto: te muestro cómo quedaría y lo registrás vos con Confirmar.'
                      : 'Preguntame por los potreros, el ganado, los movimientos, los procesos o los feedlots.'}
                  </p>
                  {estado?.configurado && (
                    <div className="flex flex-wrap gap-2">
                      {[...EJEMPLOS, ...(estado.puedeRegistrar ? [EJEMPLO_ACCION] : [])].map((ejemplo) => (
                        <button
                          key={ejemplo}
                          type="button"
                          onClick={() => enviar(ejemplo)}
                          className="rounded-full border border-suelo-300 bg-superficie px-3 py-1.5 text-left text-sm text-suelo-800 hover:border-campo-500"
                        >
                          {ejemplo}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
              {conDias.map(({ m, separador }) => (
                <div key={m.clave} className="space-y-3">
                  {separador && <p className="pt-1 text-center text-xs font-medium text-suelo-500">{separador}</p>}
                  <Burbuja mensaje={m} onPropuesta={alCambiarPropuesta} sonando={sonando === m.clave} onEscuchar={escucharRespuesta} />
                </div>
              ))}
              {estado && !estado.configurado && (
                <p className="rounded-lg border border-dashed border-suelo-300 bg-superficie p-4 text-center text-sm text-suelo-600">
                  El asistente todavía no está configurado.
                </p>
              )}
            </>
          )}
        </div>

        {vista === 'chat' && estado?.configurado && mensajes !== null && !seguir.sePuedeSeguir && (
          <div className="shrink-0 border-t border-suelo-200 bg-superficie px-4 py-3 text-center" data-testid="no-se-sigue">
            <p className="text-sm text-suelo-700">{NO_SE_SIGUE[seguir.motivo] ?? NO_SE_SIGUE.LARGA}</p>
            <button type="button" onClick={nueva} className="mt-2 rounded-lg bg-boton px-4 py-2 text-sm font-medium text-white hover:bg-boton-hover">
              Empezar una nueva
            </button>
          </div>
        )}

        {vista === 'chat' && modoVoz && estado?.configurado && seguir.sePuedeSeguir && (
          <div
            className="flex shrink-0 items-center gap-3 border-t border-suelo-200 bg-campo-50 px-4 py-2 text-sm text-suelo-800"
            role="status"
            data-testid="modo-voz"
          >
            <span aria-hidden="true" className="flex h-5 items-center gap-0.5">
              {[0, 1, 2, 3, 4].map((i) => (
                <span
                  key={i}
                  className={`w-1 rounded-full bg-campo-600 ${oido.error ? 'h-1.5' : 'animate-pulse motion-reduce:animate-none'}`}
                  style={oido.error ? undefined : { height: `${[8, 14, 20, 14, 8][i]}px`, animationDelay: `${i * 120}ms` }}
                />
              ))}
            </span>
            <span className={`min-w-0 flex-1 ${oido.error ? 'text-red-700' : ''}`}>
              {oido.error ?? (voz.hablando ? 'Leyendo la respuesta…' : enviando ? 'Pensando…' : 'Te escucho… Mandalo con Enter o ➤.')}
            </span>
            <button type="button" onClick={salirVoz} aria-label="Salir del modo voz" className="shrink-0 rounded-md p-1 text-suelo-600 hover:bg-suelo-200/70">
              <Icono nombre="cerrar" className="h-5 w-5" />
            </button>
          </div>
        )}

        {vista === 'chat' && estado?.configurado && seguir.sePuedeSeguir && (
          <form
            className="shrink-0 border-t border-suelo-200 bg-superficie px-4 pt-2 pb-2"
            onSubmit={(e) => {
              e.preventDefault();
              enviar(texto);
            }}
          >
            <div className="flex items-end gap-2">
              <label htmlFor="pregunta-asistente" className="sr-only">
                Tu pregunta
              </label>
              <textarea
                id="pregunta-asistente"
                ref={campo}
                rows={1}
                value={texto}
                maxLength={2000}
                onChange={(e) => setTexto(e.target.value)}
                onKeyDown={alTeclear}
                enterKeyHint="send"
                placeholder="Escribí o dictá tu pregunta…"
                className="max-h-32 min-h-11 flex-1 resize-none rounded-xl border border-suelo-300 bg-superficie px-4 py-2.5 text-suelo-900 placeholder-suelo-400 outline-none focus:ring-2 focus:ring-campo-500"
              />
              {oido.disponible && !texto.trim() && !enviando ? (
                <button
                  type="button"
                  onClick={modoVoz ? salirVoz : prenderVoz}
                  onPointerDown={(e) => e.preventDefault()}
                  aria-label="Hablar"
                  aria-pressed={modoVoz}
                  title={modoVoz ? 'Salir del modo voz' : 'Hablar'}
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition ${
                    modoVoz ? 'bg-boton text-white ring-2 ring-campo-300' : 'border border-suelo-300 bg-superficie text-suelo-800 hover:border-campo-500'
                  }`}
                >
                  <Icono nombre="ondas" className="h-5 w-5" />
                </button>
              ) : (
              <button
                type="submit"
                disabled={enviando || !texto.trim()}
                // Tocar Enviar no saca el cursor de la caja: el teclado queda
                // abierto para seguir preguntando (como WhatsApp).
                onPointerDown={(e) => e.preventDefault()}
                aria-label="Enviar"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-boton text-white transition hover:bg-boton-hover disabled:opacity-40"
              >
                <Icono nombre="enviar" className="h-5 w-5" />
              </button>
              )}
            </div>
            <p className="mt-1 text-xs text-suelo-500">Puede equivocarse: los números importantes, miralos en la ficha.</p>
          </form>
        )}
      </aside>
    </>
  );
}
