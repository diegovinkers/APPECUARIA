import { Link, Navigate, useLocation, useSearchParams } from 'react-router-dom';
import { useEstancia } from '../../context/EstanciaContext';
import usePotreros from '../../hooks/usePotreros';
import { ErrorList, Notice } from '../../components/ui';
import MovimientosLista, { EsqueletoHistorial } from '../../components/MovimientosLista';
import { DestinoBotonFiltros } from '../../components/PanelFiltros';
import { BarraAbajo, PantallaTabla, SinEstancia } from './comun';
import { ListaOperaciones } from './OperacionesPage';

// Las pestañas (pedido de Diego, 20/11). `?ver=eventos` abre Eventos; sin
// nada, Movimientos. Procesos era la tercera: desde el 23/11 es una página
// propia y `?ver=procesos` redirige a /pecuaria/procesos (con sus filtros).
// Operaciones (11/12, cambios del sábado §3): la lista de operaciones, que
// antes era su propia página en la barra de abajo.
export const PESTANIAS = [
  ['movimientos', 'Movimientos'],
  ['eventos', 'Eventos'],
  ['operaciones', 'Operac.', 'Operaciones'],
];
export const pestaniaDe = (params) => {
  const ver = params.get('ver');
  return ver === 'eventos' || ver === 'operaciones' ? ver : 'movimientos';
};

// Historial (antes "Registro"; nombre nuevo del 25/11): todo lo que pasó en
// la estancia, en dos pestañas.
// - Movimientos: lo que cambió las cabezas o el lugar (mover, entre campos,
//   múltiples, cambio de categoría, entradas, salidas, destete) y los eventos
//   que cambiaron las cabezas (un recuento con diferencia).
// - Eventos: todo lo que se anotó (pesada, vacuna, ecografía...).
// Con "Todas las estancias", lo de todas (cada potrero con su sigla). Todo se
// registra desde el "+" (24/11: Movimientos y Eventos; desde la pestaña Eventos
// abre en Eventos). La pantalla no scrollea: solo la tabla.
// "Lo mío" / "Todo" (11/12, cambios del sábado §6): arriba de la tabla, lo
// que cargó el usuario o lo de todos. Arranca en Todo; va en la URL (?mio=1)
// y se mantiene al cambiar de pestaña.
export function QuienCargo({ className = 'mb-2' }) {
  const [params, setParams] = useSearchParams();
  const mio = params.get('mio') === '1';
  const elegir = (valor) =>
    setParams(
      (actual) => {
        const nuevo = new URLSearchParams(actual);
        if (valor) nuevo.set('mio', '1');
        else nuevo.delete('mio');
        return nuevo;
      },
      { replace: true },
    );
  return (
    <div role="group" aria-label="De quién" className={`flex shrink-0 gap-1.5 ${className}`} data-testid="quien-cargo">
      {[
        [false, 'Todo'],
        [true, 'Lo mío'],
      ].map(([valor, texto]) => (
        <button
          key={texto}
          type="button"
          aria-pressed={mio === valor}
          onClick={() => elegir(valor)}
          className={`min-h-11 rounded-full px-3.5 text-sm ${mio === valor ? 'bg-boton text-white' : 'bg-suelo-200/70 text-suelo-800 hover:bg-suelo-300/60'}`}
        >
          {texto}
        </button>
      ))}
    </div>
  );
}

export default function RegistroPage() {
  const location = useLocation();
  const [params] = useSearchParams();
  const { campoId, todas, grupo } = useEstancia();
  const { potreros, errors } = usePotreros(campoId, todas, grupo);
  const ver = pestaniaDe(params);
  const aProcesos = params.get('ver') === 'procesos';

  // Cambiar de pestaña conserva el período, el potrero y la categoría; el tipo
  // no, porque cada pestaña tiene los suyos.
  const enlace = (valor) => {
    const nuevo = new URLSearchParams(params);
    nuevo.delete('mtipo');
    // Operaciones tiene su período y sus páginas: no pasan de ella a las otras ni al revés.
    if (ver === 'operaciones' || valor === 'operaciones') for (const clave of ['periodo', 'pagina']) nuevo.delete(clave);
    if (valor === 'movimientos') nuevo.delete('ver');
    else nuevo.set('ver', valor);
    const texto = nuevo.toString();
    return `${location.pathname}${texto ? `?${texto}` : ''}`;
  };

  if (aProcesos) {
    const resto = new URLSearchParams(params);
    resto.delete('ver');
    const texto = resto.toString();
    return <Navigate to={`/pecuaria/procesos${texto ? `?${texto}` : ''}`} replace />;
  }

  const conLista = Boolean(campoId || todas) && ver !== 'operaciones';
  return (
    <PantallaTabla>
      <h1 className="sr-only">Historial</h1>
      {/* Las pestañas, arriba de la lista (noche del 12/12: abajo quedaban
          pegadas al menú y parecían dos barras). Con el celular acostado se
          esconden (la tabla primero). */}
      <nav aria-label="Pestañas del historial" className="mb-2 flex shrink-0 rounded-lg bg-suelo-200/70 p-1 acostado:hidden">
        {PESTANIAS.map(([valor, texto, largo = texto]) => (
          <Link
            key={valor}
            to={enlace(valor)}
            replace
            aria-current={ver === valor ? 'page' : undefined}
            aria-label={largo !== texto ? largo : undefined}
            className={`flex min-h-11 min-w-0 flex-1 items-center justify-center truncate rounded-md px-1.5 text-center text-sm font-semibold sm:px-3 sm:text-base ${
              ver === valor ? 'bg-boton text-white shadow-sm' : 'text-suelo-800 hover:bg-suelo-300/60'
            }`}
          >
            {/* En el celular, el nombre corto (las tres entran en un renglón). */}
            {largo === texto ? (
              texto
            ) : (
              <>
                <span className="sm:hidden">{texto}</span>
                <span className="hidden sm:inline">{largo}</span>
              </>
            )}
          </Link>
        ))}
      </nav>
      <Notice tone="ok">{location.state?.aviso}</Notice>
      <ErrorList errors={errors} />
      {!campoId && !todas && <SinEstancia />}
      {/* Mientras llegan los potreros, la tabla vacía (la misma que muestra la lista mientras carga). */}
      {ver === 'operaciones' ? (
        (campoId || todas) && <ListaOperaciones />
      ) : (
        <>
          {(campoId || todas) && !potreros && !errors.length && <EsqueletoHistorial todas={todas} />}
          {potreros && <MovimientosLista key={ver} ver={ver} campoId={campoId} potreros={potreros} todas={todas} grupo={grupo} />}
        </>
      )}
      {/* Abajo, cerca del pulgar: de quién (Todo / Lo mío) y los filtros. A la
          derecha, el hueco del asistente y el "+". La lista de operaciones no
          usa el panel de filtros (tiene su período arriba). */}
      <BarraAbajo acostado data-testid="barra-registro">
        {conLista && <QuienCargo className="" />}
        <span className="flex-1" />
        {conLista && <DestinoBotonFiltros />}
      </BarraAbajo>
    </PantallaTabla>
  );
}
