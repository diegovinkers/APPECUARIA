import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { getCategorias, getDestinosFeedlot, getLote, registrarFeedlot, vistaPreviaFeedlot } from '../../api/pecuaria';
import { getErrorMessages } from '../../api/axios';
import { ErrorList, Notice, buttonClass, inputClass } from '../../components/ui';
import { formatFecha, formatNumero } from '../../components/pecuaria';
import { categoriasDeRaza, motivoRaza, paraElegir } from '../../components/razas';
import { useRaza } from '../../context/RazaContext';
import { EsqueletoFicha } from '../../components/Esqueleto';
import { PastoSelector } from '../../components/PastoSelector';
import AvisoRaza from '../../components/AvisoRaza';
import { esManga, guardarPorManga, leerPorManga } from '../../components/manga';
import { ENTRADA, NOMBRE, SALIDA, cuerpoFeedlot, ordenarDestinos, rutaAlTerminar, textoDestino, textoListo } from '../../components/feedlotCampo';

const hoy = () => new Date().toLocaleDateString('sv-SE');
const etiqueta = 'block text-sm text-suelo-600';
const seccion = 'space-y-3 rounded-lg border border-suelo-200 bg-superficie p-4';
const chip = (activo) =>
  `min-h-11 rounded-full border px-3 py-1.5 text-sm ${activo ? 'border-campo-500 bg-campo-50 font-semibold text-campo-800 ring-1 ring-campo-500' : 'border-suelo-300 bg-superficie text-suelo-800 hover:border-campo-500'}`;

