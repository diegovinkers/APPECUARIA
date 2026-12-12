// @vitest-environment jsdom
// El Resumen para el dueño (05/12): totales que cierran, kilos y carga,
// gráficos, evolución, una sola marca de plata por bloque, y que respete la
// estancia y la raza de la barra de arriba.
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  getResumen: vi.fn(),
  getResumenTodas: vi.fn(),
  getEvolucion: vi.fn(),
  getEvolucionTodas: vi.fn(),
  getFeedlot: vi.fn(),
  getFeedlots: vi.fn(),
}));
const estado = vi.hoisted(() => ({ todas: false, raza: null, setRaza: vi.fn(), setCampoId: vi.fn() }));
vi.mock('../../api/pecuaria', () => api);
vi.mock('../../context/EstanciaContext', () => ({
  useEstancia: () => ({ campoId: estado.todas ? null : 1, todas: estado.todas, esFeedlot: false, setCampoId: estado.setCampoId }),
}));
// Sin user (null): ve el valor. El capataz (CREAR sin EDITAR) no.
const sesion = vi.hoisted(() => ({ user: null }));
vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ user: sesion.user }) }));
vi.mock('../../context/RazaContext', () => ({ useRaza: () => ({ raza: estado.raza, setRaza: estado.setRaza, razas: null }) }));

