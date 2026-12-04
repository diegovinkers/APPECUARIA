import { useLocation, useSearchParams } from 'react-router-dom';
import { useEstancia } from '../../context/EstanciaContext';
import { Notice } from '../../components/ui';
import ProcesosLista from '../../components/ProcesosLista';
import TableroProcesos, { useTablero } from '../../components/TableroProcesos';
import { BarraAbajo, PantallaTabla, SinEstancia } from './comun';
import { DestinoBotonFiltros } from '../../components/PanelFiltros';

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
export default function ProcesosPage({ pie = null }) {
  const location = useLocation();
  const [params] = useSearchParams();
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
      {/* En la lista (enlace viejo), el botón de los filtros (la lista los manda acá). */}
      {hayEstancia && verTodos && (
        <BarraAbajo data-testid="barra-procesos">
          <DestinoBotonFiltros />
        </BarraAbajo>
      )}
      {pie && <div className={`flex shrink-0 items-center gap-2 pt-2 ${hayEstancia ? '' : 'mt-auto'}`}>{pie}</div>}
    </PantallaTabla>
  );
}
