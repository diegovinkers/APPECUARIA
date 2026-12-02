import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { getCategorias, getPotrero, getPotreros, registrarMovimiento, vistaPreviaMovimiento } from '../api/pecuaria';
import { getErrorMessages } from '../api/axios';
import { ErrorList, Notice, buttonClass, inputClass } from '../components/ui';
import { ElegirTamano } from '../components/PartidasLote';
import { UsoBadge, cabezasPorCategoria, formatNumero } from '../components/pecuaria';
import { PastoSelector } from '../components/PastoSelector';
import { EsqueletoFicha } from '../components/Esqueleto';
import { esManga, rutaDespues, siguienteEnManga, textoSigue, textoSigueAbierta } from '../components/manga';

const hoy = () => new Date().toLocaleDateString('sv-SE');
const aNumero = (texto) => (String(texto).trim() === '' ? null : Number(String(texto).replace(',', '.')));
const ordenNatural = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });
const etiqueta = 'block text-sm text-suelo-600';

// Mover animales de un lote: a otro lote (toman su categoría), a un lote
// nuevo, o el lote entero a otro potrero. Antes de confirmar se ve cómo
// quedan los dos potreros.
// Con ?destete=1 (desde el "+" → Destete, eventos 20/11): el lote es el de
// los terneros; se elige el lote de las madres (en el mismo potrero) y se van
// a otro potrero, con la categoría al llegar opcional.
// Con ?manga=1 (operaciones, fase 3): el primer paso por la Manga. Van a la
// Manga de la estancia (no se elige el destino); &operacion= suma a una
// abierta; &sigue= dice qué se hace después, ya en la Manga.
// Desde la Manga (el lote está en ella): el destino puede ser la misma Manga
// (apartar ahí: un lote nuevo o cambiar la categoría).
export default function MoverPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const porManga = params.get('manga') === '1';
  const operacionId = Number(params.get('operacion')) || null;
  const sigue = params.get('sigue');
  const potreroId = Number(params.get('potrero'));
  const loteId = Number(params.get('lote'));
  // Desde el "+" → Cambio de categoría: el lote entero, en el mismo potrero.
  const cambioCategoria = params.get('cambio') === 'categoria';
  const destete = params.get('destete') === '1';
  const [madresId, setMadresId] = useState('');

  const [origen, setOrigen] = useState(null);
  const [potreros, setPotreros] = useState([]);
  const [categorias, setCategorias] = useState([]);
  const [destino, setDestino] = useState(null);
  const [errors, setErrors] = useState([]);

  const [cabezas, setCabezas] = useState('');
  const [peso, setPeso] = useState('');
  const [destinoId, setDestinoId] = useState('');
  const [modo, setModo] = useState('');
  const [loteDestinoId, setLoteDestinoId] = useState('');
  const [nuevoNombre, setNuevoNombre] = useState('');
  const [nuevaCategoriaId, setNuevaCategoriaId] = useState('');
  const [categoriaEntero, setCategoriaEntero] = useState('');
  const [fecha, setFecha] = useState(hoy());
  const [nota, setNota] = useState('');
  // Pasto (opcional, 26/11): cómo quedó el potrero que dejan y cómo está al que llegan.
  const [pastoOrigen, setPastoOrigen] = useState('');
  const [pastoDestino, setPastoDestino] = useState('');
  const [previa, setPrevia] = useState(null);
  // Partidas (fase 2): de cuáles salen, a mano ({ partidaId: '10' }) o null (proporcional).
  const [reparto, setReparto] = useState(null);
  const [delLote, setDelLote] = useState(null);
  // El aparte (fase 2, paso 5): punta / medio / cola de lo que sale y de lo que queda.
  const [aparteSale, setAparteSale] = useState('');
  const [aparteQueda, setAparteQueda] = useState('');
  const [problema, setProblema] = useState(null);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    (async () => {
      const [{ data: p }, { data: cats }] = await Promise.all([getPotrero(potreroId), getCategorias()]);
      setOrigen(p);
      setCategorias(cats.filter((c) => c.activo));
      if (destete) {
        // Las madres: el primer lote de hembras del potrero (que no sea el de los terneros).
        const sexo = new Map(cats.map((c) => [c.id, c.sexo]));
        const otros = (p.stock?.lineas ?? []).filter((l) => l.loteId !== loteId && sexo.get(l.categoriaId) !== 'MACHO');
        const madres = otros.find((l) => sexo.get(l.categoriaId) === 'HEMBRA') ?? otros[0];
        if (madres) setMadresId(String(madres.loteId));
      }
      const elegido = p.stock?.lineas.find((l) => l.loteId === loteId);
      if (cambioCategoria && elegido) {
        setCabezas(String(elegido.cabezas));
        setDestinoId(String(p.id));
      }
      const { data: lista } = await getPotreros(p.campoId);
      setPotreros([...lista].sort((a, b) => ordenNatural.compare(a.nombre, b.nombre)));
    })().catch((error) => setErrors(getErrorMessages(error, 'No se pudo cargar el lote')));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [potreroId]);

  const lote = origen?.stock?.lineas.find((l) => l.loteId === loteId);
  const n = Number.parseInt(cabezas, 10) || 0;
  const partidasAMano = repartoListo(reparto, n);
  const todos = lote && n === lote.cabezas;

  // Al elegir el destino, se cargan sus lotes y se propone el modo más común.
  useEffect(() => {
    if (!destinoId) return setDestino(null);
    getPotrero(destinoId)
      .then(({ data }) => setDestino(data))
      .catch((error) => setErrors(getErrorMessages(error, 'No se pudo cargar el potrero de destino')));
  }, [destinoId]);

  const lotesDestino = useMemo(() => (destino?.stock?.lineas ?? []).filter((l) => l.loteId !== loteId), [destino, loteId]);
  const mismoPotrero = destino && origen && destino.id === origen.id;
  const desdeManga = esManga(origen);
  // El pasto se pide al cambiar de potrero, y no en los corrales ni en los feedlots.
  const pideOrigen = porManga ? Boolean(origen?.llevaPasto) : Boolean(destino && !mismoPotrero && modo !== 'CATEGORIA' && origen?.llevaPasto);
  const pideDestino = !porManga && Boolean(destino && !mismoPotrero && modo !== 'CATEGORIA' && destino?.llevaPasto);

  // Qué se propone primero (docs/LOGISTICA_MOVIMIENTOS.md §2): si en el
  // destino hay una parte del mismo lote, sumarse a ella; si no hay lotes y es
  // una parte, que siga siendo el mismo lote ("MISMO": NUEVO con mismoLote).
  useEffect(() => {
    if (!destino || !lote) return;
    const deLaFamilia = lotesDestino.find((l) => l.familiaId === lote.familiaId && l.categoriaId === lote.categoriaId);
    if (cambioCategoria && mismoPotrero && todos) {
      setModo('CATEGORIA');
      setCategoriaEntero('');
    } else if (destete && !lotesDestino.length) {
      // Los terneros forman su lote (o se va el lote entero): no siguen siendo "el mismo lote".
      setModo(todos ? 'ENTERO' : 'NUEVO');
    } else if (deLaFamilia || lotesDestino.length) {
      setModo('SUMAR');
      setLoteDestinoId(String((deLaFamilia ?? lotesDestino[0]).loteId));
    } else if (mismoPotrero) {
      setModo('NUEVO');
    } else {
      setModo(todos ? 'ENTERO' : 'MISMO');
    }
    setNuevaCategoriaId(String(lote.categoriaId));
    // Solo al cambiar de destino.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [destino]);

  // "Sigue siendo el mismo lote" es para una parte: si van todas, el lote entero.
  useEffect(() => {
    if (modo === 'MISMO' && todos) setModo('ENTERO');
    if (destete && modo === 'NUEVO' && todos && destino) setModo('ENTERO');
    if (destete && modo === 'ENTERO' && !todos) setModo('NUEVO');
  }, [modo, todos, destete, destino]);

  const cuerpo = useMemo(() => {
    // Por la Manga: el servidor elige el destino (la Manga) y el modo.
    if (porManga) {
      if (!lote || n < 1) return null;
      return {
        fecha,
        loteOrigenId: loteId,
        cabezas: n,
        pesoPromedioKg: aNumero(peso),
        nota,
        porManga: true,
        ...(operacionId && { operacionId }),
        ...(pideOrigen && pastoOrigen && { pastoOrigen }),
      };
    }
    if (!lote || !destinoId || !modo || n < 1) return null;
    const base = {
      fecha,
      loteOrigenId: loteId,
      cabezas: n,
      pesoPromedioKg: aNumero(peso),
      destinoPotreroId: Number(destinoId),
      modo,
      nota,
      ...(destete && { destete: true, ...(madresId && { loteMadresId: Number(madresId) }) }),
      ...(pideOrigen && pastoOrigen && { pastoOrigen }),
      ...(pideDestino && pastoDestino && { pastoDestino }),
      ...(partidasAMano && { partidas: partidasAMano }),
    };
    const aparte = {
      ...(aparteSale && modo !== 'SUMAR' && modo !== 'CATEGORIA' && { sale: aparteSale }),
      ...(aparteQueda && !todos && modo !== 'CATEGORIA' && { queda: aparteQueda }),
    };
    if (Object.keys(aparte).length) base.aparte = aparte;
    if (destete && !madresId) return null;
    if (modo === 'MISMO') return { ...base, modo: 'NUEVO', mismoLote: true };
    if (modo === 'SUMAR') return loteDestinoId ? { ...base, loteDestinoId: Number(loteDestinoId) } : null;
    if (modo === 'NUEVO') return nuevaCategoriaId ? { ...base, nuevoLote: { nombre: nuevoNombre, categoriaId: Number(nuevaCategoriaId) } } : null;
    if (modo === 'CATEGORIA') return categoriaEntero ? { ...base, categoriaId: Number(categoriaEntero) } : null;
    return { ...base, ...(categoriaEntero && { categoriaId: Number(categoriaEntero) }) };
  }, [lote, destinoId, modo, n, fecha, loteId, peso, nota, loteDestinoId, nuevoNombre, nuevaCategoriaId, categoriaEntero, destete, madresId, pideOrigen, pideDestino, pastoOrigen, pastoDestino, porManga, operacionId, partidasAMano, aparteSale, aparteQueda, todos]);

  // Si cambia el lote o cuántas salen, el reparto a mano se vuelve a elegir.
  useEffect(() => {
    setReparto(null);
    setDelLote(null);
  }, [loteId, n]);
  useEffect(() => {
    if (previa?.partidas) setDelLote(previa.partidas.delLote);
    else if (previa) setDelLote(null);
  }, [previa]);

  // Vista previa: se pide de nuevo cada vez que cambia el formulario.
  useEffect(() => {
    setPrevia(null);
    setProblema(null);
    if (!cuerpo) return;
    const t = setTimeout(() => {
      vistaPreviaMovimiento(cuerpo)
        .then(({ data }) => setPrevia(data))
        .catch((error) => setProblema(getErrorMessages(error, 'No se pudo calcular el movimiento')[0]));
    }, 350);
    return () => clearTimeout(t);
  }, [cuerpo]);

  async function confirmar() {
    setOcupado(true);
    try {
      const { data } = await registrarMovimiento(cuerpo);
      const m = data.movimiento;
      const op = data.operacion;
      if (porManga) {
        // Ya en la Manga: lo que se eligió en el "+", o la ficha de la operación.
        const siguiente = siguienteEnManga(sigue, { mangaId: m.potreroDestinoId, loteId: m.loteDestinoId });
        const avisoManga = `En la Manga: ${formatNumero(m.cabezas)} ${m.categoriaOrigen} (Operación #${op.id}). ${textoSigue(sigue)}`.trim();
        navigate(siguiente ?? rutaDespues(op, `/pecuaria/potreros/${potreroId}`), { state: { aviso: avisoManga } });
        return;
      }
      const hecho =
        m.tipo === 'DESTETE'
          ? `Destete registrado: ${m.cabezas} ${m.categoriaOrigen} al lote ${m.loteDestino} (${m.potreroDestino}); madres: ${m.loteMadres}.`
          : m.modo === 'CATEGORIA'
            ? `Categoría cambiada: el lote ${m.loteOrigen} pasa de ${m.categoriaOrigen} a ${m.categoriaDestino}.`
            : `Movimiento registrado: ${m.cabezas} ${m.categoriaOrigen} al lote ${m.loteDestino} (${m.potreroDestino}).`;
      const aviso = [hecho, textoSigueAbierta(op)].filter(Boolean).join(' ');
      // Desde la Manga, la ficha del potrero al que fueron (o la de la operación).
      navigate(rutaDespues(op, `/pecuaria/potreros/${desdeManga ? m.potreroDestinoId : potreroId}`), { state: { aviso } });
    } catch (error) {
      setErrors(getErrorMessages(error, 'No se pudo registrar el movimiento'));
      setOcupado(false);
    }
  }

  if (!origen || !lote) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-6">
        <ErrorList errors={errors} />
        {!errors.length && (origen ? <p className="text-suelo-600">Ese lote ya no está en este potrero.</p> : <EsqueletoFicha testId="esqueleto-ficha" />)}
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-6 sm:py-10">
      <Link to={`/pecuaria/potreros/${potreroId}`} className="text-sm text-campo-600 hover:underline">
        ← {origen.nombre}
      </Link>
      {location.state?.aviso && (
        <div className="mt-3">
          <Notice>{location.state.aviso}</Notice>
        </div>
      )}
      <h1 className="mb-1 mt-2 text-3xl font-bold">
        {porManga ? 'Llevar a la Manga' : destete ? 'Destete' : cambioCategoria ? (desdeManga ? 'Cambiar categoría en la Manga' : 'Cambiar categoría') : desdeManga ? 'Sacar de la Manga' : 'Mover animales'}
      </h1>
      <p className="mb-6 text-suelo-600">
        Lote <strong className="text-suelo-800">{lote.lote}</strong> · {lote.categoria} · {formatNumero(lote.cabezas)} cab
        {lote.pesoPromedioKg ? ` · ${formatNumero(lote.pesoPromedioKg)} kg` : ''} · potrero {origen.nombre}
      </p>
      <ErrorList errors={errors} />

      {destete && (
        <section className="mb-4 space-y-2 rounded-lg border border-sky-200 bg-sky-50/50 p-4" aria-label="Las madres">
          <h2 className="font-semibold">Las madres</h2>
          <p className="text-sm text-suelo-600">Se quedan en {origen.nombre}; queda anotado de qué lote son los terneros.</p>
          <select value={madresId} onChange={(e) => setMadresId(e.target.value)} required className={inputClass} aria-label="Lote de las madres">
            <option value="">Elegí el lote de las madres…</option>
            {(origen.stock?.lineas ?? [])
              .filter((l) => l.loteId !== loteId)
              .map((l) => (
                <option key={l.loteId} value={l.loteId}>
                  {l.lote} · {l.categoria} · {formatNumero(l.cabezas)} cab
                </option>
              ))}
          </select>
        </section>
      )}

      <section className="space-y-4 rounded-lg border border-suelo-200 p-4">
        <h2 className="font-semibold">{destete ? '1. Cuántos terneros se destetan' : '1. Cuántos salen'}</h2>
        <div className="grid grid-cols-2 gap-3">
          <label className={etiqueta}>
            Cabezas
            <div className="mt-1 flex gap-2">
              <input
                inputMode="numeric"
                required
                value={cabezas}
                onChange={(e) => setCabezas(e.target.value.replace(/\D/g, ''))}
                className={inputClass}
                aria-label="Cabezas a mover"
              />
              <button type="button" onClick={() => setCabezas(String(lote.cabezas))} className="rounded-md bg-suelo-200 px-3 text-sm text-suelo-900">
                Todas
              </button>
            </div>
          </label>
          <label className={etiqueta}>
            Peso de los que salen (opcional)
            <input
              inputMode="decimal"
              value={peso}
              onChange={(e) => setPeso(e.target.value)}
              placeholder={lote.pesoPromedioKg ? `${formatNumero(lote.pesoPromedioKg)} (promedio)` : 'kg'}
              className={`${inputClass} mt-1`}
              aria-label="Peso promedio de los que salen"
            />
          </label>
        </div>
        {n > lote.cabezas && <p className="text-sm text-red-700">El lote tiene {formatNumero(lote.cabezas)} cabezas.</p>}
      </section>

      {porManga && (
        <section className="mt-4 space-y-1 rounded-lg border border-trigo-400 bg-trigo-100 p-4" aria-label="A la Manga">
          <h2 className="font-semibold">2. Van a la Manga{origen.campo?.nombre ? ` de ${origen.campo.nombre}` : ''}</h2>
          <p className="text-sm text-suelo-700">
            {operacionId ? `Se suman a la operación #${operacionId}.` : 'Empieza una operación nueva.'}{' '}
            {n > 0 && n < lote.cabezas ? `Van ${formatNumero(n)} de ${formatNumero(lote.cabezas)}: los que van forman un lote nuevo, con su número.` : 'Va el lote entero.'}
          </p>
          {sigue && <p className="text-sm text-suelo-600">Después: {textoSigue(sigue).replace(/^Ahora, /, '')}</p>}
        </section>
      )}

      {!porManga && (
      <section className="mt-4 space-y-4 rounded-lg border border-suelo-200 p-4">
        <h2 className="font-semibold">2. A dónde van</h2>
        <select value={destinoId} onChange={(e) => setDestinoId(e.target.value)} required className={inputClass} aria-label="Potrero de destino">
          <option value="">Elegí el potrero de destino…</option>
          {desdeManga && !destete && <option value={origen.id}>Manga (apartar acá)</option>}
          {potreros
            .filter((p) => !destete || p.id !== origen.id)
            .map((p) => (
            <option key={p.id} value={p.id}>
              {p.nombre}
              {p.id === origen.id ? ' (este mismo)' : ''} · {cabezasPorCategoria(p.stock?.lotes)} · {p.usoActual?.nombre ?? 'sin uso'}
            </option>
            ))}
        </select>

        {destino && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-sm text-suelo-600">
              <UsoBadge uso={destino.usoActual} />
              {destino.stock?.cabHa != null && <span>{formatNumero(destino.stock.cabHa, 2)} cab/ha hoy</span>}
            </div>

            {lotesDestino.map((l) => (
              <Opcion
                key={l.loteId}
                activa={modo === 'SUMAR' && loteDestinoId === String(l.loteId)}
                onElegir={() => {
                  setModo('SUMAR');
                  setLoteDestinoId(String(l.loteId));
                }}
              >
                Sumar al lote <strong>{l.lote}</strong>
                <span className="block text-xs text-suelo-600">
                  {l.familiaId === lote.familiaId && <span className="text-campo-700">salió del mismo lote · </span>}
                  {l.categoria} · {formatNumero(l.cabezas)} cab
                  {l.categoriaId !== lote.categoriaId && (
                    <span className="text-amber-800"> — ojo: los {lote.categoria} que llegan pasan a ser {l.categoria}</span>
                  )}
                </span>
              </Opcion>
            ))}

            {!todos && !mismoPotrero && !destete && (
              <Opcion activa={modo === 'MISMO'} onElegir={() => setModo('MISMO')}>
                Separar como lote nuevo
                <span className="block text-xs text-suelo-600">
                  {lote.categoria} · lleva su propio número y queda anotado que sale de{' '}
                  {lote.lote}
                </span>
              </Opcion>
            )}

            <Opcion activa={modo === 'NUEVO'} onElegir={() => setModo('NUEVO')}>
              Formar un lote nuevo
              <span className="block text-xs text-suelo-600">{destete ? 'El lote de los destetados: con nombre y categoría (por ejemplo, Terneros)' : 'Con nombre y categoría propios'}</span>
            </Opcion>
            {modo === 'NUEVO' && (
              <div className="grid gap-2 pl-2 sm:grid-cols-2">
                <input
                  value={nuevoNombre}
                  onChange={(e) => setNuevoNombre(e.target.value)}
                  placeholder={`Nombre (si no, "${destino.nombre} · categoría")`}
                  className={inputClass}
                  aria-label="Nombre del lote nuevo"
                />
                <select value={nuevaCategoriaId} onChange={(e) => setNuevaCategoriaId(e.target.value)} className={inputClass} aria-label="Categoría del lote nuevo">
                  {categorias.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nombre}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {todos && mismoPotrero && !destete && (
              <>
                <Opcion
                  activa={modo === 'CATEGORIA'}
                  onElegir={() => {
                    setModo('CATEGORIA');
                    setCategoriaEntero('');
                  }}
                >
                  Cambiar la categoría del lote
                  <span className="block text-xs text-suelo-600">Se queda en {destino.nombre}; queda registrado como movimiento</span>
                </Opcion>
                {modo === 'CATEGORIA' && (
                  <label className={`${etiqueta} pl-2`}>
                    Categoría nueva
                    <select required value={categoriaEntero} onChange={(e) => setCategoriaEntero(e.target.value)} className={`${inputClass} mt-1`}>
                      <option value="">Elegí la categoría…</option>
                      {categorias
                        .filter((c) => c.id !== lote.categoriaId)
                        .map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.nombre}
                          </option>
                        ))}
                    </select>
                  </label>
                )}
              </>
            )}

            {todos && !mismoPotrero && (
              <>
                <Opcion activa={modo === 'ENTERO'} onElegir={() => setModo('ENTERO')}>
                  Mover el lote entero
                  <span className="block text-xs text-suelo-600">Sigue siendo el lote {lote.lote}, ahora en {destino.nombre}</span>
                </Opcion>
                {modo === 'ENTERO' && (
                  <label className={`${etiqueta} pl-2`}>
                    Categoría al llegar
                    <select value={categoriaEntero} onChange={(e) => setCategoriaEntero(e.target.value)} className={`${inputClass} mt-1`}>
                      <option value="">Sin cambio ({lote.categoria})</option>
                      {categorias
                        .filter((c) => c.id !== lote.categoriaId)
                        .map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.nombre}
                          </option>
                        ))}
                    </select>
                  </label>
                )}
              </>
            )}
          </div>
        )}
      </section>
      )}

      {(pideOrigen || pideDestino) && (
        <section className="mt-4 space-y-3 rounded-lg border border-suelo-200 p-4" aria-label="Pasto">
          <h2 className="font-semibold">
            3. Pasto <span className="text-sm font-normal text-suelo-500">(opcional)</span>
          </h2>
          {pideOrigen && (
            <div>
              <p className="mb-1 text-sm text-suelo-600">
                Cómo queda <strong className="text-suelo-800">{origen.nombre}</strong>, al salir
              </p>
              <PastoSelector valor={pastoOrigen} onCambiar={setPastoOrigen} etiqueta={`Pasto en ${origen.nombre} al salir`} />
            </div>
          )}
          {pideDestino && (
            <div>
              <p className="mb-1 text-sm text-suelo-600">
                Cómo está <strong className="text-suelo-800">{destino.nombre}</strong>, al entrar
              </p>
              <PastoSelector valor={pastoDestino} onCambiar={setPastoDestino} etiqueta={`Pasto en ${destino.nombre} al entrar`} />
            </div>
          )}
        </section>
      )}

      <section className="mt-4 grid gap-3 rounded-lg border border-suelo-200 p-4 sm:grid-cols-2">
        <label className={etiqueta}>
          Fecha
          <input type="date" required value={fecha} max={hoy()} onChange={(e) => setFecha(e.target.value)} className={`${inputClass} mt-1`} />
        </label>
        <label className={etiqueta}>
          Motivo (opcional)
          <input value={nota} onChange={(e) => setNota(e.target.value)} maxLength={255} placeholder="Por ejemplo: los más pesados" className={`${inputClass} mt-1`} />
        </label>
      </section>

      {!porManga && modo && modo !== 'CATEGORIA' && (
        <section className="mt-4 space-y-2" aria-label="Aparte">
          <p className="text-sm font-medium text-suelo-700">¿Es un aparte? (opcional)</p>
          {modo !== 'SUMAR' && (
            <div className="space-y-1">
              <p className="text-xs text-suelo-600">Los que salen</p>
              <ElegirTamano valor={aparteSale} onCambiar={setAparteSale} etiqueta="Aparte de los que salen" />
            </div>
          )}
          {!todos && (
            <div className="space-y-1">
              <p className="text-xs text-suelo-600">Los que quedan</p>
              <ElegirTamano valor={aparteQueda} onCambiar={setAparteQueda} etiqueta="Aparte de los que quedan" />
            </div>
          )}
        </section>
      )}

      {problema && <p className="mt-4 rounded-md bg-amber-500/15 px-3 py-2 text-sm text-amber-900">{problema}</p>}
      {previa?.avisos?.map((a) => (
        <div key={a} className="mt-3">
          <Notice>{a}</Notice>
        </div>
      ))}
      {previa?.pasto && (
        <p className="mt-3 text-sm text-suelo-700" data-testid="pasto-previa">
          Pasto: {[previa.pasto.salida && `${previa.pasto.salida} al salir`, previa.pasto.entrada && `${previa.pasto.entrada} al entrar`].filter(Boolean).join(' · ')}
        </p>
      )}
      {delLote && (
        <PartidasQueSalen
          texto={previa?.partidas?.texto}
          delLote={delLote}
          n={n}
          reparto={reparto}
          onCambiar={setReparto}
        />
      )}
      {previa && <Impacto previa={previa} />}

      <button type="button" disabled={!previa || ocupado || (reparto && !partidasAMano)} onClick={confirmar} className={`${buttonClass} mt-6`}>
        {ocupado ? 'Registrando…' : porManga ? 'Llevar a la Manga' : destete ? 'Confirmar destete' : 'Confirmar movimiento'}
      </button>
    </main>
  );
}

