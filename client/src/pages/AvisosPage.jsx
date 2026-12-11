import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { avisarCambioAvisos, getAvisos, marcarAvisoVisto } from '../api/avisos';
import { getErrorMessages } from '../api/axios';
import { ErrorList } from '../components/ui';
import { EsqueletoLista } from '../components/Esqueleto';
import Icono from '../components/Icono';

const PESTANAS = [
  ['nuevos', 'Nuevos'],
  ['vistos', 'Vistos'],
];

export function cuandoFue(fecha) {
  const d = new Date(fecha);
  const dia = d.toLocaleDateString('es-UY', { timeZone: 'America/Montevideo', day: '2-digit', month: '2-digit', year: 'numeric' });
  const hora = d.toLocaleTimeString('es-UY', { timeZone: 'America/Montevideo', hour: '2-digit', minute: '2-digit', hour12: false });
  return `${dia} ${hora}`;
}

// Avisos (11/12/2026, cambios del sábado §8): solo el superadmin. Cada vez que
// alguien anula o revierte algo, qué fue, quién, cuándo y el motivo; "Visto"
// lo pasa a la pestaña Vistos (nada se borra).
export default function AvisosPage() {
  const [params, setParams] = useSearchParams();
  const ver = params.get('ver') === 'vistos' ? 'vistos' : 'nuevos';
  const [avisos, setAvisos] = useState(null);
  const [errors, setErrors] = useState([]);
  const [ocupado, setOcupado] = useState(null);

  const cargar = useCallback(() => {
    setAvisos(null);
    getAvisos(ver)
      .then(({ data }) => {
        setAvisos(data);
        setErrors([]);
      })
      .catch((error) => {
        setAvisos([]);
        setErrors(getErrorMessages(error, 'No se pudieron cargar los avisos'));
      });
  }, [ver]);
  useEffect(cargar, [cargar]);

  async function visto(a) {
    setOcupado(a.id);
    try {
      await marcarAvisoVisto(a.id);
      setAvisos((lista) => lista.filter((x) => x.id !== a.id));
      avisarCambioAvisos();
    } catch (error) {
      setErrors(getErrorMessages(error, 'No se pudo marcar como visto'));
    } finally {
      setOcupado(null);
    }
  }

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-6">
      <h1 className="text-2xl font-bold">Avisos</h1>
      <p className="mt-1 text-sm text-suelo-600">Lo que se anuló o revirtió: qué fue, quién, cuándo y por qué.</p>
      <nav className="mt-3 grid grid-cols-2 gap-2" aria-label="Nuevos o vistos">
        {PESTANAS.map(([clave, texto]) => (
          <button
            key={clave}
            type="button"
            aria-pressed={ver === clave}
            onClick={() => setParams(clave === 'vistos' ? { ver: 'vistos' } : {}, { replace: true })}
            className={`rounded-md border px-3 py-2 text-sm font-medium ${ver === clave ? 'border-campo-500 bg-campo-50 text-campo-800' : 'border-suelo-300 text-suelo-700'}`}
          >
            {texto}
          </button>
        ))}
      </nav>
      <div className="mt-3">
        <ErrorList errors={errors} />
      </div>
      {!avisos && <EsqueletoLista testId="esqueleto-avisos" />}
      {avisos && avisos.length === 0 && !errors.length && (
        <p className="py-6 text-center text-sm text-suelo-600">{ver === 'nuevos' ? 'No hay avisos nuevos.' : 'No hay avisos vistos en los últimos 90 días.'}</p>
      )}
      <ul className="mt-3 space-y-2" data-testid="lista-avisos">
        {(avisos ?? []).map((a) => (
          <li key={a.id} className="rounded-lg border border-suelo-200 bg-superficie p-3" data-testid={`aviso-${a.id}`}>
            <p className="font-semibold text-suelo-900">{a.que}</p>
            <p className="mt-0.5 text-sm text-suelo-700">
              <span className="font-medium">Motivo:</span> {a.motivo || 'sin motivo'}
            </p>
            <p className="mt-0.5 text-xs text-suelo-500">
              {a.quien ?? 'Alguien'} · {cuandoFue(a.cuando)}
              {a.visto && a.vistoPor ? ` · visto por ${a.vistoPor}` : ''}
            </p>
            {!a.visto && (
              <button
                type="button"
                disabled={ocupado === a.id}
                onClick={() => visto(a)}
                className="mt-2 inline-flex min-h-9 items-center gap-1 rounded-md border border-suelo-300 px-3 text-sm font-medium text-suelo-800 hover:border-campo-500 disabled:opacity-50"
              >
                <Icono nombre="check" className="h-4 w-4" /> Visto
              </button>
            )}
          </li>
        ))}
      </ul>
    </main>
  );
}
