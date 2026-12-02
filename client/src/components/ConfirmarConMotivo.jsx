import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getErrorMessages } from '../api/axios';
import { formatFecha } from './pecuaria';
import { ErrorList } from './ui';

// Revertir, anular o corregir (fase 4 de las mejoras de diseño, 02/12/2026):
// una ventana de la app, no el cartel del navegador. Dice qué se va a hacer,
// pide el motivo (obligatorio: queda guardado con quién y cuándo) y, si no se
// puede porque después pasó otra cosa con esos animales, dice cuál va primero
// y lleva a ella.
//   titulo: "¿Revertir toda la operación?"
//   lineas: lo que se deshace, una por renglón ("Vuelven 120 Terneros de la Manga a P 9").
//   boton: "Revertir" · peligro: rojo (revertir, anular) o verde (corregir).
//   children: campos de más (el peso o el conteo nuevo), arriba del motivo.
//   listo: () => boolean, si esos campos están completos.
//   onConfirmar(motivo): la llamada a la API (si tira, se muestra el error).
export default function ConfirmarConMotivo({ titulo, lineas = [], aviso, boton, peligro = true, children, listo = () => true, onConfirmar, onCerrar }) {
  const [motivo, setMotivo] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [errors, setErrors] = useState([]);
  const [primero, setPrimero] = useState(null);

  useEffect(() => {
    const tecla = (e) => e.key === 'Escape' && !ocupado && onCerrar();
    document.addEventListener('keydown', tecla);
    return () => document.removeEventListener('keydown', tecla);
  }, [onCerrar, ocupado]);

  const valido = motivo.trim().length >= 3 && listo();

  async function confirmar(e) {
    e.preventDefault();
    if (!valido || ocupado) return;
    setOcupado(true);
    setErrors([]);
    setPrimero(null);
    try {
      await onConfirmar(motivo.trim());
    } catch (error) {
      setErrors(getErrorMessages(error, 'No se pudo hacer'));
      setPrimero(error?.response?.data?.primero ?? null);
      setOcupado(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center lg:items-center">
      <button type="button" aria-label="Cancelar" onClick={() => !ocupado && onCerrar()} className="absolute inset-0 bg-black/40" />
      <form
        role="dialog"
        aria-modal="true"
        aria-label={titulo}
        onSubmit={confirmar}
        className="relative flex max-h-[90dvh] w-full flex-col overflow-y-auto rounded-t-2xl bg-superficie px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4 lg:max-w-md lg:rounded-2xl lg:pb-5"
        data-testid="confirmar-con-motivo"
      >
        <h2 className="text-lg font-bold leading-tight">{titulo}</h2>
        {lineas.length > 0 && (
          <ul className="mt-2 space-y-1 text-sm text-suelo-700" data-testid="que-se-hace">
            {lineas.map((l, i) => (
              <li key={i} className="flex gap-2">
                <span className="text-suelo-400" aria-hidden="true">
                  •
                </span>
                <span>{l}</span>
              </li>
            ))}
          </ul>
        )}
        {aviso && <p className="mt-2 text-sm text-suelo-600">{aviso}</p>}
        {children && <div className="mt-3">{children}</div>}
        <label className="mt-3 block text-sm font-medium text-suelo-800">
          ¿Por qué?
          <textarea
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            maxLength={255}
            rows={2}
            required
            placeholder="Ej.: se cargó en el potrero equivocado"
            className="mt-1 block w-full rounded-md border border-suelo-300 bg-superficie px-3 py-2 text-base font-normal"
          />
          <span className="mt-0.5 block text-xs font-normal text-suelo-500">Queda guardado con tu nombre y la fecha. Nada se borra.</span>
        </label>
        <ErrorList errors={errors} />
        {primero && (
          <p className="mt-1 text-sm" data-testid="va-primero">
            {primero.tipo === 'PROCESO' && primero.proceso ? (
              <Link to={`/pecuaria/procesos/${primero.proceso.id}`} className="font-semibold text-campo-700 hover:underline">
                Ir al proceso {primero.proceso.nombre}
              </Link>
            ) : (
              <Link to={`/pecuaria/historial/operacion/${primero.id}`} className="font-semibold text-campo-700 hover:underline">
                Ir a la que va primero: {primero.titulo ?? `operación #${primero.id}`} · {formatFecha(primero.fecha)}
              </Link>
            )}
          </p>
        )}
        <div className="mt-4 flex gap-2">
          <button type="button" onClick={onCerrar} disabled={ocupado} className="min-h-11 flex-1 rounded-md border border-suelo-300 px-4 py-2 text-sm font-medium text-suelo-700 hover:bg-suelo-100">
            Cancelar
          </button>
          <button
            type="submit"
            disabled={!valido || ocupado}
            className={`min-h-11 flex-1 rounded-md px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 ${peligro ? 'bg-red-700 hover:bg-red-800' : 'bg-boton hover:bg-boton-hover'}`}
          >
            {ocupado ? 'Un momento…' : boton}
          </button>
        </div>
      </form>
    </div>
  );
}
