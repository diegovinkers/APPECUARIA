import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { getCategorias, registrarMultiple, vistaPreviaMultiple } from '../../api/pecuaria';
import { getErrorMessages } from '../../api/axios';
import { useEstancia } from '../../context/EstanciaContext';
import { ordenNatural } from '../../hooks/usePotreros';
import usePotrerosParaElegir from '../../hooks/usePotrerosParaElegir';
import { ErrorList, buttonClass, inputClass } from '../../components/ui';
import { formatNumero, opcionPotrero, textoDeMas } from '../../components/pecuaria';
import { categoriasDeRaza, motivoRaza } from '../../components/razas';
import { ElegirEstancia, SinEstancia } from './comun';
import { EsqueletoFicha } from '../../components/Esqueleto';
import AvisoRaza from '../../components/AvisoRaza';
import useBorrador, { useBorradorARestaurar } from '../../hooks/useBorrador';
import { nombreLote } from '../../components/lotes';

const hoy = () => new Date().toLocaleDateString('sv-SE');
const etiqueta = 'block text-xs text-suelo-500';

const pasoVacio = (id, desde = {}) => ({
  id,
  potreroOrigenId: '',
  loteOrigenId: '',
  cabezas: '',
  peso: '',
  destinoPotreroId: '',
  // La categoría de los que van ('' = la del lote).
  categoriaId: '',
  ...desde,
});

// Lo que se manda de un paso (lotes en grupos, 02/12): nunca un lote nuevo ni
// sumar a otro lote. Si van todas, el grupo entero; si no, una parte que sigue
// siendo del mismo lote. Si en el destino hay un grupo igual del mismo lote,
// el servidor los junta solo.
export function pasoParaApi(p, lote) {
  const n = Number.parseInt(p.cabezas, 10) || 0;
  if (!lote || n < 1 || n > lote.cabezas || !p.destinoPotreroId) return null;
  return {
    loteOrigenId: lote.loteId,
    cabezas: n,
    destinoPotreroId: Number(p.destinoPotreroId),
    ...(n === lote.cabezas ? { modo: 'ENTERO' } : { modo: 'NUEVO', mismoLote: true }),
    ...(p.categoriaId && Number(p.categoriaId) !== lote.categoriaId && { categoriaId: Number(p.categoriaId) }),
    ...(p.peso.trim() && { pesoPromedioKg: Number(p.peso.replace(',', '.')) }),
  };
}

