import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { getCategorias, getPotrero, getPotreros, registrarMovimiento, vistaPreviaMovimiento } from '../api/pecuaria';
import { getErrorMessages } from '../api/axios';
import { BotonCancelar, ErrorList, Notice, buttonClass, inputClass } from '../components/ui';
import { ElegirTamano } from '../components/PartidasLote';
import { UsoBadge, cabezasPorCategoria, formatNumero, textoDeMas } from '../components/pecuaria';
import { categoriasDeRaza, motivoRaza, paraElegir } from '../components/razas';
import { useRaza } from '../context/RazaContext';
import { PastoSelector } from '../components/PastoSelector';
import { EsqueletoFicha } from '../components/Esqueleto';
import { esManga, rutaDespues, siguienteEnManga, textoSigue, textoSigueAbierta } from '../components/manga';
import AvisoRaza from '../components/AvisoRaza';
import useBorrador, { useBorradorARestaurar } from '../hooks/useBorrador';
import { nombreLote } from '../components/lotes';

const hoy = () => new Date().toLocaleDateString('sv-SE');
const aNumero = (texto) => (String(texto).trim() === '' ? null : Number(String(texto).replace(',', '.')));
const ordenNatural = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });
const etiqueta = 'block text-sm text-suelo-600';

// Mover animales de un lote (lotes en grupos, 02/12): los que van siguen
// siendo del mismo lote, como un grupo en el destino (o el grupo entero se
// muda). Un movimiento nunca crea un lote ni junta dos lotes; si en el destino
// hay un grupo igual del mismo lote, el servidor los junta solo. La categoría
// de los que van se puede cambiar. Antes de confirmar se ve cómo quedan los
// dos potreros.
// Con ?destete=1 (desde el "+" → Destete, eventos 20/11): el lote es el de
// los terneros; se elige el lote de las madres (en el mismo potrero) y se van
// a otro potrero, con la categoría al llegar opcional.
// Con ?manga=1 (operaciones, fase 3): el primer paso por la Manga. Van a la
// Manga de la estancia (no se elige el destino); &operacion= suma a una
// abierta; &sigue= dice qué se hace después, ya en la Manga.
// Desde la Manga (el lote está en ella): el destino puede ser la misma Manga
// (apartar ahí cambiando la categoría).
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
  // Lo que se estaba cargando, si se volvió con "Seguir" (borrador, 11/12).
  const guardado = useBorradorARestaurar();
  const [madresId, setMadresId] = useState(guardado?.madresId ?? '');

  const { raza } = useRaza();
  const [origen, setOrigen] = useState(null);
  const [potreros, setPotreros] = useState([]);
  const [categorias, setCategorias] = useState([]);
  const [destino, setDestino] = useState(null);
  const [errors, setErrors] = useState([]);

  const [cabezas, setCabezas] = useState(guardado?.cabezas ?? '');
  const [peso, setPeso] = useState(guardado?.peso ?? '');
  const [destinoId, setDestinoId] = useState(guardado?.destinoId ?? '');
  // La categoría de los que van ('' = la del lote).
  const [categoriaNueva, setCategoriaNueva] = useState(guardado?.categoriaNueva ?? '');
  const [fecha, setFecha] = useState(guardado?.fecha ?? hoy());
  const [nota, setNota] = useState(guardado?.nota ?? '');
  // Pasto (opcional, 26/11): cómo quedó el potrero que dejan y cómo está al que llegan.
  const [pastoOrigen, setPastoOrigen] = useState(guardado?.pastoOrigen ?? '');
  const [pastoDestino, setPastoDestino] = useState(guardado?.pastoDestino ?? '');
  const [previa, setPrevia] = useState(null);
  // Partidas (fase 2): de cuáles salen, a mano ({ partidaId: '10' }) o null (proporcional).
  const [reparto, setReparto] = useState(null);
  const [delLote, setDelLote] = useState(null);
  // El aparte (fase 2, paso 5): punta / medio / cola de lo que sale y de lo que queda.
  const [aparteSale, setAparteSale] = useState(guardado?.aparteSale ?? '');
  const [aparteQueda, setAparteQueda] = useState(guardado?.aparteQueda ?? '');
  const [problema, setProblema] = useState(null);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    (async () => {
      const [{ data: p }, { data: cats }] = await Promise.all([getPotrero(potreroId), getCategorias()]);
      setOrigen(p);
      setCategorias(cats.filter((c) => c.activo));
      if (destete && !guardado) {
        // Las madres: el primer lote de hembras del potrero (que no sea el de los terneros).
        const sexo = new Map(cats.map((c) => [c.id, c.sexo]));
        const otros = (p.stock?.lineas ?? []).filter((l) => l.loteId !== loteId && sexo.get(l.categoriaId) !== 'MACHO');
        const madres = otros.find((l) => sexo.get(l.categoriaId) === 'HEMBRA') ?? otros[0];
        if (madres) setMadresId(String(madres.loteId));
      }
      const elegido = p.stock?.lineas.find((l) => l.loteId === loteId);
      // El cambio de categoría arranca con las cabezas vacías: se cuentan
      // (revisión del 11/12).
      if (cambioCategoria && elegido && !guardado) setDestinoId(String(p.id));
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
  // El modo sale solo de lo elegido: el grupo entero a otro potrero (ENTERO),
  // una parte (MISMO: NUEVO con mismoLote, un grupo del mismo lote) o, en el
  // mismo potrero, cambiar la categoría (de todos o de una parte).
  const modo = modoDe({ destino, mismoPotrero, todos });
  // El pasto se pide al cambiar de potrero, y no en los corrales ni en los feedlots.
  const pideOrigen = porManga ? Boolean(origen?.llevaPasto) : Boolean(destino && !mismoPotrero && modo !== 'CATEGORIA' && origen?.llevaPasto);
  const pideDestino = !porManga && Boolean(destino && !mismoPotrero && modo !== 'CATEGORIA' && destino?.llevaPasto);

  const enDestino = useMemo(() => juntosEnDestino(lotesDestino, lote, categoriaNueva), [lotesDestino, lote, categoriaNueva]);

  const cuerpo = useMemo(() => {
    // Por la Manga: el servidor elige el destino (la Manga) y el modo.
    if (porManga) {
      if (!lote || n < 1 || n > lote.cabezas) return null;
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
    // Con más cabezas que las del lote, solo el aviso de una línea (sin la
    // vista previa ni el error del servidor: revisión del 11/12).
    if (!lote || !destinoId || !modo || n < 1 || n > lote.cabezas) return null;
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
      ...(aparteSale && modo !== 'CATEGORIA' && { sale: aparteSale }),
      ...(aparteQueda && !todos && modo !== 'CATEGORIA' && { queda: aparteQueda }),
    };
    if (Object.keys(aparte).length) base.aparte = aparte;
    if (destete && !madresId) return null;
    // En el mismo potrero solo se cambia la categoría: sin una categoría nueva no hay nada que hacer.
    if (mismoPotrero && !categoriaNueva) return null;
    const categoria = categoriaNueva && { categoriaId: Number(categoriaNueva) };
    if (modo === 'MISMO') return { ...base, modo: 'NUEVO', mismoLote: true, ...categoria };
    return { ...base, ...categoria };
  }, [lote, destinoId, modo, n, fecha, loteId, peso, nota, categoriaNueva, mismoPotrero, destete, madresId, pideOrigen, pideDestino, pastoOrigen, pastoDestino, porManga, operacionId, partidasAMano, aparteSale, aparteQueda, todos]);

  // Al cambiar de destino o de cuántos van, la categoría vuelve a la del lote
  // (no al abrir: si se siguió un borrador, la categoría ya viene puesta).
  const destinoAntes = useRef(destinoId);
  useEffect(() => {
    if (destinoAntes.current === destinoId) return;
    destinoAntes.current = destinoId;
    setCategoriaNueva('');
  }, [destinoId]);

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

  // El borrador (11/12): se guarda en el celular mientras se completa.
  const { borrar } = useBorrador({
    tipo: 'mover',
    titulo: [tituloMover({ porManga, destete, cambioCategoria, desdeManga }), lote && nombreLote({ codigo: lote.lote, categoria: lote.categoria, potrero: origen }), n > 0 && `${formatNumero(n)} cab`]
      .filter(Boolean)
      .join(' · '),
    estado: { madresId, cabezas, peso, destinoId, categoriaNueva, fecha, nota, pastoOrigen, pastoDestino, aparteSale, aparteQueda },
    listo: Boolean(origen),
  });
  function cancelar() {
    borrar();
    navigate(`/pecuaria/potreros/${potreroId}`);
  }

  async function confirmar() {
    setOcupado(true);
    try {
      const { data } = await registrarMovimiento(cuerpo);
      borrar();
      const m = data.movimiento;
      const op = data.operacion;
      if (porManga) {
        // Ya en la Manga: lo que se eligió en el "+", o la ficha de la operación.
        const siguiente = siguienteEnManga(sigue, { mangaId: m.potreroDestinoId, loteId: m.loteDestinoId });
        const avisoManga = `En la Manga: ${formatNumero(m.cabezas)} ${m.categoriaOrigen}. ${textoSigue(sigue)}`.trim();
        navigate(siguiente ?? rutaDespues(op, `/pecuaria/potreros/${potreroId}`), { state: { aviso: avisoManga } });
        return;
      }
      const hecho =
        m.tipo === 'DESTETE'
          ? `Destete registrado: ${m.cabezas} ${m.categoriaOrigen} de ${origen.nombre} a ${m.potreroDestino}.`
          : m.modo === 'CATEGORIA' || m.potreroDestinoId === origen.id
            ? `Categoría cambiada: ${m.cabezas} ${m.categoriaOrigen} de ${origen.nombre} pasan a ${m.categoriaDestino}.`
            : `Movimiento registrado: ${m.cabezas} ${m.categoriaOrigen} de ${origen.nombre} a ${m.potreroDestino}.`;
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
      <Link to={`/pecuaria/potreros/${potreroId}`} className="inline-flex min-h-11 items-center text-sm text-campo-600 hover:underline">
        ← {origen.nombre}
      </Link>
      {location.state?.aviso && (
        <div className="mt-3">
          <Notice>{location.state.aviso}</Notice>
        </div>
      )}
      <h1 className="mb-1 mt-2 text-3xl font-bold">{tituloMover({ porManga, destete, cambioCategoria, desdeManga })}</h1>
      <AvisoRaza />
      <p className="mb-6 text-suelo-600">
        <strong className="text-suelo-800">{nombreLote({ categoria: lote.categoria, potrero: origen })}</strong> · {lote.lote} · {formatNumero(lote.cabezas)} cab
        {lote.pesoPromedioKg ? ` · ${formatNumero(lote.pesoPromedioKg)} kg prom.` : ''}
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
                  {nombreLote({ codigo: l.lote, categoria: l.categoria, potrero: origen })} · {formatNumero(l.cabezas)} cab
                </option>
              ))}
          </select>
        </section>
      )}

      <section className="space-y-4 rounded-lg border border-suelo-200 p-4">
        <h2 className="font-semibold">{destete ? '1. ¿Cuántos terneros se destetan?' : cambioCategoria ? '1. ¿Cuántas cambian?' : '1. ¿Cuántas van?'}</h2>
        <div className="grid grid-cols-2 gap-3">
          <label className={etiqueta}>
            Cabezas <span className="text-suelo-500">(hay {formatNumero(lote.cabezas)})</span>
            <div className="mt-1 flex gap-2">
              <input
                inputMode="numeric"
                required
                value={cabezas}
                onChange={(e) => setCabezas(e.target.value.replace(/\D/g, ''))}
                className={inputClass}
                aria-label="Cabezas a mover"
              />
              {/* En el cambio de categoría se cuentan: sin "Todas" (revisión del 11/12). */}
              {!cambioCategoria && (
                <button type="button" onClick={() => setCabezas(String(lote.cabezas))} className="min-h-11 rounded-md bg-suelo-200 px-3 text-sm text-suelo-900">
                  Todas
                </button>
              )}
            </div>
          </label>
          <label className={etiqueta}>
            Peso de los que salen (opcional)
            <input
              inputMode="decimal"
              value={peso}
              onChange={(e) => setPeso(e.target.value)}
              placeholder={lote.pesoPromedioKg ? `${formatNumero(lote.pesoPromedioKg)} kg prom.` : 'kg'}
              className={`${inputClass} mt-1`}
              aria-label="Peso promedio de los que salen"
            />
          </label>
        </div>
        {n > lote.cabezas && <p className="text-sm text-red-700" data-testid="cabezas-de-mas">{textoDeMas(lote.cabezas, n)}</p>}
      </section>

      {porManga && (
        <section className="mt-4 space-y-1 rounded-lg border border-trigo-400 bg-trigo-100 p-4" aria-label="A la Manga">
          <h2 className="font-semibold">2. Van a la Manga{origen.campo?.nombre ? ` de ${origen.campo.nombre}` : ''}</h2>
          <p className="text-sm text-suelo-700">
            {operacionId ? 'Se suman a lo que se está haciendo en la Manga. ' : ''}
            {n > lote.cabezas ? '' : n > 0 && n < lote.cabezas ? `Van ${formatNumero(n)} de ${formatNumero(lote.cabezas)}.` : 'Va el lote entero.'}
          </p>
          {sigue && <p className="text-sm text-suelo-600">Después: {textoSigue(sigue).replace(/^Ahora, /, '')}</p>}
        </section>
      )}

      {!porManga && (
      <section className="mt-4 space-y-4 rounded-lg border border-suelo-200 p-4">
        <h2 className="font-semibold">{cambioCategoria && mismoPotrero ? '2. Categoría nueva' : '2. ¿A dónde van?'}</h2>
        {/* En un cambio de categoría no se van a ningún lado (12/12): sin el potrero. */}
        {!(cambioCategoria && mismoPotrero) && (
        <select value={destinoId} onChange={(e) => setDestinoId(e.target.value)} required className={inputClass} aria-label="Potrero de destino">
          <option value="">Elegí el potrero de destino…</option>
          {desdeManga && !destete && <option value={origen.id}>Manga (apartar acá)</option>}
          {(paraElegir(potreros, raza) ?? [])
            .filter((p) => !destete || p.id !== origen.id)
            .map((p) => {
              // Wagyu y General nunca juntos (04/12): el de la otra raza se ve, en gris y con el motivo.
              const motivo = motivoRaza(p, lote.raza);
              return (
                <option key={p.id} value={p.id} disabled={Boolean(motivo)}>
                  {p.nombre}
                  {p.id === origen.id ? ' (este mismo)' : ''} · {cabezasPorCategoria(p.stock?.lotes)}
                  {motivo ? ` — no: ${motivo}` : ''}
                </option>
              );
            })}
        </select>
        )}

        {destino && (
          <div className="space-y-3">
            {!(cambioCategoria && mismoPotrero) && (
            <div className="flex flex-wrap items-center gap-2 text-sm text-suelo-600">
              <UsoBadge uso={destino.usoActual} />
              {destino.stock?.cabHa != null && <span>{formatNumero(destino.stock.cabHa, 2)} cab/ha hoy</span>}
            </div>
            )}

            {n <= lote.cabezas && (
              <p className="rounded-md bg-campo-50 px-3 py-2 text-sm text-suelo-800" data-testid="mismo-lote">
                {textoQueVa({ lote, n, todos, mismoPotrero, destino, enDestino })}
              </p>
            )}

            <label className={etiqueta}>
              {cambioCategoria && mismoPotrero ? 'Pasan a' : mismoPotrero ? 'Categoría nueva' : 'Categoría de los que van'}
              <select
                value={categoriaNueva}
                onChange={(e) => setCategoriaNueva(e.target.value)}
                required={mismoPotrero}
                className={`${inputClass} mt-1`}
                aria-label={mismoPotrero ? 'Categoría nueva' : 'Categoría de los que van'}
              >
                <option value="">{mismoPotrero ? 'Elegí la categoría…' : `Sin cambio (${lote.categoria})`}</option>
                {categoriasDeRaza(categorias, lote.raza)
                  .filter((c) => c.id !== lote.categoriaId)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nombre}
                    </option>
                  ))}
              </select>
            </label>

            {enDestino.otros.length > 0 && (
              <div className="text-sm text-suelo-600" data-testid="otros-lotes-destino">
                <p>También hay en {destino.nombre}:</p>
                <ul className="mt-1 list-disc pl-5">
                  {enDestino.otros.map((l) => (
                    <li key={l.loteId}>
                      {nombreLote({ codigo: l.lote, categoria: l.categoria, potrero: destino })} · {formatNumero(l.cabezas)} cab
                    </li>
                  ))}
                </ul>
              </div>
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
          <div className="space-y-1">
            <p className="text-xs text-suelo-600">Los que salen</p>
            <ElegirTamano valor={aparteSale} onCambiar={setAparteSale} etiqueta="Aparte de los que salen" />
          </div>
          {!todos && (
            <div className="space-y-1">
              <p className="text-xs text-suelo-600">Los que quedan</p>
              <ElegirTamano valor={aparteQueda} onCambiar={setAparteQueda} etiqueta="Aparte de los que quedan" />
            </div>
          )}
        </section>
      )}

      {problema && (
        <div className="mt-4 rounded-md bg-amber-500/15 px-3 py-2 text-sm text-amber-900">
          <p>{problema}</p>
          {/* Separar dos lotes que estaban juntos: solo por la Manga (P1). */}
          {/por la Manga/.test(problema) && !desdeManga && (
            <Link to={`/pecuaria/mover?potrero=${potreroId}&lote=${loteId}&manga=1`} className="mt-1 inline-block font-medium text-campo-700 hover:underline">
              Llevarlos a la Manga
            </Link>
          )}
        </div>
      )}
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

      {/* Antes de confirmar, una sola frase con lo que va a pasar (12/12). */}
      {previa && (
        <p className="mt-6 text-base font-medium text-suelo-900" data-testid="frase-confirmar">
          {fraseMover({
            n,
            categoria: lote.categoria,
            origen: origen?.nombre,
            destino: destino?.nombre,
            porManga,
            destete,
            mismoPotrero,
            categoriaNueva: categorias.find((c) => String(c.id) === String(categoriaNueva))?.nombre,
            desdeManga,
          })}
        </p>
      )}
      <button type="button" disabled={!previa || ocupado || (reparto && !partidasAMano)} onClick={confirmar} className={`${buttonClass} ${previa ? 'mt-3' : 'mt-6'}`}>
        {ocupado ? 'Guardando…' : botonMover({ porManga, destete, mismoPotrero, categoriaNueva })}
      </button>
      <BotonCancelar onCancelar={cancelar} disabled={ocupado} />
    </main>
  );
}

