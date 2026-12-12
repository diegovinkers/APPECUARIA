// @vitest-environment jsdom
// Al feedlot y Sacar a campo (07/12): la pantalla. Motivo, cuántos, destino y
// peso; derecho o por la Manga; la vista previa con la salida probable o el
// resultado del encierre.
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  getLote: vi.fn(),
  getDestinosFeedlot: vi.fn(),
  getCategorias: vi.fn(),
  vistaPreviaFeedlot: vi.fn(),
  registrarFeedlot: vi.fn(),
}));
vi.mock('../../api/pecuaria', () => api);

const { default: FeedlotCampoPage } = await import('./FeedlotCampoPage.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const CAUSAS_ENTRADA = [
  { id: 21, codigo: 'FE-001', nombre: 'Engorde / terminación', pidePeso: true, pideNota: false },
  { id: 22, codigo: 'FE-002', nombre: 'Recría', pidePeso: false, pideNota: false },
  { id: 29, codigo: 'FE-009', nombre: 'Otro', pidePeso: false, pideNota: true },
];
const CAUSAS_SALIDA = [
  { id: 31, codigo: 'FS-001', nombre: 'Terminó la recría', pidePeso: false, pideNota: false },
  { id: 39, codigo: 'FS-009', nombre: 'Otro', pidePeso: false, pideNota: true },
];
const corral = (id, nombre, cabezas, lotes = []) => ({ id, nombre, tipo: 'CORRAL', llevaPasto: false, stock: { cabezas, lotes } });
const potrero = (id, nombre, cabezas, lotes = []) => ({ id, nombre, tipo: 'POTRERO', llevaPasto: true, usoActual: { nombre: 'Campo natural' }, stock: { cabezas, lotes } });

const loteEnPotrero = {
  lote: { id: 11, nombre: '26-07', categoria: 'Terneros', raza: 'GENERAL', potrero: { id: 81, nombre: '8.1', tipo: 'POTRERO' }, campoId: 1, activo: true, fechaEntrada: null, pesoEntradaKg: null },
  actual: { cabezas: 120, pesoPromedioKg: null, fecha: '2026-12-01' },
};
const destinosEntrada = {
  direccion: 'ENTRADA',
  nombre: 'Al feedlot',
  desde: { id: 1, sigla: 'EJ', nombre: 'Estancia Ejemplo' },
  enLaManga: false,
  manga: true,
  campos: [
    {
      id: 3,
      sigla: 'FE',
      nombre: 'Feedlot Ejemplo',
      tipo: 'CONFINAMIENTO',
      potreros: [
        corral(51, 'C 3', 98, [{ loteId: 70, lote: '26-02', categoria: 'Novillos 1-2', cabezas: 98, raza: 'GENERAL' }]),
        corral(52, 'C 5', 0),
        corral(53, 'C 9', 40, [{ loteId: 71, lote: '26-03', categoria: 'Terneros Wagyu', cabezas: 40, raza: 'WAGYU' }]),
      ],
    },
  ],
  sinAcceso: false,
  causas: CAUSAS_ENTRADA,
};
const loteEnCorral = {
  lote: { id: 12, nombre: '26-09', categoria: 'Terneros', raza: 'GENERAL', potrero: { id: 51, nombre: 'C 3', tipo: 'CORRAL' }, campoId: 3, activo: true, fechaEntrada: '2026-09-13', pesoEntradaKg: 180 },
  actual: { cabezas: 98, pesoPromedioKg: null, fecha: '2026-12-01' },
};
const destinosSalida = {
  direccion: 'SALIDA',
  nombre: 'Sacar a campo',
  desde: { id: 3, sigla: 'FE', nombre: 'Feedlot Ejemplo' },
  enLaManga: false,
  manga: true,
  campos: [{ id: 1, sigla: 'EJ', nombre: 'Estancia Ejemplo', tipo: 'ESTANCIA', potreros: [potrero(91, '12', 0), potrero(92, 'P 55', 30, [{ loteId: 80, lote: '26-04', categoria: 'Vacas', cabezas: 30, raza: 'GENERAL' }])] }],
  sinAcceso: false,
  causas: CAUSAS_SALIDA,
};

const escribir = async (el, valor) => {
  await act(async () => {
    const proto = el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, valor);
    el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
  });
};

