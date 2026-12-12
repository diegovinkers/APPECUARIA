// @vitest-environment jsdom
// El camino de 4 pasos de un evento: qué → a quién → datos → revisar y
// confirmar, con el buscador, el sexo, "arranca donde estás", volver sin
// perder lo cargado y "Hacer otro igual".
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const TODOS = ['CAMPO', 'POTRERO', 'CATEGORIA', 'LOTE', 'PARTE_LOTE'];
const TIPOS = vi.hoisted(() => []);
const api = vi.hoisted(() => ({
  getTiposMovimiento: vi.fn(),
  getPotrero: vi.fn(),
  getLote: vi.fn(),
  vistaPreviaEventoRegistro: vi.fn(),
  registrarEventoRegistro: vi.fn(),
  getProcesos: vi.fn(),
  getManga: vi.fn(),
}));
// tipo: el de las estancias (con 'ESTANCIA' tienen Manga); potreros: otra lista.
const estado = vi.hoisted(() => ({ todas: false, tipo: undefined, potreros: null }));
vi.mock('../../api/pecuaria', () => api);
const EG = { id: 1, sigla: 'EG', nombre: 'La Gateada' };
vi.mock('../../context/EstanciaContext', () => ({
  useEstancia: () => ({
    campos: [{ id: 1, sigla: 'EG', nombre: 'La Gateada', tipo: estado.tipo }, { id: 2, sigla: 'ES', nombre: 'El Silencio', tipo: estado.tipo }],
    campoId: estado.todas ? null : 1,
    todas: estado.todas,
    campo: estado.todas ? null : { id: 1, sigla: 'EG', nombre: 'La Gateada' },
    camposDelGrupo: [{ id: 1, sigla: 'EG', nombre: 'La Gateada' }, { id: 2, sigla: 'ES', nombre: 'El Silencio' }],
    esFeedlot: false,
  }),
}));
const POTREROS = [
  {
    id: 10,
    nombre: '10.3',
    stock: {
      lotes: [
        { loteId: 101, lote: '10.3 · Terneros', categoriaId: 1, categoria: 'Terneros', sexo: 'MACHO', cabezas: 80, pesoPromedioKg: 250 },
        { loteId: 102, lote: '10.3 · Vacas', categoriaId: 2, categoria: 'Vacas', sexo: 'HEMBRA', cabezas: 40, pesoPromedioKg: null },
      ],
    },
  },
  { id: 12, nombre: '12', stock: { lotes: [{ loteId: 121, lote: '12 · Novillos', categoriaId: 3, categoria: 'Novillos', sexo: 'MACHO', cabezas: 50 }] } },
];
vi.mock('../../hooks/usePotreros', () => ({ default: (campoId) => ({ potreros: campoId ? (estado.potreros ?? POTREROS) : null, errors: [] }) }));
// Por defecto, el jefe (carga procesos); el capataz, sin pecuaria-procesos:CREAR (11/12).
const JEFE = ['pecuaria:VER', 'pecuaria:CREAR', 'pecuaria-procesos:VER', 'pecuaria-procesos:CREAR'];
// id: la persona (con id se guarda el borrador; por defecto, sin id).
const permisos = vi.hoisted(() => ({ lista: [], id: null }));
vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ user: { id: permisos.id, esSuperadmin: false, permisos: permisos.lista } }) }));

