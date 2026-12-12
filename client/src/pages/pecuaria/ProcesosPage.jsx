import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { useEstancia } from '../../context/EstanciaContext';
import { Notice } from '../../components/ui';
import ProcesosLista from '../../components/ProcesosLista';
import TableroProcesos, { useTablero } from '../../components/TableroProcesos';
import { BarraAbajo, PantallaTabla, SinEstancia } from './comun';
import { DestinoBotonFiltros } from '../../components/PanelFiltros';
import usePuede from '../../hooks/usePuede';

// Procesos (24/11, dibujo de Diego): el tablero con las 5 secciones del ciclo (desde el 27/11, con Embriones aparte y sin números)
// de la vaca una debajo de la otra, como un acordeón (Inseminación, Entore,
// Preñadas, Con cría al pie), y aparte "Todos" (la lista de siempre, con
// cerrados y anulados). Lo que se ve va en la URL (?ver=todos). Abajo, a lo
// ancho: Tablero / Todos y los filtros (en Todos).
// Operaciones (fase 4): es la pestaña Procesos de la página Operaciones
// (`pie`: las pestañas Operaciones / Procesos, debajo de todo). "+ Nuevo" se
// fue: los procesos se empiezan desde el "+" → Procesos.
// Fase 5 del diseño (02/12, Trello #55): sin el selector Tablero / Todos; se
// ve el tablero. ?ver=todos (un enlace viejo) todavía muestra la lista.
// Desde el 11/12 (cambios del sábado §3 y §4) vuelve a ser su propia página
// (/pecuaria/procesos, en la barra de abajo de quien tiene pecuaria-procesos:VER)
// y los procesos se empiezan acá, con "+ Nuevo proceso" (pecuaria-procesos:CREAR):
// el "+" ya no tiene la pestaña Procesos.
export default function ProcesosPage() {
  const location = useLocation();
  const [params] = useSearchParams();
  const puedo = usePuede();
  const puedeEmpezar = puedo('pecuaria-procesos:CREAR');
  const { campoId, todas, grupo } = useEstancia();
  const hayEstancia = Boolean(campoId || todas);
  // ?seccion=todos es de la primera versión (con pestañas).
  const verTodos = params.get('ver') === 'todos' || params.get('seccion') === 'todos';
  const { tablero, errors } = useTablero({ campoId: hayEstancia ? campoId : null, todas, grupo });


  return (
    <PantallaTabla>
      {/* Sin título ni estancia arriba (24/11): la estancia ya está en la barra
          de arriba. Las opciones van abajo, cerca del pulgar. */}
      <h1 className="sr-only">Procesos</h1>
      <Notice tone="ok">{location.state?.aviso}</Notice>
      {!hayEstancia && <SinEstancia />}
      {hayEstancia &&
        (verTodos ? (
          <ProcesosLista campoId={campoId} todas={todas} grupo={grupo} conNuevo={false} />
        ) : (
          <TableroProcesos tablero={tablero} errors={errors} todas={todas} />
        ))}
      {/* Abajo, cerca del pulgar: "+ Nuevo proceso" y, en la lista (enlace viejo), los filtros. */}
      {hayEstancia && (verTodos || puedeEmpezar) && (
        <BarraAbajo data-testid="barra-procesos">
          {puedeEmpezar && (
            <Link to="/pecuaria/procesos/nuevo" className="inline-flex min-h-11 flex-1 items-center justify-center rounded-lg bg-boton px-3 text-center text-sm font-semibold text-white shadow-sm hover:bg-boton-hover">
              + Nuevo proceso
            </Link>
          )}
          {verTodos && <DestinoBotonFiltros />}
        </BarraAbajo>
      )}
    </PantallaTabla>
  );
}
