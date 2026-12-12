// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ getLote: vi.fn(), editarLote: vi.fn() }));
vi.mock('../api/pecuaria', () => api);
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { esSuperadmin: false, permisos: ['pecuaria:VER', 'pecuaria:CREAR'] } }) }));
// Al feedlot / Sacar a campo (07/12): la dirección según el campo (null = sin pareja).
const pareja = vi.hoisted(() => ({ dir: null, campos: [] }));
vi.mock('../hooks/useFeedlotCampo', () => ({
  default: () => (campoId) => {
    pareja.campos.push(campoId);
    return pareja.dir;
  },
}));

const { default: LotePage } = await import('./LotePage.jsx');
const { RazaProvider } = await import('../context/RazaContext.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const datos = (familia) => ({
  lote: { id: 5, nombre: 'Terneras', activo: true, categoria: 'Terneras', potrero: { id: 1, nombre: '8.1' }, campoId: 1 },
  actual: { cabezas: 72, pesoPromedioKg: 250, fecha: '2026-11-19' },
  familia,
  movimientos: [],
});

describe('la ficha del lote', () => {
  let contenedor;
  let root;
  beforeEach(() => {
    contenedor = document.createElement('div');
    document.body.appendChild(contenedor);
    root = createRoot(contenedor);
  });
  afterEach(() => {
    act(() => root.unmount());
    contenedor.remove();
  });
  const montar = async () => {
    act(() =>
      root.render(
        <MemoryRouter initialEntries={['/pecuaria/lotes/5']}>
          <Routes>
            <Route path="/pecuaria/lotes/:id" element={<LotePage />} />
          </Routes>
        </MemoryRouter>,
      ),
    );
    await act(async () => {});
  };

  it('Al feedlot / Sacar a campo (07/12): el botón según su campo; desde la Manga, solo al feedlot', async () => {
    api.getLote.mockResolvedValue({ data: datos(null) });
    await montar();
    expect(contenedor.querySelector('[data-testid="boton-feedlot"]')).toBeNull();
    try {
      pareja.dir = 'SALIDA';
      act(() => root.unmount());
      root = createRoot(contenedor);
      await montar();
      expect(contenedor.querySelector('[data-testid="boton-feedlot"]').getAttribute('href')).toBe('/pecuaria/sacar-a-campo?lote=5');
      pareja.dir = 'ENTRADA';
      api.getLote.mockResolvedValue({ data: { ...datos(null), lote: { ...datos(null).lote, potrero: { id: 9, nombre: 'Manga', tipo: 'MANGA' } } } });
      act(() => root.unmount());
      root = createRoot(contenedor);
      await montar();
      expect(contenedor.querySelector('[data-testid="boton-feedlot"]').textContent).toBe('Al feedlot →');
    } finally {
      pareja.dir = null;
    }
  });

  // El filtro de raza de arriba (04/12): un lote de la otra raza avisa.
  const montarConRaza = async (raza) => {
    localStorage.setItem('sapsa.raza', raza);
    act(() =>
      root.render(
        <RazaProvider>
          <MemoryRouter initialEntries={['/pecuaria/lotes/5']}>
            <Routes>
              <Route path="/pecuaria/lotes/:id" element={<LotePage />} />
            </Routes>
          </MemoryRouter>
        </RazaProvider>,
      ),
    );
    await act(async () => {});
  };

  it('con el filtro General, un lote Wagyu avisa que no se ve y "Ver todo" saca el filtro', async () => {
    api.getLote.mockResolvedValue({ data: { ...datos(null), lote: { ...datos(null).lote, raza: 'WAGYU' } } });
    await montarConRaza('GENERAL');
    const aviso = contenedor.querySelector('[data-testid="otra-raza"]');
    expect(aviso.textContent).toContain('Este lote es Wagyu');
    act(() => aviso.querySelector('button').click());
    expect(contenedor.querySelector('[data-testid="otra-raza"]')).toBeNull();
    expect(localStorage.getItem('sapsa.raza')).toBeNull();
  });

  it('con el filtro de su raza, no avisa', async () => {
    api.getLote.mockResolvedValue({ data: { ...datos(null), lote: { ...datos(null).lote, raza: 'WAGYU' } } });
    await montarConRaza('WAGYU');
    expect(contenedor.querySelector('[data-testid="otra-raza"]')).toBeNull();
    localStorage.clear();
  });

  it('repartido en grupos: dónde está cada uno (lugar, estado, categoría, cabezas, días), el total y los de otras estancias', async () => {
    api.getLote.mockResolvedValue({
      data: datos({
        raiz: { id: 5, nombre: '26-12' },
        cabezas: 272,
        otrasEstancias: 1,
        partes: [
          { id: 5, nombre: '26-12', potrero: { id: 1, nombre: '8.1' }, categoria: 'Terneras', cabezas: 72, estados: [], dias: 12 },
          { id: 9, nombre: '26-12', potrero: { id: 2, nombre: 'P 15' }, categoria: 'Vaquillonas', cabezas: 200, estados: [{ rol: 'PRENADAS', nombre: 'Preñada', proceso: { id: 3 } }], dias: 4 },
        ],
      }),
    });
    await montar();
    const cuadro = contenedor.querySelector('[aria-label="Dónde está el lote"]');
    expect(cuadro.textContent).toMatch(/Repartido en 2 grupos · 272 cab en total/);
    const filas = [...cuadro.querySelectorAll('[data-testid="grupo-lote"]')].map((f) => [...f.querySelectorAll('td')].map((c) => c.textContent));
    expect(filas).toEqual([
      ['8.1 (este)', 'Terneras', '72', '—', '12'],
      ['P 15Preñada', 'Vaquillonas', '200', '—', '4'],
    ]);
    expect(cuadro.querySelector('a[href="/pecuaria/lotes/9"]').textContent).toBe('P 15');
    expect(cuadro.textContent).toMatch(/Y 1 grupo en otra estancia/);
  });

  it('un lote de terneros dice de qué madres viene (exacto u origen mixto)', async () => {
    api.getLote.mockResolvedValue({ data: { ...datos(null), madres: { mixto: true, lotes: [{ id: 20, nombre: '26-03' }, { id: 21, nombre: 'Vacas del bajo' }] } } });
    await montar();
    const madres = contenedor.querySelector('[data-testid="madres-lote"]');
    expect(madres.textContent).toMatch(/Origen mixto: nacieron donde estaban los lotes 26-03 y Vacas del bajo/);
    expect(madres.querySelector('a[href="/pecuaria/lotes/21"]')).not.toBeNull();
    act(() => root.unmount());
    root = createRoot(contenedor);
    api.getLote.mockResolvedValue({ data: { ...datos(null), madres: { mixto: false, lotes: [{ id: 20, nombre: '26-03' }] } } });
    await montar();
    expect(contenedor.querySelector('[data-testid="madres-lote"]').textContent).toMatch(/Hijos del lote 26-03/);
  });

  // Nombres de lote (01/12): se cambia desde acá, no desde la tabla del potrero.
  const botonTexto = (t) => [...contenedor.querySelectorAll('button')].find((b) => b.textContent.trim() === t);
  const escribir = async (el, valor) =>
    act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, valor);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });

  it('⋯ → Cambiar el nombre: guarda el apodo; vacío vuelve al automático', async () => {
    api.getLote.mockResolvedValue({ data: { ...datos(null), lote: { ...datos(null).lote, nombre: '26-12', zafra: '26', numero: 12, automatico: null } } });
    api.editarLote.mockResolvedValue({ data: {} });
    await montar();
    await act(async () => contenedor.querySelector('[aria-label="Más opciones"]').click());
    await act(async () => botonTexto('Cambiar el nombre').click());
    const campo = contenedor.querySelector('input[aria-label="Nombre del lote"]');
    expect(campo.value).toBe('26-12');
    expect(contenedor.textContent).toContain('vuelve al nombre automático (26-12)');
    await escribir(campo, 'Vacas del bajo');
    await act(async () => botonTexto('Guardar').click());
    expect(api.editarLote).toHaveBeenCalledWith('5', { nombre: 'Vacas del bajo' });
    await act(async () => contenedor.querySelector('[aria-label="Más opciones"]').click());
    await act(async () => botonTexto('Cambiar el nombre').click());
    await escribir(contenedor.querySelector('input[aria-label="Nombre del lote"]'), '');
    await act(async () => botonTexto('Guardar').click());
    expect(api.editarLote).toHaveBeenLastCalledWith('5', { nombre: '' });
  });

  it('con apodo, el nombre automático ("26-12") se ve al lado', async () => {
    api.getLote.mockResolvedValue({ data: { ...datos(null), lote: { ...datos(null).lote, nombre: 'Vacas del bajo', zafra: '26', numero: 12, automatico: '26-12' } } });
    await montar();
    expect(contenedor.querySelector('h1').textContent).toContain('Vacas del bajo');
    expect(contenedor.querySelector('h1').textContent).toContain('· 26-12');
  });

  it('con el nombre automático, no se repite al lado', async () => {
    api.getLote.mockResolvedValue({ data: { ...datos(null), lote: { ...datos(null).lote, nombre: '26-12', zafra: '26', numero: 12, automatico: null } } });
    await montar();
    // El título: la categoría y el potrero, con el código al final una sola vez (12/12).
    expect(contenedor.querySelector('h1').textContent.match(/26-12/g)).toHaveLength(1);
  });

  it('sin familia no muestra el cuadro', async () => {
    api.getLote.mockResolvedValue({ data: datos(null) });
    await montar();
    expect(contenedor.querySelector('[aria-label="Dónde está el lote"]')).toBeNull();
    expect(contenedor.querySelector('[data-testid="madres-lote"]')).toBeNull();
  });

  it('en un corral, la entrada (fecha y peso) se ve y se edita', async () => {
    const corral = datos(null);
    corral.lote = { ...corral.lote, potrero: { id: 1, nombre: 'Corral 2', tipo: 'CORRAL' }, fechaEntrada: '2026-10-05', pesoEntradaKg: 240 };
    api.getLote.mockResolvedValue({ data: corral });
    api.editarLote.mockResolvedValue({ data: {} });
    await montar();
    const cuadro = contenedor.querySelector('[aria-label="Entrada al corral"]');
    expect(cuadro.textContent).toContain('Entró el 05/10/2026 · 240 kg promedio');
    act(() => [...cuadro.querySelectorAll('button')].find((b) => b.textContent === 'Editar').click());
    const peso = cuadro.querySelector('input[aria-label="Peso de entrada"]');
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    act(() => {
      setter.call(peso, '250,5');
      peso.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => cuadro.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    expect(api.editarLote).toHaveBeenCalledWith('5', { fechaEntrada: '2026-10-05', pesoEntradaKg: 250.5 });
  });

  it('fuera del feedlot, sin datos de entrada, no aparece', async () => {
    api.getLote.mockResolvedValue({ data: datos(null) });
    await montar();
    expect(contenedor.querySelector('[aria-label="Entrada al corral"]')).toBeNull();
  });

  it('dice en qué proceso está, con link', async () => {
    api.getLote.mockResolvedValue({ data: { ...datos(null), procesos: [{ id: 7, nombre: 'Servicio 2026-27 · Terneras', textoEtapa: 'En servicio' }] } });
    await montar();
    const enlace = contenedor.querySelector('[data-testid="en-proceso"] a');
    expect(enlace.textContent).toContain('Servicio 2026-27 · Terneras');
    expect(enlace.textContent).toContain('En servicio');
    expect(enlace.getAttribute('href')).toBe('/pecuaria/procesos/7');
  });

  it('sin "Anotar evento": los eventos se anotan desde el "+" (24/11)', async () => {
    api.getLote.mockResolvedValue({ data: datos(null) });
    await montar();
    expect([...contenedor.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Anotar evento')).toBe(false);
  });
});

describe('los eventos del lote', () => {
  let contenedor;
  let root;
  beforeEach(() => {
    contenedor = document.createElement('div');
    document.body.appendChild(contenedor);
    root = createRoot(contenedor);
  });
  afterEach(() => {
    act(() => root.unmount());
    contenedor.remove();
  });

  it('se listan con su texto; el anulado, tachado', async () => {
    const conEventos = {
      ...datos(null),
      eventos: [
        { id: 2, fecha: '2026-11-20', tipo: { clave: 'PESADA', nombre: 'Pesada' }, cabezas: 72, categoria: 'Terneras', texto: '262 kg (antes 250)', usuario: 'Capataz', anulado: false },
        { id: 1, fecha: '2026-11-18', tipo: { clave: 'VACUNA_AFTOSA', nombre: 'Vacuna aftosa' }, cabezas: 72, categoria: 'Terneras', texto: 'Producto: Bivalente', anulado: true },
      ],
    };
    api.getLote.mockResolvedValue({ data: conEventos });
    act(() =>
      root.render(
        <MemoryRouter initialEntries={['/pecuaria/lotes/5']}>
          <Routes>
            <Route path="/pecuaria/lotes/:id" element={<LotePage />} />
          </Routes>
        </MemoryRouter>,
      ),
    );
    await act(async () => {});
    const items = [...contenedor.querySelectorAll('[data-testid="eventos-lote"] li')];
    expect(items.map((li) => li.textContent)).toEqual([
      '20/11/2026PesadaCapataz72 Terneras · 262 kg (antes 250)',
      '18/11/2026Vacuna aftosaanulado72 Terneras · Producto: Bivalente',
    ]);
    expect(items[1].querySelector('p').className).toContain('line-through');
  });

  it('sin eventos, dice cómo se anotan', async () => {
    api.getLote.mockResolvedValue({ data: datos(null) });
    act(() =>
      root.render(
        <MemoryRouter initialEntries={['/pecuaria/lotes/5']}>
          <Routes>
            <Route path="/pecuaria/lotes/:id" element={<LotePage />} />
          </Routes>
        </MemoryRouter>,
      ),
    );
    await act(async () => {});
    expect(contenedor.textContent).toContain('Todavía no tiene eventos');
  });

});

// Lotes en grupos (02/12): un movimiento dentro del mismo lote se cuenta con el número del lote.
describe('los movimientos del lote', () => {
  let contenedor;
  let root;
  beforeEach(() => {
    contenedor = document.createElement('div');
    document.body.appendChild(contenedor);
    root = createRoot(contenedor);
  });
  afterEach(() => {
    act(() => root.unmount());
    contenedor.remove();
  });
  it('"26-07: 100 Terneras de 8.1 a P 15", marcado "Mismo lote"', async () => {
    const lado = (id, nombre) => ({ id, nombre });
    const m = {
      id: 1,
      fecha: '2026-12-01',
      modo: 'NUEVO',
      cabezas: 100,
      categoriaOrigen: 'Terneras',
      categoriaDestino: 'Terneras',
      loteOrigen: lado(5, '26-07'),
      loteDestino: lado(9, '26-07'),
      potreroOrigen: { id: 1, nombre: '8.1' },
      potreroDestino: { id: 2, nombre: 'P 15' },
    };
    api.getLote.mockResolvedValue({ data: { ...datos(null), movimientos: [m] } });
    act(() =>
      root.render(
        <MemoryRouter initialEntries={['/pecuaria/lotes/5']}>
          <Routes>
            <Route path="/pecuaria/lotes/:id" element={<LotePage />} />
          </Routes>
        </MemoryRouter>,
      ),
    );
    await act(async () => {});
    expect(contenedor.textContent).toMatch(/Mismo lote/);
    expect(contenedor.textContent).toMatch(/26-07: 100 Terneras de 8\.1 a P 15/);
  });

  it('Sacar a campo (07/12): con su nombre, el motivo y el resultado del encierre (no "Entre campos")', async () => {
    const m = {
      id: 2,
      fecha: '2026-12-07',
      modo: 'ENTERO',
      tipo: { clave: 'SALIDA_FEEDLOT', nombre: 'Sacar a campo' },
      cabezas: 40,
      categoriaOrigen: 'Terneros',
      categoriaDestino: 'Terneros',
      loteOrigen: { id: 5, nombre: '26-09' },
      loteDestino: { id: 5, nombre: '26-09' },
      potreroOrigen: { id: 1, nombre: 'C 3', campoId: 3 },
      potreroDestino: { id: 2, nombre: '12', campoId: 1 },
      campo: { id: 3, nombre: 'Feedlot Ejemplo' },
      campoOtro: { id: 1, sigla: 'EJ', nombre: 'Estancia Ejemplo' },
      causa: { codigo: 'FS-001', nombre: 'Terminó la recría' },
      encierre: { fechaEntrada: '2026-09-13', pesoEntradaKg: 180, fechaSalida: '2026-12-07', dias: 85, pesoSalidaKg: 290, estimado: false, kgGanados: 110, gmdKg: 1.29 },
    };
    api.getLote.mockResolvedValue({ data: { ...datos(null), movimientos: [m] } });
    act(() =>
      root.render(
        <MemoryRouter initialEntries={['/pecuaria/lotes/5']}>
          <Routes>
            <Route path="/pecuaria/lotes/:id" element={<LotePage />} />
          </Routes>
        </MemoryRouter>,
      ),
    );
    await act(async () => {});
    const t = contenedor.textContent;
    expect(t).toContain('Sacar a campo');
    expect(t).toContain('Motivo: Terminó la recría');
    expect(t).toContain('+110 kg por cabeza · GMD 1,29 kg/día');
    expect(t).not.toContain('Entre campos');
  });
});