// El reparto a mano, listo para mandar si suma lo que sale: [{ partidaId, cabezas }].
export function repartoListo(reparto, n) {
  if (!reparto) return null;
  const lista = Object.entries(reparto)
    .map(([partidaId, v]) => ({ partidaId: Number(partidaId), cabezas: Number.parseInt(v, 10) || 0 }))
    .filter((p) => p.cabezas > 0);
  const suma = lista.reduce((t, p) => t + p.cabezas, 0);
  return lista.length && suma === n ? lista : null;
}

// De qué partidas salen (fase 2): solo si el lote tiene varias. Lo propuesto es
// proporcional (con "≈"); "Elegir de cuáles" deja ponerlo a mano.
function PartidasQueSalen({ texto, delLote, n, reparto, onCambiar }) {
  const suma = reparto ? Object.values(reparto).reduce((t, v) => t + (Number.parseInt(v, 10) || 0), 0) : 0;
  return (
    <section className="mt-3 rounded-md border border-suelo-200 p-3 text-sm" data-testid="partidas-salen">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-suelo-700">{texto ?? 'De qué partidas salen'}</p>
        <button type="button" onClick={() => onCambiar(reparto ? null : {})} className="text-campo-700 hover:underline">
          {reparto ? 'Repartir solo' : 'Elegir de cuáles'}
        </button>
      </div>
      {reparto && (
        <div className="mt-2 space-y-2">
          {delLote.map((p) => (
            <label key={p.id} className="flex items-center justify-between gap-3">
              <span>
                {p.texto}
                <span className="block text-xs text-suelo-500">
                  hay {p.estimado ? '≈' : ''}
                  {formatNumero(p.cabezas)}
                </span>
              </span>
              <input
                type="number"
                min="0"
                max={p.cabezas}
                inputMode="numeric"
                value={reparto[p.id] ?? ''}
                onChange={(e) => onCambiar({ ...reparto, [p.id]: e.target.value })}
                aria-label={`Cuántas salen de: ${p.texto}`}
                className={`${inputClass} w-24 text-right`}
              />
            </label>
          ))}
          <p className={suma === n ? 'text-campo-700' : 'text-amber-800'}>
            Suman {formatNumero(suma)} de {formatNumero(n)}
          </p>
        </div>
      )}
    </section>
  );
}