const { default: ResumenPage } = await import('./ResumenPage.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let contenedor;
let root;

// Una estancia ficticia: 31 potreros (20 con ganado), 1.876 ha; CN 7, Verdeos
// 14, Otro (arroz) 10 sin ganado.
const RESUMEN = {
  tipo: 'ESTANCIA',
  fecha: '2026-12-04',
  raza: null,
  razas: [
    { raza: 'GENERAL', nombre: 'General', cabezas: 900, valorUsd: 800000 },
    { raza: 'WAGYU', nombre: 'Wagyu', cabezas: 100, valorUsd: 400000 },
  ],
  valor: { usd: 1200000, completo: true },
  lugares: { potreros: 31, conGanado: 20, hectareas: 1876, aConfirmar: 0 },
  indicadores: { cabezas: 1000, kilos: 350000, pesoPromedio: 350, cabezasPesoLote: 600, cabezasPesoCategoria: 400, cabezasSinPeso: 0, hectareasCarga: 1876, cabHa: 0.53, kgPvHa: 186.57, ugHa: 0.49, kgPorUg: 380 },
  filas: [
    { categoriaId: 7, categoria: 'Terneros', CN: 300, VERDEO: 200, CORRAL: 0, OTRO: 0, MANGA: 0, total: 500, valorUsd: 500000, valorCompleto: true, kilos: 100000, kilosCompletos: true, kilosEstimados: false },
    { categoriaId: 9, categoria: 'Vacas', CN: 400, VERDEO: 100, CORRAL: 0, OTRO: 0, MANGA: 0, total: 500, valorUsd: 700000, valorCompleto: true, kilos: 250000, kilosCompletos: true, kilosEstimados: true },
  ],
  totales: { CN: 700, VERDEO: 300, CORRAL: 0, OTRO: 0, MANGA: 0, total: 1000 },
  porGrupo: [
    { grupo: 'CN', total: 7, conGanado: 7, hectareasTotales: 700, potreros: 7, hectareas: 700, cabezas: 700, cabHa: 1, valorUsd: 800000 },
    { grupo: 'VERDEO', total: 14, conGanado: 13, hectareasTotales: 601, potreros: 14, hectareas: 601, cabezas: 300, cabHa: 0.5, valorUsd: 400000 },
    { grupo: 'CORRAL', total: 0, conGanado: 0, hectareasTotales: 0, potreros: 0, hectareas: 0, cabezas: 0, cabHa: null },
    { grupo: 'OTRO', total: 10, conGanado: 0, hectareasTotales: 575, potreros: 10, hectareas: 575, cabezas: 0, cabHa: 0 },
  ],
};
const EVOLUCION = {
  suficiente: true,
  desde: '2026-11-13',
  paso: 'dia',
  puntos: [
    { fecha: '2026-11-13', cabezas: 950, valorUsd: 1100000, valorCompleto: true },
    { fecha: '2026-11-20', cabezas: 1000, valorUsd: 1200000, valorCompleto: true },
  ],
};

beforeEach(() => {
  contenedor = document.createElement('div');
  document.body.appendChild(contenedor);
  root = createRoot(contenedor);
  estado.todas = false;
  estado.raza = null;
  sesion.user = null;
  for (const f of Object.values(api)) f.mockReset();
  api.getResumen.mockResolvedValue({ data: RESUMEN });
  api.getEvolucion.mockResolvedValue({ data: EVOLUCION });
  api.getResumenTodas.mockResolvedValue({
    data: {
      ...RESUMEN,
      campo: null,
      estancias: [
        { id: 1, sigla: 'EG', nombre: 'La Gateada', potreros: 20, conGanado: 14, hectareas: 1200, cabezas: 700, valorUsd: 900000 },
        { id: 2, sigla: 'ES', nombre: 'El Silencio', potreros: 11, conGanado: 6, hectareas: 676, cabezas: 300, valorUsd: 300000 },
      ],
    },
  });
  api.getEvolucionTodas.mockResolvedValue({ data: EVOLUCION });
});
afterEach(() => {
  act(() => root.unmount());
  contenedor.remove();
});

async function montar() {
  await act(async () =>
    root.render(
      <MemoryRouter>
        <ResumenPage />
      </MemoryRouter>,
    ),
  );
}
const texto = () => contenedor.textContent;
const por = (id) => contenedor.querySelector(`[data-testid="${id}"]`);
const hrefs = (el = contenedor) => [...el.querySelectorAll('a')].map((a) => a.getAttribute('href'));

describe('Resumen para el dueño', () => {
  it('distingue potreros totales y con ganado, y la carga por grupo cierra con el total (también el arroz)', async () => {
    await montar();
    expect(por('detalle-lugares').textContent).toBe('31 potreros · 20 con ganado · 1.876 ha');
    expect(hrefs(por('detalle-lugares'))).toEqual(['/pecuaria/potreros', '/pecuaria/potreros?animales=con', '/pecuaria/potreros?orden=hectareas']);
    expect(por('cabezas-resumen').getAttribute('href')).toBe('/pecuaria/potreros?animales=con');

    const carga = por('carga-por-grupo');
    // Los grupos sin ganado no se listan (12/12): el arroz cuenta solo en el Total.
    expect(carga.textContent).not.toContain('Otro');
    expect(carga.textContent).not.toContain('sin ganado');
    // Corral no tiene potreros: no se lista.
    expect(carga.textContent).not.toContain('Corral');
    expect(por('carga-total').textContent).toContain('31 potreros · 20 con ganado · 1.876 ha');
    expect(por('carga-total').textContent).toContain('1.000');
  });

  it('kilos y carga: peso promedio, kilos, kg PV/ha y UG/ha, con ≈ si hay pesos estimados, y cada uno lleva a Potreros', async () => {
    await montar();
    const ind = por('indicadores');
    expect(ind.textContent).toContain('≈350 kg');
    expect(ind.textContent).toContain('≈350.000 kg');
    expect(ind.textContent).toContain('≈187');
    expect(ind.textContent).toContain('≈0,49');
    // Una línea; lo demás, en el ⓘ (12/12).
    expect(por('origen-peso').textContent).toContain('≈ = estimado');
    await act(async () => ind.querySelector('[data-testid="info"]').click());
    expect(ind.textContent).toContain('Estimado con el peso de su categoría (≈): 40 %');
    expect(hrefs(ind)).toContain('/pecuaria/potreros?orden=peso');
    expect(hrefs(ind)).toContain('/pecuaria/potreros?orden=kgHa');
  });

  it('sin pesos, "sin dato" y qué falta', async () => {
    api.getResumen.mockResolvedValue({
      data: { ...RESUMEN, indicadores: { ...RESUMEN.indicadores, cabezasPesoLote: 0, cabezasPesoCategoria: 0, cabezasSinPeso: 1000, kilos: 0, pesoPromedio: null, kgPvHa: null, ugHa: null } },
    });
    await montar();
    const ind = por('indicadores');
    // Los números no son enlace (no hay dato); solo el de Configuración.
    expect(hrefs(ind)).toEqual([]);
    expect(ind.textContent.match(/sin dato/g)).toHaveLength(4);
    expect(por('origen-peso').textContent).toContain('Sin peso: falta una pesada');
    // El enlace a Configuración, en el ⓘ.
    await act(async () => ind.querySelector('[data-testid="info"]').click());
    expect(hrefs(ind)).toEqual(['/pecuaria/configuracion']);
  });

  it('gráficos: CN contra Verdeos, cabezas por categoría (o la tabla) y valor por categoría', async () => {
    await montar();
    expect(por('ganado-por-grupo').textContent).toContain('70 % del total');
    expect(hrefs(por('ganado-por-grupo'))).toEqual(['/pecuaria/potreros?grupo=CN', '/pecuaria/potreros?grupo=VERDEO']);

    const barras = contenedor.querySelectorAll('[data-testid="categoria-barra"]');
    expect([...barras].map((b) => b.getAttribute('href'))).toEqual(['/pecuaria/potreros?categoria=7', '/pecuaria/potreros?categoria=9']);
    expect(barras[1].textContent).toContain('CN 400 · Verdeos 100 · ≈500 kg prom.');

    // Pasar a la tabla.
    await act(async () => [...contenedor.querySelectorAll('button')].find((b) => b.textContent === 'Tabla').click());
    expect(contenedor.querySelector('table')).not.toBeNull();
    expect(por('categorias-grafico')).toBeNull();
    await act(async () => [...contenedor.querySelectorAll('button')].find((b) => b.textContent === 'Gráfico').click());
  });

  it('con la plata tapada: una sola marca por bloque, nada de puntitos en cada renglón', async () => {
    await montar();
    const ocultas = contenedor.querySelectorAll('[data-plata="oculta"]');
    // Valor del ganado + Dónde está el ganado + Valor por categoría + Evolución.
    expect(ocultas.length).toBe(4);
    expect(texto()).not.toMatch(/USD 1\.200\.000/);
    expect(por('valor-oculto')).not.toBeNull();
    // Las mitades General / Raza no muestran plata (su marca es la del valor del ganado).
    expect(por('division-raza').textContent).not.toMatch(/USD|•/);

    await act(async () => contenedor.querySelector('button[aria-label="Mostrar los valores"]').click());
    expect(contenedor.querySelectorAll('[data-plata="oculta"]')).toHaveLength(0);
    expect(por('valor-por-categoria').textContent).toContain('Vacas');
    expect(por('valor-por-categoria').textContent).toContain('USD 1.400/cab');
    expect(por('division-raza').textContent).toContain('USD');
  });

  it('la evolución: cabezas y valor; sin historial, el cuadro vacío con un aviso', async () => {
    await montar();
    expect(por('evolucion')).not.toBeNull();
    expect(por('linea-campo').textContent).toContain('1.000 cab');
    expect(api.getEvolucion).toHaveBeenCalledWith(1, { raza: null });

    act(() => root.unmount());
    root = createRoot(contenedor);
    api.getEvolucion.mockResolvedValue({ data: { suficiente: false, desde: '2026-11-13', puntos: [] } });
    await montar();
    expect(por('evolucion-vacia').textContent).toContain('Todas las fotos del stock son del 13/11/2026');
  });

  it('respeta el filtro de raza: lo pide al servidor y dice cuántos potreros tienen esa raza', async () => {
    estado.raza = 'WAGYU';
    api.getResumen.mockResolvedValue({ data: { ...RESUMEN, raza: 'WAGYU', lugares: { ...RESUMEN.lugares, conGanado: 3 } } });
    await montar();
    expect(api.getResumen).toHaveBeenCalledWith(1, { raza: 'WAGYU' });
    expect(api.getEvolucion).toHaveBeenCalledWith(1, { raza: 'WAGYU' });
    expect(por('detalle-lugares').textContent).toContain('3 con Wagyu');
    expect(por('solo-raza')).not.toBeNull();
  });

  it('con todas las estancias: la lista por estancia es también el gráfico, y tocarla la elige', async () => {
    estado.todas = true;
    await montar();
    expect(por('detalle-lugares').textContent).toContain('2 estancias · 31 potreros');
    const barras = contenedor.querySelectorAll('[data-testid="barra-estancia"]');
    expect(barras[0].style.width).toBe('100%');
    expect(Number.parseFloat(barras[1].style.width)).toBeCloseTo(42.86, 1);
    expect(por('por-estancia').textContent).toContain('14 con ganado');
    await act(async () => por('por-estancia').querySelector('button').click());
    expect(estado.setCampoId).toHaveBeenCalledWith(1);
  });

  it('el capataz (06/12) no ve el valor: ni el cuadro, ni el ojo, ni el valor por categoría', async () => {
    sesion.user = { esSuperadmin: false, permisos: ['pecuaria:VER', 'pecuaria:CREAR'] };
    await montar();
    expect(contenedor.querySelectorAll('[data-plata="oculta"]')).toHaveLength(0);
    expect(contenedor.querySelector('button[aria-label="Mostrar los valores"]')).toBeNull();
    expect(por('valor-por-categoria')).toBeNull();
    expect(por('valor-oculto')).toBeNull();
    expect(texto()).not.toMatch(/USD/);
    // Lo demás sigue: cabezas, carga y evolución de las cabezas.
    expect(por('carga-total').textContent).toContain('1.000');
    expect(por('linea-campo')).not.toBeNull();
    expect(por('linea-trigo')).toBeNull();
  });

  it('Dirección, con el permiso del valor en USD, sí lo ve (06/12)', async () => {
    sesion.user = { esSuperadmin: false, permisos: ['pecuaria:VER', 'pecuaria-resumen:VER', 'pecuaria-valor:VER'] };
    await montar();
    expect(contenedor.querySelector('button[aria-label="Mostrar los valores"]')).not.toBeNull();
  });

  it('el lugar para los botones que flotan lo deja el Marco (noche del 12/12): la página no suma el suyo', async () => {
    await montar();
    expect(contenedor.querySelector('main').className).not.toContain('pb-28');
  });
});
