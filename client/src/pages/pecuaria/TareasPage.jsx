import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { borrarTarea, crearTarea, editarTarea, estadoTarea, getTareas } from '../../api/tareas';
import { getErrorMessages } from '../../api/axios';
import { useAuth } from '../../context/AuthContext';
import { useEstancia } from '../../context/EstanciaContext';
import usePuede from '../../hooks/usePuede';
import usePotreros from '../../hooks/usePotreros';
import Icono from '../../components/Icono';
import { EsqueletoLista } from '../../components/Esqueleto';
import { ErrorList, inputClass } from '../../components/ui';
import { TONO_CUANDO, cuando, cuantas, donde, porcentajeAvance, seMideSolo, separar, textoAvance, textoHecha, textoSemana } from '../../components/tareas';
import { debePreguntar, estanciasQueAnota, guardarRespuesta, leerRespuesta } from '../../components/clima';
import { rutaLluvia, veDatosAlDia } from '../../navegacion/menu';
import { Encabezado, PestanasLink, SinEstancia } from './comun';

// Tareas y objetivos (vistas por rol, 06/12; docs/superpowers/plans/2026-12-06-vistas-por-rol.md).
// Desde el 11/12 (docs/superpowers/prompts/2026-12-11-cambios-sabado.md §2 y
// §3) van por separado: la página Tareas tiene las tareas sueltas (para un día)
// y la pregunta del clima; los objetivos (con un plazo) van en la pestaña
// Objetivos del Inicio. Las dos son esta misma vista con otro `tipo`.
// Quien tiene "Datos al día" en el Inicio (el jefe pecuario, bloque 8 de la
// noche del 12/12) ve acá también los Objetivos, en su pestaña (?lista=objetivos).
export default function TareasPage() {
  const { user } = useAuth();
  const [params] = useSearchParams();
  if (!veDatosAlDia(user)) return <VistaTareas tipo="TAREA" titulo="Tareas" conClima />;
  const actual = params.get('lista') === 'objetivos' ? 'objetivos' : 'tareas';
  const arriba = (
    <PestanasLink
      etiqueta="Tareas u objetivos"
      testId="pestanas-tareas"
      actual={actual}
      items={[
        { clave: 'tareas', texto: 'Tareas', to: '/pecuaria/tareas' },
        { clave: 'objetivos', texto: 'Objetivos', to: '/pecuaria/tareas?lista=objetivos' },
      ]}
    />
  );
  if (actual === 'objetivos') return <VistaTareas key="objetivos" tipo="OBJETIVO" titulo="Objetivos" arriba={arriba} />;
  return <VistaTareas key="tareas" tipo="TAREA" titulo="Tareas" conClima arriba={arriba} />;
}

const TEXTOS = {
  TAREA: {
    vacio: 'No hay tareas pendientes. Con "+ Agregar" dejás una.',
    vacioSinCrear: 'No hay tareas pendientes. Cuando el encargado deje una, aparece acá.',
    hechas: 'No hay tareas hechas en el último mes.',
    nueva: '+ Agregar',
  },
  OBJETIVO: {
    vacio: 'No hay objetivos pendientes. Con "+ Agregar" dejás uno.',
    vacioSinCrear: 'No hay objetivos pendientes. Cuando el encargado deje uno, aparece acá.',
    hechas: 'No hay objetivos cumplidos en el último mes.',
    nueva: '+ Agregar',
  },
};

