import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { getLluviaDelDia, getPotrero, registrarLluvia } from '../../api/pecuaria';
import { getErrorMessages } from '../../api/axios';
import { useEstancia } from '../../context/EstanciaContext';
import usePotreros from '../../hooks/usePotreros';
import { ErrorList, Notice, buttonClass, inputClass } from '../../components/ui';
import { UsoBadge } from '../../components/pecuaria';
import Icono from '../../components/Icono';
import { EsqueletoLista } from '../../components/Esqueleto';
import { filtrarBusqueda, textosPotrero } from '../../components/busqueda';
import { cerrarTecladoConEnter } from '../../hooks/useTeclado';
import useBorrador, { useBorradorARestaurar } from '../../hooks/useBorrador';
import Info from '../../components/Info';
import { fechaDeAtajo, lecturasParaGuardar, numeroMm, resumenCarga, textoMm, valorDe } from '../../components/lluvia';

const hoy = () => new Date().toLocaleDateString('sv-SE');
const diaMes = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

// Anotar lluvia (docs/superpowers/specs/2026-11-30-lluvia-design.md): un
// número para toda la estancia y los potreros donde llovió distinto,
// corregidos a mano. Un renglón vacío queda sin dato. Se llega desde el "+" →
// Eventos → "Lluvia", o desde la ficha de un potrero (?potrero=: ese va
// primero). Nunca muestra estimados del clima: el dato es el del pluviómetro.
export default function LluviaPage() {
  const [params] = useSearchParams();
  const inicial = Number(params.get('potrero')) || null;
  const estancia = useEstancia();
  const [campoInicial, setCampoInicial] = useState(null);
  // Con "Todas": la estancia de lo que se estaba cargando, si se volvió con "Seguir" (borrador, 11/12).
  const guardado = useBorradorARestaurar();
  const [elegida, setElegida] = useState(guardado?.campo ?? null);
  const [errors, setErrors] = useState([]);

  // Desde la ficha de un potrero: su estancia, aunque arriba diga "Todas".
  useEffect(() => {
    if (!inicial) return;
    getPotrero(inicial)
      .then(({ data }) => setCampoInicial(data.campo))
      .catch((error) => setErrors(getErrorMessages(error, 'No se pudo cargar el potrero')));
  }, [inicial]);

  const campo = campoInicial ?? (estancia.todas ? elegida : estancia.campo);
  const esperando = inicial && !campoInicial && !errors.length;

  return (
    <main className="mx-auto max-w-3xl px-4 py-4 sm:py-8">
      <Link to={inicial ? `/pecuaria/potreros/${inicial}` : '/pecuaria/potreros'} className="inline-flex min-h-11 items-center text-sm text-campo-600 hover:underline">
        ← {inicial ? 'Volver al potrero' : 'Potreros'}
      </Link>
      <h1 className="mt-1 text-2xl font-bold">Anotar lluvia</h1>
      {campo && <p className="text-sm font-medium text-suelo-700">{campo.nombre}</p>}
      <div className="mt-3">
        <ErrorList errors={errors} />
      </div>

      {esperando && <EsqueletoLista testId="esqueleto-potreros-elegir" />}
      {!esperando && !campo && estancia.esFeedlot && <Notice>Los feedlots no llevan lluvia. Elegí una estancia arriba.</Notice>}
      {!esperando && !campo && !estancia.esFeedlot && estancia.todas && (
        <section aria-label="Elegí la estancia">
          <h2 className="mb-1 text-sm font-semibold text-suelo-700">¿En qué estancia?</h2>
          <ul className="divide-y divide-suelo-200 rounded-lg border border-suelo-200 bg-superficie">
            {(estancia.camposDelGrupo ?? []).map((c) => (
              <li key={c.id}>
                <button type="button" onClick={() => setElegida(c)} className="w-full px-3 py-3 text-left font-medium hover:bg-suelo-100">
                  {c.nombre}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {campo && <Carga key={campo.id} campo={campo} inicial={inicial} onCambiarEstancia={!campoInicial && estancia.todas ? () => setElegida(null) : null} />}
    </main>
  );
}

function Carga({ campo, inicial, onCambiarEstancia }) {
  const { potreros, errors: errorsLista } = usePotreros(campo.id);
  const navigate = useNavigate();
  const location = useLocation();
  // Lo que se estaba cargando, si se volvió con "Seguir" y es de esta estancia (borrador, 11/12).
  const restaurar = useBorradorARestaurar();
  const guardado = restaurar?.campo?.id === campo.id ? restaurar : null;
  const [atajo, setAtajo] = useState(guardado?.atajo ?? 'hoy'); // hoy | ayer | otro
  const [fecha, setFecha] = useState(guardado?.fecha ?? hoy());
  const [paraTodos, setParaTodos] = useState(guardado?.paraTodos ?? '');
  const [corregidos, setCorregidos] = useState(guardado?.corregidos ?? {}); // potreroId → texto
  const [yaTiene, setYaTiene] = useState({}); // potreroId → mm de ese día
  const [busqueda, setBusqueda] = useState('');
  const [nota, setNota] = useState(guardado?.nota ?? '');
  const [errors, setErrors] = useState([]);
  const [ocupado, setOcupado] = useState(false);
  const [listo, setListo] = useState(null); // cuántos se guardaron

  // Lo ya anotado ese día, para avisar en cada renglón.
  useEffect(() => {
    let vigente = true;
    getLluviaDelDia(campo.id, fecha)
      .then(({ data }) => {
        if (!vigente) return;
        const suma = {};
        for (const l of data.lecturas ?? []) suma[l.potreroId] = (suma[l.potreroId] ?? 0) + l.mm;
        setYaTiene(suma);
      })
      .catch(() => vigente && setYaTiene({}));
    return () => {
      vigente = false;
    };
  }, [campo.id, fecha, listo]);

  // Los corrales no llevan lluvia. Todos los potreros cuentan (la carga es de
  // la estancia entera); la búsqueda solo achica lo que se ve. El de la ficha, primero.
  const todos = useMemo(() => {
    if (!potreros) return [];
    const con = potreros.filter((p) => p.llevaPasto !== false && p.tipo !== 'CORRAL');
    return [...con.filter((p) => p.id === inicial), ...con.filter((p) => p.id !== inicial)];
  }, [potreros, inicial]);
  const visibles = useMemo(() => {
    const encontrados = new Set(filtrarBusqueda(todos, busqueda, textosPotrero));
    return todos.filter((p) => encontrados.has(p) || p.id === inicial);
  }, [todos, busqueda, inicial]);

  const lecturas = lecturasParaGuardar(todos, paraTodos, corregidos);
  const resumen = resumenCarga(todos, paraTodos, corregidos);
  const invalidoParaTodos = Number.isNaN(numeroMm(paraTodos));
  const hayInvalidos = invalidoParaTodos || todos.some((p) => Number.isNaN(numeroMm(valorDe(p.id, paraTodos, corregidos))));

  const elegirAtajo = (a) => {
    setAtajo(a);
    if (a !== 'otro') setFecha(fechaDeAtajo(a, hoy()));
  };

  // El borrador (11/12): se guarda en el celular mientras se completa.
  const { borrar } = useBorrador({
    tipo: 'lluvia',
    titulo: ['Lluvia', campo.nombre, paraTodos.trim() && `${paraTodos.trim()} mm`].filter(Boolean).join(' · '),
    estado: { campo: { id: campo.id, nombre: campo.nombre }, atajo, fecha, paraTodos, corregidos, nota },
    listo: Boolean(potreros),
  });
  function cancelar() {
    borrar();
    if (location.key !== 'default') navigate(-1);
    else navigate(inicial ? `/pecuaria/potreros/${inicial}` : '/pecuaria/potreros');
  }

  async function guardar() {
    const repetidos = lecturas.filter((l) => yaTiene[l.potreroId] != null).length;
    if (repetidos && !window.confirm(`Ya hay lluvia anotada ese día en ${plural(repetidos, 'potrero', 'potreros')}. ¿Es otra lluvia?`)) return;
    setOcupado(true);
    setErrors([]);
    try {
      const todosMm = numeroMm(paraTodos);
      await registrarLluvia({ campoId: campo.id, fecha, lecturas, ...(todosMm != null && { mmParaTodos: todosMm }), nota });
      borrar();
      setListo(lecturas.length);
      setParaTodos('');
      setCorregidos({});
      setNota('');
    } catch (error) {
      setErrors(getErrorMessages(error, 'No se pudo guardar la lluvia'));
    } finally {
      setOcupado(false);
    }
  }

  if (listo != null) {
    return (
      <section className="mt-2 space-y-3" data-testid="lluvia-lista">
        <Notice tone="ok">Lluvia anotada en {plural(listo, 'potrero', 'potreros')}.</Notice>
        <div className="grid gap-2 sm:grid-cols-2">
          <button type="button" onClick={() => setListo(null)} className={buttonClass}>
            Anotar otra
          </button>
          <Link to={inicial ? `/pecuaria/potreros/${inicial}` : '/pecuaria/potreros'} className="rounded-md border border-suelo-300 px-3 py-2 text-center text-sm font-medium text-suelo-800 hover:border-campo-500">
            {inicial ? 'Volver al potrero' : 'Ver los potreros'}
          </Link>
        </div>
      </section>
    );
  }

  const chip = (a, texto) => (
    <button
      type="button"
      aria-pressed={atajo === a}
      onClick={() => elegirAtajo(a)}
      className={`rounded-full border px-3 py-1.5 text-sm ${atajo === a ? 'border-campo-600 bg-campo-50 font-semibold text-campo-700' : 'border-suelo-300 text-suelo-700 hover:border-campo-500'}`}
    >
      {texto}
    </button>
  );

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-suelo-600">¿Cuándo?</span>
        {chip('hoy', 'Hoy')}
        {chip('ayer', 'Ayer')}
        {chip('otro', 'Otro día')}
        {atajo === 'otro' && (
          <input type="date" aria-label="Fecha" required value={fecha} max={hoy()} onChange={(e) => e.target.value && setFecha(e.target.value)} className={`${inputClass} w-auto`} />
        )}
        {onCambiarEstancia && (
          <button type="button" onClick={onCambiarEstancia} className="ml-auto text-sm text-campo-600 hover:underline">
            Cambiar de estancia
          </button>
        )}
      </div>

      <label className="mt-4 block text-sm font-semibold text-suelo-800">
        Lo que marcó el pluviómetro (mm)
        <input
          aria-label="mm para todos"
          inputMode="decimal"
          enterKeyHint="done"
          onKeyDown={cerrarTecladoConEnter}
          value={paraTodos}
          onChange={(e) => setParaTodos(e.target.value)}
          placeholder="Por ejemplo: 20"
          className={`${inputClass} mt-1 text-lg ${invalidoParaTodos ? 'border-red-500' : ''}`}
        />
      </label>
      <p className="mt-1 text-xs text-suelo-600">
        Va para todos los potreros; abajo cambiás donde llovió distinto.
        <Info etiqueta="Cómo se anota">Anotá lo que marcó y vaciá el pluviómetro. Un potrero que dejes vacío queda sin dato (no es 0).</Info>
      </p>
      {invalidoParaTodos && <p className="mt-1 text-xs text-red-700">Número no válido (de 0 a 500)</p>}

      <label className="mt-3 flex items-center gap-2 rounded-md border border-suelo-300 bg-superficie px-3 py-2">
        <Icono nombre="buscar" className="h-4 w-4 text-suelo-500" />
        <input
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          enterKeyHint="search"
          onKeyDown={cerrarTecladoConEnter}
          placeholder="Buscar potrero"
          aria-label="Buscar potrero"
          className="w-full bg-transparent text-sm outline-none placeholder:text-suelo-400"
        />
      </label>

      <ErrorList errors={[...errorsLista, ...errors]} />
      {!potreros && !errorsLista.length && <EsqueletoLista testId="esqueleto-potreros-elegir" />}
      {potreros && visibles.length === 0 && <p className="py-4 text-sm text-suelo-600">{busqueda ? 'Ningún potrero coincide.' : 'Esta estancia no tiene potreros.'}</p>}

      <ul className="mt-2 divide-y divide-suelo-200 rounded-lg border border-suelo-200 bg-superficie" data-testid="lista-lluvia">
        {visibles.map((p) => {
          const texto = valorDe(p.id, paraTodos, corregidos);
          const mm = numeroMm(texto);
          const corregido = p.id in corregidos && mm != null && !Number.isNaN(mm) && mm !== numeroMm(paraTodos);
          return (
            <li key={p.id} className={`flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2 ${p.id === inicial ? 'bg-campo-50' : ''}`} data-testid={`lluvia-${p.id}`}>
              <span className="min-w-0 flex-1">
                <span className="font-semibold">{p.nombre}</span> <UsoBadge uso={p.usoActual} />
                {yaTiene[p.id] != null && (
                  <span className="block text-xs text-amber-800">
                    ya tiene {textoMm(yaTiene[p.id])} el {diaMes(fecha)}
                  </span>
                )}
                {Number.isNaN(mm) && <span className="block text-xs text-red-700">Número no válido (de 0 a 500)</span>}
              </span>
              {corregido && <span className="text-xs font-medium text-campo-700">corregido</span>}
              {mm == null && <span className="text-xs text-suelo-500">sin dato</span>}
              <input
                aria-label={`mm en ${p.nombre}`}
                inputMode="decimal"
                enterKeyHint="done"
                onKeyDown={cerrarTecladoConEnter}
                value={texto}
                onChange={(e) => setCorregidos((c) => ({ ...c, [p.id]: e.target.value }))}
                className={`${inputClass} w-20 text-right ${Number.isNaN(mm) ? 'border-red-500' : ''}`}
              />
            </li>
          );
        })}
      </ul>

      {potreros && todos.length > 0 && (
        <>
          <label className="mt-4 block text-sm text-suelo-600">
            Nota (opcional)
            <input value={nota} onChange={(e) => setNota(e.target.value)} maxLength={255} placeholder="Por ejemplo: tormenta de la tarde" className={`${inputClass} mt-1`} />
          </label>
          {/* El botón queda a mano mientras se baja por la lista. */}
          <div className="sticky bottom-0 -mx-4 mt-3 bg-suelo-50/95 px-4 py-3 backdrop-blur">
            <p className="mb-2 text-xs text-suelo-600" data-testid="resumen-lluvia">
              {[plural(resumen.anotan, 'potrero', 'potreros'), resumen.corregidos > 0 && plural(resumen.corregidos, 'corregido', 'corregidos'), resumen.sinDato > 0 && `${resumen.sinDato} sin dato`]
                .filter(Boolean)
                .join(' · ')}
            </p>
            <div className="flex gap-2">
              <button type="button" onClick={cancelar} disabled={ocupado} className="shrink-0 rounded-md border border-suelo-300 bg-superficie px-4 text-sm font-medium text-suelo-800 disabled:opacity-50">
                Cancelar
              </button>
              <button type="button" disabled={!lecturas.length || hayInvalidos || ocupado} onClick={guardar} className={buttonClass}>
                {ocupado ? 'Guardando…' : lecturas.length ? 'Guardar lluvia' : 'Escribí los mm'}
              </button>
            </div>
          </div>
        </>
      )}
    </>
  );
}
