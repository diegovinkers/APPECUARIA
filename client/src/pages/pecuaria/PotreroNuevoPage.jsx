import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { cambiarUso, crearPotrero, getUsosSuelo } from '../../api/pecuaria';
import { getErrorMessages } from '../../api/axios';
import { ErrorList, buttonClass, inputClass } from '../../components/ui';
import { useEstancia } from '../../context/EstanciaContext';

const etiqueta = 'block text-sm text-suelo-600';
const esFeedlot = (c) => c.tipo === 'CONFINAMIENTO';

// Lo que se manda al crear: sin hectáreas, quedan "a confirmar" (Diego, 07/12).
export function cuerpoPotrero({ nombre, hectareas }) {
  const n = nombre.trim();
  if (!n) return null;
  const texto = String(hectareas ?? '').trim().replace(',', '.');
  if (!texto) return { nombre: n, hectareas: null, hectareasAConfirmar: true };
  const ha = Number(texto);
  if (!Number.isFinite(ha) || ha <= 0) return null;
  return { nombre: n, hectareas: ha, hectareasAConfirmar: false };
}

// Agregar un potrero a una estancia (07/12, pedido de Diego: potreros de sorgo
// que no estaban en la planilla). Estancia, nombre, hectáreas (si no se saben,
// "a confirmar") y uso. Queda al final de la lista de su estancia. Después de
// guardar, el formulario queda listo para el siguiente, con la misma estancia
// y el mismo uso.
export default function PotreroNuevoPage() {
  const { campos, campoId } = useEstancia();
  const estancias = (campos ?? []).filter((c) => !esFeedlot(c) && c.activo !== false);
  const [campo, setCampo] = useState(() => (estancias.some((c) => c.id === campoId) ? String(campoId) : ''));
  const [nombre, setNombre] = useState('');
  const [hectareas, setHectareas] = useState('');
  const [usoId, setUsoId] = useState('');
  const [usos, setUsos] = useState([]);
  const [errors, setErrors] = useState([]);
  const [ocupado, setOcupado] = useState(false);
  const [agregados, setAgregados] = useState([]);

  useEffect(() => {
    getUsosSuelo()
      .then(({ data }) => setUsos(data.filter((u) => u.activo)))
      .catch((error) => setErrors(getErrorMessages(error, 'No se pudieron cargar los usos de suelo')));
  }, []);

  // Las estancias llegan después (al abrir la app en esta pantalla).
  useEffect(() => {
    if (!campo && estancias.some((c) => c.id === campoId)) setCampo(String(campoId));
  }, [campo, campoId, estancias]);

  const cuerpo = cuerpoPotrero({ nombre, hectareas });
  const listo = Boolean(cuerpo && campo);

  async function guardar(e) {
    e.preventDefault();
    if (!listo || ocupado) return;
    setOcupado(true);
    setErrors([]);
    const estancia = estancias.find((c) => String(c.id) === campo);
    const uso = usos.find((u) => String(u.id) === usoId);
    let potrero;
    try {
      potrero = (await crearPotrero(Number(campo), cuerpo)).data;
    } catch (error) {
      setErrors(getErrorMessages(error, 'No se pudo agregar el potrero'));
      setOcupado(false);
      return;
    }
    let sinUso = false;
    if (uso) {
      try {
        await cambiarUso(potrero.id, { usoSueloId: uso.id });
      } catch (error) {
        sinUso = true;
        setErrors([`${potrero.nombre} quedó agregado, pero sin uso: ${getErrorMessages(error, 'no se pudo poner el uso').join(' ')} Ponéselo desde su ficha.`]);
      }
    }
    setAgregados((lista) => [
      { id: potrero.id, nombre: potrero.nombre, estancia: estancia?.sigla ?? estancia?.nombre, uso: sinUso ? null : (uso?.nombre ?? null), hectareas: cuerpo.hectareas },
      ...lista,
    ]);
    setNombre('');
    setHectareas('');
    setOcupado(false);
  }

  return (
    <main className="mx-auto max-w-xl space-y-4 px-4 py-5 pb-28 sm:py-8">
      <div>
        <Link to="/pecuaria/potreros" className="inline-flex min-h-11 items-center text-sm text-campo-600 hover:underline">
          ← Potreros
        </Link>
        <h1 className="mt-2 text-2xl font-bold sm:text-3xl">Agregar potrero</h1>
        <p className="text-sm text-suelo-600">Queda al final de la lista de su estancia, sin animales.</p>
      </div>
      <ErrorList errors={errors} />

      <form onSubmit={guardar} className="space-y-3 rounded-lg border border-suelo-200 bg-superficie p-4">
        <label className={etiqueta}>
          Estancia
          <select value={campo} onChange={(e) => setCampo(e.target.value)} aria-label="Estancia" className={`${inputClass} mt-1`}>
            <option value="">Elegí la estancia…</option>
            {estancias.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre}
              </option>
            ))}
          </select>
        </label>
        <label className={etiqueta}>
          Nombre
          <input value={nombre} onChange={(e) => setNombre(e.target.value)} aria-label="Nombre" placeholder="Ej.: 61, 6.7/6.8, Pradera grande" maxLength={60} className={`${inputClass} mt-1`} />
        </label>
        <label className={etiqueta}>
          Hectáreas (opcional)
          <input inputMode="decimal" value={hectareas} onChange={(e) => setHectareas(e.target.value)} aria-label="Hectáreas" placeholder="Si no las sabés, dejalo vacío" className={`${inputClass} mt-1`} />
          <span className="mt-1 block text-xs text-suelo-500">Vacío: quedan "a confirmar" y se corrigen después desde la ficha.</span>
        </label>
        <label className={etiqueta}>
          Uso de suelo
          <select value={usoId} onChange={(e) => setUsoId(e.target.value)} aria-label="Uso de suelo" className={`${inputClass} mt-1`}>
            <option value="">Sin uso por ahora</option>
            {usos.map((u) => (
              <option key={u.id} value={u.id}>
                {u.nombre}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" disabled={!listo || ocupado} className={buttonClass}>
          {ocupado ? 'Guardando…' : 'Agregar'}
        </button>
      </form>

      {agregados.length > 0 && (
        <section className="rounded-lg border border-campo-300 bg-campo-50 p-4 text-sm" data-testid="potreros-agregados" role="status">
          <h2 className="font-semibold">Agregados</h2>
          <ul className="mt-1 space-y-1">
            {agregados.map((p) => (
              <li key={p.id}>
                <Link to={`/pecuaria/potreros/${p.id}`} className="font-medium text-campo-700 hover:underline">
                  {p.estancia} {p.nombre}
                </Link>{' '}
                · {p.uso ?? 'sin uso'} · {p.hectareas != null ? `${p.hectareas.toLocaleString('es-UY')} ha` : 'ha a confirmar'}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-suelo-600">El formulario quedó listo para el siguiente, con la misma estancia y el mismo uso.</p>
        </section>
      )}
    </main>
  );
}
