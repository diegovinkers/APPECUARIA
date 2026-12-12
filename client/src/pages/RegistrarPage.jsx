import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  getCampos,
  getCategorias,
  getCausas,
  getManga,
  getPotrero,
  getPotreros,
  getTiposMovimiento,
  registrarEntradaSalida,
  vistaPreviaEntradaSalida,
} from '../api/pecuaria';
import { getErrorMessages } from '../api/axios';
import { BotonCancelar, ErrorList, Notice, buttonClass, inputClass } from '../components/ui';
import { esManga, rutaDespues, textoSigueAbierta } from '../components/manga';
import { formatNumero, formatUsd, opcionPotrero, textoDeMas } from '../components/pecuaria';
import { categoriasDeRaza, paraElegir, razasDelPotrero } from '../components/razas';
import { useRaza } from '../context/RazaContext';
import CamposPrecioVenta, { cuerpoVenta } from '../components/PrecioVenta';
import { useVeValor } from '../hooks/usePuede';
import { EsqueletoFicha } from '../components/Esqueleto';
import AvisoRaza from '../components/AvisoRaza';
import { nombreLote } from '../components/lotes';
import useBorrador, { useBorradorARestaurar } from '../hooks/useBorrador';

const hoy = () => new Date().toLocaleDateString('sv-SE');
const aNumero = (texto) => (String(texto ?? '').trim() === '' ? null : Number(String(texto).replace(',', '.')));
const entero = (texto) => Number.parseInt(texto, 10) || 0;
const ordenNatural = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });
const etiqueta = 'block text-sm text-suelo-600';
const seccion = 'mt-4 space-y-3 rounded-lg border border-suelo-200 p-4';

// Una línea de una entrada: cuántos, de qué categoría y a qué lote (uno nuevo
// o uno que ya está en el potrero).
const lineaVacia = (categoriaId = '') => ({ categoriaId: String(categoriaId), cabezas: '', peso: '', destino: 'nuevo', nombre: '' });

