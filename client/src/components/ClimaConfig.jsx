import { useEffect, useState } from 'react';
import { getClima, guardarCoordenadas, setParametro } from '../api/pecuaria';
import { getErrorMessages } from '../api/axios';
import { ErrorList, inputClass } from './ui';

// Configuración → Clima (MET Norway, 11/12/2026): las coordenadas de cada
// estancia (los feedlots no) y el umbral de la pregunta del clima de Tareas.
// La lluvia prevista no se muestra en ningún lado: solo decide cuándo se pregunta.

const NUMERO = String.raw`-?\d+(?:[.,]\d+)?`;

// "-32,5" o "-32.5" → -32.5. Vacío → null. Otra cosa → NaN.
export function aCoordenada(texto) {
  const t = String(texto ?? '').trim();
  if (!t) return null;
  if (!new RegExp(`^${NUMERO}$`).test(t)) return Number.NaN;
  return Number(t.replace(',', '.'));
}

// Lo que se copia de un mapa: "-32.123456, -55.987654" → [lat, lon]. Si no es un par, null.
export function separarPar(texto) {
  const m = String(texto ?? '').match(/^\s*(-?\d+\.\d+)\s*[,;\s]\s*(-?\d+\.\d+)\s*$/);
  return m ? [Number(m[1]), Number(m[2])] : null;
}

// Lo que falta o está mal, antes de guardar (null si está bien).
export function problemaCoordenadas(lat, lon) {
  if (lat == null && lon == null) return null;
  if (lat == null || lon == null) return 'Completá la latitud y la longitud, o borrá las dos.';
  if (Number.isNaN(lat) || Number.isNaN(lon)) return 'Escribí solo números, por ejemplo -32.1234.';
  if (lat < -90 || lat > 90) return 'La latitud va de -90 a 90.';
  if (lon < -180 || lon > 180) return 'La longitud va de -180 a 180.';
  return null;
}

const fecha = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : null);
const texto = (n) => (n == null ? '' : String(n));
const chico = `${inputClass.replace('w-full', '')} w-32`;
const boton = 'rounded-md bg-boton px-4 py-2 text-sm font-medium text-white hover:bg-boton-hover disabled:opacity-50';

function Estancia({ estancia: e, onGuardar }) {
  const [lat, setLat] = useState(texto(e.latitud));
  const [lon, setLon] = useState(texto(e.longitud));
  const [guardando, setGuardando] = useState(false);
  const latN = aCoordenada(lat);
  const lonN = aCoordenada(lon);
  const problema = problemaCoordenadas(latN, lonN);
  const cambio = latN !== e.latitud || lonN !== e.longitud;

  // Pegar las dos juntas (como las da el mapa) en cualquiera de los dos campos.
  const alEscribir = (setter) => (ev) => {
    const par = separarPar(ev.target.value);
    if (par) {
      setLat(String(par[0]));
      setLon(String(par[1]));
    } else setter(ev.target.value);
  };

  async function guardar(ev) {
    ev.preventDefault();
    setGuardando(true);
    await onGuardar(e, latN, lonN);
    setGuardando(false);
  }

  return (
    <li>
      <form className="flex flex-wrap items-center gap-2 py-2 text-sm" onSubmit={guardar} aria-label={`Coordenadas de ${e.nombre}`}>
        <span className="min-w-36 font-medium">{e.nombre}</span>
        <input inputMode="decimal" value={lat} onChange={alEscribir(setLat)} placeholder="Latitud" aria-label={`Latitud de ${e.nombre}`} className={chico} />
        <input inputMode="decimal" value={lon} onChange={alEscribir(setLon)} placeholder="Longitud" aria-label={`Longitud de ${e.nombre}`} className={chico} />
        <button type="submit" className={boton} disabled={!cambio || Boolean(problema) || guardando}>
          Guardar
        </button>
        <span className="text-xs text-suelo-500">
          {e.latitud == null ? 'Sin coordenadas: se pregunta todos los días' : e.ultimoDato ? `Último dato: ${fecha(e.ultimoDato)}` : 'Todavía sin datos'}
        </span>
      </form>
      {cambio && problema && <p className="-mt-1 pb-1 text-xs text-amber-800">{problema}</p>}
    </li>
  );
}