describe('Al feedlot y Sacar a campo', () => {
  let contenedor;
  let root;
  beforeEach(() => {
    contenedor = document.createElement('div');
    document.body.appendChild(contenedor);
    root = createRoot(contenedor);
    localStorage.clear();
    for (const f of Object.values(api)) f.mockReset();
    api.getCategorias.mockResolvedValue({ data: [{ id: 7, nombre: 'Novillos 1-2', raza: 'GENERAL', activo: true }, { id: 8, nombre: 'Terneros', raza: 'GENERAL', activo: true }, { id: 9, nombre: 'Novillos Wagyu', raza: 'WAGYU', activo: true }] });
  });
  afterEach(() => {
    act(() => root.unmount());
    contenedor.remove();
  });
  const montar = async (ruta) => {
    act(() =>
      root.render(
        <MemoryRouter initialEntries={[ruta]}>
          <Routes>
            <Route path="/pecuaria/al-feedlot" element={<FeedlotCampoPage />} />
            <Route path="/pecuaria/sacar-a-campo" element={<FeedlotCampoPage />} />
            <Route path="/pecuaria/potreros/:id" element={<p data-testid="ficha">ficha</p>} />
            <Route path="/pecuaria/operaciones/:id" element={<p data-testid="operacion">operación</p>} />
          </Routes>
        </MemoryRouter>,
      ),
    );
    await act(async () => {});
  };
  const boton = (t) => [...contenedor.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(t));
  const campo = (etiqueta) => contenedor.querySelector(`[aria-label="${etiqueta}"]`);

  it('al feedlot por engorde: pide el peso, los corrales vacíos primero, el Wagyu en gris; la vista previa con la salida probable; derecho va a la ficha del corral', async () => {
    api.getLote.mockResolvedValue({ data: loteEnPotrero });
    api.getDestinosFeedlot.mockResolvedValue({ data: destinosEntrada });
    await montar('/pecuaria/al-feedlot?lote=11');
    expect(api.getDestinosFeedlot).toHaveBeenCalledWith(11);
    expect(contenedor.querySelector('h1').textContent).toBe('Al feedlot');
    expect(contenedor.textContent).toContain('De un potrero de Estancia Ejemplo a un corral de Feedlot Ejemplo.');
    expect(contenedor.querySelector('[data-testid="lote-feedlot"]').textContent).toContain('120 Terneros de 8.1 · 26-07');
    // Los corrales: el vacío primero; el de Wagyu, deshabilitado.
    const opciones = [...campo('¿A qué corral?').options].slice(1);
    expect(opciones.map((o) => o.textContent)).toEqual(['C 5 · vacío', 'C 3 · 98 Novillos 1-2', 'C 9 · 40 Terneros Wagyu — no: tiene Wagyu']);
    expect(opciones[2].disabled).toBe(true);

    // Las cabezas arrancan vacías, con lo que hay al lado; la Manga, sin marcar (revisión del 11/12).
    expect(campo('Cabezas').value).toBe('');
    expect(contenedor.textContent).toContain('Cabezas (hay 120)');
    act(() => boton('Engorde').click());
    await escribir(campo('Cabezas'), '120');
    await escribir(campo('¿A qué corral?'), '51');
    expect(contenedor.textContent).toContain('cada lote sigue con su fecha de entrada');
    expect(boton('Ver cómo queda').disabled).toBe(true);
    await escribir(campo('Peso de entrada (kg)'), '180');
    expect(boton('Ver cómo queda').disabled).toBe(true);
    act(() => boton('Derecho').click());
    expect(boton('Ver cómo queda').disabled).toBe(false);

    api.vistaPreviaFeedlot.mockResolvedValue({
      data: {
        direccion: 'ENTRADA',
        origen: { campo: { sigla: 'EJ', nombre: 'Estancia Ejemplo' }, potrero: '8.1', antes: { cabezas: 120 }, despues: { cabezas: 0 } },
        destino: { campo: { sigla: 'FE', nombre: 'Feedlot Ejemplo' }, potrero: 'C 3', enLaManga: false, cabezas: 120, categoria: 'Terneros', antes: { cabezas: 98 }, despues: { cabezas: 218 } },
        entrada: { fechaEntrada: '2026-12-07', pesoEntradaKg: 180, cicloDias: 120, salidaProbable: '2027-04-06' },
        encierre: null,
        pasos: [{ paso: 1, desde: '8.1', hasta: 'C 3', cabezas: 120 }],
        avisos: [],
      },
    });
    await act(async () => boton('Ver cómo queda').click());
    const cuerpo = api.vistaPreviaFeedlot.mock.calls[0][0];
    expect(cuerpo).toMatchObject({ direccion: 'ENTRADA', loteOrigenId: 11, cabezas: 120, causaId: 21, destinoPotreroId: 51, pesoPromedioKg: 180 });
    expect(cuerpo.porManga).toBeUndefined();
    expect(contenedor.querySelector('[data-testid="previa-entrada"]').textContent).toContain('salida probable 06/04/2027 (120 días)');

    api.registrarFeedlot.mockResolvedValue({
      data: {
        direccion: 'ENTRADA',
        operacion: { id: 45 },
        causa: { nombre: 'Engorde / terminación' },
        pasos: [{ paso: 1 }],
        movimiento: { cabezas: 120, potreroOrigen: '8.1', potreroDestino: 'C 3', potreroDestinoId: 51, enLaManga: false },
      },
    });
    await act(async () => boton('Mandar al feedlot').click());
    expect(api.registrarFeedlot.mock.calls[0][0]).toEqual(cuerpo);
    expect(contenedor.querySelector('[data-testid="ficha"]')).not.toBeNull();
  });

  it('por la Manga: el destino puede ser "Quedan en la Manga"; manda porManga y va a la operación', async () => {
    api.getLote.mockResolvedValue({ data: loteEnPotrero });
    api.getDestinosFeedlot.mockResolvedValue({ data: destinosEntrada });
    await montar('/pecuaria/al-feedlot?lote=11');
    expect(campo('¿A qué corral?').querySelector('option[value="manga"]')).toBeNull();
    act(() => boton('Pasan por la Manga').click());
    act(() => boton('Recría').click());
    await escribir(campo('Cabezas'), '120');
    await escribir(campo('¿A qué corral?'), 'manga');
    api.vistaPreviaFeedlot.mockResolvedValue({
      data: {
        origen: { campo: { sigla: 'EJ' }, potrero: '8.1', antes: { cabezas: 120 }, despues: { cabezas: 0 } },
        destino: { campo: { sigla: 'EJ', nombre: 'Estancia Ejemplo' }, potrero: 'Manga', enLaManga: true, cabezas: 120, categoria: 'Terneros', antes: { cabezas: 0 }, despues: { cabezas: 120 } },
        entrada: null,
        pasos: [{ paso: 1, desde: '8.1', hasta: 'Manga', cabezas: 120 }],
        avisos: ['Sin peso de entrada, el corral no puede calcular cuánto ganan'],
      },
    });
    await act(async () => boton('Ver cómo queda').click());
    const cuerpo = api.vistaPreviaFeedlot.mock.calls[0][0];
    expect(cuerpo).toMatchObject({ porManga: true, causaId: 22 });
    expect(cuerpo.destinoPotreroId).toBeUndefined();
    const previa = contenedor.querySelector('[data-testid="previa-feedlot"]').textContent;
    expect(previa).toContain('Quedan 120 Terneros en la Manga de Estancia Ejemplo');
    expect(previa).toContain('Sin peso de entrada');
    api.registrarFeedlot.mockResolvedValue({
      data: { direccion: 'ENTRADA', operacion: { id: 46 }, causa: { nombre: 'Recría' }, pasos: [{ paso: 1 }], movimiento: { cabezas: 120, potreroOrigen: '8.1', potreroDestino: 'Manga', potreroDestinoId: 9, enLaManga: true } },
    });
    await act(async () => boton('Mandar al feedlot').click());
    expect(contenedor.querySelector('[data-testid="operacion"]')).not.toBeNull();
  });

  it('sacar a campo: dice cuándo entraron, ofrece Venta, cambio de categoría de la misma raza; la vista previa con el resultado del encierre', async () => {
    api.getLote.mockResolvedValue({ data: loteEnCorral });
    api.getDestinosFeedlot.mockResolvedValue({ data: destinosSalida });
    await montar('/pecuaria/sacar-a-campo?lote=12');
    expect(contenedor.querySelector('h1').textContent).toBe('Sacar a campo');
    expect(contenedor.querySelector('[data-testid="lote-feedlot"]').textContent).toMatch(/Entraron el 13\/09\/2026 con 180 kg prom\. · \d+ días en el corral/);
    expect(contenedor.querySelector('a[href*="tipo=VENTA"]').getAttribute('href')).toBe('/pecuaria/registrar?efecto=SALE&potrero=51&lote=12&tipo=VENTA');
    const categorias = [...campo('Categoría al salir').options].map((o) => o.textContent);
    expect(categorias).toEqual(['No, siguen como Terneros', 'Novillos 1-2']);

    act(() => boton('Derecho').click());
    act(() => boton('Terminó la recría').click());
    await escribir(campo('Cabezas'), '40');
    expect(contenedor.textContent).not.toContain('sigue siendo el lote');
    await escribir(campo('¿A qué potrero?'), '91');
    // El pasto del potrero al entrar (opcional).
    act(() => [...contenedor.querySelector('[aria-label="Pasto al entrar"]').querySelectorAll('button')].find((b) => b.textContent.startsWith('Alto')).click());
    await escribir(campo('Categoría al salir'), '7');
    api.vistaPreviaFeedlot.mockResolvedValue({
      data: {
        origen: { campo: { sigla: 'FE' }, potrero: 'C 3', antes: { cabezas: 98 }, despues: { cabezas: 58 } },
        destino: { campo: { sigla: 'EJ', nombre: 'Estancia Ejemplo' }, potrero: '12', enLaManga: false, cabezas: 40, categoria: 'Novillos 1-2', antes: { cabezas: 0 }, despues: { cabezas: 40 } },
        entrada: null,
        encierre: { texto: '85 días en el corral · entraron con 180 kg, salen con ≈307,5 kg · +≈127,5 kg por cabeza · GMD ≈1,5 kg/día' },
        pasos: [{ paso: 1, desde: 'C 3', hasta: '12', cabezas: 40 }],
        avisos: ['Sin peso de salida, el resultado del encierre es estimado'],
      },
    });
    await act(async () => boton('Ver cómo queda').click());
    expect(api.vistaPreviaFeedlot.mock.calls[0][0]).toMatchObject({ direccion: 'SALIDA', loteOrigenId: 12, cabezas: 40, causaId: 31, destinoPotreroId: 91, categoriaId: 7, pastoDestino: 'ALTO' });
    expect(contenedor.querySelector('[data-testid="previa-encierre"]').textContent).toContain('GMD ≈1,5 kg/día');
  });

  it('"Otro" pide escribir el motivo; sin pareja, lo dice y no muestra el formulario', async () => {
    api.getLote.mockResolvedValue({ data: loteEnCorral });
    api.getDestinosFeedlot.mockResolvedValue({ data: destinosSalida });
    await montar('/pecuaria/sacar-a-campo?lote=12');
    act(() => boton('Derecho').click());
    act(() => boton('Otro').click());
    await escribir(campo('Cabezas'), '98');
    await escribir(campo('¿A qué potrero?'), '91');
    expect(boton('Ver cómo queda').disabled).toBe(true);
    await escribir(campo('Motivo'), 'rengos');
    expect(boton('Ver cómo queda').disabled).toBe(false);

    act(() => root.unmount());
    root = createRoot(contenedor);
    api.getDestinosFeedlot.mockResolvedValue({ data: { ...destinosSalida, campos: [], sinAcceso: false } });
    await montar('/pecuaria/sacar-a-campo?lote=12');
    expect(contenedor.textContent).toContain('Feedlot Ejemplo no es de ninguna estancia: elegila en Configuración.');
    expect(boton('Ver cómo queda')).toBeUndefined();
  });
  it('otro lote arranca de cero; un corral de la estancia no lleva pasto; con dos feedlots, los corrales de los dos', async () => {
    const enCorralDeEstancia = { ...loteEnPotrero, lote: { ...loteEnPotrero.lote, potrero: { id: 82, nombre: 'Corral chico', tipo: 'CORRAL' } } };
    const otro = { lote: { ...loteEnPotrero.lote, id: 13, nombre: '26-08' }, actual: { cabezas: 50 } };
    api.getLote.mockImplementation(async (id) => ({ data: id === 13 ? otro : enCorralDeEstancia }));
    const dosFeedlots = {
      ...destinosEntrada,
      campos: [...destinosEntrada.campos, { id: 4, sigla: 'FD', nombre: 'Feedlot Dos', tipo: 'CONFINAMIENTO', potreros: [corral(61, 'D 1', 0)] }],
    };
    api.getDestinosFeedlot.mockResolvedValue({ data: dosFeedlots });
    act(() =>
      root.render(
        <MemoryRouter initialEntries={['/pecuaria/al-feedlot?lote=11']}>
          <Link to="/pecuaria/al-feedlot?lote=13">otro lote</Link>
          <Routes>
            <Route path="/pecuaria/al-feedlot" element={<FeedlotCampoPage />} />
          </Routes>
        </MemoryRouter>,
      ),
    );
    await act(async () => {});
    expect(contenedor.textContent).toContain('a un corral de Feedlot Ejemplo o Feedlot Dos.');
    expect([...campo('¿A qué corral?').querySelectorAll('optgroup')].map((g) => g.label)).toEqual(['Feedlot Ejemplo', 'Feedlot Dos']);
    // El lote está en un corral de la estancia: sin pasto al salir.
    expect(contenedor.querySelector('[aria-label="Pasto al salir"]')).toBeNull();

    act(() => boton('Engorde').click());
    await escribir(campo('¿A qué corral?'), '61');
    await escribir(campo('Peso de entrada (kg)'), '350');
    await act(async () => contenedor.querySelector('a').click());
    await act(async () => {});
    expect(api.getLote).toHaveBeenLastCalledWith(13);
    expect(contenedor.querySelector('[data-testid="lote-feedlot"]').textContent).toContain('26-08');
    expect(campo('¿A qué corral?').value).toBe('');
    expect(campo('Peso de entrada (kg)').value).toBe('');
    expect(boton('Engorde').getAttribute('aria-pressed')).toBe('false');
    // En un potrero, sí.
    expect(contenedor.querySelector('[aria-label="Pasto al salir"]')).not.toBeNull();
  });
});