// El botón dice lo que hace (12/12).
export function botonMover({ porManga, destete, mismoPotrero, categoriaNueva }) {
  if (porManga) return 'Llevar a la Manga';
  if (destete) return 'Guardar destete';
  if (mismoPotrero && categoriaNueva) return 'Guardar cambio de categoría';
  return 'Guardar movimiento';
}

// "Vas a mover 45 Vacas invernar de 46 a 46.1." (12/12)
export function fraseMover({ n, categoria, origen, destino, porManga, destete, mismoPotrero, categoriaNueva, desdeManga }) {
  const cab = `${formatNumero(n)} ${categoria}`;
  const de = desdeManga ? 'de la Manga' : origen ? `de ${origen}` : '';
  if (porManga) return `Vas a llevar ${cab} ${de} a la Manga.`.replace(/\s+/g, ' ');
  if (mismoPotrero) return categoriaNueva ? `Vas a pasar ${cab} ${desdeManga ? 'en la Manga' : `de ${origen}`} a ${categoriaNueva}.` : `Vas a apartar ${cab} ${desdeManga ? 'en la Manga' : `en ${origen}`}.`;
  const verbo = destete ? 'destetar' : 'mover';
  const como = categoriaNueva ? `, como ${categoriaNueva}` : '';
  return `Vas a ${verbo} ${cab} ${de} a ${destino}${como}.`.replace(/\s+/g, ' ');
}