// Movimiento múltiple (paso 5 del rediseño, DECISIONES §11): una cadena de
// movimientos dentro de la estancia (A → B, B → C...) que se guardan todos
// juntos o ninguno. Cada paso mueve lo que había antes de empezar. Si en un
// destino hay otra categoría, avisa (sin bloquear) y ofrece liberarlo.
export default function MovimientoMultiplePage() {
  const navigate = useNavigate();
  const { campoId, campo, todas } = useEstancia();
  const { potreros, errors: erroresCarga } = usePotrerosParaElegir(campoId);
  const [categorias, setCategorias] = useState([]);
  // Lo que se estaba cargando, si se volvió con "Seguir" (borrador, 12/12):
  // salir de la pantalla ya no borra los pasos.
  const guardado = useBorradorARestaurar();
  const siguiente = useRef(guardado?.siguiente ?? 2);
  const [pasos, setPasos] = useState(() => (guardado?.pasos?.length ? guardado.pasos : [pasoVacio(1)]));
  const [fecha, setFecha] = useState(guardado?.fecha ?? hoy());
  const [nota, setNota] = useState(guardado?.nota ?? '');
  const [previa, setPrevia] = useState(null);
  const [errors, setErrors] = useState([]);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    getCategorias()
      .then(({ data }) => setCategorias(data.filter((c) => c.activo)))
      .catch((error) => setErrors(getErrorMessages(error, 'No se pudieron cargar las categorías')));
  }, []);

  const ordenados = useMemo(() => [...(potreros ?? [])].sort((a, b) => ordenNatural.compare(a.nombre, b.nombre)), [potreros]);
  const lotesDe = (potreroId) => ordenados.find((p) => String(p.id) === String(potreroId))?.stock?.lotes ?? [];
  const nombreDe = (potreroId) => ordenados.find((p) => String(p.id) === String(potreroId))?.nombre ?? '';

  // Si cambia el destino (o lo que pasa en el destino) de un paso, el que sigue
  // "en cadena" y todavía no tiene lote se vuelve a armar desde ese destino.
  const cambiar = (id, cambios) =>
    setPasos((ps) => {
      const i = ps.findIndex((p) => p.id === id);
      const nuevos = ps.map((p) => (p.id === id ? { ...p, ...cambios } : p));
      const sig = nuevos[i + 1];
      if ('destinoPotreroId' in cambios && sig?.enCadena && !sig.loteOrigenId) {
        const destino = nuevos[i].destinoPotreroId;
        nuevos[i + 1] = { ...pasoVacio(sig.id), enCadena: true, ...(destino && desdeElDestino(destino)) };
      }
      return nuevos;
    });
  const agregar = (desde) => setPasos((ps) => [...ps, pasoVacio(siguiente.current++, desde)]);

  // Movimiento en cadena (26/11, pedido de Diego): A → B, y el paso que se
  // agrega arranca desde B (B → C, después C → D...). Si en B hay un solo
  // lote, también lo elige. Si en B no había nada antes de empezar (solo lo
  // que llega), el paso nuevo arranca vacío.
  function desdeElDestino(destinoPotreroId) {
    const habia = lotesDe(destinoPotreroId);
    if (!habia.length) return {};
    const unico = habia.length === 1 ? habia[0] : null;
    return {
      potreroOrigenId: String(destinoPotreroId),
      loteOrigenId: unico ? String(unico.loteId) : '',
      cabezas: unico ? String(unico.cabezas) : '',
      enCadena: true,
    };
  }
  function agregarEnCadena() {
    const ultimo = pasos.at(-1);
    agregar(ultimo?.destinoPotreroId ? desdeElDestino(ultimo.destinoPotreroId) : {});
  }
  const quitar = (id) => setPasos((ps) => ps.filter((p) => p.id !== id));

  // Para cada paso: su lote de origen, los lotes que puede usar como origen (los
  // de antes de empezar) y el aviso de mezcla en el destino.
  const analisis = useMemo(() => {
    // Los lotes que se van enteros de su potrero en algún paso: ya no "están" en el destino.
    const seVan = new Set(
      pasos
        .map((p) => {
          const l = lotesDe(p.potreroOrigenId).find((x) => String(x.loteId) === p.loteOrigenId);
          return l && Number(p.cabezas) === l.cabezas ? l.loteId : null;
        })
        .filter(Boolean),
    );
    return pasos.map((p) => {
      const opciones = lotesDe(p.potreroOrigenId);
      const lote = opciones.find((l) => String(l.loteId) === p.loteOrigenId) ?? null;
      const lotesDestino = lotesDe(p.destinoPotreroId);
      let aviso = null;
      if (lote && p.destinoPotreroId && p.destinoPotreroId !== p.potreroOrigenId) {
        const llega = categorias.find((c) => String(c.id) === p.categoriaId)?.nombre ?? lote.categoria;
        const otras = lotesDestino.filter((l) => !seVan.has(l.loteId) && l.categoria !== llega);
        if (otras.length) aviso = { llega, otras };
      }
      return { opciones, lote, lotesDestino, aviso };
    });
    // lotesDe depende de `ordenados`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pasos, ordenados, categorias]);

  const cuerpo = useMemo(() => {
    const lista = [];
    for (const [i, p] of pasos.entries()) {
      const paso = pasoParaApi(p, analisis[i].lote);
      if (!paso) return null;
      lista.push(paso);
    }
    return { fecha, ...(nota.trim() && { nota: nota.trim() }), pasos: lista };
  }, [pasos, analisis, fecha, nota]);

  useEffect(() => setPrevia(null), [cuerpo]);

  const { borrar } = useBorrador({
    tipo: 'multiple',
    titulo: `Movimiento múltiple · ${pasos.length} ${pasos.length === 1 ? 'movimiento' : 'movimientos'}`,
    estado: { pasos, fecha, nota, siguiente: siguiente.current },
    listo: Boolean(potreros),
  });
  function cancelar() {
    borrar();
    navigate('/pecuaria/historial');
  }

  async function verPrevia() {
    setErrors([]);
    try {
      setPrevia((await vistaPreviaMultiple(cuerpo)).data);
    } catch (error) {
      setErrors(getErrorMessages(error, 'No se pudo armar la vista previa'));
    }
  }

  async function confirmar() {
    setOcupado(true);
    try {
      const { data } = await registrarMultiple(cuerpo);
      borrar();
      const total = data.pasos.reduce((s, p) => s + p.cabezas, 0);
      navigate('/pecuaria/historial', {
        state: { aviso: `Listo: movimiento múltiple de ${data.pasos.length} ${data.pasos.length === 1 ? 'paso' : 'pasos'} (${formatNumero(total)} cabezas).` },
      });
    } catch (error) {
      setErrors(getErrorMessages(error, 'No se pudo registrar'));
      setOcupado(false);
    }
  }

  const encabezado = (
    <div>
      <div className="flex items-center justify-between gap-3">
        <Link to="/pecuaria/historial" className="inline-flex min-h-11 items-center text-sm text-campo-700 hover:underline">
          ← Historial
        </Link>
        <button type="button" onClick={cancelar} disabled={ocupado} className="min-h-11 rounded-md border border-suelo-300 px-4 text-sm font-medium text-suelo-800 disabled:opacity-50">
          Cancelar
        </button>
      </div>
      <h1 className="mt-1 text-2xl font-bold sm:text-3xl">Movimiento múltiple</h1>
      <AvisoRaza />
      <p className="text-sm text-suelo-600">
        {campo ? `${campo.nombre}. ` : ''}Varios movimientos que se guardan juntos: por ejemplo, terneros del A al B y, para hacerles lugar, lo
        que había en B al C.
      </p>
    </div>
  );

  if (todas || !campoId) {
    return (
      <main className="mx-auto max-w-3xl space-y-4 px-4 py-5 sm:py-8">
        {encabezado}
        {todas ? <ElegirEstancia texto="¿En qué estancia es el movimiento múltiple?" /> : <SinEstancia />}
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-3xl space-y-4 px-4 py-5 sm:py-8">
      {encabezado}
      <ErrorList errors={[...erroresCarga, ...errors]} />
      {!potreros && !erroresCarga.length && <EsqueletoFicha bloques={2} testId="esqueleto-ficha" />}

      {potreros && (
        <>
          <ol className="space-y-3">
            {pasos.map((p, i) => (
              <Paso
                key={p.id}
                n={i + 1}
                paso={p}
                info={analisis[i]}
                potreros={ordenados}
                categorias={categorias}
                nombreDe={nombreDe}
                puedeQuitar={pasos.length > 1}
                onCambiar={(cambios) => cambiar(p.id, cambios)}
                onQuitar={() => quitar(p.id)}
                onLiberar={(l) => agregar({ potreroOrigenId: p.destinoPotreroId, loteOrigenId: String(l.loteId), cabezas: String(l.cabezas) })}
              />
            ))}
          </ol>

          <button type="button" onClick={agregarEnCadena} className="w-full rounded-md border-2 border-dashed border-campo-300 px-4 py-3 text-sm font-medium text-campo-700 hover:bg-campo-50">
            + Agregar otro movimiento
          </button>

          <section className="grid gap-3 rounded-lg border border-suelo-200 bg-superficie p-4 sm:grid-cols-2">
            <label className={etiqueta}>
              Fecha
              <input type="date" required value={fecha} onChange={(e) => setFecha(e.target.value)} className={`${inputClass} mt-1`} aria-label="Fecha" />
            </label>
            <label className={etiqueta}>
              Motivo (opcional)
              <input value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Por ejemplo: liberar el 12 para los terneros" className={`${inputClass} mt-1`} aria-label="Motivo" />
            </label>
          </section>

          {!previa ? (
            <button type="button" disabled={!cuerpo} onClick={verPrevia} className={buttonClass}>
              Ver cómo queda
            </button>
          ) : (
            <Previa previa={previa} ocupado={ocupado} onConfirmar={confirmar} onVolver={() => setPrevia(null)} />
          )}
        </>
      )}
    </main>
  );
}

function Paso({ n, paso: p, info, potreros, categorias, nombreDe, puedeQuitar, onCambiar, onQuitar, onLiberar }) {
  const { opciones, lote, aviso } = info;
  const conAnimales = potreros.filter((x) => (x.stock?.lotes ?? []).length > 0);
  const todas = lote && Number(p.cabezas) === lote.cabezas;

  const elegirDestino = (destinoPotreroId) => onCambiar({ destinoPotreroId });

  return (
    <li className="space-y-3 rounded-lg border border-suelo-200 bg-superficie p-4">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">Movimiento {n}</h2>
        {puedeQuitar && (
          <button type="button" onClick={onQuitar} className="inline-flex min-h-11 items-center px-2 text-sm text-red-700 hover:underline">
            Quitar
          </button>
        )}
      </div>
      {p.enCadena && p.potreroOrigenId && (
        <p className="-mt-1 text-xs text-suelo-500" data-testid="en-cadena">
          ↳ Sigue desde {nombreDe(p.potreroOrigenId)}, donde llegó el movimiento anterior.{' '}
          Lo podés cambiar.
        </p>
      )}
      <div className="grid grid-cols-2 gap-2">
        <label className={etiqueta}>
          Desde el potrero
          <select
            value={p.potreroOrigenId}
            required
            onChange={(e) => onCambiar({ potreroOrigenId: e.target.value, loteOrigenId: '', categoriaId: '', enCadena: false })}
            className={`${inputClass} mt-1`}
            aria-label={`Potrero de origen del movimiento ${n}`}
          >
            <option value="">Elegí…</option>
            {conAnimales.map((x) => (
              <option key={x.id} value={x.id}>
                {opcionPotrero(x)}
              </option>
            ))}
          </select>
        </label>
        <label className={etiqueta}>
          Lote
          <select
            value={p.loteOrigenId}
            onChange={(e) => {
              const l = opciones.find((x) => String(x.loteId) === e.target.value);
              onCambiar({ loteOrigenId: e.target.value, cabezas: l ? String(l.cabezas) : '', categoriaId: '', destinoPotreroId: '' });
            }}
            required
            disabled={!p.potreroOrigenId}
            className={`${inputClass} mt-1`}
            aria-label={`Lote del movimiento ${n}`}
          >
            <option value="">Elegí…</option>
            {opciones.map((l) => (
              <option key={l.loteId} value={l.loteId}>
                {nombreLote({ codigo: l.lote, categoria: l.categoria, potrero: nombreDe(p.potreroOrigenId) })} · {formatNumero(l.cabezas)} cab
              </option>
            ))}
          </select>
        </label>
        <label className={etiqueta}>
          Cabezas
          <input
            inputMode="numeric"
            required
            value={p.cabezas}
            onChange={(e) => onCambiar({ cabezas: e.target.value.replace(/\D/g, '') })}
            className={`${inputClass} mt-1`}
            aria-label={`Cabezas del movimiento ${n}`}
          />
        </label>
        <label className={etiqueta}>
          Peso (opcional)
          <input inputMode="decimal" value={p.peso} onChange={(e) => onCambiar({ peso: e.target.value })} placeholder="kg" className={`${inputClass} mt-1`} aria-label={`Peso del movimiento ${n}`} />
        </label>
        <label className={`${etiqueta} col-span-2`}>
          Al potrero
          <select
            value={p.destinoPotreroId}
            required
            onChange={(e) => elegirDestino(e.target.value)}
            disabled={!lote}
            className={`${inputClass} mt-1`}
            aria-label={`Potrero de destino del movimiento ${n}`}
          >
            <option value="">Elegí…</option>
            {potreros
              .filter((x) => String(x.id) !== p.potreroOrigenId)
              .map((x) => {
                // Wagyu y General nunca juntos (04/12): el de la otra raza, en gris y con el motivo.
                const motivo = motivoRaza(x, lote?.raza);
                return (
                  <option key={x.id} value={x.id} disabled={Boolean(motivo)}>
                    {opcionPotrero(x)}
                    {motivo ? ` — no: ${motivo}` : ''}
                  </option>
                );
              })}
          </select>
        </label>
      </div>
      {lote && Number(p.cabezas) > lote.cabezas && <p className="text-sm text-red-700">{textoDeMas(lote.cabezas, Number(p.cabezas))}</p>}

      {lote && p.destinoPotreroId && (
        <div className="space-y-1.5 text-sm">
          <p className="text-suelo-700" data-testid={`mismo-lote-${n}`}>
            {todas ? 'Va el lote entero.' : 'Siguen siendo del mismo lote.'}
          </p>
          <label className={etiqueta}>
            Categoría de los que van
            <select
              value={p.categoriaId}
              onChange={(e) => onCambiar({ categoriaId: e.target.value })}
              aria-label={`Categoría de los que van del movimiento ${n}`}
              className={`${inputClass} mt-1`}
            >
              <option value="">Sin cambio ({lote.categoria})</option>
              {categoriasDeRaza(categorias, lote.raza)
                .filter((c) => c.id !== lote.categoriaId)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre}
                  </option>
                ))}
            </select>
          </label>
        </div>
      )}

      {aviso && (
        <div role="status" className="space-y-2 rounded-md bg-amber-500/15 p-3 text-sm text-amber-900">
          <p>
            En {nombreDe(p.destinoPotreroId)} hay {[...new Set(aviso.otras.map((l) => l.categoria))].join(', ')}: los {aviso.llega} se mezclarían.
          </p>
          {aviso.otras.map((l) => (
            <button key={l.loteId} type="button" onClick={() => onLiberar(l)} className="block font-medium text-campo-700 hover:underline">
              + Agregar movimiento para sacar {formatNumero(l.cabezas)} {nombreLote({ codigo: l.lote, categoria: l.categoria, potrero: nombreDe(p.destinoPotreroId) })}
            </button>
          ))}
        </div>
      )}
    </li>
  );
}