const { default: EventoPage } = await import('./EventoPage.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const tipo = (id, clave, nombre, extra = {}) => ({ id, clave, nombre, efecto: 'REGISTRO', activo: true, orden: id * 10, sexo: 'CUALQUIERA', niveles: TODOS, ...extra });
TIPOS.push(
  tipo(15, 'PESADA', 'Pesada', { niveles: ['POTRERO', 'CATEGORIA', 'LOTE', 'PARTE_LOTE'] }),
  tipo(16, 'ECOGRAFIA', 'Ecografía', { sexo: 'HEMBRA', niveles: ['CATEGORIA', 'LOTE', 'PARTE_LOTE'] }),
  tipo(24, 'VACUNA_AFTOSA', 'Vacuna aftosa'),
  tipo(27, 'RECUENTO', 'Recuento', { niveles: ['CAMPO', 'POTRERO', 'LOTE'] }),
  tipo(18, 'ENTORE', 'Entore o servicio', { niveles: ['POTRERO', 'CATEGORIA', 'LOTE', 'PARTE_LOTE'] }),
  // Mueve, pero se anota desde Eventos (24/11: salió del "+").
  tipo(30, 'DESTETE', 'Destete', { efecto: 'MUEVE', niveles: ['POTRERO', 'LOTE', 'PARTE_LOTE'] }),
  // Los demás que mueven no están en Eventos.
  tipo(31, 'VENTA', 'Venta', { efecto: 'SALE' }),
);

let contenedor;
let root;
const almacen = new Map();

function Donde() {
  const { pathname, search } = useLocation();
  return <p data-testid="donde">{pathname + search}</p>;
}

async function montar(ruta) {
  act(() =>
    root.render(
      <MemoryRouter initialEntries={[ruta]}>
        <Routes>
          <Route path="/pecuaria/eventos/nuevo" element={<EventoPage />} />
          <Route path="*" element={<Donde />} />
        </Routes>
      </MemoryRouter>,
    ),
  );
  await act(async () => {});
}

const texto = () => contenedor.textContent;
const botones = () => [...contenedor.querySelectorAll('button')];
const boton = (t) => botones().find((b) => b.textContent.trim() === t || b.textContent.trim().startsWith(t));
const click = async (el) => {
  await act(async () => el.click());
};
const pasoActual = () => contenedor.querySelector('[aria-current="step"]').textContent;
const escribir = async (el, valor) => {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  await act(async () => {
    setter.call(el, valor);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
};
const casilla = (lote) => [...contenedor.querySelectorAll('label')].find((l) => l.textContent.includes(lote))?.querySelector('input[type="checkbox"]');
// El último botón dice lo que guarda (12/12): "Guardar recuento", "Guardar pesada"…
const guardar = () => [...contenedor.querySelectorAll('button')].find((b) => /^Guardar /.test(b.textContent.trim()));
const seguir = () => boton('Seguir') ?? boton('Revisar') ?? guardar();

beforeEach(() => {
  permisos.lista = JEFE;
  permisos.id = null;
  estado.todas = false;
  estado.tipo = undefined;
  estado.potreros = null;
  almacen.clear();
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation((k) => almacen.get(k) ?? null);
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation((k, v) => almacen.set(k, v));
  vi.spyOn(Storage.prototype, 'removeItem').mockImplementation((k) => almacen.delete(k));
  for (const f of Object.values(api)) f.mockReset();
  api.getTiposMovimiento.mockResolvedValue({ data: TIPOS });
  api.getProcesos.mockResolvedValue({ data: [] });
  api.getPotrero.mockResolvedValue({ data: { id: 10, campoId: 1 } });
  api.getLote.mockResolvedValue({ data: { lote: { id: 121, campoId: 1 } } });
  api.vistaPreviaEventoRegistro.mockResolvedValue({
    data: {
      tipo: { id: 24, clave: 'VACUNA_AFTOSA', nombre: 'Vacuna aftosa' },
      oracion: 'Vas a anotar Vacuna aftosa en 1 lote, 80 cabezas, el 20/11/2026',
      cambiaStock: false,
      avisos: [],
      lineas: [{ loteId: 101, lote: '10.3 · Terneros', potrero: '10.3', cabezas: 80, texto: 'Producto: Bivalente' }],
    },
  });
  api.registrarEventoRegistro.mockResolvedValue({ data: { grupoId: 'g1', eventos: [], oracion: 'Anotaste Vacuna aftosa en 1 lote, 80 cabezas, el 20/11/2026' } });
  contenedor = document.createElement('div');
  document.body.appendChild(contenedor);
  root = createRoot(contenedor);
});

afterEach(() => {
  act(() => root.unmount());
  contenedor.remove();
  vi.restoreAllMocks();
});

describe('por la Manga (operaciones, fase 3)', () => {
  beforeEach(() => {
    estado.tipo = 'ESTANCIA';
    api.getManga.mockResolvedValue({
      data: {
        campo: { id: 1, sigla: 'EG', nombre: 'La Gateada' },
        operaciones: [{ operacion: { id: 45, titulo: 'Vacunación', estado: 'ABIERTA' }, desde: '2026-11-28', cabezas: 30, lotes: [{ categoria: 'Terneros', cabezas: 30 }] }],
      },
    });
  });

  it('en Datos: "¿Por la Manga o derecho?" (sin nada marcado, hay que contestarla); por la Manga manda porManga y la operación a la que se suma', async () => {
    await montar('/pecuaria/eventos/nuevo?tipo=24');
    await click(casilla('10.3 · Terneros'));
    await click(seguir());
    const caja = contenedor.querySelector('[data-testid="elegir-manga"]');
    expect(caja.textContent).toContain('¿Por la Manga o derecho?');
    const [derecho, manga] = caja.querySelectorAll('button');
    expect([derecho.textContent, manga.textContent]).toEqual(['Derecho', 'Pasan por la Manga']);
    expect(derecho.getAttribute('aria-pressed')).toBe('false');
    expect(manga.getAttribute('aria-pressed')).toBe('false');
    expect(boton('Revisar').disabled).toBe(true);
    await click(manga);
    const select = contenedor.querySelector('select[aria-label="En la Manga"]');
    expect([...select.options].map((o) => o.textContent)).toEqual(['Empezar de nuevo', 'Sumar a Vacunación en la Manga (30 Terneros)']);
    await act(async () => {
      select.value = '45';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await click(boton('Revisar'));
    expect(api.vistaPreviaEventoRegistro).toHaveBeenCalledWith(expect.objectContaining({ lineas: [{ loteId: 101 }], porManga: true, operacionId: 45 }));

    api.registrarEventoRegistro.mockResolvedValue({
      data: { grupoId: 'g1', eventos: [], oracion: 'Anotaste Vacuna aftosa en 1 lote, 80 cabezas', operacion: { id: 45, tipo: 'MANGA', estado: 'ABIERTA', cabezasEnManga: 110 } },
    });
    await click(guardar());
    expect(texto()).toContain('Quedan 110 en la Manga.');
    await click(boton('Listo'));
    expect(contenedor.querySelector('[data-testid="donde"]').textContent).toBe('/pecuaria/operaciones/45');
  });

  it('derecho no manda porManga; la última respuesta ya no se recuerda (revisión del 11/12)', async () => {
    almacen.set('por-manga', 'manga');
    await montar('/pecuaria/eventos/nuevo?tipo=24');
    await click(casilla('12 · Novillos'));
    await click(seguir());
    const [derecho, manga] = contenedor.querySelector('[data-testid="elegir-manga"]').querySelectorAll('button');
    expect(manga.getAttribute('aria-pressed')).toBe('false');
    await click(derecho);
    await click(boton('Revisar'));
    expect(api.vistaPreviaEventoRegistro.mock.calls.at(-1)[0]).not.toHaveProperty('porManga');
  });

  it('lo que ya está en la Manga no pregunta (y la Manga aparece para elegir)', async () => {
    estado.potreros = [
      { id: 99, nombre: 'Manga', tipo: 'MANGA', stock: { lotes: [{ loteId: 991, lote: '8.1 · Manga', categoriaId: 1, categoria: 'Terneros', sexo: 'MACHO', cabezas: 30, operacionId: 45 }] } },
      ...POTREROS,
    ];
    await montar('/pecuaria/eventos/nuevo?tipo=24');
    await click(casilla('8.1 · Manga'));
    await click(seguir());
    expect(contenedor.querySelector('[data-testid="elegir-manga"]')).toBeNull();
  });

  it('sin Manga (un feedlot o una estancia sin tipo) no pregunta', async () => {
    estado.tipo = 'CONFINAMIENTO';
    await montar('/pecuaria/eventos/nuevo?tipo=24');
    await click(casilla('10.3 · Terneros'));
    await click(seguir());
    expect(contenedor.querySelector('[data-testid="elegir-manga"]')).toBeNull();
    expect(api.getManga).not.toHaveBeenCalled();
  });
});

describe('el camino de 4 pasos', () => {
  it('qué → a quién → datos → revisar → confirmar; se vuelve atrás sin perder lo cargado', async () => {
    await montar('/pecuaria/eventos/nuevo?tipo=24');
    expect(contenedor.querySelector('h1').textContent).toBe('Vacuna aftosa');
    expect(pasoActual()).toMatch(/2Animales/);
    // Sin nada elegido no se puede seguir.
    expect(seguir().disabled).toBe(true);
    await click(casilla('10.3 · Terneros'));
    expect(texto()).toContain('1 lote · 80 cab');
    await click(seguir());

    expect(pasoActual()).toMatch(/3Datos/);
    const producto = [...contenedor.querySelectorAll('label')].find((l) => l.textContent.startsWith('Producto')).querySelector('input');
    await escribir(producto, 'Bivalente');
    // Atrás: lo elegido sigue; adelante otra vez: el producto sigue.
    await click(boton('Atrás'));
    expect(pasoActual()).toMatch(/2Animales/);
    expect(casilla('10.3 · Terneros').checked).toBe(true);
    await click(seguir());
    expect([...contenedor.querySelectorAll('input')].some((i) => i.value === 'Bivalente')).toBe(true);

    await click(boton('Revisar'));
    expect(api.vistaPreviaEventoRegistro).toHaveBeenCalledWith(
      expect.objectContaining({ tipoId: 24, nivel: 'LOTE', lineas: [{ loteId: 101 }], datos: { producto: 'Bivalente' } }),
    );
    expect(pasoActual()).toMatch(/4Confirmar/);
    expect(contenedor.querySelector('[data-testid="oracion"]').textContent).toBe('Vas a anotar Vacuna aftosa en 1 lote, 80 cabezas, el 20/11/2026.');

    await click(guardar());
    expect(api.registrarEventoRegistro).toHaveBeenCalledTimes(1);
    expect(contenedor.querySelector('[data-testid="hecho"]').textContent).toMatch(/^Anotaste Vacuna aftosa/);
  });

  it('"Hacer otro igual": mismo tipo y fecha, sin elegir a quién', async () => {
    await montar('/pecuaria/eventos/nuevo?tipo=24');
    await click(casilla('12 · Novillos'));
    await click(seguir());
    const fecha = contenedor.querySelector('input[type="date"]');
    await escribir(fecha, '2026-11-18');
    await click(boton('Revisar'));
    await click(guardar());
    await click(boton('Hacer otro igual'));

    expect(contenedor.querySelector('h1').textContent).toBe('Vacuna aftosa');
    expect(pasoActual()).toMatch(/2Animales/);
    expect(casilla('12 · Novillos').checked).toBe(false);
    expect(seguir().disabled).toBe(true);
    await click(casilla('10.3 · Vacas'));
    await click(seguir());
    expect(contenedor.querySelector('input[type="date"]').value).toBe('2026-11-18');
  });

  it('"Listo" vuelve a Movimientos con los eventos a la vista', async () => {
    await montar('/pecuaria/eventos/nuevo?tipo=24');
    await click(casilla('12 · Novillos'));
    await click(seguir());
    await click(boton('Revisar'));
    await click(guardar());
    await click(boton('Listo'));
    expect(contenedor.querySelector('[data-testid="donde"]').textContent).toBe('/pecuaria/historial?ver=eventos');
  });

  it('el paso 1 (evento) se puede tocar para cambiar el tipo', async () => {
    await montar('/pecuaria/eventos/nuevo?tipo=24');
    await click(contenedor.querySelector('button[aria-label="Volver a Evento"]'));
    expect(pasoActual()).toMatch(/1Evento/);
    await click(boton('Recuento'));
    expect(contenedor.querySelector('h1').textContent).toBe('Recuento');
    expect(pasoActual()).toMatch(/2Animales/);
  });

  it('volver al paso 1 deja el evento marcado, con "Seguir", sin borrar lo elegido (12/12)', async () => {
    await montar('/pecuaria/eventos/nuevo?tipo=24');
    await click(casilla('12 · Novillos'));
    await click(contenedor.querySelector('button[aria-label="Volver a Evento"]'));
    expect(contenedor.querySelector('[data-testid="boton-evento"][aria-pressed="true"]')).not.toBeNull();
    expect(contenedor.textContent).not.toContain('Siguen donde estaban');
    await click(boton('Seguir'));
    expect(pasoActual()).toMatch(/2Animales/);
    expect(casilla('12 · Novillos').checked).toBe(true);
  });

  it('se puede ir para adelante tocando un paso ya visitado (12/12)', async () => {
    await montar('/pecuaria/eventos/nuevo?tipo=24');
    await click(casilla('12 · Novillos'));
    await click(seguir());
    expect(pasoActual()).toMatch(/3Datos/);
    await click(contenedor.querySelector('button[aria-label="Volver a Evento"]'));
    expect(contenedor.querySelector('button[aria-label="Ir a Datos"]')).not.toBeNull();
    // Confirmar todavía no se visitó: no se puede tocar.
    expect(contenedor.querySelector('button[aria-label="Ir a Confirmar"]')).toBeNull();
    await click(contenedor.querySelector('button[aria-label="Ir a Datos"]'));
    expect(pasoActual()).toMatch(/3Datos/);
  });

  it('cambiar de evento con animales elegidos pregunta antes de borrar (12/12)', async () => {
    await montar('/pecuaria/eventos/nuevo?tipo=24');
    await click(casilla('12 · Novillos'));
    await click(contenedor.querySelector('button[aria-label="Volver a Evento"]'));
    await click(boton('Recuento'));
    const aviso = contenedor.querySelector('[data-testid="cambiar-evento"]');
    expect(aviso.textContent).toContain('Si cambiás a Recuento, se borran');
    // "Seguir con…" no cambia nada.
    await click(boton('Seguir con'));
    expect(contenedor.querySelector('[data-testid="cambiar-evento"]')).toBeNull();
    expect(contenedor.querySelector('h1').textContent).not.toBe('Recuento');
    await click(boton('Recuento'));
    await click(boton('Cambiar a Recuento'));
    expect(contenedor.querySelector('h1').textContent).toBe('Recuento');
    expect(pasoActual()).toMatch(/2Animales/);
  });

  it('si la vista previa da un error, se queda en los datos y lo muestra', async () => {
    api.vistaPreviaEventoRegistro.mockRejectedValue({ response: { data: { errors: ['Escribí el peso promedio del lote 10.3 · Vacas'] } } });
    await montar('/pecuaria/eventos/nuevo?tipo=15');
    await click(casilla('10.3 · Vacas'));
    await click(seguir());
    await escribir(contenedor.querySelector('input[aria-label="Peso promedio, kg · 10.3 · Vacas"]'), '400');
    await escribir(contenedor.querySelector('input[aria-label="Cuántas se pesaron · 10.3 · Vacas"]'), '40');
    await click(boton('Revisar'));
    expect(pasoActual()).toMatch(/3Datos/);
    expect(texto()).toContain('Escribí el peso promedio del lote 10.3 · Vacas');
  });
});

describe('a quién', () => {
  it('el buscador: por potrero, lote o categoría; una categoría entera si el tipo lo permite', async () => {
    await montar('/pecuaria/eventos/nuevo?tipo=24');
    const buscador = contenedor.querySelector('input[aria-label="Buscar potrero, lote o categoría"]');
    await escribir(buscador, 'vacas');
    const lista = contenedor.querySelector('[data-testid="potreros-evento"]').textContent;
    expect(lista).toContain('10.3 · Vacas');
    expect(lista).not.toContain('10.3 · Terneros');
    await click(boton('Todos los Vacas'));
    expect(texto()).toContain('1 lote · 40 cab');
    await escribir(buscador, '12');
    expect(contenedor.querySelector('[data-testid="potreros-evento"]').textContent).not.toContain('10.3');
  });

  it('la estancia entera, si el tipo lo permite (la vacuna sí, la ecografía no)', async () => {
    await montar('/pecuaria/eventos/nuevo?tipo=24');
    await click(boton('Toda la estancia'));
    expect(texto()).toContain('3 lotes · 170 cab');
    act(() => root.unmount());
    root = createRoot(contenedor);
    await montar('/pecuaria/eventos/nuevo?tipo=16');
    expect(boton('Toda la estancia')).toBeUndefined();
  });

  it('respeta el sexo: la ecografía no ofrece lotes de machos', async () => {
    await montar('/pecuaria/eventos/nuevo?tipo=16');
    expect(casilla('10.3 · Terneros')).toBeUndefined();
    expect(casilla('10.3 · Vacas')).toBeDefined();
    expect(texto()).toContain('No se muestran 2 lotes de machos: Ecografía es solo para hembras.');
  });

  it('arranca donde estás: desde la ficha de un potrero, el potrero entero', async () => {
    await montar('/pecuaria/eventos/nuevo?tipo=15&potrero=10');
    expect(api.getPotrero).toHaveBeenCalledWith(10);
    expect(texto()).toContain('2 lotes · 120 cab');
    expect(boton('Todo el potrero').getAttribute('aria-pressed')).toBe('true');
  });

  it('con "Todas las estancias", primero pregunta en cuál', async () => {
    estado.todas = true;
    await montar('/pecuaria/eventos/nuevo?tipo=24');
    expect(texto()).toContain('¿En qué estancia?');
    await click(boton('La Gateada'));
    expect(casilla('10.3 · Terneros')).toBeDefined();
  });

  it('los usados hace poco aparecen la próxima vez', async () => {
    await montar('/pecuaria/eventos/nuevo?tipo=24');
    expect(contenedor.querySelector('[data-testid="recientes"]')).toBeNull();
    await click(casilla('12 · Novillos'));
    await click(seguir());
    await click(boton('Revisar'));
    await click(guardar());
    act(() => root.unmount());
    root = createRoot(contenedor);
    await montar('/pecuaria/eventos/nuevo?tipo=24');
    const recientes = contenedor.querySelector('[data-testid="recientes"]');
    expect(recientes.textContent).toBe('Novillos de 12 · 12 · Novillos');
    await click(recientes.querySelector('button'));
    expect(casilla('12 · Novillos').checked).toBe(true);
  });
});

describe('los datos de cada tipo', () => {
  it('la pesada arranca vacía y obligatoria; lo de la app, al lado (revisión del 11/12)', async () => {
    await montar('/pecuaria/eventos/nuevo?tipo=15');
    await click(casilla('10.3 · Terneros'));
    await click(seguir());
    const peso = contenedor.querySelector('input[aria-label="Peso promedio, kg · 10.3 · Terneros"]');
    const pesadas = contenedor.querySelector('input[aria-label="Cuántas se pesaron · 10.3 · Terneros"]');
    expect(peso.value).toBe('');
    expect(pesadas.value).toBe('');
    expect(texto()).toContain('Peso promedio, kg · en la app: 250 kg');
    expect(texto()).toContain('Cuántas se pesaron · en la app: 80');
    expect(boton('Revisar').disabled).toBe(true);
    await escribir(peso, '262');
    expect(boton('Revisar').disabled).toBe(true);
    await escribir(pesadas, '80');
    expect(boton('Revisar').disabled).toBe(false);
  });

  it('el recuento arranca vacío; si hay diferencia pide el motivo; antes de confirmar, "Contaste 48 de 50: faltan 2"', async () => {
    api.vistaPreviaEventoRegistro.mockResolvedValue({
      data: { tipo: { id: 27, clave: 'RECUENTO', nombre: 'Recuento' }, oracion: 'Vas a contar', cambiaStock: false, avisos: [], lineas: [] },
    });
    await montar('/pecuaria/eventos/nuevo?tipo=27');
    await click(casilla('12 · Novillos'));
    await click(seguir());
    const contadas = contenedor.querySelector('input[aria-label="Contadas · 12 · Novillos"]');
    expect(contadas.value).toBe('');
    expect(texto()).toContain('Contadas · en la app: 50');
    expect(boton('Revisar').disabled).toBe(true);
    expect(texto()).not.toContain('Motivo de la diferencia');
    await escribir(contadas, '48');
    expect(texto()).toContain('Motivo de la diferencia');
    expect(boton('Revisar').disabled).toBe(true);
    await escribir(contenedor.querySelector('input[aria-label="Motivo de la diferencia · 12 · Novillos"]'), 'No aparecieron');
    await click(boton('Revisar'));
    expect(contenedor.querySelector('[data-testid="recuento-resumen"]').textContent).toBe('Contaste 48 de 50: faltan 2.');
  });
});

describe('procesos: un entore que empieza un servicio', () => {
  it('con lotes de hembras sueltos, la tarjeta viene prendida y manda empezarServicio; apagada, no', async () => {
    api.vistaPreviaEventoRegistro.mockResolvedValue({
      data: { empezarServicio: { nombre: 'Servicio 2026-27 · Vacas', oracion: 'Vas a empezar "Servicio 2026-27 · Vacas": Entore con toros de 1 lote (40 cabezas) el 20/11/2026', lotes: 1, cabezas: 40, avisos: [] } },
    });
    await montar('/pecuaria/eventos/nuevo?tipo=18');
    await click(casilla('10.3 · Vacas'));
    await click(seguir());
    const tarjeta = contenedor.querySelector('[data-testid="empezar-servicio"] input[type="checkbox"]');
    expect(tarjeta.checked).toBe(true);
    await click(boton('Revisar'));
    expect(api.vistaPreviaEventoRegistro).toHaveBeenLastCalledWith(expect.objectContaining({ tipoId: 18, empezarServicio: {} }));
    expect(contenedor.querySelector('[data-testid="oracion"]').textContent).toContain('Vas a empezar');

    await click(boton('Atrás'));
    await click(contenedor.querySelector('[data-testid="empezar-servicio"] input[type="checkbox"]'));
    api.vistaPreviaEventoRegistro.mockResolvedValue({
      data: { tipo: { id: 18, clave: 'ENTORE', nombre: 'Entore o servicio' }, oracion: 'Vas a anotar Entore', cambiaStock: false, avisos: [], lineas: [] },
    });
    await click(boton('Revisar'));
    expect(api.vistaPreviaEventoRegistro.mock.calls.at(-1)[0].empezarServicio).toBeUndefined();
  });

  it('si el lote ya está en un proceso, no se ofrece; en Revisar dice a qué proceso va', async () => {
    api.getProcesos.mockResolvedValue({ data: [{ id: 7, nombre: 'Servicio 2026-27 · Vacas', loteIds: [102] }] });
    api.vistaPreviaEventoRegistro.mockResolvedValue({
      data: {
        tipo: { id: 18, clave: 'ENTORE', nombre: 'Entore o servicio' },
        oracion: 'Vas a anotar Entore o servicio en 1 lote, 40 cabezas, el 20/11/2026',
        cambiaStock: false,
        avisos: [],
        lineas: [{ loteId: 102, lote: '10.3 · Vacas', potrero: '10.3', cabezas: 40, texto: '', proceso: { id: 7, nombre: 'Servicio 2026-27 · Vacas', etapa: 'REPASO' } }],
      },
    });
    await montar('/pecuaria/eventos/nuevo?tipo=18');
    await click(casilla('10.3 · Vacas'));
    await click(seguir());
    expect(contenedor.querySelector('[data-testid="empezar-servicio"]')).toBeNull();
    await click(boton('Revisar'));
    expect(texto()).toContain('Va al proceso Servicio 2026-27 · Vacas (repaso)');
  });
});

describe('procesos: ¿de qué proceso?', () => {
  const abiertos = [
    { id: 7, nombre: 'Servicio 2026-27 · Vacas', etapa: 'ESPERA_DIAGNOSTICO', textoEtapa: 'Esperando el diagnóstico', cabezas: 40, loteIds: [102] },
    { id: 8, nombre: 'Servicio 2026-27 · Vaquillonas', etapa: 'SERVICIO', textoEtapa: 'En servicio', cabezas: 30, loteIds: [] },
  ];

  it('una ecografía: elegir el proceso lleva a la pantalla de su etapa', async () => {
    api.getProcesos.mockResolvedValue({ data: abiertos });
    await montar('/pecuaria/eventos/nuevo?tipo=16');
    const opciones = [...contenedor.querySelectorAll('[data-testid="de-proceso"] button')].map((b) => b.textContent);
    expect(opciones[0]).toContain('Servicio 2026-27 · Vacas');
    expect(opciones[0]).toContain('Esperando el diagnóstico');
    await click(boton('Servicio 2026-27 · Vacas'));
    expect(contenedor.querySelector('[data-testid="donde"]').textContent).toBe('/pecuaria/procesos/7/etapa/DIAGNOSTICO');
  });

  it('"Anotarla suelta" sigue con el camino de siempre', async () => {
    api.getProcesos.mockResolvedValue({ data: abiertos });
    await montar('/pecuaria/eventos/nuevo?tipo=16');
    await click(boton('Anotarla suelta'));
    expect(pasoActual()).toMatch(/2Animales/);
    expect(casilla('10.3 · Vacas')).toBeTruthy();
  });

  it('un entore: repaso en el que está en servicio, o empezar un ciclo reproductivo nuevo', async () => {
    api.getProcesos.mockResolvedValue({ data: abiertos });
    await montar('/pecuaria/eventos/nuevo?tipo=18');
    const opciones = [...contenedor.querySelectorAll('[data-testid="de-proceso"] button')].map((b) => b.textContent);
    expect(opciones.some((t) => t.includes('Servicio 2026-27 · Vaquillonas') && t.includes('repaso'))).toBe(true);
    expect(opciones.some((t) => t.includes('Vacas') && !t.includes('Vaquillonas'))).toBe(false);
    await click(boton('Empezar un ciclo reproductivo'));
    await click(casilla('10.3 · Vacas'));
    // El lote 102 ya está en un proceso: no se ofrece empezar otro con él.
    await click(seguir());
    expect(contenedor.querySelector('[data-testid="empezar-servicio"]')).toBeNull();
  });

  it('sin procesos donde tenga sentido, no se pregunta', async () => {
    api.getProcesos.mockResolvedValue({ data: [abiertos[1]] });
    await montar('/pecuaria/eventos/nuevo?tipo=16');
    // El 8 está en servicio: la ecografía sí tiene sentido ahí.
    expect(contenedor.querySelector('[data-testid="de-proceso"]')).toBeTruthy();
    act(() => root.unmount());
    root = createRoot(contenedor);
    api.getProcesos.mockResolvedValue({ data: [] });
    await montar('/pecuaria/eventos/nuevo?tipo=16');
    expect(contenedor.querySelector('[data-testid="de-proceso"]')).toBeNull();
    expect(pasoActual()).toMatch(/2Animales/);
  });
});

describe('el destete (24/11: es un evento, salió del "+")', () => {
  const conCrias = [
    { id: 9, nombre: 'Servicio 2025-26 · Vacas', etapa: 'CRIA', textoEtapa: 'Con cría al pie', cabezas: 120, loteIds: [101, 102] },
    { id: 8, nombre: 'Servicio 2026-27 · Vaquillonas', etapa: 'SERVICIO', textoEtapa: 'En servicio', cabezas: 30, loteIds: [] },
  ];

  it('está en Eventos (Reproducción); la venta, que también mueve, no', async () => {
    await montar('/pecuaria/eventos/nuevo');
    expect(boton('Destete')).toBeTruthy();
    expect(boton('Venta')).toBeUndefined();
  });

  it('pregunta de qué proceso: elegirlo lleva al destete de ese proceso', async () => {
    api.getProcesos.mockResolvedValue({ data: conCrias });
    await montar('/pecuaria/eventos/nuevo?tipo=30');
    const opciones = [...contenedor.querySelectorAll('[data-testid="de-proceso"] button')].map((b) => b.textContent);
    // Solo el que tiene crías al pie (el que está en servicio, no).
    expect(opciones.filter((t) => t.includes('Servicio 2026-27'))).toHaveLength(0);
    expect(opciones[0]).toContain('destete');
    await click(boton('Servicio 2025-26 · Vacas'));
    expect(contenedor.querySelector('[data-testid="donde"]').textContent).toBe('/pecuaria/procesos/9/etapa/DESTETE');
  });

  it('"Destetar sin proceso": potrero con las madres al lado → lote de los terneros → la pantalla del destete', async () => {
    api.getProcesos.mockResolvedValue({ data: conCrias });
    await montar('/pecuaria/eventos/nuevo?tipo=30');
    await click(boton('Destetar sin proceso'));
    // El 12 tiene un solo lote: no está.
    const potreros = [...contenedor.querySelectorAll('[data-testid="destete-potrero"] button')].map((b) => b.textContent);
    expect(potreros.some((t) => t.startsWith('10.3'))).toBe(true);
    expect(potreros.some((t) => t.startsWith('12'))).toBe(false);
    await click(boton('10.3'));
    expect(texto()).toContain('¿Cuál es el lote de los terneros?');
    await click(boton('Terneros de 10.3'));
    expect(contenedor.querySelector('[data-testid="donde"]').textContent).toBe('/pecuaria/mover?potrero=10&lote=101&destete=1');
  });

  it('al pasar a la pantalla del destete se borra el borrador de Eventos (revisión del 11/12: reaparecía en Pasto)', async () => {
    permisos.id = 7;
    await montar('/pecuaria/eventos/nuevo');
    await click(boton('Destete'));
    expect(JSON.parse(almacen.get('sapsa.borrador.7')).titulo).toBe('Destete');
    await click(boton('10.3'));
    await click(boton('Terneros de 10.3'));
    expect(contenedor.querySelector('[data-testid="donde"]').textContent).toBe('/pecuaria/mover?potrero=10&lote=101&destete=1');
    expect(almacen.has('sapsa.borrador.7')).toBe(false);
  });

  it('el capataz (no carga procesos): sin los de reproducción ni el destete (noche del 12/12)', async () => {
    permisos.lista = ['pecuaria:VER', 'pecuaria:CREAR'];
    api.getProcesos.mockResolvedValue({ data: conCrias });
    await montar('/pecuaria/eventos/nuevo');
    expect(boton('Ecografía')).toBeUndefined();
    expect(boton('Entore')).toBeUndefined();
    expect(boton('Pesada')).toBeTruthy();
    expect(boton('Destete')).toBeUndefined();
    act(() => root.unmount());
    root = createRoot(contenedor);
    await montar('/pecuaria/eventos/nuevo?tipo=30');
    expect(contenedor.querySelector('[data-testid="de-proceso"]')).toBeNull();
    expect(contenedor.querySelector('[data-testid="destete-potrero"]')).toBeNull();
  });

  it('sin procesos con crías, va directo a elegir el potrero', async () => {
    await montar('/pecuaria/eventos/nuevo?tipo=30');
    expect(contenedor.querySelector('[data-testid="de-proceso"]')).toBeNull();
    expect(contenedor.querySelector('[data-testid="destete-potrero"]')).toBeTruthy();
    // No hay botón "Seguir": se avanza eligiendo.
    expect(boton('Seguir')).toBeUndefined();
  });
});
