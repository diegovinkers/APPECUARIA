import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useEstancia } from '../context/EstanciaContext';
import { useTema } from '../context/TemaContext';
import { useRaza } from '../context/RazaContext';
import { ESTILO_TONO, filtroDeRaza, filtrosRaza } from './razas';
import { FEEDLOTS, TODAS, separarGrupos } from '../navegacion/grupos';
import { esCarga, menuPara, puede, seccionActiva, seccionDe } from '../navegacion/menu';
import HojaRegistrar from './HojaRegistrar';
import { DestinoFiltros, PanelFiltrosProvider, usePanelFiltros } from './PanelFiltros';
import Icono from './Icono';
import PanelAsistente from './PanelAsistente';
import BorradorPendiente from './BorradorPendiente';
import { borradorAbierto, leerBorrador } from '../borrador';
import { EVENTO_AVISOS, getCuantosAvisos } from '../api/avisos';
import useTirarParaActualizar from '../hooks/useTirarParaActualizar';
import useTeclado from '../hooks/useTeclado';

// El marco de la app (docs/DECISIONES.md §11; cambio de Diego del 19/11):
// - arriba: logo, selector de estancia, en la compu Resumen · Potreros ·
//   Movimientos + "Registrar", y el botón ☰ que despliega el menú (secciones,
//   perfil, salir);
// - abajo, en el celular: las secciones según los permisos (navegacion/menu.js;
//   el capataz Inicio · Tareas · Potreros · Historial, el jefe Inicio ·
//   Potreros · Procesos · Historial). Se ve siempre y marca dónde estás
//   (noche del 12/12); quien no registra ve además "Menú";
// - el "+" flota a la derecha, arriba de la barra, con el asistente encima
//   (noche del 12/12). El "+" tiene Movimientos y Eventos (HojaRegistrar). En
//   las cargas (pasos, formularios con Guardar) no flotan;
// - panel izquierdo: los filtros de la pantalla donde estás (PanelFiltros).
//   En la compu, fijo; en el celular, se abre con la flechita del borde, con
//   el botón "Filtros" o deslizando desde el borde. Sin filtros, no aparece.
// El lugar del asistente (✦) queda para el paso 7.

// El logo de SAPSA (barras verdes + letras blancas, para la barra verde).
export function Logo({ className = 'h-7 w-auto' }) {
  return <img src="/logo-pecuaria.png" alt="Pecuaria" className={`shrink-0 ${className}`} />;
}

// La marca de la barra de arriba (27/11, pedido de Diego): el logo de
// Pecuaria (la vaca en el hexágono) en un cuadradito blanco (el logo tiene
// fondo blanco y gris oscuro: sobre el verde no se vería) y, al lado, SAPSA
// con PECUARIA debajo en letra chica.
export function Marca() {
  return (
    <span className="flex shrink-0 items-center gap-1.5">
      <Logo className="h-8 w-8 rounded-lg bg-white p-0.5 lg:h-9 lg:w-9" />
      {/* En un celular angosto (menos de 380 px) queda solo el logo: así el nombre
          de la estancia entra entero (bloque 9, noche del 12/12). */}
      <span className="flex flex-col items-start leading-none max-[379px]:hidden">
        <span className="text-sm font-bold tracking-[0.08em] text-white">SAPSA</span>
        <span className="mt-0.5 text-[10px] font-medium uppercase tracking-[0.12em] text-white/75">Pecuaria</span>
      </span>
    </span>
  );
}

// Dos grupos (feedlots, 19/11): Estancias y Feedlots, cada uno con su
// "Todas / Todos" (si tiene más de un campo) y sus campos. Si el usuario no
// tiene feedlots, la lista es la de siempre, sin grupos.
export function SelectorEstancia() {
  const { campos, campoId, todas, campo, grupo, setCampoId } = useEstancia();
  if (!campos?.length) return null;
  if (campos.length === 1) {
    return <span className="min-w-0 max-w-[45vw] truncate rounded-full bg-white/15 px-2.5 py-1 text-xs lg:max-w-[14rem] lg:text-sm">{campo?.nombre}</span>;
  }
  const { estancias, feedlots } = separarGrupos(campos);
  const opciones = (lista, todos, texto) => (
    <>
      {lista.length > 1 && <option value={todos}>{texto}</option>}
      {lista.map((c) => (
        <option key={c.id} value={c.id}>
          {c.nombre}
        </option>
      ))}
    </>
  );
  const valor = todas ? (grupo === 'feedlots' ? FEEDLOTS : TODAS) : (campoId ?? '');
  return (
    <select
      value={valor}
      onChange={(e) => setCampoId([TODAS, FEEDLOTS].includes(e.target.value) ? e.target.value : Number(e.target.value))}
      aria-label="Estancia"
      className="h-11 min-w-0 max-w-[45vw] truncate rounded-full border-0 bg-white/15 px-2.5 text-xs text-white lg:max-w-[14rem] lg:text-sm outline-none focus:ring-2 focus:ring-trigo-400 [&_option]:text-suelo-900 [&_optgroup]:text-suelo-900"
    >
      {feedlots.length === 0 ? (
        opciones(estancias, TODAS, 'Todas las estancias')
      ) : (
        <>
          {estancias.length > 0 && <optgroup label="Estancias">{opciones(estancias, TODAS, 'Todas las estancias')}</optgroup>}
          <optgroup label="Feedlots">{opciones(feedlots, FEEDLOTS, 'Todos los feedlots')}</optgroup>
        </>
      )}
    </select>
  );
}