// tipo: 'TAREA' o 'OBJETIVO'. arriba: lo que va antes del título (en el
// Inicio, la Manga abierta y las pestañas).
export function VistaTareas({ tipo, titulo, arriba = null, conClima = false }) {
  const puedo = usePuede();
  const { user } = useAuth();
  const { campoId, todas, campo, camposDelGrupo } = useEstancia();
  const [params, setParams] = useSearchParams();
  const ver = params.get('estado') === 'hechas' || (tipo === 'TAREA' && params.get('ver') === 'hechas') ? 'HECHA' : 'PENDIENTE';
  const [datos, setDatos] = useState(null);
  const [errors, setErrors] = useState([]);
  const [form, setForm] = useState(null); // null | { nueva: true } | una tarea
  const textos = TEXTOS[tipo];

  const enVista = useMemo(() => (todas ? camposDelGrupo ?? [] : campo ? [campo] : []), [todas, camposDelGrupo, campo]);

  const cargar = useCallback(() => {
    if (!campoId && !todas) return undefined;
    let vigente = true;
    getTareas(todas ? null : campoId)
      .then(({ data }) => vigente && setDatos(data))
      .catch((e) => vigente && setErrors(getErrorMessages(e, 'No se pudieron cargar las tareas')));
    return () => {
      vigente = false;
    };
  }, [campoId, todas]);

  useEffect(() => {
    setDatos(null);
    setErrors([]);
    setForm(null);
    return cargar();
  }, [cargar]);

  if (!campoId && !todas) {
    return (
      <main className="w-full px-4 pb-4 pt-5 sm:pt-8 lg:px-6">
        {arriba}
        <Encabezado titulo={titulo} />
        <SinEstancia />
      </main>
    );
  }

  const ids = new Set(enVista.map((c) => c.id));
  const tareas = (datos?.tareas ?? []).filter((t) => ids.has(t.campo.id) && (t.tipo === 'OBJETIVO') === (tipo === 'OBJETIVO'));
  const hoy = datos?.hoy;
  const { objetivos, tareas: sueltas } = separar(tareas, ver);
  const items = tipo === 'OBJETIVO' ? objetivos : sueltas;
  const conSigla = enVista.length > 1;

  // Después de guardar, la lista vuelve a pedirse (lo hecho y lo de los demás).
  const accion = async (fn, mensaje) => {
    setErrors([]);
    try {
      await fn();
      setForm(null);
      cargar();
      return true;
    } catch (e) {
      setErrors(getErrorMessages(e, mensaje));
      return false;
    }
  };
  const marcar = (t) => accion(() => estadoTarea(t.id, t.estado === 'HECHA' ? 'PENDIENTE' : 'HECHA'), 'No se pudo marcar');

  const verPestana = (estado) =>
    setParams((p) => {
      const n = new URLSearchParams(p);
      n.delete('estado');
      if (tipo === 'TAREA') n.delete('ver');
      if (estado === 'HECHA') n.set('estado', 'hechas');
      return n;
    });

  return (
    <main className="w-full px-4 pb-4 pt-5 sm:pt-8 lg:px-6 lg:pb-10">
      {arriba}
      <Encabezado titulo={titulo}>
        {puedo('tareas:CREAR') && !form && (
          <button type="button" onClick={() => setForm({ nueva: true })} className="min-h-11 rounded-md bg-boton px-3 text-sm font-medium text-white hover:bg-boton-hover">
            {textos.nueva}
          </button>
        )}
      </Encabezado>

      {conClima && <PreguntaClima estancias={estanciasQueAnota(user, enVista)} clima={datos?.clima} hoy={hoy} puedeLluvia={puedo('pecuaria:CREAR')} />}

      <ErrorList errors={errors} />

      {form && hoy && (
        <FormTarea
          tipo={tipo}
          tarea={form.nueva ? null : form}
          estancias={enVista}
          hoy={hoy}
          puedeBorrar={puedo('tareas:ANULAR')}
          onCancelar={() => setForm(null)}
          onGuardar={(d) => accion(() => (form.nueva ? crearTarea(d) : editarTarea(form.id, d)), 'No se pudo guardar')}
          onBorrar={() => accion(() => borrarTarea(form.id), 'No se pudo borrar')}
        />
      )}

      <nav aria-label="Pendientes o hechas" className="mb-3 mt-4 flex gap-1 border-b border-suelo-200">
        {[
          ['PENDIENTE', 'Pendientes'],
          ['HECHA', 'Hechas'],
        ].map(([estado, texto]) => (
          <button
            key={estado}
            type="button"
            onClick={() => verPestana(estado)}
            aria-pressed={ver === estado}
            className={`-mb-px min-h-11 border-b-2 px-3 text-sm font-medium ${ver === estado ? 'border-campo-600 text-campo-700' : 'border-transparent text-suelo-600'}`}
          >
            {texto}
            {datos && <span className="ml-1 text-suelo-500">({cuantas(tareas, estado)})</span>}
          </button>
        ))}
      </nav>

      {!datos && !errors.length && <EsqueletoLista filas={4} testId="esqueleto-tareas" />}
      {datos && items.length === 0 && (
        <p className="rounded-lg border border-dashed border-suelo-300 bg-superficie p-6 text-center text-sm text-suelo-600">
          {ver === 'HECHA' ? textos.hechas : puedo('tareas:CREAR') ? textos.vacio : textos.vacioSinCrear}
        </p>
      )}
      {datos && (
        <Lista titulo={titulo} items={items} hoy={hoy} conSigla={conSigla} puedeMarcar={puedo('tareas:EDITAR')} puedeEditar={puedo('tareas:CREAR')} onMarcar={marcar} onEditar={setForm} />
      )}
    </main>
  );
}