// Registrar una entrada (nacimiento, compra, traslado desde otro campo) o una
// salida (muerte, consumo, venta, traslado a otro campo, pérdida). Qué datos
// pide lo dice el tipo elegido (Configuración → Tipos de movimiento).
// Una venta puede llevar el peso de salida y el precio real (USD por kilo o
// por cabeza): con eso se calcula el valor de la venta.
// Con ?manga=1&campo= (operaciones, fase 3): una entrada por la Manga. Entran
// a la Manga de esa estancia, en lotes nuevos; &operacion= suma a una abierta.
// Una salida desde la Manga (?potrero=<la Manga>) es un paso de la operación del lote.
export default function RegistrarPage() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const efecto = params.get('efecto') === 'ENTRA' ? 'ENTRA' : 'SALE';
  const porManga = params.get('manga') === '1' && efecto === 'ENTRA';
  const campoManga = Number(params.get('campo')) || null;
  const operacionId = Number(params.get('operacion')) || null;
  const [mangaId, setMangaId] = useState(null);
  const potreroId = Number(params.get('potrero')) || mangaId || null;
  const loteParam = params.get('lote') ?? '';
  const sale = efecto === 'SALE';

  const { raza } = useRaza();
  const [potrero, setPotrero] = useState(null);
  const [potreros, setPotreros] = useState([]);
  const [tipos, setTipos] = useState([]);
  const [causas, setCausas] = useState([]);
  const [categorias, setCategorias] = useState([]);
  const [campos, setCampos] = useState([]);
  const [errors, setErrors] = useState([]);

  // Lo que se estaba cargando, si se volvió con "Seguir" (borrador, 11/12).
  const guardado = useBorradorARestaurar();
  const [tipoId, setTipoId] = useState(guardado?.tipoId ?? '');
  const [loteId, setLoteId] = useState(guardado?.loteId ?? loteParam);
  const [cabezas, setCabezas] = useState(guardado?.cabezas ?? '');
  const [peso, setPeso] = useState(guardado?.peso ?? '');
  const [precioVenta, setPrecioVenta] = useState(guardado?.precioVenta ?? '');
  const [precioPor, setPrecioPor] = useState(guardado?.precioPor ?? 'KG');
  // Quien no ve el valor en USD no anota el precio de la venta (11/12).
  const veoValor = useVeValor();
  const [lineas, setLineas] = useState(guardado?.lineas ?? [lineaVacia()]);
  const [madresId, setMadresId] = useState(guardado?.madresId ?? '');
  const [causaId, setCausaId] = useState(guardado?.causaId ?? '');
  const [guia, setGuia] = useState(guardado?.guia ?? '');
  const [campoOtroId, setCampoOtroId] = useState(guardado?.campoOtroId ?? '');
  const [fecha, setFecha] = useState(guardado?.fecha ?? hoy());
  const [nota, setNota] = useState(guardado?.nota ?? '');
  const [previa, setPrevia] = useState(null);
  const [problema, setProblema] = useState(null);
  const [ocupado, setOcupado] = useState(false);

  // Catálogos (una vez).
  useEffect(() => {
    Promise.all([getTiposMovimiento(), getCausas(), getCategorias(), getCampos()])
      .then(([t, c, cat, cam]) => {
        setTipos(t.data.filter((x) => x.activo));
        setCausas(c.data.filter((x) => x.activo));
        setCategorias(cat.data.filter((x) => x.activo));
        setCampos(cam.data);
      })
      .catch((error) => setErrors(getErrorMessages(error, 'No se pudieron cargar los catálogos')));
  }, []);

  // Por la Manga: el potrero es la Manga de la estancia.
  useEffect(() => {
    if (!porManga || !campoManga) return;
    getManga(campoManga)
      .then(({ data }) => setMangaId(data.mangaId))
      .catch((error) => setErrors(getErrorMessages(error, 'No se pudo cargar la Manga')));
  }, [porManga, campoManga]);

  // El potrero elegido y los demás de su campo.
  useEffect(() => {
    if (!potreroId) return;
    getPotrero(potreroId)
      .then(async ({ data }) => {
        setPotrero(data);
        if (!potreros.length || potreros[0].campoId !== data.campoId) {
          const { data: lista } = await getPotreros(data.campoId);
          setPotreros([...lista].sort((a, b) => ordenNatural.compare(a.nombre, b.nombre)));
        }
      })
      .catch((error) => setErrors(getErrorMessages(error, 'No se pudo cargar el potrero')));
    // Solo al cambiar de potrero.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [potreroId]);

  const delEfecto = useMemo(() => tipos.filter((t) => t.efecto === efecto), [tipos, efecto]);
  const tipo = delEfecto.find((t) => String(t.id) === tipoId) ?? null;
  const esNacimiento = tipo?.clave === 'NACIMIENTO';
  const esTraslado = tipo?.clave?.startsWith('TRASLADO');
  const esVenta = tipo?.clave === 'VENTA';
  // Lotes en grupos (02/12): una compra o un traslado que llega forman siempre
  // un lote nuevo; un nacimiento va al lote de terneros del potrero.
  const comoLote = comoLoteDeEntrada(tipo?.clave);
  const causasDelTipo = tipo ? causas.filter((c) => c.tipos.some((t) => t.id === tipo.id)) : [];
  const sexoDe = useMemo(() => new Map(categorias.map((c) => [c.id, c.sexo])), [categorias]);
  // Por la Manga, siempre lotes nuevos (no se suman a los de otra operación).
  const lotes = porManga ? [] : (potrero?.stock?.lineas ?? []);
  // El filtro de raza de arriba (04/12): solo los potreros de esa raza y los
  // vacíos. Las categorías que entran son las de esa raza o, sin filtro, las de
  // la raza del potrero (Wagyu y General nunca juntos).
  const visibles = useMemo(() => paraElegir(potreros, raza) ?? [], [potreros, raza]);
  const delPotrero = razasDelPotrero(potrero);
  const razaQueEntra = raza ?? (delPotrero.length === 1 ? delPotrero[0] : null);
  const categoriasVis = useMemo(() => categoriasDeRaza(categorias, razaQueEntra), [categorias, razaQueEntra]);
  // Una salida desde la Manga: la Manga no está en la lista de potreros.
  const opcionesPotrero = potrero && !visibles.some((p) => p.id === potrero.id) ? [potrero, ...visibles] : visibles;
  const lote = lotes.find((l) => String(l.loteId) === loteId);

  // Al cambiar de entrada a salida (o al revés) se empieza de nuevo (no al
  // abrir: si se siguió un borrador, el tipo ya viene puesto).
  const efectoAntes = useRef(efecto);
  useEffect(() => {
    if (efectoAntes.current === efecto) return;
    efectoAntes.current = efecto;
    setTipoId('');
    setCausaId('');
  }, [efecto]);

  // Desde el "+" (Nacimiento, Venta...): el tipo ya viene elegido (?tipo=CLAVE).
  const tipoParam = params.get('tipo');
  // El tipo vino elegido desde el "+" y ya se encontró.
  const tipoFijo = Boolean(tipoParam && tipo && tipo.clave === tipoParam);
  useEffect(() => {
    if (!tipoParam || tipoId || !categorias.length) return;
    const t = delEfecto.find((x) => x.clave === tipoParam);
    if (t) elegirTipo(t);
    // Una vez, cuando llegan los catálogos.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tipoParam, delEfecto, categorias]);

  // Al elegir el tipo: las líneas que tienen sentido (un nacimiento: terneros y terneras).
  function elegirTipo(t) {
    setTipoId(String(t.id));
    setCausaId('');
    setPrecioVenta('');
    if (!sale) {
      if (t.clave === 'NACIMIENTO') {
        // Terneros y Terneras de la raza que entra (Terneros Wagyu en un potrero Wagyu).
        const de = (nombre, sexo) => categoriasVis.find((c) => c.nombre === nombre) ?? categoriasVis.find((c) => c.sexo === sexo && c.nombre.startsWith(nombre)) ?? categoriasVis.find((c) => c.sexo === sexo);
        const machos = de('Terneros', 'MACHO');
        const hembras = de('Terneras', 'HEMBRA');
        setLineas([lineaVacia(machos?.id ?? ''), lineaVacia(hembras?.id ?? '')]);
      } else {
        setLineas([lineaVacia(categoriasVis[0]?.id ?? '')]);
      }
    }
  }

  const cambiarLinea = (i, campo, valor) => setLineas((ls) => ls.map((l, j) => (j === i ? { ...l, [campo]: valor } : l)));

  const cuerpo = useMemo(() => {
    if (!tipo || !potrero) return null;
    const comun = {
      tipoId: tipo.id,
      fecha,
      nota,
      ...(causaId && { causaId: Number(causaId) }),
      ...(guia.trim() && { guia: guia.trim() }),
      ...(campoOtroId && { campoOtroId: Number(campoOtroId) }),
    };
    if (sale) {
      if (!lote || entero(cabezas) < 1) return null;
      return { ...comun, loteId: lote.loteId, cabezas: entero(cabezas), pesoPromedioKg: aNumero(peso), ...(esVenta && veoValor && cuerpoVenta(precioVenta, precioPor)) };
    }
    // Las líneas en 0 no se mandan (por ejemplo, un parto sin terneras).
    const conAnimales = lineas.filter((l) => entero(l.cabezas) > 0 && l.categoriaId);
    if (!conAnimales.length) return null;
    return {
      ...comun,
      ...(porManga ? { porManga: true, campoId: potrero.campoId, ...(operacionId && { operacionId }) } : { potreroId: potrero.id }),
      ...(esNacimiento && madresId && { loteMadresId: Number(madresId) }),
      lineas: conAnimales.map((l) => ({
        cabezas: entero(l.cabezas),
        pesoPromedioKg: aNumero(l.peso),
        ...loteDeLinea(l, comoLote),
      })),
    };
  }, [tipo, potrero, fecha, nota, causaId, guia, campoOtroId, sale, lote, cabezas, peso, esVenta, veoValor, precioVenta, precioPor, lineas, esNacimiento, madresId, porManga, operacionId, comoLote]);

  // Vista previa: se pide de nuevo cada vez que cambia el formulario.
  useEffect(() => {
    setPrevia(null);
    setProblema(null);
    if (!cuerpo) return;
    const t = setTimeout(() => {
      vistaPreviaEntradaSalida(cuerpo)
        .then(({ data }) => setPrevia(data))
        .catch((error) => setProblema(getErrorMessages(error, 'No se pudo calcular')[0]));
    }, 350);
    return () => clearTimeout(t);
  }, [cuerpo]);

  // El borrador (11/12): se guarda en el celular mientras se completa. Arranca
  // a contar cuando llegaron los catálogos y, si vino elegido, el tipo.
  const { borrar } = useBorrador({
    tipo: 'entrada-salida',
    titulo: [tipo?.nombre ?? (sale ? 'Salida de animales' : 'Entrada de animales'), potrero?.nombre].filter(Boolean).join(' · '),
    estado: { tipoId, loteId, cabezas, peso, precioVenta, precioPor, lineas, madresId, causaId, guia, campoOtroId, fecha, nota },
    listo: Boolean(potrero && tipos.length && categorias.length && (!tipoParam || tipoId)),
  });
  function cancelar() {
    borrar();
    navigate(potrero && !esManga(potrero) ? `/pecuaria/potreros/${potrero.id}` : '/pecuaria/potreros');
  }

  async function confirmar() {
    setOcupado(true);
    try {
      const { data } = await registrarEntradaSalida(cuerpo);
      borrar();
      const total = data.movimientos.reduce((s, m) => s + m.cabezas, 0);
      const hecho = `${tipo.nombre}: ${sale ? 'salieron' : 'entraron'} ${formatNumero(total)} cabezas ${sale ? 'de' : 'a'} ${potrero.nombre}.`;
      const aviso = [hecho, textoSigueAbierta(data.operacion)].filter(Boolean).join(' ');
      // Un paso de una operación por la Manga: a la ficha de la operación.
      navigate(rutaDespues(data.operacion, `/pecuaria/potreros/${potrero.id}`), { state: { aviso } });
    } catch (error) {
      setErrors(getErrorMessages(error, 'No se pudo registrar'));
      setOcupado(false);
    }
  }

  const cambiarEfecto = (nuevo) => setParams({ efecto: nuevo, ...(potreroId && { potrero: String(potreroId) }) }, { replace: true });

  if (!potreroId && !porManga) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-6">
        <p className="text-suelo-600">
          Tocá el botón <strong>+</strong> y elegí Entrada o Salida, o entrá desde <Link to="/pecuaria/potreros" className="text-campo-600 hover:underline">Potreros</Link>.
        </p>
      </main>
    );
  }
  if (!potrero) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-6">
        <ErrorList errors={errors} />
        {!errors.length && <EsqueletoFicha testId="esqueleto-ficha" />}
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-6 sm:py-10">
      {!esManga(potrero) && (
        <Link to={`/pecuaria/potreros/${potrero.id}`} className="inline-flex min-h-11 items-center text-sm text-campo-600 hover:underline">
          ← {potrero.nombre}
        </Link>
      )}
      {location.state?.aviso && (
        <div className="mt-3">
          <Notice>{location.state.aviso}</Notice>
        </div>
      )}
      <h1 className="mb-4 mt-2 text-3xl font-bold">
        {tipoFijo
          ? `${tipo.nombre}${porManga ? ' por la Manga' : esManga(potrero) ? ' desde la Manga' : ''}`
          : porManga
            ? 'Entrada por la Manga'
            : esManga(potrero)
              ? 'Salida desde la Manga'
              : sale
                ? 'Salida de animales'
                : 'Entrada de animales'}
      </h1>
      <AvisoRaza />
      {/* Con el tipo elegido en el "+" (12/12), no se vuelve a preguntar. */}
      {!tipoFijo && !porManga && !esManga(potrero) && (
      <div className="mb-4 grid grid-cols-2 gap-2" role="group" aria-label="Entrada o salida">
        {[
          ['ENTRA', 'Entran animales'],
          ['SALE', 'Salen animales'],
        ].map(([valor, texto]) => (
          <button
            key={valor}
            type="button"
            aria-pressed={efecto === valor}
            onClick={() => cambiarEfecto(valor)}
            className={`min-h-11 rounded-md border px-3 py-2 text-sm font-medium ${efecto === valor ? 'border-campo-500 bg-campo-50 text-campo-800' : 'border-suelo-300 text-suelo-700'}`}
          >
            {texto}
          </button>
        ))}
      </div>
      )}
      <ErrorList errors={errors} />

      {!tipoFijo && (
      <section className="space-y-3 rounded-lg border border-suelo-200 p-4">
        <h2 className="font-semibold">1. Qué pasó</h2>
        <div className="flex flex-wrap gap-2">
          {delEfecto.map((t) => (
            <button
              key={t.id}
              type="button"
              aria-pressed={tipo?.id === t.id}
              onClick={() => elegirTipo(t)}
              className={`min-h-11 rounded-full px-3 py-1.5 text-sm ${tipo?.id === t.id ? 'bg-boton text-white' : 'bg-suelo-200/70 text-suelo-700 hover:bg-suelo-300/60'}`}
            >
              {t.nombre}
            </button>
          ))}
        </div>
      </section>
      )}

      {tipo && (
        <section className={tipoFijo ? 'space-y-3 rounded-lg border border-suelo-200 p-4' : seccion}>
          <h2 className="font-semibold">{`${tipoFijo ? 1 : 2}. ${sale ? '¿De qué lote salen?' : '¿A dónde entran?'}`}</h2>
          {porManga ? (
            <p className="rounded-md bg-trigo-100 px-3 py-2 text-sm text-suelo-800">
              A la Manga de {campos.find((c) => c.id === potrero.campoId)?.nombre ?? 'la estancia'}, en lotes nuevos.{' '}
              {operacionId ? 'Se suman a lo que se está haciendo en la Manga.' : ''}
            </p>
          ) : (
          <label className={etiqueta}>
            Potrero
            <select
              value={potrero.id}
              onChange={(e) => {
                setLoteId('');
                setMadresId('');
                setLineas((ls) => ls.map((l) => ({ ...l, destino: 'nuevo' })));
                setParams({ efecto, potrero: e.target.value }, { replace: true });
              }}
              className={`${inputClass} mt-1`}
            >
              {opcionesPotrero
                .filter((p) => !sale || (p.stock?.cabezas ?? 0) > 0 || p.id === potrero.id)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {opcionPotrero(p)}
                  </option>
                ))}
            </select>
          </label>
          )}

          {sale ? (
            <>
              <label className={etiqueta}>
                Lote
                <select required value={loteId} onChange={(e) => setLoteId(e.target.value)} className={`${inputClass} mt-1`}>
                  <option value="">Elegí el lote…</option>
                  {lotes.map((l) => (
                    <option key={l.loteId} value={l.loteId}>
                      {nombreLote({ codigo: l.lote, categoria: l.categoria, potrero })} · {formatNumero(l.cabezas)} cab
                    </option>
                  ))}
                </select>
              </label>
              {lote && (
                <div className="grid grid-cols-2 gap-3">
                  {/* Sin "Todas": se escribe cuántas salen (revisión del 11/12). */}
                  <label className={etiqueta}>
                    Cabezas <span className="text-suelo-500">(hay {formatNumero(lote.cabezas)})</span>
                    <input
                      inputMode="numeric"
                      required
                      value={cabezas}
                      onChange={(e) => setCabezas(e.target.value.replace(/\D/g, ''))}
                      className={`${inputClass} mt-1`}
                      aria-label="Cabezas que salen"
                    />
                  </label>
                  <label className={etiqueta}>
                    {esVenta ? 'Peso de salida (opcional)' : 'Peso promedio (opcional)'}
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
              )}
              {lote && entero(cabezas) > lote.cabezas && <p className="text-sm text-red-700">{textoDeMas(lote.cabezas, entero(cabezas))}</p>}
              {lote && esVenta && veoValor && (
                <CamposPrecioVenta
                  precio={precioVenta}
                  por={precioPor}
                  peso={peso}
                  valor={previa?.valorVentaUsd ?? null}
                  onPrecio={setPrecioVenta}
                  onPor={setPrecioPor}
                />
              )}
            </>
          ) : (
            <>
              {esNacimiento && (
                <label className={etiqueta}>
                  Lote de las madres
                  <select value={madresId} onChange={(e) => setMadresId(e.target.value)} className={`${inputClass} mt-1`}>
                    <option value="">Sin indicar</option>
                    {lotes
                      .filter((l) => sexoDe.get(l.categoriaId) !== 'MACHO')
                      .map((l) => (
                        <option key={l.loteId} value={l.loteId}>
                          {nombreLote({ codigo: l.lote, categoria: l.categoria, potrero })} · {formatNumero(l.cabezas)} cab
                        </option>
                      ))}
                  </select>
                </label>
              )}
              {lineas.map((l, i) => (
                <LineaEntrada
                  key={i}
                  linea={l}
                  categorias={categoriasVis}
                  lotes={lotes}
                  potrero={potrero}
                  comoLote={comoLote}
                  onCambiar={(campo, valor) => cambiarLinea(i, campo, valor)}
                  onQuitar={lineas.length > 1 ? () => setLineas((ls) => ls.filter((_, j) => j !== i)) : null}
                />
              ))}
              {lineas.length < 10 && (
                <button type="button" onClick={() => setLineas((ls) => [...ls, lineaVacia(categoriasVis[0]?.id ?? '')])} className="text-sm text-campo-600 hover:underline">
                  + Otra categoría
                </button>
              )}
            </>
          )}
        </section>
      )}

      {tipo && (
        <section className={`${seccion} sm:grid sm:grid-cols-2 sm:gap-3 sm:space-y-0`}>
          <h2 className="font-semibold sm:col-span-2">{tipoFijo ? 2 : 3}. Datos</h2>
          {tipo.pideCausa && (
            <label className={etiqueta}>
              Causa
              <select required value={causaId} onChange={(e) => setCausaId(e.target.value)} className={`${inputClass} mt-1`}>
                <option value="">Elegí la causa…</option>
                {causasDelTipo.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre}
                  </option>
                ))}
              </select>
              {!causasDelTipo.length && <span className="mt-1 block text-xs text-amber-800">No hay causas para {tipo.nombre}: cargalas en Configuración.</span>}
            </label>
          )}
          {(tipo.pideGuia || guia) && (
            <label className={etiqueta}>
              Número de guía
              <input required={!!tipo.pideGuia} value={guia} onChange={(e) => setGuia(e.target.value)} maxLength={30} className={`${inputClass} mt-1`} aria-label="Número de guía" />
            </label>
          )}
          {esTraslado && (
            <label className={etiqueta}>
              {sale ? 'Campo de destino' : 'Campo de origen'} (opcional)
              <select value={campoOtroId} onChange={(e) => setCampoOtroId(e.target.value)} className={`${inputClass} mt-1`}>
                <option value="">Sin indicar (o no está en la app)</option>
                {campos
                  .filter((c) => c.id !== potrero.campoId)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.sigla} · {c.nombre}
                    </option>
                  ))}
              </select>
            </label>
          )}
          <label className={etiqueta}>
            Fecha
            <input type="date" required value={fecha} max={hoy()} onChange={(e) => setFecha(e.target.value)} className={`${inputClass} mt-1`} />
          </label>
          <label className={`${etiqueta} sm:col-span-2`}>
            Comentario (opcional)
            <input value={nota} onChange={(e) => setNota(e.target.value)} maxLength={255} className={`${inputClass} mt-1`} aria-label="Comentario" />
          </label>
        </section>
      )}

      {problema && <p className="mt-4 rounded-md bg-amber-500/15 px-3 py-2 text-sm text-amber-900">{problema}</p>}
      {/* El aviso de que la Manga ya tiene animales de otra operación (operaciones, fase 3). */}
      {previa?.avisos?.map((a) => (
        <div key={a} className="mt-3">
          <Notice>{a}</Notice>
        </div>
      ))}
      {previa && <ComoQueda previa={previa} />}

      {/* Antes de confirmar, una sola frase (12/12). */}
      {previa && cuerpo && (
        <p className="mt-6 text-base font-medium text-suelo-900" data-testid="frase-confirmar">
          {fraseRegistrar({ tipo, sale, cabezas: sale ? cuerpo.cabezas : cuerpo.lineas.reduce((s, l) => s + l.cabezas, 0), lugar: porManga ? 'la Manga' : potrero?.nombre, categoria: sale ? lote?.categoria : null })}
        </p>
      )}
      {tipo && (
        <button type="button" disabled={!previa || ocupado} onClick={confirmar} className={`${buttonClass} ${previa ? 'mt-3' : 'mt-6'}`}>
          {ocupado ? 'Guardando…' : `Guardar ${tipo.nombre.toLowerCase()}`}
        </button>
      )}
      <BotonCancelar onCancelar={cancelar} disabled={ocupado} className={tipo ? 'mt-2' : 'mt-6'} />
    </main>
  );
}

