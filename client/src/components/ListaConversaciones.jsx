// Las conversaciones del asistente (30/11, como Claude): cada persona ve las
// suyas, la más nueva primero, agrupadas por día. Se elige una, se empieza otra,
// se renombra ahí mismo y se borra con un "¿Borrarla?" en la misma fila.
import { useState } from 'react';
import Icono from './Icono';
import { EsqueletoLista } from './Esqueleto';

const diaIso = (fecha) => new Date(fecha).toLocaleDateString('sv-SE', { timeZone: 'America/Montevideo' });

// "Hoy", "Ayer" o la fecha (hora de Uruguay).
export function etiquetaDia(fecha, ahora = new Date()) {
  const dia = diaIso(fecha);
  const hoy = diaIso(ahora);
  const ayer = diaIso(new Date(ahora.getTime() - 24 * 60 * 60 * 1000));
  if (dia === hoy) return 'Hoy';
  if (dia === ayer) return 'Ayer';
  return dia.split('-').reverse().join('/');
}

// [{ dia, items }], en el orden en que vienen (la más nueva primero).
export function agruparPorDia(conversaciones, ahora = new Date()) {
  const grupos = [];
  for (const c of conversaciones) {
    const dia = etiquetaDia(c.actualizadaEn, ahora);
    if (grupos.at(-1)?.dia === dia) grupos.at(-1).items.push(c);
    else grupos.push({ dia, items: [c] });
  }
  return grupos;
}

const BOTON_ICONO = 'shrink-0 rounded-md p-1.5 text-suelo-500 hover:bg-suelo-200/70 hover:text-suelo-800';

function Fila({ conversacion: c, actual, onElegir, onRenombrar, onBorrar }) {
  const [editando, setEditando] = useState(false);
  const [titulo, setTitulo] = useState(c.titulo);
  const [borrando, setBorrando] = useState(false);
  const [ocupado, setOcupado] = useState(false);

  async function guardar() {
    const limpio = titulo.trim();
    if (!limpio || limpio === c.titulo) return setEditando(false);
    setOcupado(true);
    try {
      await onRenombrar(c.id, limpio);
      setEditando(false);
    } catch {
      // Queda abierto para probar de nuevo.
    } finally {
      setOcupado(false);
    }
  }

  async function borrar() {
    setOcupado(true);
    try {
      await onBorrar(c.id);
    } catch {
      setOcupado(false);
      setBorrando(false);
    }
  }

  return (
    <li
      data-testid={`conversacion-${c.id}`}
      aria-current={actual ? 'true' : undefined}
      className={`flex min-h-12 items-center gap-1 rounded-lg px-1 ${actual ? 'bg-campo-100/70' : 'hover:bg-suelo-100'}`}
    >
      {editando ? (
        <>
          <input
            autoFocus
            aria-label="Nombre de la conversación"
            value={titulo}
            maxLength={80}
            disabled={ocupado}
            onChange={(e) => setTitulo(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                guardar();
              } else if (e.key === 'Escape') {
                e.stopPropagation();
                setTitulo(c.titulo);
                setEditando(false);
              }
            }}
            enterKeyHint="done"
            className="min-w-0 flex-1 rounded-md border border-suelo-300 bg-superficie px-2 py-1.5 text-sm text-suelo-900 outline-none focus:ring-2 focus:ring-campo-500"
          />
          <button type="button" aria-label="Guardar el nombre" onClick={guardar} disabled={ocupado} className={BOTON_ICONO}>
            <Icono nombre="check" className="h-4 w-4" />
          </button>
        </>
      ) : borrando ? (
        <div className="flex min-w-0 flex-1 items-center gap-2 px-2 text-sm">
          <span className="min-w-0 flex-1 truncate text-suelo-800">¿Borrarla?</span>
          <button type="button" onClick={borrar} disabled={ocupado} className="rounded-md bg-red-700 px-3 py-1 font-medium text-white disabled:opacity-50">
            Sí
          </button>
          <button type="button" onClick={() => setBorrando(false)} disabled={ocupado} className="rounded-md px-3 py-1 text-suelo-700 hover:bg-suelo-200/70">
            No
          </button>
        </div>
      ) : (
        <>
          <button type="button" onClick={() => onElegir(c.id)} className="min-w-0 flex-1 px-2 py-2 text-left" title={c.titulo}>
            <span className={`block truncate text-sm ${actual ? 'font-semibold text-suelo-900' : 'text-suelo-800'}`}>{c.titulo}</span>
          </button>
          <button type="button" aria-label="Renombrar" title="Renombrar" onClick={() => setEditando(true)} className={BOTON_ICONO}>
            <Icono nombre="correccion" className="h-4 w-4" />
          </button>
          <button type="button" aria-label="Borrar" title="Borrar" onClick={() => setBorrando(true)} className={BOTON_ICONO}>
            <Icono nombre="papelera" className="h-4 w-4" />
          </button>
        </>
      )}
    </li>
  );
}

export default function ListaConversaciones({ conversaciones, actualId, onElegir, onNueva, onRenombrar, onBorrar }) {
  return (
    <div className="space-y-3" data-testid="lista-conversaciones">
      <button
        type="button"
        onClick={onNueva}
        className="flex w-full items-center gap-2 rounded-lg border border-suelo-300 bg-superficie px-3 py-2.5 text-sm font-medium text-suelo-900 hover:border-campo-500"
      >
        <Icono nombre="mas" className="h-4 w-4 text-campo-600" />
        Nueva conversación
      </button>
      {conversaciones === null ? (
        <EsqueletoLista filas={5} testId="esqueleto-conversaciones" />
      ) : conversaciones.length === 0 ? (
        <p className="pt-2 text-center text-sm text-suelo-500">Todavía no tenés conversaciones.</p>
      ) : (
        agruparPorDia(conversaciones).map((g) => (
          <section key={g.dia}>
            <h3 className="px-3 pb-1 text-xs font-medium text-suelo-500">{g.dia}</h3>
            <ul className="space-y-0.5">
              {g.items.map((c) => (
                <Fila key={`${c.id}:${c.titulo}`} conversacion={c} actual={c.id === actualId} onElegir={onElegir} onRenombrar={onRenombrar} onBorrar={onBorrar} />
              ))}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}