function Lista({ titulo, items, hoy, conSigla, puedeMarcar, puedeEditar, onMarcar, onEditar }) {
  if (!items.length) return null;
  return (
    <section className="mb-5" aria-label={titulo}>
      <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-suelo-500">
        {titulo} <span className="font-normal">({items.length})</span>
      </h2>
      <ul className="space-y-2">
        {items.map((t) => (
          <Item key={t.id} tarea={t} hoy={hoy} conSigla={conSigla} puedeMarcar={puedeMarcar} puedeEditar={puedeEditar} onMarcar={onMarcar} onEditar={onEditar} />
        ))}
      </ul>
    </section>
  );
}

// Un objetivo que se mide solo (11/12): el avance de la semana, sin marcar a
// mano, sin rojo ni "vencido". Al llegar a la meta, en verde.
function ItemMedido({ tarea, conSigla, puedeEditar, onEditar }) {
  const a = tarea.avance;
  const lugar = donde(tarea, { conSigla });
  const texto = (
    <>
      <span className="block break-words font-medium text-suelo-900">{tarea.titulo}</span>
      <span className="mt-0.5 block text-sm">
        {lugar && <span className="text-suelo-600">{lugar} · </span>}
        <span className={a?.cumplido ? 'font-semibold text-campo-700' : 'text-suelo-700'} data-testid="avance">
          {textoAvance(tarea)}
        </span>
      </span>
      {a && (
        <>
          <span className="mt-1.5 block h-2 overflow-hidden rounded-full bg-suelo-200" aria-hidden="true">
            <span className={`block h-full rounded-full ${a.cumplido ? 'bg-campo-600' : 'bg-trigo-500'}`} style={{ width: `${porcentajeAvance(a)}%` }} />
          </span>
          <span className="mt-1 block text-xs text-suelo-500">Se cuenta solo, {textoSemana(a)}. Vale el pasto que anote cualquiera.</span>
        </>
      )}
    </>
  );
  return (
    <li className="flex items-start gap-3 rounded-lg border border-suelo-200 bg-superficie p-3" data-testid={`tarea-${tarea.id}`}>
      <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${a?.cumplido ? 'bg-campo-600 text-white' : 'bg-trigo-100 text-trigo-700'}`} aria-hidden="true">
        <Icono nombre="pasto" className="h-5 w-5" />
      </span>
      {puedeEditar ? (
        <button type="button" onClick={() => onEditar(tarea)} className="min-w-0 flex-1 text-left" aria-label={`Editar: ${tarea.titulo}`}>
          {texto}
        </button>
      ) : (
        <div className="min-w-0 flex-1">{texto}</div>
      )}
    </li>
  );
}

function Item({ tarea, hoy, conSigla, puedeMarcar, puedeEditar, onMarcar, onEditar }) {
  if (seMideSolo(tarea)) return <ItemMedido tarea={tarea} conSigla={conSigla} puedeEditar={puedeEditar} onEditar={onEditar} />;
  const hecha = tarea.estado === 'HECHA';
  const c = cuando(tarea, hoy);
  const lugar = donde(tarea, { conSigla });
  const texto = (
    <>
      <span className={`block break-words ${hecha ? 'text-suelo-500 line-through' : 'font-medium text-suelo-900'}`}>{tarea.titulo}</span>
      <span className="mt-0.5 block text-sm">
        {lugar && <span className="text-suelo-600">{lugar} · </span>}
        {hecha ? <span className="text-suelo-500">{textoHecha(tarea)}</span> : <span className={TONO_CUANDO[c.tono]}>{c.texto}</span>}
      </span>
    </>
  );
  return (
    <li className="flex items-start gap-3 rounded-lg border border-suelo-200 bg-superficie p-3" data-testid={`tarea-${tarea.id}`}>
      {puedeMarcar ? (
        <button
          type="button"
          onClick={() => onMarcar(tarea)}
          aria-label={hecha ? `Volver a pendiente: ${tarea.titulo}` : `Marcar hecha: ${tarea.titulo}`}
          aria-pressed={hecha}
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 ${hecha ? 'border-campo-600 bg-campo-600 text-white' : 'border-suelo-300 text-transparent hover:border-campo-600'}`}
        >
          <Icono nombre="check" className="h-5 w-5" />
        </button>
      ) : (
        <span className={`mt-1.5 h-3 w-3 shrink-0 rounded-full ${hecha ? 'bg-campo-600' : 'border-2 border-suelo-300'}`} aria-hidden="true" />
      )}
      {puedeEditar && !hecha ? (
        <button type="button" onClick={() => onEditar(tarea)} className="min-w-0 flex-1 text-left" aria-label={`Editar: ${tarea.titulo}`}>
          {texto}
        </button>
      ) : (
        <div className="min-w-0 flex-1">{texto}</div>
      )}
    </li>
  );
}