// Cómo elige el lote cada tipo de entrada: NUEVO (compra, traslado: siempre
// un lote nuevo, con apodo opcional), TERNEROS (nacimiento: el lote de terneros
// del potrero, lo elige el servidor) u OTRO (sumar a uno del potrero o nuevo).
export function comoLoteDeEntrada(clave) {
  if (clave === 'NACIMIENTO') return 'TERNEROS';
  if (clave === 'COMPRA' || clave === 'TRASLADO_ENTRADA') return 'NUEVO';
  return 'OTRO';
}

// El lote de una línea, para la API.
export function loteDeLinea(l, comoLote) {
  if (comoLote === 'TERNEROS') return { nuevoLote: { categoriaId: Number(l.categoriaId) } };
  if (comoLote === 'NUEVO' || l.destino === 'nuevo') {
    return { nuevoLote: { ...(l.nombre.trim() && { nombre: l.nombre.trim() }), categoriaId: Number(l.categoriaId) } };
  }
  return { loteId: Number(l.destino) };
}

function LineaEntrada({ linea: l, categorias, lotes, potrero, comoLote, onCambiar, onQuitar }) {
  // Se puede sumar a un lote del potrero que sea de esa categoría (solo las entradas que no forman lote).
  const mismos = comoLote === 'OTRO' ? lotes.filter((x) => String(x.categoriaId) === l.categoriaId) : [];
  const eligeLote = comoLote === 'OTRO';
  const categoria = categorias.find((c) => String(c.id) === l.categoriaId);
  return (
    <div className="space-y-2 rounded-md bg-superficie p-3">
      <div className="grid grid-cols-2 gap-2">
        <select
          value={l.categoriaId}
          onChange={(e) => {
            onCambiar('categoriaId', e.target.value);
            onCambiar('destino', 'nuevo');
          }}
          required
          className={inputClass}
          aria-label="Categoría"
        >
          <option value="">Categoría…</option>
          {categorias.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nombre}
            </option>
          ))}
        </select>
        <input
          inputMode="numeric"
          required
          value={l.cabezas}
          onChange={(e) => onCambiar('cabezas', e.target.value.replace(/\D/g, ''))}
          placeholder="Cabezas"
          className={inputClass}
          aria-label={`Cabezas de ${categoria?.nombre ?? 'la categoría'}`}
        />
      </div>
      <div className="grid grid-cols-2 gap-2">
        {eligeLote ? (
          <select value={l.destino} onChange={(e) => onCambiar('destino', e.target.value)} className={inputClass} aria-label="A qué lote">
            <option value="nuevo">Lote nuevo</option>
            {mismos.map((x) => (
              <option key={x.loteId} value={x.loteId}>
                Sumar a {nombreLote({ codigo: x.lote, categoria: x.categoria, potrero })}
              </option>
            ))}
          </select>
        ) : (
          <p className="self-center text-xs text-suelo-600" data-testid="lote-de-entrada">
            {comoLote === 'TERNEROS' ? `Al lote de terneros de ${potrero.nombre}` : 'Lote nuevo'}
          </p>
        )}
        <input
          inputMode="decimal"
          value={l.peso}
          onChange={(e) => onCambiar('peso', e.target.value)}
          placeholder="kg prom."
          className={inputClass}
          aria-label="Peso promedio"
        />
      </div>
      {comoLote !== 'TERNEROS' && (comoLote === 'NUEVO' || l.destino === 'nuevo') && (
        <input
          value={l.nombre}
          onChange={(e) => onCambiar('nombre', e.target.value)}
          placeholder="Apodo del lote (opcional)"
          className={inputClass}
          aria-label="Nombre del lote nuevo"
        />
      )}
      {onQuitar && (
        <button type="button" onClick={onQuitar} className="inline-flex min-h-11 items-center px-2 text-sm text-red-700 hover:underline">
          Quitar
        </button>
      )}
    </div>
  );
}