const diasDesde = (fecha, hasta) => (fecha ? Math.round((Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${fecha}T00:00:00Z`)) / 86_400_000) : null);

// Los textos de cada dirección.
const TEXTOS = {
  ENTRADA: {
    ayuda: (d) => `De un potrero de ${d.desde.nombre} a un corral de ${d.campos.map((c) => c.nombre).join(' o ') || 'su feedlot'}.`,
    motivo: '¿Para qué entran?',
    destino: '¿A qué corral?',
    elegir: 'Elegí el corral…',
    peso: 'Peso de entrada (kg)',
    sinOtroLado: (d) => `${d.desde.nombre} no tiene feedlot.`,
  },
  SALIDA: {
    ayuda: (d) => `De un corral de ${d.desde.nombre} a un potrero de ${d.campos[0]?.nombre ?? 'su estancia'}.`,
    motivo: '¿Por qué salen?',
    destino: '¿A qué potrero?',
    elegir: 'Elegí el potrero…',
    peso: 'Peso de salida (kg)',
    sinOtroLado: (d) => `${d.desde.nombre} no es de ninguna estancia: elegila en Configuración.`,
  },
};

// Al feedlot y Sacar a campo (diseño 2026-12-07-feedlot-y-campo §4 y §5): de
// un potrero de la estancia a un corral de su feedlot, o al revés. Con ?lote=
// (la dirección la dice el servidor según dónde está). Pide el motivo, cuántos,
// el destino y el peso; derecho o por la Manga de la estancia. La vista previa
// muestra la salida probable (al entrar) o el resultado del encierre (al salir).
// Otro ?lote= arranca la pantalla de cero (nada del lote anterior queda puesto).
export default function FeedlotCampoPage() {
  const [params] = useSearchParams();
  const loteId = Number(params.get('lote')) || null;
  return <PantallaFeedlot key={loteId ?? 'sin-lote'} loteId={loteId} />;
}

function PantallaFeedlot({ loteId }) {
  const navigate = useNavigate();
  const { raza } = useRaza();
  const [lote, setLote] = useState(null);
  const [destinos, setDestinos] = useState(null);
  const [categorias, setCategorias] = useState([]);
  const [errors, setErrors] = useState([]);
  const [cargando, setCargando] = useState(Boolean(loteId));

  const [porManga, setPorManga] = useState(() => leerPorManga() === 'manga');
  const [causaId, setCausaId] = useState(null);
  const [cabezas, setCabezas] = useState('');
  const [destino, setDestino] = useState('');
  const [peso, setPeso] = useState('');
  const [categoriaId, setCategoriaId] = useState('');
  const [fecha, setFecha] = useState(hoy());
  const [pastoOrigen, setPastoOrigen] = useState('');
  const [pastoDestino, setPastoDestino] = useState('');
  const [nota, setNota] = useState('');
  const [previa, setPrevia] = useState(null);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    if (!loteId) return undefined;
    let vigente = true;
    Promise.all([getLote(loteId), getDestinosFeedlot(loteId)])
      .then(([l, d]) => {
        if (!vigente) return;
        setLote(l.data);
        setDestinos(d.data);
        setCabezas(String(l.data.actual?.cabezas ?? ''));
        if (d.data.direccion === SALIDA) {
          getCategorias()
            .then(({ data }) => vigente && setCategorias(data.filter((c) => c.activo)))
            .catch(() => {});
        }
      })
      .catch((error) => vigente && setErrors(getErrorMessages(error, 'No se pudo cargar el lote')))
      .finally(() => vigente && setCargando(false));
    return () => {
      vigente = false;
    };
  }, [loteId]);

  const direccion = destinos?.direccion;
  const t = TEXTOS[direccion] ?? TEXTOS.ENTRADA;
  const causa = destinos?.causas.find((c) => c.id === causaId) ?? null;
  // La pregunta de la Manga: solo si hay Manga y no están ya en ella.
  const preguntaManga = Boolean(destinos?.manga && !destinos?.enLaManga);
  const viaManga = preguntaManga && porManga;
  const tiene = lote?.actual?.cabezas ?? 0;
  const datosLote = lote && { id: lote.lote.id, cabezas: tiene };

  // Los destinos de cada campo del otro lado (una estancia puede tener más de
  // un feedlot: van en grupos).
  const grupos = useMemo(
    () => (destinos?.campos ?? []).map((c) => ({ campo: c, potreros: ordenarDestinos(paraElegir(c.potreros, raza), direccion) })),
    [destinos, raza, direccion],
  );
  const elegido = grupos.flatMap((g) => g.potreros).find((p) => String(p.id) === destino) ?? null;

  const cuerpo = useMemo(
    () =>
      cuerpoFeedlot(
        { porManga: viaManga, destino, cabezas, peso, categoriaId, pastoOrigen, pastoDestino, fecha, nota },
        { direccion, lote: datosLote, causa },
      ),
    // datosLote cambia con lote y tiene.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [viaManga, destino, cabezas, peso, categoriaId, pastoOrigen, pastoDestino, fecha, nota, direccion, lote, tiene, causa],
  );

  // Cualquier cambio invalida la vista previa.
  useEffect(() => setPrevia(null), [cuerpo]);

  function elegirVia(manga) {
    setPorManga(manga);
    guardarPorManga(manga ? 'manga' : 'derecho');
    if (!manga && destino === 'manga') setDestino('');
  }

  async function verPrevia() {
    setErrors([]);
    try {
      setPrevia((await vistaPreviaFeedlot(cuerpo)).data);
    } catch (error) {
      setErrors(getErrorMessages(error, 'No se pudo armar la vista previa'));
    }
  }

  async function confirmar() {
    setOcupado(true);
    try {
      const { data } = await registrarFeedlot(cuerpo);
      navigate(rutaAlTerminar(data), { state: { aviso: textoListo(data) } });
    } catch (error) {
      setErrors(getErrorMessages(error, 'No se pudo registrar'));
      setOcupado(false);
    }
  }

  if (!loteId) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-6">
        <Notice>Elegí el lote desde el "+", la ficha del potrero o la del lote.</Notice>
      </main>
    );
  }
  if (cargando) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-6">
        <EsqueletoFicha testId="esqueleto-ficha" />
      </main>
    );
  }
  if (!lote || !destinos) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-6">
        <ErrorList errors={errors} />
      </main>
    );
  }

  const l = lote.lote;
  const n = Number.parseInt(cabezas, 10) || 0;
  const hoyIso = hoy();
  const dias = diasDesde(l.fechaEntrada, hoyIso);
  // Pasto: al salir del potrero (al feedlot, derecho o por la Manga) y al
  // entrar al potrero (a campo, derecho, o si van al potrero desde la Manga).
  // Un corral de la estancia no lleva pasto.
  const pastoAlSalir = direccion === ENTRADA && !esManga(l.potrero) && l.potrero?.tipo !== 'CORRAL';
  const pastoAlEntrar = direccion === SALIDA && elegido?.llevaPasto !== false && Boolean(elegido);
  const sinOtroLado = destinos.campos.length === 0;

  return (
    <main className="mx-auto max-w-3xl space-y-4 px-4 py-5 pb-28 sm:py-8">
      <div>
        <Link to={`/pecuaria/lotes/${l.id}`} className="text-sm text-campo-600 hover:underline">
          ← Lote {l.nombre}
        </Link>
        <h1 className="mt-2 text-2xl font-bold sm:text-3xl">{NOMBRE[direccion]}</h1>
        <AvisoRaza />
        {!sinOtroLado && <p className="text-sm text-suelo-600">{t.ayuda(destinos)}</p>}
      </div>
      <ErrorList errors={errors} />

      {/* El lote: de dónde salen y, en el corral, cuánto hace que entraron. */}
      <section className="rounded-lg border border-suelo-200 bg-suelo-100/60 px-4 py-3 text-sm" data-testid="lote-feedlot">
        <p>
          <strong>{l.nombre}</strong> · {formatNumero(tiene)} {l.categoria} · en {destinos.enLaManga ? `la Manga de ${destinos.desde.nombre}` : `${destinos.desde.sigla} ${l.potrero?.nombre ?? ''}`}
        </p>
        {direccion === SALIDA && (
          <p className="text-suelo-600">
            {l.fechaEntrada
              ? `Entraron el ${formatFecha(l.fechaEntrada)}${l.pesoEntradaKg != null ? ` con ${formatNumero(l.pesoEntradaKg)} kg` : ''} · ${dias === 1 ? '1 día' : `${formatNumero(dias)} días`} en el corral`
              : 'Sin fecha de entrada al corral: el resultado no se puede calcular.'}
          </p>
        )}
      </section>

      {sinOtroLado && (
        <Notice>{destinos.sinAcceso ? `No tenés asignado el otro lado (${direccion === ENTRADA ? 'el feedlot' : 'la estancia'}): pedíselo a quien maneja los usuarios.` : t.sinOtroLado(destinos)}</Notice>
      )}
      {tiene === 0 && <Notice>Este lote ya no tiene animales.</Notice>}

      {!sinOtroLado && tiene > 0 && (
        <>
          {preguntaManga && (
            <section className={seccion}>
              <h2 className="font-semibold">¿Por la Manga o derecho?</h2>
              <div className="grid grid-cols-2 gap-2" role="group" aria-label="Por la Manga o derecho">
                <button type="button" aria-pressed={!porManga} onClick={() => elegirVia(false)} className={`${chip(!porManga)} rounded-lg`}>
                  Derecho
                </button>
                <button type="button" aria-pressed={porManga} onClick={() => elegirVia(true)} className={`${chip(porManga)} rounded-lg`}>
                  Por la Manga
                </button>
              </div>
              <p className="text-xs text-suelo-500">
                {porManga
                  ? `Pasan por la Manga de ${direccion === ENTRADA ? destinos.desde.nombre : destinos.campos[0].nombre}: ahí los pesás, vacunás o lo que haga falta.`
                  : 'En un solo paso, sin pasar por la Manga.'}
              </p>
            </section>
          )}

          <section className={seccion}>
            <h2 className="font-semibold">{t.motivo}</h2>
            <div className="flex flex-wrap gap-2" role="group" aria-label={t.motivo}>
              {destinos.causas.map((c) => (
                <button key={c.id} type="button" aria-pressed={causaId === c.id} onClick={() => setCausaId(c.id)} className={chip(causaId === c.id)}>
                  {c.nombre}
                </button>
              ))}
            </div>
            {causa?.pideNota && (
              <label className={etiqueta}>
                ¿Cuál es el motivo?
                <input value={nota} onChange={(e) => setNota(e.target.value)} className={`${inputClass} mt-1`} aria-label="Motivo" placeholder="Escribilo" />
              </label>
            )}
            {direccion === SALIDA && (
              <p className="text-xs text-suelo-500">
                ¿Terminados para venta? Eso es una salida:{' '}
                <Link to={`/pecuaria/registrar?efecto=SALE&potrero=${l.potrero?.id}&lote=${l.id}&tipo=VENTA`} className="text-campo-600 underline">
                  Venta
                </Link>
                .
              </p>
            )}
          </section>

          <section className={seccion}>
            <h2 className="font-semibold">¿Cuántos y a dónde?</h2>
            <label className={etiqueta}>
              Cabezas (de {formatNumero(tiene)})
              <input inputMode="numeric" value={cabezas} onChange={(e) => setCabezas(e.target.value.replace(/\D/g, ''))} className={`${inputClass} mt-1`} aria-label="Cabezas" />
            </label>
            {n > tiene && <p className="text-sm text-red-700">El lote tiene {formatNumero(tiene)} cabezas.</p>}
            {n > 0 && n < tiene && <p className="text-xs text-suelo-500">Va una parte: sigue siendo el lote {l.nombre}.</p>}
            <label className={etiqueta}>
              {t.destino}
              <select value={destino} onChange={(e) => setDestino(e.target.value)} className={`${inputClass} mt-1`} aria-label={t.destino}>
                <option value="">{t.elegir}</option>
                {viaManga && (
                  <option value="manga">
                    Quedan en la Manga (después {direccion === ENTRADA ? 'los pasás al corral' : 'los sacás a un potrero'})
                  </option>
                )}
                {grupos.map((g) => {
                  // Wagyu y General nunca juntos: el de la otra raza, en gris y con el motivo.
                  const lista = g.potreros.map((p) => {
                    const motivo = motivoRaza(p, l.raza);
                    return (
                      <option key={p.id} value={p.id} disabled={Boolean(motivo)}>
                        {textoDestino(p, direccion)}
                        {motivo ? ` — no: ${motivo}` : ''}
                      </option>
                    );
                  });
                  return grupos.length > 1 ? (
                    <optgroup key={g.campo.id} label={g.campo.nombre}>
                      {lista}
                    </optgroup>
                  ) : (
                    lista
                  );
                })}
              </select>
            </label>
            {direccion === ENTRADA && elegido && (elegido.stock?.cabezas ?? 0) > 0 && (
              <p className="text-xs text-suelo-500">En el corral ya hay animales: cada lote sigue con su fecha de entrada.</p>
            )}
          </section>

          <section className={seccion}>
            <h2 className="font-semibold">Peso y fecha</h2>
            <div className="grid grid-cols-2 gap-3">
              <label className={etiqueta}>
                {t.peso}
                {direccion === ENTRADA && causa?.pidePeso ? ' *' : ''}
                <input inputMode="decimal" value={peso} onChange={(e) => setPeso(e.target.value)} placeholder="kg por cabeza" className={`${inputClass} mt-1`} aria-label={t.peso} />
              </label>
              <label className={etiqueta}>
                Fecha
                <input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} className={`${inputClass} mt-1`} aria-label="Fecha" />
              </label>
            </div>
            <p className="text-xs text-suelo-500">
              {direccion === ENTRADA
                ? causa?.pidePeso
                  ? 'Para engorde el peso es obligatorio: con él, el corral calcula cuánto ganan.'
                  : 'Recomendado: sin peso, el corral no puede calcular cuánto ganan.'
                : 'Recomendado: con el peso de salida se cierra el resultado del encierre; sin él, sale estimado.'}
            </p>
            {direccion === SALIDA && (
              <label className={etiqueta}>
                ¿Cambian de categoría? (opcional)
                <select value={categoriaId} onChange={(e) => setCategoriaId(e.target.value)} aria-label="Categoría al salir" className={`${inputClass} mt-1`}>
                  <option value="">No, siguen como {l.categoria}</option>
                  {categoriasDeRaza(categorias, l.raza)
                    .filter((c) => c.nombre !== l.categoria)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nombre}
                      </option>
                    ))}
                </select>
              </label>
            )}
            {pastoAlSalir && (
              <div>
                <p className={etiqueta}>Pasto de {l.potrero?.nombre} al salir (opcional)</p>
                <div className="mt-1">
                  <PastoSelector valor={pastoOrigen} onCambiar={setPastoOrigen} etiqueta="Pasto al salir" compacto />
                </div>
              </div>
            )}
            {pastoAlEntrar && (
              <div>
                <p className={etiqueta}>Pasto de {elegido.nombre} al entrar (opcional)</p>
                <div className="mt-1">
                  <PastoSelector valor={pastoDestino} onCambiar={setPastoDestino} etiqueta="Pasto al entrar" compacto />
                </div>
              </div>
            )}
            {!causa?.pideNota && (
              <label className={etiqueta}>
                Nota (opcional)
                <input value={nota} onChange={(e) => setNota(e.target.value)} className={`${inputClass} mt-1`} aria-label="Nota" />
              </label>
            )}
          </section>

          {!previa ? (
            <button type="button" disabled={!cuerpo} onClick={verPrevia} className={buttonClass}>
              Ver cómo queda
            </button>
          ) : (
            <VistaPrevia previa={previa} ocupado={ocupado} onConfirmar={confirmar} onCambiar={() => setPrevia(null)} />
          )}
        </>
      )}
    </main>
  );
}

// "Así queda": el origen antes → después, el destino, la salida probable (al
// entrar) o el resultado del encierre (al salir), los pasos y los avisos.
export function VistaPrevia({ previa, ocupado, onConfirmar, onCambiar }) {
  const { origen, destino } = previa;
  return (
    <section className="space-y-3 rounded-lg border-2 border-campo-300 bg-campo-50 p-4 text-sm" data-testid="previa-feedlot">
      <h2 className="font-semibold">Así queda</h2>
      <p>
        <strong>
          {origen.campo.sigla} · {origen.potrero}
        </strong>
        : {formatNumero(origen.antes.cabezas)} → <strong>{formatNumero(origen.despues.cabezas)}</strong> cabezas
      </p>
      {destino.enLaManga ? (
        <p>
          Quedan <strong>{formatNumero(destino.cabezas)} {destino.categoria}</strong> en la Manga de {destino.campo.nombre}. Después los sacás desde la operación.
        </p>
      ) : (
        <p>
          Llegan <strong>{formatNumero(destino.cabezas)} {destino.categoria}</strong> a{' '}
          <strong>
            {destino.campo.sigla} · {destino.potrero}
          </strong>{' '}
          ({formatNumero(destino.antes.cabezas)} → {formatNumero(destino.despues.cabezas)} cabezas).
        </p>
      )}
      {previa.entrada && (
        <p data-testid="previa-entrada">
          Entrada {formatFecha(previa.entrada.fechaEntrada)} · {previa.entrada.pesoEntradaKg != null ? `${formatNumero(previa.entrada.pesoEntradaKg)} kg` : 'sin peso'} · salida probable{' '}
          <strong>{formatFecha(previa.entrada.salidaProbable)}</strong> ({previa.entrada.cicloDias} días)
        </p>
      )}
      {previa.encierre?.texto && (
        <p className="rounded-md bg-superficie px-3 py-2" data-testid="previa-encierre">
          <span className="block text-xs font-semibold uppercase tracking-wide text-suelo-500">Resultado del encierre</span>
          {previa.encierre.texto}
        </p>
      )}
      {previa.pasos?.length > 1 && (
        <ol className="list-decimal space-y-0.5 pl-5 text-suelo-700">
          {previa.pasos.map((p) => (
            <li key={`${p.paso}-${p.desde}`}>
              {p.desde} → {p.hasta} · {formatNumero(p.cabezas)} cab
            </li>
          ))}
        </ol>
      )}
      {previa.avisos?.length > 0 && (
        <ul className="space-y-1 rounded-md bg-amber-500/15 px-3 py-2 text-amber-900">
          {previa.avisos.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      )}
      <div className="flex gap-2">
        <button type="button" disabled={ocupado} onClick={onConfirmar} className={`${buttonClass} sm:w-auto`}>
          {ocupado ? 'Guardando…' : 'Confirmar'}
        </button>
        <button type="button" onClick={onCambiar} className="px-4 text-sm text-suelo-600">
          Cambiar algo
        </button>
      </div>
    </section>
  );
}
