import { Link, Navigate, useLocation, useSearchParams } from 'react-router-dom';
import { useEstancia } from '../../context/EstanciaContext';
import { ErrorList } from '../../components/ui';
import { DestinoBotonFiltros } from '../../components/PanelFiltros';
import { nombreGrupo } from '../../navegacion/grupos';
import { EsqueletoLista } from '../../components/Esqueleto';
import { RESERVA_FLOTANTES } from '../../components/flotantes';

// Encabezado de Resumen, Potreros y Movimientos, en un solo renglón (pedido de
// Diego, 19/11): el título, la estancia chica al lado y, en el celular, el
// botón "Filtros" de la pantalla (si tiene).
export function Encabezado({ titulo, children }) {
  const { campo, todas, grupo } = useEstancia();
  return (
    <div className="mb-2 flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1">
      <h1 className="text-xl font-bold leading-tight sm:text-2xl">
        {titulo}
        {(campo || todas) && <span className="ml-2 text-sm font-normal text-suelo-600">{todas ? nombreGrupo(grupo) : campo.nombre}</span>}
      </h1>
      <DestinoBotonFiltros />
      {children && <div className="ml-auto">{children}</div>}
    </div>
  );
}

// Pantalla de una tabla (Potreros, Movimientos): ocupa justo el alto que deja
// el Marco; el título y el paginador quedan fijos y solo scrollea la tabla
// (pedido de Diego, 19/11). La lista adentro usa flex-1 + min-h-0.
export function PantallaTabla({ children }) {
  // Acostado (celular horizontal): casi sin margen arriba y lugar a la
  // derecha para el botón flotante que trae las barras.
  // A la derecha, en el celular, lugar para la flechita de los filtros (12/12: tapaba cab/ha).
  return <main className="flex h-full w-full flex-col pl-4 pr-6 lg:px-6 pt-3 sm:pt-5 lg:pb-4 acostado:pr-14 acostado:pt-2">{children}</main>;
}

// La barra de las opciones de una pantalla, abajo de todo y a lo ancho, cerca
// del pulgar (pedido de Diego, 24/11; como el buscador de Potreros). Va
// después del contenido; con poco contenido queda igual abajo (mt-auto).
// acostado: se esconde con el celular horizontal (las tablas primero).
// En el celular deja a la derecha el hueco de los botones que flotan
// (RESERVA_FLOTANTES, noche del 12/12).
export function BarraAbajo({ children, acostado = false, ...resto }) {
  return (
    <div className={`mt-auto flex shrink-0 items-center gap-2 pt-2 ${RESERVA_FLOTANTES} ${acostado ? 'acostado:hidden' : ''}`} {...resto}>
      {children}
    </div>
  );
}

// Mientras no haya estancia elegida: cargando, error o "importá la planilla".
export function SinEstancia() {
  const { campos, errors } = useEstancia();
  if (errors.length) return <ErrorList errors={errors} />;
  if (!campos) return <EsqueletoLista filas={4} testId="esqueleto-estancias" />;
  return (
    <div className="rounded-lg border border-dashed border-suelo-300 bg-superficie p-8 text-center text-suelo-600">
      Todavía no hay datos.{' '}
      <Link to="/pecuaria/importar" className="text-campo-600 hover:underline">
        Empezá importando la planilla de cargas
      </Link>
      .
    </div>
  );
}

// Con "Todas las estancias" (o "Todos los feedlots") elegido, las pantallas
// que necesitan un solo campo (Movimiento múltiple) piden cuál, del grupo.
export function ElegirEstancia({ texto }) {
  const { campos, camposDelGrupo, esFeedlot, setCampoId } = useEstancia();
  const lista = camposDelGrupo ?? campos;
  return (
    <div className="rounded-lg border border-suelo-200 bg-superficie p-4">
      <p className="mb-3 text-suelo-700">{texto ?? (esFeedlot ? '¿De qué feedlot?' : '¿De qué estancia?')}</p>
      <div className="grid gap-2 sm:grid-cols-2">
        {lista.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => setCampoId(c.id)}
            className="rounded-md border border-suelo-300 px-4 py-3 text-left font-medium hover:border-campo-500 hover:bg-campo-50"
          >
            {c.nombre}
          </button>
        ))}
      </div>
    </div>
  );
}

// Las direcciones viejas (/pecuaria?vista=potreros&q=...) siguen andando.
export function RedirigirPecuaria() {
  const [params] = useSearchParams();
  const vista = { potreros: 'potreros', movimientos: 'registro' }[params.get('vista')] ?? 'inicio';
  params.delete('vista');
  const resto = params.toString();
  return <Navigate to={`/pecuaria/${vista}${resto ? `?${resto}` : ''}`} replace />;
}

// Una dirección que cambió de nombre: lleva a la nueva con los mismos filtros.
// agregar: parámetros que se suman (Resumen → Inicio ?ver=resumen).
// Lleva también el `state` (el aviso de "planilla importada", por ejemplo).
export function RedirigirA({ ruta, agregar = {} }) {
  const [params] = useSearchParams();
  const { state } = useLocation();
  const todos = new URLSearchParams(params);
  for (const [k, v] of Object.entries(agregar)) todos.set(k, v);
  const resto = todos.toString();
  return <Navigate to={`${ruta}${resto ? `?${resto}` : ''}`} replace state={state} />;
}

// Pestañas que cambian la dirección (Inicio, Tareas): lista de
// { clave, texto, to }. Con una sola, nada.
export function PestanasLink({ items, actual, etiqueta, testId }) {
  if (items.length < 2) return null;
  return (
    <nav aria-label={etiqueta} className="mb-3 flex gap-1 rounded-lg bg-suelo-100 p-1 sm:max-w-sm" data-testid={testId}>
      {items.map((p) => (
        <Link
          key={p.clave}
          to={p.to}
          replace
          aria-current={actual === p.clave ? 'page' : undefined}
          className={`flex min-h-11 flex-1 items-center justify-center rounded-md px-3 text-center text-sm font-medium ${
            actual === p.clave ? 'bg-superficie text-suelo-900 shadow-sm' : 'text-suelo-700 hover:text-suelo-900'
          }`}
        >
          {p.texto}
        </Link>
      ))}
    </nav>
  );
}