export function tituloMover({ porManga, destete, cambioCategoria, desdeManga }) {
  if (porManga) return 'Llevar a la Manga';
  if (destete) return 'Destete';
  if (cambioCategoria) return desdeManga ? 'Cambiar categoría en la Manga' : 'Cambiar categoría';
  return desdeManga ? 'Sacar de la Manga' : 'Mover de potrero';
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

// Qué modo se manda (lotes en grupos): el grupo entero a otro potrero
// (ENTERO), una parte (MISMO: un grupo del mismo lote) o, en el mismo potrero,
// cambiar la categoría (de todos: CATEGORIA; de una parte: MISMO).
export function modoDe({ destino, mismoPotrero, todos }) {
  if (!destino) return '';
  if (mismoPotrero) return todos ? 'CATEGORIA' : 'MISMO';
  return todos ? 'ENTERO' : 'MISMO';
}

// Lo que hay en el destino: el grupo del mismo lote con la categoría con que
// llegan (se juntan solos) y los otros lotes (no se juntan nunca).
export function juntosEnDestino(lineas, lote, categoriaNueva) {
  if (!lote) return { igual: null, otros: [] };
  const categoriaId = categoriaNueva ? Number(categoriaNueva) : lote.categoriaId;
  const mismos = (lineas ?? []).filter((l) => l.familiaId === lote.familiaId);
  return {
    igual: mismos.find((l) => l.categoriaId === categoriaId && mismoEstado(l, lote)) ?? null,
    otros: (lineas ?? []).filter((l) => l.familiaId !== lote.familiaId),
  };
}
const claveEstados = (l) => (l.estados ?? []).map((e) => `${e.proceso?.id}:${e.rol}`).sort().join('|');
const mismoEstado = (a, b) => claveEstados(a) === claveEstados(b);

// El renglón que explica qué pasa con los que van.
export function textoQueVa({ lote, n, todos, mismoPotrero, destino, enDestino }) {
  const parte = n > 0 && !todos ? `${formatNumero(n)} de ${formatNumero(lote.cabezas)}` : null;
  if (mismoPotrero) {
    return parte ? `Cambian ${parte}; se quedan en ${destino.nombre}.` : `Cambia el lote entero; se queda en ${destino.nombre}.`;
  }
  const junta = enDestino?.igual ? ` Se juntan con los ${formatNumero(enDestino.igual.cabezas)} del mismo lote que ya están ahí.` : '';
  return parte ? `Van ${parte} a ${destino.nombre}.${junta}` : `Va el lote entero a ${destino.nombre}.${junta}`;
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
                  {formatNumero(x.cabezas)} {x.categoria} · {x.lote}
                  {x.pesoPromedioKg ? ` · ${formatNumero(x.pesoPromedioKg, 1)} kg prom.` : ''}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}