// Crear o editar (CREAR); borrar (ANULAR), con confirmación.
// El tipo lo da la página (Tareas o los Objetivos del Inicio).
function FormTarea({ tipo: tipoDeLaPagina, tarea, estancias, hoy, puedeBorrar, onGuardar, onBorrar, onCancelar }) {
  const tipo = tarea?.tipo ?? tipoDeLaPagina;
  // Un objetivo puede medirse solo (11/12): "Pasto en N potreros por semana".
  const [medida, setMedida] = useState(tarea?.medida ?? '');
  const [meta, setMeta] = useState(tarea?.meta != null ? String(tarea.meta) : '');
  const [titulo, setTitulo] = useState(tarea?.titulo ?? '');
  const [campoId, setCampoId] = useState(tarea?.campo.id ?? (estancias.length === 1 ? estancias[0].id : ''));
  const [potreroId, setPotreroId] = useState(tarea?.potrero?.id ?? '');
  const [fecha, setFecha] = useState(tarea?.fecha ?? hoy);
  const [borrando, setBorrando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const { potreros } = usePotreros(campoId ? Number(campoId) : null);

  const metaN = Number(meta);
  const metaValida = Number.isInteger(metaN) && metaN >= 1 && metaN <= 500;
  const listo = medida ? metaValida && campoId : titulo.trim() && campoId && fecha;
  const guardar = async (e) => {
    e.preventDefault();
    if (!listo || enviando) return;
    setEnviando(true);
    let datos;
    if (medida) datos = tarea ? { meta: metaN } : { tipo, medida, meta: metaN, campoId: Number(campoId) };
    else {
      datos = { tipo, titulo: titulo.trim(), potreroId: potreroId ? Number(potreroId) : null, fecha };
      if (!tarea) datos.campoId = Number(campoId);
    }
    const ok = await onGuardar(datos);
    if (!ok) setEnviando(false);
  };

  return (
    <form onSubmit={guardar} className="mb-4 space-y-3 rounded-lg border border-suelo-200 bg-superficie p-4 shadow-sm" aria-label={tarea ? 'Editar' : tipo === 'OBJETIVO' ? 'Nuevo objetivo' : 'Nueva tarea'}>
      {/* Un objetivo nuevo: se marca a mano o se cuenta solo (el de pasto). */}
      {tipo === 'OBJETIVO' && !tarea && (
        <div role="group" aria-label="Cómo se cumple" className="flex flex-wrap gap-1.5">
          {[
            ['', 'Lo marco a mano'],
            ['PASTO_SEMANAL', 'Pasto por semana (se cuenta solo)'],
          ].map(([valor, texto]) => (
            <button
              key={valor || 'mano'}
              type="button"
              aria-pressed={medida === valor}
              onClick={() => setMedida(valor)}
              className={`rounded-full px-3 py-1 text-sm ${medida === valor ? 'bg-boton text-white' : 'bg-suelo-200/70 text-suelo-700 hover:bg-suelo-300/60'}`}
            >
              {texto}
            </button>
          ))}
        </div>
      )}
      {medida ? (
        <label className="block text-sm font-medium">
          ¿En cuántos potreros por semana?
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={500}
            value={meta}
            onChange={(e) => setMeta(e.target.value)}
            required
            className={`${inputClass} mt-1 w-28`}
            aria-describedby="ayuda-meta"
          />
          <span id="ayuda-meta" className="mt-1 block text-xs font-normal text-suelo-500">
            Cuenta los potreros de la estancia con pasto anotado de lunes a domingo, por quien sea. Se renueva solo cada semana.
          </span>
        </label>
      ) : (
        <label className="block text-sm font-medium">
          {tipo === 'OBJETIVO' ? '¿Cuál es el objetivo?' : '¿Qué hay que hacer?'}
          <input value={titulo} onChange={(e) => setTitulo(e.target.value)} maxLength={120} required className={`${inputClass} mt-1`} placeholder="Ej.: recorrer el 8.1 y contar terneros" />
        </label>
      )}
      {!tarea && estancias.length > 1 && (
        <label className="block text-sm font-medium">
          Estancia
          <select
            value={campoId}
            onChange={(e) => {
              setCampoId(e.target.value);
              setPotreroId('');
            }}
            required
            className={`${inputClass} mt-1`}
          >
            <option value="">Elegí la estancia</option>
            {estancias.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre}
              </option>
            ))}
          </select>
        </label>
      )}
      {!medida && (
        <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
          <label className="block min-w-0 text-sm font-medium">
            Potrero <span className="font-normal text-suelo-500">(si es de uno)</span>
            <select value={potreroId} onChange={(e) => setPotreroId(e.target.value)} disabled={!campoId} className={`${inputClass} mt-1`}>
              <option value="">Toda la estancia</option>
              {tarea?.potrero && !potreros?.some((p) => p.id === tarea.potrero.id) && <option value={tarea.potrero.id}>{tarea.potrero.nombre}</option>}
              {(potreros ?? []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nombre}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm font-medium">
            {tipo === 'OBJETIVO' ? 'Plazo' : 'Para cuándo'}
            <input type="date" value={fecha} onChange={(e) => e.target.value && setFecha(e.target.value)} required className={`${inputClass} mt-1 w-auto`} />
          </label>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button type="submit" disabled={!listo || enviando} className="rounded-md bg-boton px-4 py-2 text-sm font-medium text-white hover:bg-boton-hover disabled:opacity-50">
          {tarea ? 'Guardar' : 'Crear'}
        </button>
        <button type="button" onClick={onCancelar} className="rounded-md px-3 py-2 text-sm text-suelo-600 hover:bg-suelo-100">
          Cancelar
        </button>
        {tarea && puedeBorrar && (
          <span className="ml-auto text-sm">
            {borrando ? (
              <>
                ¿Borrarla?{' '}
                <button type="button" onClick={onBorrar} className="font-medium text-red-700 hover:underline">
                  Sí
                </button>{' '}
                ·{' '}
                <button type="button" onClick={() => setBorrando(false)} className="text-suelo-600 hover:underline">
                  No
                </button>
              </>
            ) : (
              <button type="button" onClick={() => setBorrando(true)} className="text-red-700 hover:underline">
                Borrar
              </button>
            )}
          </span>
        )}
      </div>
    </form>
  );
}

// "¿Está lloviendo en …?" Sí / No, una vez por día y estancia; la respuesta
// queda en este navegador. Cuándo se pregunta lo decide el servidor con la
// lluvia prevista (MET Norway, 11/12); sin ese dato, todos los días. Sin la
// marca "de prueba" (noche del 12/12).
function PreguntaClima({ estancias: todas, clima, hoy, puedeLluvia }) {
  const [vuelta, setVuelta] = useState(0);
  const estancias = todas.filter((c) => debePreguntar(clima, c.id));
  if (!hoy || !estancias.length) return null;
  const responder = (campoId, valor) => {
    guardarRespuesta(campoId, hoy, valor);
    setVuelta(vuelta + 1);
  };
  return (
    <section aria-label="Clima" className="mb-3 rounded-lg border border-suelo-200 bg-superficie p-3" data-testid="pregunta-clima">
      <h2 className="flex items-center gap-2 text-sm font-semibold">
        <Icono nombre="lluvia" className="h-5 w-5 text-campo-600" />
        Clima
      </h2>
      <ul className="mt-2 divide-y divide-suelo-100">
        {estancias.map((c) => {
          const r = leerRespuesta(c.id, hoy);
          return (
            <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
              {r === null ? (
                <>
                  <span className="min-w-0 flex-1">¿Está lloviendo en {c.nombre}?</span>
                  <span className="flex gap-2">
                    <button type="button" onClick={() => responder(c.id, 'si')} className="rounded-md border border-campo-600 px-4 py-1.5 font-medium text-campo-700 hover:bg-campo-50">
                      Sí
                    </button>
                    <button type="button" onClick={() => responder(c.id, 'no')} className="rounded-md border border-suelo-300 px-4 py-1.5 font-medium text-suelo-700 hover:bg-suelo-50">
                      No
                    </button>
                  </span>
                </>
              ) : (
                <>
                  <span className="min-w-0 flex-1">{r === 'si' ? `Está lloviendo en ${c.nombre}.` : `No llueve en ${c.nombre}.`}</span>
                  {r === 'si' && puedeLluvia && (
                    <Link to={rutaLluvia()} className="font-medium text-campo-700 hover:underline">
                      Anotar cuánto llovió
                    </Link>
                  )}
                  <button type="button" onClick={() => responder(c.id, null)} className="text-suelo-500 hover:underline">
                    Cambiar
                  </button>
                </>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