// Cómo queda el potrero: antes → después.
// "Vas a anotar la venta de 10 Vacas de 8.1." (12/12)
const VERBO_REGISTRAR = {
  VENTA: 'Vas a vender',
  COMPRA: 'Vas a anotar la compra de',
  NACIMIENTO: 'Vas a anotar el nacimiento de',
  MUERTE: 'Vas a anotar la muerte de',
};
export function fraseRegistrar({ tipo, sale, cabezas, lugar, categoria }) {
  const cab = categoria ? `${formatNumero(cabezas)} ${categoria}` : `${formatNumero(cabezas)} ${cabezas === 1 ? 'cabeza' : 'cabezas'}`;
  const donde = lugar ? (sale ? ` de ${lugar}` : ` en ${lugar}`) : '';
  const verbo = VERBO_REGISTRAR[tipo.clave] ?? `Vas a anotar ${sale ? 'la salida' : 'la entrada'} (${tipo.nombre.toLowerCase()}) de`;
  return `${verbo} ${cab}${donde}.`;
}

function ComoQueda({ previa: p }) {
  const cambio = (a, d, decimales = 0) => (a === d ? formatNumero(d, decimales) : `${formatNumero(a, decimales)} → ${formatNumero(d, decimales)}`);
  return (
    <section className="mt-6 rounded-lg border border-suelo-200 bg-superficie p-4 text-sm">
      <h2 className="mb-2 font-semibold">Cómo queda {p.potrero}</h2>
      <p>
        Cabezas: <strong>{cambio(p.antes.cabezas, p.despues.cabezas)}</strong>
      </p>
      <p>
        Cab/ha: <strong>{p.despues.cabHa == null ? '—' : cambio(p.antes.cabHa, p.despues.cabHa, 2)}</strong>
      </p>
      {p.valorVentaUsd != null && (
        <p>
          Valor de la venta: <strong>{formatUsd(p.valorVentaUsd)}</strong>
        </p>
      )}
      <ul className="mt-2 text-suelo-600">
        {p.lineas.map((x) => (
          <li key={x.loteId ?? x.lote}>
            {formatNumero(x.cabezas)} {x.categoria} · {x.lote}
            {x.pesoPromedioKg ? ` · ${formatNumero(x.pesoPromedioKg, 1)} kg prom.` : ''}
          </li>
        ))}
        {!p.lineas.length && <li>Queda vacío.</li>}
      </ul>
    </section>
  );
}