function Opcion({ activa, onElegir, children }) {
  return (
    <button
      type="button"
      onClick={onElegir}
      aria-pressed={activa}
      className={`w-full rounded-md border px-3 py-2 text-left text-sm ${activa ? 'border-campo-500 bg-campo-50' : 'border-suelo-300 hover:border-suelo-400'}`}
    >
      {children}
    </button>
  );
}

// Cómo quedan los potreros: antes → después.
function Impacto({ previa }) {
  const lados = [
    ['Origen', previa.origen],
    ...(previa.destino ? [['Destino', previa.destino]] : []),
  ];
  const cambio = (a, d, decimales = 0) =>
    a === d ? formatNumero(d, decimales) : `${formatNumero(a, decimales)} → ${formatNumero(d, decimales)}`;
  return (
    <section className="mt-6">
      <h2 className="mb-2 font-semibold">Cómo quedan</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        {lados.map(([titulo, l]) => (
          <div key={titulo} className="rounded-lg border border-suelo-200 bg-superficie p-4 text-sm">
            <p className="text-xs uppercase text-suelo-600">{titulo}</p>
            <p className="mb-2 text-lg font-semibold">{l.potrero}</p>
            <p>Cabezas: <strong>{cambio(l.antes.cabezas, l.despues.cabezas)}</strong></p>
            <p>Cab/ha: <strong>{l.despues.cabHa == null ? '—' : cambio(l.antes.cabHa, l.despues.cabHa, 2)}</strong></p>
            <ul className="mt-2 text-suelo-600">
              {l.lineas.map((x) => (
                <li key={x.loteId ?? 'nuevo'}>
                  {x.lote}: {formatNumero(x.cabezas)} {x.categoria}
                  {x.pesoPromedioKg ? ` · ${formatNumero(x.pesoPromedioKg, 1)} kg` : ''}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}