export function ClimaConfig() {
  const [datos, setDatos] = useState(null);
  const [umbral, setUmbral] = useState('');
  const [errors, setErrors] = useState([]);
  const [aviso, setAviso] = useState(null);

  const cargar = () =>
    getClima()
      .then(({ data }) => {
        setDatos(data);
        setUmbral(String(data.umbralMm).replace('.', ','));
      })
      .catch((error) => setErrors(getErrorMessages(error, 'No se pudo cargar el clima')));
  useEffect(() => {
    cargar();
  }, []);

  async function guardar(accion, mensaje) {
    setErrors([]);
    try {
      await accion();
      setAviso(mensaje);
      await cargar();
    } catch (error) {
      setAviso(null);
      setErrors(getErrorMessages(error, 'No se pudo guardar'));
    }
  }

  if (!datos) return <ErrorList errors={errors} />;
  const umbralN = aCoordenada(umbral);

  return (
    <div data-testid="clima-config">
      <p className="mb-3 text-sm text-suelo-600">
        Con las coordenadas de cada estancia, la app pide una vez por día la lluvia prevista. No se muestra en ningún lado: solo decide cuándo
        Tareas pregunta si está lloviendo. Sin coordenadas, o si la consulta falla, se pregunta todos los días.
      </p>
      <p className="mb-3 text-sm" data-testid="clima-estado">
        Consultas: {datos.activo ? <strong className="text-campo-700">prendidas</strong> : <strong>apagadas</strong>}
        {!datos.activo && <span className="text-suelo-600"> (se prenden al aceptar los términos de MET Norway)</span>}
      </p>
      <ErrorList errors={errors} />
      {aviso && (
        <p className="mb-2 text-sm text-emerald-800" role="status">
          {aviso}
        </p>
      )}
      <form
        className="flex flex-wrap items-center gap-2 text-sm"
        onSubmit={(ev) => {
          ev.preventDefault();
          guardar(() => setParametro('CLIMA_UMBRAL_MM', umbralN), `Listo: se pregunta si lo previsto para ayer llega a ${umbral} mm.`);
        }}
      >
        <label className="flex flex-wrap items-center gap-2">
          Preguntar si lo previsto para ayer llega a
          <input inputMode="decimal" value={umbral} onChange={(ev) => setUmbral(ev.target.value)} aria-label="Umbral de lluvia (mm)" className={`${inputClass.replace('w-full', '')} w-20`} />
          mm
        </label>
        <button type="submit" className={boton} disabled={!(umbralN > 0) || umbralN === datos.umbralMm}>
          Guardar
        </button>
      </form>
      <h3 className="mt-4 font-semibold">Coordenadas de cada estancia</h3>
      <p className="text-sm text-suelo-600">Las dos con punto, como las da el mapa (por ejemplo -32.1234 y -55.9876). Se pueden pegar juntas.</p>
      <ul className="divide-y divide-suelo-100">
        {datos.estancias.map((e) => (
          <Estancia
            key={`${e.id}:${e.latitud}:${e.longitud}`}
            estancia={e}
            onGuardar={(est, lat, lon) =>
              guardar(() => guardarCoordenadas(est.id, lat, lon), lat == null ? `Listo: ${est.nombre} quedó sin coordenadas.` : `Listo: coordenadas de ${est.nombre} guardadas.`)
            }
          />
        ))}
      </ul>
      <p className="mt-3 text-xs text-suelo-500" data-testid="credito-clima">
        Datos del clima:{' '}
        <a href="https://api.met.no/" target="_blank" rel="noreferrer" className="underline">
          MET Norway
        </a>{' '}
        (
        <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer" className="underline">
          CC BY 4.0
        </a>
        )
      </p>
    </div>
  );
}