// Claro / Oscuro / Automático (23/11): se guarda en este celular o compu.
const OPCIONES_TEMA = [
  ['claro', 'Claro'],
  ['oscuro', 'Oscuro'],
  ['auto', 'Automático'],
];

export function SelectorTema() {
  const { preferencia, elegir } = useTema();
  return (
    <div className="px-3 pb-2 pt-1">
      <p id="titulo-tema" className="mb-1 text-xs text-suelo-600">
        Pantalla
      </p>
      <div role="radiogroup" aria-labelledby="titulo-tema" className="grid grid-cols-3 gap-1 rounded-lg bg-suelo-200/70 p-1">
        {OPCIONES_TEMA.map(([valor, texto]) => (
          <button
            key={valor}
            type="button"
            role="radio"
            aria-checked={preferencia === valor}
            onClick={() => elegir(valor)}
            className={`min-h-11 rounded-md px-2 text-xs font-medium ${
              preferencia === valor ? 'bg-superficie text-campo-700 shadow-sm' : 'text-suelo-700 hover:text-suelo-900'
            }`}
          >
            {texto}
          </button>
        ))}
      </div>
    </div>
  );
}

// El filtro de raza de toda la app (04/12; rehecho el 05/12): la palabra
// entera de lo que se está viendo, Todos / General / Raza, con su color (verde
// = Todos, ocre = General, azul = Raza; index.css). Tocarlo abre la lista. El
// mismo color va en la tarjeta del Resumen, los avisos y las etiquetas.
export function BotonRaza({ compu = false, className = '' }) {
  const { raza, setRaza, razas } = useRaza();
  const [abierto, setAbierto] = useState(false);
  const caja = useRef(null);
  const opciones = filtrosRaza(razas ?? undefined);
  const actual = opciones.find((f) => f.valor === (raza ?? null)) ?? filtroDeRaza(raza);

  useEffect(() => {
    if (!abierto) return undefined;
    const fuera = (e) => {
      if (!caja.current?.contains(e.target)) setAbierto(false);
    };
    const tecla = (e) => e.key === 'Escape' && setAbierto(false);
    document.addEventListener('pointerdown', fuera);
    document.addEventListener('keydown', tecla);
    return () => {
      document.removeEventListener('pointerdown', fuera);
      document.removeEventListener('keydown', tecla);
    };
  }, [abierto]);

  return (
    <div ref={caja} className={`relative shrink-0 ${className}`} data-testid={compu ? 'boton-raza-compu' : 'boton-raza'}>
      <button
        type="button"
        onClick={() => setAbierto((a) => !a)}
        aria-haspopup="true"
        aria-expanded={abierto}
        aria-label={`Raza: ${actual.texto}. Cambiar`}
        title={`Mostrando: ${actual.texto}`}
        data-tono={actual.tono}
        className={`flex h-11 items-center gap-1 rounded-md border px-2 text-xs font-semibold lg:px-2.5 lg:text-sm ${ESTILO_TONO[actual.tono]}`}
      >
        {/* En el celular, "Raza:" chico arriba de "Todas": ocupa menos ancho. */}
        {actual.valor == null ? (
          <span className={compu ? '' : 'flex flex-col items-start leading-tight'}>
            <span className={compu ? '' : 'text-[10px] font-medium'}>Raza:</span> <span>{actual.texto}</span>
          </span>
        ) : (
          actual.texto
        )}
        <span aria-hidden="true" className="text-[10px] opacity-75">▾</span>
      </button>
      {abierto && (
        <div
          role="menu"
          aria-label="Qué ganado ver"
          className="absolute right-0 top-[calc(100%+0.5rem)] z-50 w-60 rounded-xl border border-suelo-200 bg-superficie p-1.5 text-suelo-900 shadow-xl lg:left-0 lg:right-auto"
        >
          <p className="px-2.5 pb-1 pt-0.5 text-xs text-suelo-500">Qué ganado ver en toda la app</p>
          {opciones.map((f) => {
            const elegido = f.valor === (raza ?? null);
            return (
              <button
                key={f.valor ?? 'todos'}
                type="button"
                role="menuitemradio"
                aria-checked={elegido}
                onClick={() => {
                  setRaza(f.valor);
                  setAbierto(false);
                }}
                className={`flex w-full items-center gap-2.5 rounded-lg py-2 pr-2.5 text-left ${f.sub ? 'pl-6' : 'pl-2.5'} ${elegido ? 'bg-suelo-200/70' : 'hover:bg-suelo-200/70'}`}
              >
                <span aria-hidden="true" className={`h-4 w-4 shrink-0 rounded border ${ESTILO_TONO[f.tono]}`} />
                <span className="min-w-0">
                  <span className={`block text-sm ${elegido ? 'font-semibold' : 'font-medium'}`}>
                    {f.texto}
                    {elegido && <span className="ml-1 text-campo-700">✓</span>}
                  </span>
                  <span className="block text-xs text-suelo-600">{f.ayuda}</span>
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

// Las iniciales del usuario (27/11): la primera letra de las dos primeras
// palabras del nombre ("Encargado Ejemplo" → "EE"); con una sola palabra, sus
// dos primeras letras; sin nombre, las del usuario.
export function iniciales(user) {
  const palabras = String(user?.nombre || user?.usuario || '')
    .trim()
    .split(/[\s._-]+/)
    .filter(Boolean);
  if (!palabras.length) return '?';
  const letras = palabras.length > 1 ? palabras[0][0] + palabras[1][0] : palabras[0].slice(0, 2);
  return letras.toLocaleUpperCase('es');
}

const CIRCULO_INICIALES = 'flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-trigo-500 text-xs font-bold tracking-wide text-trigo-900';

// El círculo con las iniciales, en la barra de arriba entre el tema y el ☰
// (pedido de Diego, 27/11). Lleva a "Mi perfil". Solo en la compu: en el
// celular va dentro del menú ☰, en la fila "Mi perfil" (28/11).
export function AvatarUsuario({ user }) {
  return (
    <Link
      to="/profile"
      aria-label={`Mi perfil (${user.nombre || user.usuario})`}
      title={user.nombre || user.usuario}
      className={`${CIRCULO_INICIALES} hidden ring-2 ring-white/25 hover:bg-trigo-400 lg:flex`}
      data-testid="avatar-usuario"
    >
      {iniciales(user)}
    </Link>
  );
}

// La ruedita de tirar para actualizar (27/11): baja con el dedo, gira según
// cuánto falta y, pasado el umbral, se pone verde; mientras actualiza, gira sola.
export function RuedaActualizar({ distancia, listo, actualizando }) {
  if (!distancia && !actualizando) return null;
  return (
    <div
      className="pointer-events-none absolute inset-x-0 top-0 z-30 flex justify-center"
      style={{ transform: `translateY(${Math.max(8, distancia - 28)}px)` }}
      data-testid="rueda-actualizar"
    >
      <span
        className={`flex h-10 w-10 items-center justify-center rounded-full bg-superficie shadow-md ring-1 ring-suelo-200 ${listo || actualizando ? 'text-campo-600' : 'text-suelo-400'}`}
      >
        <span className={`flex ${actualizando ? 'motion-safe:animate-spin' : ''}`} style={actualizando ? undefined : { transform: `rotate(${distancia * 3}deg)` }}>
          <Icono nombre="actualizar" className="h-5 w-5" />
        </span>
      </span>
      <span role="status" className="sr-only">
        {actualizando ? 'Actualizando…' : listo ? 'Soltá para actualizar' : ''}
      </span>
    </div>
  );
}

// Es activo si la dirección empieza con la ruta (o con `activoEn`).
const activo = (pathname, item) => pathname === item.ruta || pathname.startsWith(`${item.activoEn ?? item.ruta}/`) || pathname === item.activoEn;

export function ContenidoPanel({ menu, achicado = false, cuentas = {}, onCerrar, onSalir }) {
  const { pathname } = useLocation();
  const { campos, campo } = useEstancia();
  const { user } = useAuth();
  const fila = `flex min-h-11 items-center gap-3 rounded-lg px-3 py-2.5 text-sm ${achicado ? 'justify-center' : ''}`;

  return (
    <nav aria-label="Menú" className="flex h-full flex-col">
      {campos?.length === 1 && !achicado && (
        <div className="mb-2 rounded-lg bg-campo-100 px-3 py-2 text-campo-700">
          <p className="text-xs">Tu estancia</p>
          <p className="font-medium">{campo?.nombre}</p>
          {user?.roles?.length > 0 && <p className="text-xs">{user.roles.map((r) => r.nombre).join(', ')}</p>}
        </div>
      )}
      <div className="flex-1 overflow-y-auto">
        {menu.panel.map((g) => (
          <div key={g.grupo}>
            {!achicado && <p className="mb-1 mt-4 px-3 text-xs text-suelo-500">{g.grupo}</p>}
            {achicado && <hr className="my-2 border-suelo-200" />}
            {g.items.map((item) =>
              item.pronto ? (
                !achicado && (
                  <p key={item.clave} className={`${fila} text-suelo-400`}>
                    <Icono nombre={item.icono} />
                    {item.texto} · pronto
                  </p>
                )
              ) : (
                <Link
                  key={item.clave}
                  to={item.ruta}
                  onClick={onCerrar}
                  title={achicado ? item.texto : undefined}
                  aria-current={activo(pathname, item) ? 'page' : undefined}
                  className={`${fila} ${activo(pathname, item) ? 'bg-campo-100 font-medium text-campo-700' : 'text-suelo-700 hover:bg-suelo-200/70'}`}
                >
                  <Icono nombre={item.icono} />
                  {!achicado && item.texto}
                  {achicado && <span className="sr-only">{item.texto}</span>}
                  {/* Cuántos nuevos (los avisos del superadmin, 11/12). */}
                  {cuentas[item.clave] > 0 && (
                    <span className="ml-auto rounded-full bg-red-600 px-2 text-xs font-bold leading-5 text-white" data-testid={`cuenta-${item.clave}`}>
                      {cuentas[item.clave]}
                    </span>
                  )}
                </Link>
              ),
            )}
          </div>
        ))}
      </div>
      <div className="mt-2 border-t border-suelo-200 pt-2">
        {!achicado && <SelectorTema />}
        <Link
          to="/profile"
          onClick={onCerrar}
          title={achicado ? 'Mi perfil' : undefined}
          className={`${fila} ${pathname === '/profile' ? 'bg-campo-100 font-medium text-campo-700' : 'text-suelo-700 hover:bg-suelo-200/70'}`}
        >
          {/* En el celular, el círculo con las iniciales y el nombre (no están en la barra de arriba). */}
          {user && !achicado && (
            <span aria-hidden="true" className={`${CIRCULO_INICIALES} -my-1 lg:hidden`} data-testid="avatar-menu">
              {iniciales(user)}
            </span>
          )}
          <span className={user && !achicado ? 'hidden lg:flex' : 'flex'}>
            <Icono nombre="perfil" />
          </span>
          {achicado ? (
            <span className="sr-only">Mi perfil</span>
          ) : (
            <span className="flex min-w-0 flex-col">
              Mi perfil
              {user && <span className="truncate text-xs font-normal text-suelo-500 lg:hidden">{user.nombre || user.usuario}</span>}
            </span>
          )}
        </Link>
        <button type="button" onClick={onSalir} title={achicado ? 'Salir' : undefined} className={`${fila} w-full text-red-700 hover:bg-red-50`}>
          <Icono nombre="salir" />
          {achicado ? <span className="sr-only">Salir</span> : 'Salir'}
        </button>
      </div>
    </nav>
  );
}

// Barra mínima: sin sesión o con la contraseña por cambiar (solo se puede salir).
function BarraSimple({ onSalir }) {
  return (
    <header className="flex items-center gap-2 bg-barra px-4 py-3 text-white">
      <Marca />
      <span className="flex-1" />
      {onSalir && (
        <button type="button" onClick={onSalir} className="rounded-md px-3 py-1.5 text-sm hover:bg-white/15">
          Salir
        </button>
      )}
    </header>
  );
}

export default function Marco() {
  return (
    <PanelFiltrosProvider>
      <MarcoInterno />
    </PanelFiltrosProvider>
  );
}

// El "+" sabe dónde estás (24/11): desde la ficha de un potrero o de un lote,
// los eventos arrancan con eso elegido; desde Historial → Eventos, abre en
// Eventos.
export function contextoDe(pathname) {
  const potrero = pathname.match(/^\/pecuaria\/potreros\/(\d+)/);
  if (potrero) return { potrero: Number(potrero[1]) };
  const lote = pathname.match(/^\/pecuaria\/lotes\/(\d+)/);
  if (lote) return { lote: Number(lote[1]) };
  return {};
}
// Las pantallas de tabla (PantallaTabla): su barra de abajo deja un hueco a
// la derecha (RESERVA_FLOTANTES) y ahí van el asistente y el "+", uno al lado
// del otro, a la altura de la barra (no tapan Filtros, las pestañas ni el
// Total). En las demás pantallas el asistente va arriba del "+" y el
// contenido deja lugar al final (noche del 12/12).
const LISTAS = ['/pecuaria/potreros', '/pecuaria/historial', '/pecuaria/procesos'];
export const esLista = (pathname) => LISTAS.includes(pathname);
const ULTIMA_SECCION = 'sapsa.seccion';
function leerUltima() {
  try {
    return sessionStorage.getItem(ULTIMA_SECCION);
  } catch {
    return null;
  }
}
export function vistaInicial({ pathname, search }) {
  return pathname === '/pecuaria/historial' && new URLSearchParams(search).get('ver') === 'eventos' ? 'eventos' : 'mover';
}

function MarcoInterno() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const filtros = usePanelFiltros();
  const [menuAbierto, setMenuAbierto] = useState(false);
  const [registrarAbierto, setRegistrarAbierto] = useState(false);
  // El asistente (27/11): cajón de la derecha, con el botón IA de arriba.
  const [asistenteAbierto, setAsistenteAbierto] = useState(false);
  // Celular acostado: las barras de arriba y de abajo se esconden; el botón
  // flotante las trae y tocar la pantalla (o cambiar de página) las esconde.
  const [barras, setBarras] = useState(false);
  const contenido = useRef(null);
  // Tirar para actualizar (27/11): la caja del contenido (para escuchar el
  // dedo) y una vuelta que, al cambiar, vuelve a armar la pantalla (pide de
  // nuevo sus datos, con los esqueletos mientras llegan).
  const [caja, setCaja] = useState(null);
  const refContenido = useCallback((el) => {
    contenido.current = el;
    setCaja(el);
  }, []);
  const [vuelta, setVuelta] = useState(0);
  const actualizar = useCallback(() => {
    setVuelta((v) => v + 1);
    // De paso, ¿hay una versión nueva publicada? (sale el cartel "Actualizar").
    navigator.serviceWorker
      ?.getRegistration?.()
      .then((r) => r?.update())
      .catch(() => {});
  }, []);
  const tirar = useTirarParaActualizar(caja, actualizar);
  const conMenu = Boolean(user && !user.debeCambiarPassword);
  // El teclado del celular (27/11): con él abierto, la app ocupa solo lo que
  // queda arriba (sigue-teclado) y la barra de abajo se queda abajo, tapada
  // (teclado:hidden). Solo con sesión: el login es una página común.
  useTeclado(conMenu);
  const menu = menuPara(user);
  const { setAbierto: setFiltrosAbierto, hay: hayFiltros } = filtros;
  // Dónde estás (noche del 12/12): la sección de la pantalla o, en una carga,
  // la última sección por la que se pasó (desde donde se entró).
  const [ultima, setUltima] = useState(leerUltima);
  const enCarga = esCarga(location.pathname);
  // La sección de esta pantalla (null en una carga): se anota al llegar y
  // también cuando llega el usuario (al abrir la app, la barra está vacía).
  const seccionAca = enCarga ? null : seccionDe(location.pathname, menu.abajo);
  useEffect(() => {
    if (!seccionAca) return;
    setUltima(seccionAca);
    try {
      sessionStorage.setItem(ULTIMA_SECCION, seccionAca);
    } catch {
      /* sin sessionStorage: se marca Inicio */
    }
  }, [seccionAca]);
  const activa = seccionActiva(location.pathname, menu.abajo, ultima);
  // Se fue de una carga tocando otra sección: el cartel del borrador dice que
  // quedó guardada (noche del 12/12).
  const [dejada, setDejada] = useState(false);
  const irASeccion = () => {
    if (enCarga && borradorAbierto() && leerBorrador(user?.id)) setDejada(true);
  };
  // El asistente consulta Pecuaria: lo ve quien puede ver Pecuaria.
  const conAsistente = conMenu && puede(user, 'pecuaria:VER');
  const conMas = menu.registrar.length > 0;
  // El filtro de raza, también solo para quien ve Pecuaria.
  const conPecuaria = conAsistente;
  // Avisos al superadmin (11/12): cuántas anulaciones o reversiones no vio.
  // Se pide al cambiar de pantalla y cuando marca uno como visto.
  const esSuper = conMenu && Boolean(user?.esSuperadmin);
  const [avisosNuevos, setAvisosNuevos] = useState(0);
  useEffect(() => {
    if (!esSuper) return undefined;
    let vigente = true;
    const pedir = () =>
      getCuantosAvisos()
        .then(({ data }) => vigente && setAvisosNuevos(data?.nuevos ?? 0))
        .catch(() => {});
    pedir();
    window.addEventListener(EVENTO_AVISOS, pedir);
    return () => {
      vigente = false;
      window.removeEventListener(EVENTO_AVISOS, pedir);
    };
  }, [esSuper, location.pathname]);

  async function salir() {
    setMenuAbierto(false);
    await logout();
    navigate('/login');
  }

  // Al cambiar de pantalla se cierran el menú, los filtros y la hoja del "+",
  // y lo de la pantalla nueva arranca desde arriba.
  useEffect(() => {
    if (enCarga) setDejada(false);
  }, [enCarga]);
  useEffect(() => {
    contenido.current?.scrollTo?.(0, 0);
    setMenuAbierto(false);
    setFiltrosAbierto(false);
    setRegistrarAbierto(false);
    setBarras(false);
  }, [location.pathname, setFiltrosAbierto]);

  // Deslizar desde el borde izquierdo abre los filtros (celular).
  useEffect(() => {
    if (!conMenu || !hayFiltros) return undefined;
    let inicio = null;
    const empieza = (e) => {
      const t = e.touches[0];
      inicio = t.clientX < 24 ? { x: t.clientX, y: t.clientY } : null;
    };
    const termina = (e) => {
      if (!inicio) return;
      const t = e.changedTouches[0];
      if (t.clientX - inicio.x > 60 && Math.abs(t.clientY - inicio.y) < 50) setFiltrosAbierto(true);
      inicio = null;
    };
    document.addEventListener('touchstart', empieza, { passive: true });
    document.addEventListener('touchend', termina, { passive: true });
    return () => {
      document.removeEventListener('touchstart', empieza);
      document.removeEventListener('touchend', termina);
    };
  }, [conMenu, hayFiltros, setFiltrosAbierto]);

  // Deslizar desde el borde derecho hacia la izquierda abre el asistente (30/11,
  // como los filtros desde el izquierdo).
  useEffect(() => {
    if (!conAsistente) return undefined;
    let inicio = null;
    const empieza = (e) => {
      const t = e.touches[0];
      inicio = t && t.clientX > window.innerWidth - 24 ? { x: t.clientX, y: t.clientY } : null;
    };
    const termina = (e) => {
      if (!inicio) return;
      const t = e.changedTouches[0];
      if (inicio.x - t.clientX > 60 && Math.abs(t.clientY - inicio.y) < 50) setAsistenteAbierto(true);
      inicio = null;
    };
    document.addEventListener('touchstart', empieza, { passive: true });
    document.addEventListener('touchend', termina, { passive: true });
    return () => {
      document.removeEventListener('touchstart', empieza);
      document.removeEventListener('touchend', termina);
    };
  }, [conAsistente]);

  // Escape cierra lo que esté abierto.
  useEffect(() => {
    if (!menuAbierto && !filtros.abierto && !asistenteAbierto) return undefined;
    const tecla = (e) => {
      if (e.key !== 'Escape') return;
      setMenuAbierto(false);
      setFiltrosAbierto(false);
      setAsistenteAbierto(false);
    };
    document.addEventListener('keydown', tecla);
    return () => document.removeEventListener('keydown', tecla);
  }, [menuAbierto, filtros.abierto, asistenteAbierto, setFiltrosAbierto]);

  if (!conMenu) {
    return (
      <>
        <BarraSimple onSalir={user ? salir : null} />
        <Outlet />
      </>
    );
  }

  const linkArriba = ({ isActive }) =>
    `rounded-md px-3 py-1.5 text-sm font-medium ${isActive ? 'bg-white/20 text-white' : 'text-white/80 hover:bg-white/10 hover:text-white'}`;
  const linkAbajo = ({ isActive }) =>
    `flex min-w-0 flex-1 flex-col items-center gap-0.5 py-2.5 text-[13px] leading-tight ${isActive ? 'font-semibold text-campo-600' : 'text-suelo-500'}`;

  return (
    // La app ocupa justo la pantalla: arriba la barra, abajo (celular) la barra
    // de abajo, y en el medio lo que scrollea. Así Potreros y Movimientos
    // (PantallaTabla) dejan fijos el título y el paginador y solo scrollea la tabla.
    // Fijo a la pantalla (fixed inset-0): arrastrar de más no corre la barra de
    // abajo (pedido de Diego, 19/11).
    // Con el teclado abierto, el marco ocupa lo que se ve arriba de él (sigue-teclado).
    <div className="sigue-teclado fixed inset-0 flex flex-col">
      {/* En el celular entran logo, estancia, tema, iniciales y ☰ a 360 px: logo
          un poco más bajo y menos espacio entre cosas (24/11). */}
      <header className={`relative z-30 flex shrink-0 items-center gap-1.5 bg-barra px-3 py-2.5 text-white lg:gap-3 lg:px-4 ${barras ? '' : 'acostado:hidden'}`}>
        <Link to="/" className="flex min-h-11 min-w-11 shrink-0 items-center" aria-label="SAPSA, ir al inicio">
          <Marca />
        </Link>
        <SelectorEstancia />
        {/* En la compu, el filtro de raza va al lado de las estancias, con la palabra. */}
        {conPecuaria && <BotonRaza compu className="hidden lg:block" />}
        <nav aria-label="Principal" className="ml-3 hidden items-center gap-1 lg:flex">
          {menu.principal.map((item) => (
            <NavLink key={item.clave} to={item.ruta} className={linkArriba}>
              {item.texto}
            </NavLink>
          ))}
        </nav>
        <span className="flex-1" />
        {menu.registrar.length > 0 && (
          <button
            type="button"
            onClick={() => setRegistrarAbierto(true)}
            className="hidden items-center gap-1 rounded-md bg-trigo-500 px-3 py-1.5 text-sm font-semibold text-trigo-900 hover:bg-trigo-400 lg:flex"
          >
            <Icono nombre="mas" className="h-4 w-4" /> Registrar
          </button>
        )}
        {/* En el celular, el filtro de raza (T / G / R) va donde estaba el botón
            claro / oscuro (04/12; el tema quedó en el menú ☰). Después, las
            iniciales (compu) y, último, el ☰. El asistente se abre con el
            botón redondo de abajo a la derecha (05/12). */}
        {conPecuaria && <BotonRaza className="lg:hidden" />}
        <AvatarUsuario user={user} />
        <button
          type="button"
          onClick={() => setMenuAbierto((a) => !a)}
          aria-label="Menú"
          aria-expanded={menuAbierto}
          className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-md hover:bg-white/15"
        >
          <Icono nombre={menuAbierto ? 'cerrar' : 'menu'} className="h-6 w-6" />
          {avisosNuevos > 0 && !menuAbierto && (
            <span
              className="absolute -right-1 -top-1 min-w-[1.15rem] rounded-full bg-red-600 px-1 text-center text-[11px] font-bold leading-[1.15rem] text-white"
              data-testid="avisos-nuevos"
              title={`${avisosNuevos} ${avisosNuevos === 1 ? 'aviso nuevo' : 'avisos nuevos'}`}
            >
              {avisosNuevos > 99 ? '99+' : avisosNuevos}
            </span>
          )}
        </button>
      </header>

      {conAsistente && <PanelAsistente abierto={asistenteAbierto} onCerrar={() => setAsistenteAbierto(false)} />}

      {/* El menú: se despliega desde el botón ☰ de arriba (o "Menú" abajo). */}
      {menuAbierto && (
        <div className="fixed inset-0 z-40">
          <button type="button" aria-label="Cerrar el menú" onClick={() => setMenuAbierto(false)} className="absolute inset-0 bg-black/30" />
          <div
            role="dialog"
            aria-label="Menú"
            className="absolute right-2 top-[56px] flex max-h-[calc(100vh-72px)] w-[min(20rem,calc(100vw-1rem))] flex-col rounded-xl border border-suelo-200 bg-superficie p-3 shadow-xl"
          >
            <ContenidoPanel menu={menu} cuentas={{ avisos: avisosNuevos }} onCerrar={() => setMenuAbierto(false)} onSalir={salir} />
          </div>
        </div>
      )}

      <div className="relative flex min-h-0 flex-1">
        <RuedaActualizar {...tirar} />
        {/* Panel de filtros: cajón en el celular; en la compu, al costado y
            empujando la tabla. En los dos arranca cerrado y se abre con la
            flechita del borde o el botón Filtros (pedido de Diego, 02/12).
            En el celular sale de la derecha, con su flechita en el borde
            derecho (06/12, pedido de Diego); en la compu sigue a la izquierda. */}
        {hayFiltros && filtros.abierto && (
          <button type="button" aria-label="Cerrar los filtros" onClick={() => setFiltrosAbierto(false)} className="fixed inset-0 z-40 bg-black/40 lg:hidden" />
        )}
        <aside
          aria-label="Filtros"
          className={`${hayFiltros ? '' : 'hidden'} fixed inset-y-0 right-0 z-40 w-[85%] max-w-xs overflow-y-auto bg-superficie p-4 pt-[max(1rem,env(safe-area-inset-top))] shadow-xl transition-transform ${
            filtros.abierto ? 'translate-x-0' : 'translate-x-full lg:hidden'
          } lg:static lg:z-0 lg:w-72 lg:max-w-none lg:shrink-0 lg:translate-x-0 lg:border-r lg:border-suelo-200 lg:shadow-none`}
        >
          <div className="mb-3 flex items-center justify-between">
            <p className="font-semibold">Filtros</p>
            <button type="button" onClick={() => setFiltrosAbierto(false)} aria-label="Cerrar" className="flex h-11 w-11 items-center justify-center rounded-md text-suelo-600 hover:bg-suelo-200/70">
              <Icono nombre="cerrar" className="h-6 w-6" />
            </button>
          </div>
          <DestinoFiltros />
        </aside>
        {/* Al final, lugar para que el "+" y el asistente (flotan abajo a la
            derecha) no tapen lo último. Las tablas dejan ese lugar en su barra
            y las cargas no los tienen. */}
        <div
          ref={refContenido}
          onPointerDown={() => barras && setBarras(false)}
          className={`min-w-0 flex-1 overflow-y-auto ${enCarga || esLista(location.pathname) ? 'pb-5' : 'pb-32'} lg:pb-0 acostado:pb-1 teclado:pb-1`}
          // Mientras se tira, el contenido baja con el dedo (en reposo, sin
          // transform: si no, las ventanas fijas de adentro se correrían).
          style={tirar.distancia && !tirar.actualizando ? { transform: `translateY(${tirar.distancia}px)` } : undefined}
          data-testid="contenido"
        >
          <Outlet key={vuelta} />
        </div>
      </div>

      {/* La flechita del borde (solo si la pantalla tiene filtros): abre los
          filtros. En el celular, en el borde derecho (06/12); en la compu, en el
          izquierdo y, con el panel abierto, pegada a él para cerrarlo. */}
      {hayFiltros && (
        <button
          type="button"
          onClick={() => setFiltrosAbierto(!filtros.abierto)}
          aria-label={filtros.abierto ? 'Cerrar los filtros' : 'Abrir los filtros'}
          aria-expanded={filtros.abierto}
          className={`fixed top-1/2 z-20 h-12 w-5 -translate-y-1/2 items-center justify-center rounded-l-lg bg-boton/90 text-white hover:bg-boton lg:rounded-l-none lg:rounded-r-lg teclado:hidden ${
            filtros.abierto ? 'hidden lg:left-72 lg:flex' : 'right-0 flex lg:left-0 lg:right-auto'
          }`}
          data-testid="flechita-filtros"
        >
          {/* Cerrada, el embudo de filtros en trazo fino (06/12, pedido de
              Diego); abierta (solo en la compu), la flecha para cerrar. */}
          {filtros.abierto ? <Icono nombre="izquierda" className="h-4 w-4" /> : <Icono nombre="filtro" className="h-4 w-4" grosor={1.3} />}
        </button>
      )}

      {/* Los botones que flotan abajo a la derecha (noche del 12/12): el "+"
          (verde, un poco transparente, con el símbolo blanco) y, arriba, el
          asistente (blanco con borde; en oscuro, gris con borde: que no se
          confunda con los botones verdes). En la compu el "+" está arriba
          ("Registrar") y el asistente va en la esquina. No flotan en las
          cargas (tapaban Guardar, Seguir, Confirmar), con el teclado ni con
          las barras escondidas. Deslizar desde el borde derecho sigue abriendo
          el asistente. */}
      {!enCarga && conMas && (
        <button
          type="button"
          onClick={() => setRegistrarAbierto(true)}
          aria-label="Registrar"
          data-testid="boton-mas"
          className={`fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] right-3 z-20 flex h-16 w-16 items-center justify-center rounded-2xl bg-boton/90 text-white shadow-[0_6px_16px_rgba(0,0,0,0.22)] backdrop-blur-[1px] active:bg-boton lg:hidden teclado:hidden ${barras ? '' : 'acostado:hidden'}`}
        >
          <Icono nombre="mas" className="h-9 w-9" grosor={2.6} />
        </button>
      )}
      {!enCarga && conAsistente && !asistenteAbierto && (
        <button
          type="button"
          onClick={() => setAsistenteAbierto(true)}
          aria-label="Abrir el asistente"
          title="Asistente"
          className={`fixed z-20 flex h-11 w-11 items-center justify-center rounded-full border border-suelo-300 bg-superficie text-campo-700 shadow-md hover:bg-suelo-50 oscuro:border-suelo-400 oscuro:bg-suelo-200 lg:bottom-6 lg:right-6 lg:h-12 lg:w-12 teclado:hidden ${
            !conMas
              ? 'bottom-[calc(5.125rem+env(safe-area-inset-bottom))] right-3.5'
              : esLista(location.pathname)
                ? 'bottom-[calc(5.125rem+env(safe-area-inset-bottom))] right-[5.25rem]'
                : 'bottom-[calc(9.125rem+env(safe-area-inset-bottom))] right-[1.375rem]'
          } ${barras ? '' : 'acostado:hidden'}`}
          data-testid="boton-asistente"
        >
          <Icono nombre="asistente" className="h-5 w-5" />
        </button>
      )}

      {/* Celular acostado: el botón que trae las barras (solo con las barras escondidas). */}
      {!barras && (
        <button
          type="button"
          onClick={() => setBarras(true)}
          aria-label="Mostrar el menú"
          className="fixed right-2 top-2 z-40 hidden h-9 w-9 items-center justify-center rounded-full bg-barra text-white shadow-md acostado:flex"
          data-testid="mostrar-barras"
        >
          <Icono nombre="menu" className="h-5 w-5" />
        </button>
      )}

      <nav
        aria-label="Barra de abajo"
        className={`relative z-30 flex shrink-0 items-end border-t border-suelo-200 bg-superficie pb-[env(safe-area-inset-bottom)] lg:hidden teclado:hidden ${barras ? '' : 'acostado:hidden'}`}
        data-testid="barra-abajo"
      >
        {/* Las secciones a lo ancho (el "+" flota aparte, noche del 12/12). La
            marcada: la de la pantalla o, en una carga, la de donde se entró. */}
        {menu.abajo.map((item) => (
          <Link
            key={item.clave}
            to={item.ruta}
            onClick={irASeccion}
            aria-current={activa === item.clave ? 'page' : undefined}
            className={linkAbajo({ isActive: activa === item.clave })}
          >
            <Icono nombre={item.icono} className="h-7 w-7" />
            <span className="max-w-full truncate px-0.5">{item.texto}</span>
          </Link>
        ))}
        {menu.registrar.length === 0 && (
          <button type="button" onClick={() => setMenuAbierto(true)} className={linkAbajo({ isActive: false })}>
            <Icono nombre="menu" className="h-7 w-7" />
            Menú
          </button>
        )}
      </nav>

      {/* Una carga sin terminar (11/12): "¿seguís?". Seguir vuelve a armar la
          pantalla (aunque sea la misma) para que tome lo guardado. */}
      <BorradorPendiente
        usuarioId={user.id}
        dejada={dejada}
        onSeguir={(ruta) => {
          navigate(ruta, { state: { borrador: true } });
          setVuelta((v) => v + 1);
        }}
      />

      {registrarAbierto && (
        <HojaRegistrar
          acciones={menu.registrar}
          eventos={Boolean(menu.eventos)}
          contexto={contextoDe(location.pathname)}
          inicial={vistaInicial(location)}
          onCerrar={() => setRegistrarAbierto(false)}
        />
      )}
    </div>
  );
}
