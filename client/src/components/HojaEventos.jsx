import { agruparEventos, iconoEvento, nombreCorto } from '../navegacion/eventos';
import Icono from './Icono';

// Un botón de la lista: todos iguales (fase 5 del diseño, 02/12/2026), el
// ícono arriba y el nombre abajo. 3 por renglón en el celular, 4 desde la tablet.
function BotonEvento({ icono, texto, onClick, clave, marcado = false }) {
  return (
    <button
      type="button"
      onClick={onClick}
      data-testid="boton-evento"
      data-clave={clave}
      aria-pressed={marcado || undefined}
      className={`flex min-h-[5.25rem] min-w-0 flex-col items-center justify-center gap-1.5 rounded-xl border px-1.5 py-2 text-center text-sm font-medium leading-tight text-suelo-800 hover:border-campo-500 hover:bg-campo-50 ${
        marcado ? 'border-campo-600 bg-campo-50 ring-2 ring-campo-600' : 'border-suelo-300 bg-superficie'
      }`}
    >
      <span className="text-campo-600">
        <Icono nombre={icono} className="h-7 w-7" />
      </span>
      <span className="break-words">{texto}</span>
    </button>
  );
}

const grilla = 'grid grid-cols-3 gap-2 md:grid-cols-4';

function Bloque({ titulo, children, testId }) {
  return (
    <section className="mt-4 first:mt-0" data-testid={testId}>
      <h3 className="px-1 text-xs font-bold uppercase tracking-wide text-suelo-600">{titulo}</h3>
      <div className="mt-1.5">{children}</div>
    </section>
  );
}

// La lista de eventos: qué les hiciste (sin moverlos). Los tipos salen del
// catálogo (efecto REGISTRO y activos), por grupos: Control (pesada y
// recuento), Sanidad, Reproducción, Manejo y Otros. Al elegir uno va al
// camino de 4 pasos (EventoPage). La usan la pestaña Eventos del "+"
// (HojaRegistrar, 24/11) y EventoPage.
//   delPotrero: [{ clave, texto, icono, onElegir }] (pasto y lluvia): van
//   arriba, en "Del potrero", y los tipos debajo, en "De los animales".
//   marcado: el id del tipo ya elegido (al volver al paso 1 de EventoPage).
export function ListaEventos({ tipos, onElegir, delPotrero = null, marcado = null }) {
  const grupos = agruparEventos(tipos);
  const animales =
    grupos.length === 0 ? (
      <p className="py-4 text-sm text-suelo-600">No hay eventos activos (Configuración → Tipos de movimiento).</p>
    ) : (
      grupos.map((g) => (
        <div key={g.grupo} className="mt-3 first:mt-0" data-testid="grupo-eventos">
          <p className="px-1 text-xs font-semibold text-suelo-500">{g.titulo}</p>
          <div className={`mt-1 ${grilla}`}>
            {g.tipos.map((t) => (
              <BotonEvento key={t.id} clave={t.clave} icono={iconoEvento(t.clave)} texto={nombreCorto(t)} marcado={t.id === marcado} onClick={() => onElegir(t)} />
            ))}
          </div>
        </div>
      ))
    );
  return (
    <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1 pb-2">
      {delPotrero?.length ? (
        <>
          <Bloque titulo="Del potrero" testId="del-potrero">
            <div className={grilla}>
              {delPotrero.map((x) => (
                <BotonEvento key={x.clave} clave={x.clave} icono={x.icono} texto={x.texto} onClick={x.onElegir} />
              ))}
            </div>
          </Bloque>
          <Bloque titulo="De los animales" testId="de-los-animales">
            {animales}
          </Bloque>
        </>
      ) : (
        animales
      )}
    </div>
  );
}