function Previa({ previa, ocupado, onConfirmar, onVolver }) {
  return (
    <section className="space-y-3 rounded-lg border-2 border-campo-300 bg-campo-50 p-4 text-sm">
      <h2 className="font-semibold">Así queda</h2>
      <ol className="list-decimal space-y-1 pl-5">
        {previa.pasos.map((p) => (
          <li key={p.paso}>
            {formatNumero(p.cabezas)} {p.categoriaOrigen}: {p.potreroOrigen} → {p.potreroDestino} (lote {p.loteDestino})
            {p.categoriaDestino !== p.categoriaOrigen && <span className="text-amber-800"> · pasan a {p.categoriaDestino}</span>}
          </li>
        ))}
      </ol>
      <div className="overflow-x-auto">
        <table className="w-full text-left tabular-nums">
          <thead className="text-xs text-suelo-500">
            <tr>
              <th className="py-1 pr-3">Potrero</th>
              <th className="py-1 pr-3 text-right">Antes</th>
              <th className="py-1 pr-3 text-right">Después</th>
              <th className="py-1">Queda</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-campo-200">
            {previa.potreros.map((p) => (
              <tr key={p.potreroId}>
                <td className="py-1.5 pr-3 font-medium">{p.potrero}</td>
                <td className="py-1.5 pr-3 text-right">{formatNumero(p.antes.cabezas)}</td>
                <td className="py-1.5 pr-3 text-right font-semibold">{formatNumero(p.despues.cabezas)}</td>
                <td className="py-1.5 text-xs">
                  {p.lineas.map((l) => `${formatNumero(l.cabezas)} ${l.categoria ?? ''} · ${l.lote}`.replace('  ', ' ')).join(', ') || 'vacío'}
                  {p.aviso && <span className="block text-amber-800">{p.aviso}</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex gap-2">
        <button type="button" disabled={ocupado} onClick={onConfirmar} className={`${buttonClass} sm:w-auto`}>
          {ocupado ? 'Guardando…' : 'Guardar los movimientos'}
        </button>
        <button type="button" onClick={onVolver} className="px-4 text-sm text-suelo-600">
          Cambiar algo
        </button>
      </div>
    </section>
  );
}
