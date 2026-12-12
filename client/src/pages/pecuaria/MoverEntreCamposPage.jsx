import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { getCategorias, getDestinosEntreCampos, registrarEntreCampos, vistaPreviaEntreCampos } from '../../api/pecuaria';
import { getErrorMessages } from '../../api/axios';
import { useEstancia } from '../../context/EstanciaContext';
import { ordenNatural } from '../../hooks/usePotreros';
import usePotrerosParaElegir from '../../hooks/usePotrerosParaElegir';
import { ErrorList, Notice, buttonClass, inputClass } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { veTodas } from '../../navegacion/menu';
import { formatNumero, opcionPotrero, textoDeMas } from '../../components/pecuaria';
import { categoriasDeRaza, motivoRaza, paraElegir } from '../../components/razas';
import { useRaza } from '../../context/RazaContext';
import { EsqueletoFicha } from '../../components/Esqueleto';
import { esManga, llevaManga, rutaDespues } from '../../components/manga';
import AvisoRaza from '../../components/AvisoRaza';

const hoy = () => new Date().toLocaleDateString('sv-SE');
const etiqueta = 'block text-sm text-suelo-600';

// Cómo llegan (lotes en grupos, 02/12): siguen siendo del mismo lote. Todas =
// el grupo entero; una parte = un grupo del mismo lote. La categoría, solo si cambia.
export function comoLlegan(lote, n, categoriaId) {
  return {
    ...(n === lote.cabezas ? { modo: 'ENTERO' } : { modo: 'NUEVO', mismoLote: true }),
    ...(categoriaId && Number(categoriaId) !== lote.categoriaId && { categoriaId: Number(categoriaId) }),
  };
}
const seccion = 'space-y-3 rounded-lg border border-suelo-200 bg-superficie p-4';

// Mover entre campos (paso 5 del rediseño, DECISIONES §11): animales de un
// lote a un potrero de otra estancia. El campo de origen se elige acá (solo
// los del usuario); el destino, cualquier otra estancia. Allá siguen siendo
// del mismo lote (lotes en grupos, 02/12), con la categoría que se elija. Se guarda como un evento que se ve en las dos
// estancias y se revierte entero.
// Operaciones (fase 4): va por las dos Mangas (el servidor arma los pasos). El
// potrero de destino es opcional: sin él, quedan en la Manga de destino. Con
// ?campo=&potrero=&lote= arranca con ese lote elegido (el "Viaje" de la ficha
// de una operación, desde la Manga).
export default function MoverEntreCamposPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { campos, campoId: campoDeArriba } = useEstancia();
  const [origenId, setOrigenId] = useState(Number(params.get('campo')) || null);
  const { potreros } = usePotrerosParaElegir(origenId, false, 'estancias', { conManga: true });
  const [destinos, setDestinos] = useState(null);
  const [categorias, setCategorias] = useState([]);
  const { raza } = useRaza();
  const [errors, setErrors] = useState([]);

  const [potreroId, setPotreroId] = useState(params.get('potrero') ?? '');
  const [loteId, setLoteId] = useState(params.get('lote') ?? '');
  const [cabezas, setCabezas] = useState('');
  const [peso, setPeso] = useState('');
  const [campoDestinoId, setCampoDestinoId] = useState('');
  const [potreroDestinoId, setPotreroDestinoId] = useState('');
  // La categoría al llegar ('' = la del lote). Siguen siendo del mismo lote (02/12).
  const [categoriaId, setCategoriaId] = useState('');
  const [guia, setGuia] = useState('');
  const [fecha, setFecha] = useState(hoy());
  const [nota, setNota] = useState('');
  const [previa, setPrevia] = useState(null);
  const [ocupado, setOcupado] = useState(false);

  // El campo de origen arranca en el elegido arriba (o el primero, si arriba está "Todas").
  useEffect(() => {
    if (!origenId && campos?.length) setOrigenId(campoDeArriba ?? campos[0].id);
  }, [campos, campoDeArriba, origenId]);

  useEffect(() => {
    getCategorias()
      .then(({ data }) => setCategorias(data.filter((c) => c.activo)))
      .catch((error) => setErrors(getErrorMessages(error, 'No se pudieron cargar las categorías')));
  }, []);

  useEffect(() => {
    if (!origenId) return;
    setDestinos(null);
    getDestinosEntreCampos(origenId)
      .then(({ data }) => setDestinos(data))
      .catch((error) => setErrors(getErrorMessages(error, 'No se pudieron cargar los campos de destino')));
  }, [origenId]);

  const conAnimales = useMemo(
    () => (potreros ?? []).filter((p) => (p.stock?.lotes ?? []).length > 0).sort((a, b) => ordenNatural.compare(a.nombre, b.nombre)),
    [potreros],
  );
  const potrero = conAnimales.find((p) => String(p.id) === potreroId);
  const lote = potrero?.stock.lotes.find((l) => String(l.loteId) === loteId);
  const campoDestino = destinos?.find((c) => String(c.id) === campoDestinoId);
  // Sin potrero de destino: quedan en la Manga de allá (solo si tiene Manga).
  const aLaManga = potreroDestinoId === 'manga';

  // Con el lote elegido de arriba (?lote=), sus cabezas y su categoría, una vez.
  const [conInicial, setConInicial] = useState(false);
  useEffect(() => {
    if (conInicial || !lote) return;
    setCabezas(String(lote.cabezas));
    setConInicial(true);
  }, [lote, conInicial]);
  const n = Number.parseInt(cabezas, 10) || 0;
  const todos = lote && n === lote.cabezas;

  // Al elegir el lote: todas sus cabezas, con su categoría.
  function elegirLote(id) {
    setLoteId(id);
    setCategoriaId('');
    const l = potrero?.stock.lotes.find((x) => String(x.loteId) === id);
    if (l) setCabezas(String(l.cabezas));
  }

  function cambiarOrigen(id) {
    setOrigenId(Number(id));
    setPotreroId('');
    setLoteId('');
    setCampoDestinoId('');
    setPotreroDestinoId('');
  }

  const cuerpo = useMemo(() => {
    if (!lote || n < 1 || n > lote.cabezas || !potreroDestinoId) return null;
    const base = {
      loteOrigenId: lote.loteId,
      cabezas: n,
      ...(aLaManga ? { campoDestinoId: Number(campoDestinoId) } : { destinoPotreroId: Number(potreroDestinoId) }),
      ...comoLlegan(lote, n, categoriaId),
      fecha,
      ...(peso.trim() && { pesoPromedioKg: Number(peso.replace(',', '.')) }),
      ...(guia.trim() && { guia: guia.trim() }),
      ...(nota.trim() && { nota: nota.trim() }),
    };
    return base;
  }, [lote, n, todos, potreroDestinoId, aLaManga, campoDestinoId, fecha, peso, guia, nota, categoriaId]);

  // Cualquier cambio invalida la vista previa.
  useEffect(() => setPrevia(null), [cuerpo]);

  async function verPrevia() {
    setErrors([]);
    try {
      setPrevia((await vistaPreviaEntreCampos(cuerpo)).data);
    } catch (error) {
      setErrors(getErrorMessages(error, 'No se pudo armar la vista previa'));
    }
  }

  async function confirmar() {
    setOcupado(true);
    try {
      const { data } = await registrarEntreCampos(cuerpo);
      const m = data.movimiento;
      // A la ficha de la operación (los pasos por las Mangas).
      navigate(rutaDespues(data.operacion, '/pecuaria/historial'), {
        state: { aviso: `Listo: ${formatNumero(m.cabezas)} cabezas de ${m.potreroOrigen} a ${m.campoDestino} · ${m.potreroDestino} (lote ${m.loteDestino}).` },
      });
    } catch (error) {
      setErrors(getErrorMessages(error, 'No se pudo registrar'));
      setOcupado(false);
    }
  }

  // Mover entre estancias: solo quien ve todas (Diego, 01/12). La API también lo controla.
  const { user } = useAuth();
  if (!veTodas(user)) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-6">
        <Notice>Mover animales a otra estancia lo hace el jefe pecuario.</Notice>
      </main>
    );
  }

  if (!campos)
    return (
      <main className="mx-auto max-w-3xl px-4 py-6">
        <EsqueletoFicha testId="esqueleto-ficha" />
      </main>
    );

  return (
    <main className="mx-auto max-w-3xl space-y-4 px-4 py-5 sm:py-8">
      <div>
        <Link to="/pecuaria/historial" className="inline-flex min-h-11 items-center text-sm text-campo-600 hover:underline">
          ← Movimientos
        </Link>
        <h1 className="mt-2 text-2xl font-bold sm:text-3xl">Mover entre campos</h1>
        <AvisoRaza />
        <p className="text-sm text-suelo-600">Animales de una estancia a otra, por las dos Mangas. Queda en los movimientos de las dos.</p>
      </div>
      <ErrorList errors={errors} />

      <section className={seccion}>
        <h2 className="font-semibold">1. De dónde salen</h2>
        <label className={etiqueta}>
          Campo de origen
          <select value={origenId ?? ''} onChange={(e) => cambiarOrigen(e.target.value)} className={`${inputClass} mt-1`} aria-label="Campo de origen">
            {campos.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre}
              </option>
            ))}
          </select>
        </label>
        <label className={etiqueta}>
          Potrero
          <select
            value={potreroId}
            onChange={(e) => {
              setPotreroId(e.target.value);
              setLoteId('');
            }}
            required
            className={`${inputClass} mt-1`}
            aria-label="Potrero de origen"
          >
            <option value="">{potreros ? 'Elegí el potrero…' : 'Cargando…'}</option>
            {conAnimales.map((p) => (
              <option key={p.id} value={p.id}>
                {esManga(p) ? `Manga · ${formatNumero(p.stock?.cabezas ?? 0)} cab` : opcionPotrero(p)}
              </option>
            ))}
          </select>
        </label>
        {potrero && (
          <label className={etiqueta}>
            Lote
            <select required value={loteId} onChange={(e) => elegirLote(e.target.value)} className={`${inputClass} mt-1`} aria-label="Lote de origen">
              <option value="">Elegí el lote…</option>
              {potrero.stock.lotes.map((l) => (
                <option key={l.loteId} value={l.loteId}>
                  {l.lote} · {l.categoria} · {formatNumero(l.cabezas)} cab
                </option>
              ))}
            </select>
          </label>
        )}
        {lote && (
          <div className="grid grid-cols-2 gap-3">
            <label className={etiqueta}>
              Cabezas
              <input inputMode="numeric" required value={cabezas} onChange={(e) => setCabezas(e.target.value.replace(/\D/g, ''))} className={`${inputClass} mt-1`} aria-label="Cabezas" />
            </label>
            <label className={etiqueta}>
              Peso de los que van (opcional)
              <input inputMode="decimal" value={peso} onChange={(e) => setPeso(e.target.value)} placeholder="kg" className={`${inputClass} mt-1`} aria-label="Peso promedio" />
            </label>
            {n > lote.cabezas && <p className="col-span-2 text-sm text-red-700">{textoDeMas(lote.cabezas, n)}</p>}
          </div>
        )}
      </section>

      <section className={seccion}>
        <h2 className="font-semibold">2. A dónde van</h2>
        <label className={etiqueta}>
          Campo de destino
          <select
            value={campoDestinoId}
            onChange={(e) => {
              setCampoDestinoId(e.target.value);
              setPotreroDestinoId('');
            }}
            required
            className={`${inputClass} mt-1`}
            aria-label="Campo de destino"
          >
            <option value="">{destinos ? 'Elegí el campo…' : 'Cargando…'}</option>
            {(destinos ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre}
              </option>
            ))}
          </select>
        </label>
        {campoDestino && (
          <label className={etiqueta}>
            Potrero de destino
            <select required value={potreroDestinoId} onChange={(e) => setPotreroDestinoId(e.target.value)} className={`${inputClass} mt-1`} aria-label="Potrero de destino">
              <option value="">Elegí el potrero…</option>
              {llevaManga(campoDestino) && <option value="manga">Quedan en la Manga de {campoDestino.nombre} (después los sacás)</option>}
              {(paraElegir(campoDestino.potreros, raza) ?? []).map((p) => {
                // Wagyu y General nunca juntos (04/12): el de la otra raza, en gris y con el motivo.
                const motivo = motivoRaza(p, lote?.raza);
                return (
                  <option key={p.id} value={p.id} disabled={Boolean(motivo)}>
                    {opcionPotrero(p)}
                    {motivo ? ` — no: ${motivo}` : ''}
                  </option>
                );
              })}
            </select>
          </label>
        )}
      </section>

      <section className={seccion}>
        <h2 className="font-semibold">3. Cómo llegan</h2>
        <p className="text-sm text-suelo-700" data-testid="mismo-lote">
          {lote ? (todos ? `Va el grupo entero: sigue siendo el lote ${lote.lote}.` : `Siguen siendo del lote ${lote.lote}, ahora también en la otra estancia.`) : 'Siguen siendo del mismo lote.'}
        </p>
        <label className={etiqueta}>
          Categoría al llegar
          <select value={categoriaId} onChange={(e) => setCategoriaId(e.target.value)} aria-label="Categoría al llegar" className={`${inputClass} mt-1`}>
            <option value="">Sin cambio{lote ? ` (${lote.categoria})` : ''}</option>
            {categoriasDeRaza(categorias, lote?.raza)
              .filter((c) => c.id !== lote?.categoriaId)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre}
                </option>
              ))}
          </select>
        </label>
      </section>

      <section className={seccion}>
        <h2 className="font-semibold">4. Datos del traslado</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className={etiqueta}>
            Guía (opcional)
            <input value={guia} onChange={(e) => setGuia(e.target.value)} placeholder="Número de guía" className={`${inputClass} mt-1`} aria-label="Guía" />
          </label>
          <label className={etiqueta}>
            Fecha
            <input type="date" required value={fecha} onChange={(e) => setFecha(e.target.value)} className={`${inputClass} mt-1`} aria-label="Fecha" />
          </label>
        </div>
        <label className={etiqueta}>
          Nota (opcional)
          <input value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Por ejemplo: para engorde en La Seda" className={`${inputClass} mt-1`} aria-label="Nota" />
        </label>
      </section>

      {!previa ? (
        <button type="button" disabled={!cuerpo} onClick={verPrevia} className={buttonClass}>
          Ver cómo queda
        </button>
      ) : (
        <section className="space-y-3 rounded-lg border-2 border-campo-300 bg-campo-50 p-4 text-sm">
          <h2 className="font-semibold">Así queda</h2>
          <p>
            <strong>{previa.origen.campo.nombre} · {previa.origen.potrero}</strong>: {formatNumero(previa.origen.antes.cabezas)} →{' '}
            <strong>{formatNumero(previa.origen.despues.cabezas)}</strong> cabezas
          </p>
          <p>
            Llegan <strong>{formatNumero(previa.destino.cabezas)} {previa.destino.categoria}</strong> a{' '}
            <strong>{previa.destino.campo.nombre} · {previa.destino.potrero}</strong>,{' '}
            {previa.destino.loteEntero ? `con su lote (${previa.destino.lote})` : `siguen siendo del lote ${previa.destino.lote}`}.
          </p>
          <div className="flex gap-2">
            <button type="button" disabled={ocupado} onClick={confirmar} className={`${buttonClass} sm:w-auto`}>
              {ocupado ? 'Guardando…' : 'Confirmar'}
            </button>
            <button type="button" onClick={() => setPrevia(null)} className="px-4 text-sm text-suelo-600">
              Cambiar algo
            </button>
          </div>
        </section>
      )}
    </main>
  );
}
