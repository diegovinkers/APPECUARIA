// @vitest-environment jsdom
// Anotar lluvia (30/11): un número para toda la estancia y los potreros que se
// quiera, corregidos. Lo vaciado queda sin dato. Avisa si ese día ya hay lluvia.
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  getPotrero: vi.fn(),
  registrarLluvia: vi.fn(),
  getLluviaDelDia: vi.fn(),
}));
vi.mock('../../api/pecuaria', () => api);
const CAMPOS = vi.hoisted(() => [
  { id: 1, nombre: 'Estancia Ejemplo' },
  { id: 2, nombre: 'Otra Estancia' },
]);
const estado = vi.hoisted(() => ({ todas: false, esFeedlot: false }));
vi.mock('../../context/EstanciaContext', () => ({
  useEstancia: () => ({
    todas: estado.todas,
    esFeedlot: estado.esFeedlot,
    campoId: estado.todas ? null : 1,
    campo: estado.todas ? null : CAMPOS[0],
    camposDelGrupo: CAMPOS,
  }),
}));
const POTREROS = vi.hoisted(() => [
  { id: 10, nombre: '1', tipo: 'POTRERO', llevaPasto: true, usoActual: null },
  { id: 11, nombre: '2', tipo: 'POTRERO', llevaPasto: true, usoActual: null },
  { id: 12, nombre: '3', tipo: 'POTRERO', llevaPasto: true, usoActual: null },
  { id: 13, nombre: 'Corral 1', tipo: 'CORRAL', llevaPasto: false, usoActual: null },
]);
vi.mock('../../hooks/usePotreros', () => ({
  default: (campoId) => ({ potreros: campoId ? POTREROS : null, errors: [] }),
}));

const { default: LluviaPage } = await import('./LluviaPage.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const hoy = () => new Date().toLocaleDateString('sv-SE');

describe('anotar lluvia', () => {
  let contenedor;
  let root;
  beforeEach(() => {
    contenedor = document.createElement('div');
    document.body.appendChild(contenedor);
    root = createRoot(contenedor);
    estado.todas = false;
    estado.esFeedlot = false;
    api.registrarLluvia.mockReset().mockResolvedValue({ data: {} });
    api.getLluviaDelDia.mockReset().mockResolvedValue({ data: { lecturas: [] } });
    api.getPotrero.mockReset().mockResolvedValue({ data: { id: 12, campo: CAMPOS[0] } });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
  });
  afterEach(() => {
    act(() => root.unmount());
    contenedor.remove();
    vi.restoreAllMocks();
  });
  const montar = async (ruta = '/pecuaria/lluvia/nueva') => {
    act(() =>
      root.render(
        <MemoryRouter initialEntries={[ruta]}>
          <Routes>
            <Route path="/pecuaria/lluvia/nueva" element={<LluviaPage />} />
          </Routes>
        </MemoryRouter>,
      ),
    );
    await act(async () => {});
  };
  const escribir = async (input, valor) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    await act(async () => {
      setter.call(input, valor);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  };
  const paraTodos = () => contenedor.querySelector('input[aria-label="mm para todos"]');
  const campoDe = (nombre) => contenedor.querySelector(`input[aria-label="mm en ${nombre}"]`);
  const fila = (id) => contenedor.querySelector(`[data-testid="lluvia-${id}"]`);
  const nombres = () => [...contenedor.querySelectorAll('[data-testid^="lluvia-"]')].filter((el) => el.tagName === 'LI').map((li) => li.querySelector('.font-semibold').textContent);
  const boton = (texto) => [...contenedor.querySelectorAll('button')].find((b) => b.textContent.trim() === texto);
  const guardar = () => [...contenedor.querySelectorAll('button')].find((b) => /^Guardar|^Escribí/.test(b.textContent));

  it('lista los potreros sin los corrales; sin números no deja guardar; no muestra el clima', async () => {
    await montar();
    expect(nombres()).toEqual(['1', '2', '3']);
    expect(guardar().disabled).toBe(true);
    expect(contenedor.textContent).toMatch(/Anotá lo que marcó y vacialo/);
    expect(contenedor.textContent).not.toMatch(/clima|estimad/i);
  });

  it('mm para todos llena los renglones y lo corregido no se pisa', async () => {
    await montar();
    await escribir(paraTodos(), '20');
    expect(campoDe('1').value).toBe('20');
    await escribir(campoDe('2'), '12,5');
    expect(fila(11).textContent).toMatch(/corregido/);
    await escribir(paraTodos(), '25');
    expect(campoDe('1').value).toBe('25');
    expect(campoDe('2').value).toBe('12,5');
    expect(contenedor.querySelector('[data-testid="resumen-lluvia"]').textContent).toMatch(/Se anotan 3 · 1 corregido · 0 sin dato/);
    await act(async () => guardar().click());
    expect(api.registrarLluvia).toHaveBeenCalledTimes(1);
    const cuerpo = api.registrarLluvia.mock.calls[0][0];
    expect(cuerpo).toMatchObject({ campoId: 1, fecha: hoy(), mmParaTodos: 25 });
    expect(cuerpo.lecturas).toEqual([
      { potreroId: 10, mm: 25 },
      { potreroId: 11, mm: 12.5 },
      { potreroId: 12, mm: 25 },
    ]);
    expect(contenedor.querySelector('[data-testid="lluvia-lista"]').textContent).toMatch(/Lluvia anotada en 3 potreros/);
  });

  it('un renglón vaciado queda sin dato y no se manda', async () => {
    await montar();
    await escribir(paraTodos(), '20');
    await escribir(campoDe('3'), '');
    expect(fila(12).textContent).toMatch(/sin dato/);
    await act(async () => guardar().click());
    expect(api.registrarLluvia.mock.calls[0][0].lecturas.map((l) => l.potreroId)).toEqual([10, 11]);
  });

  it('un número inválido muestra el error y no manda nada', async () => {
    await montar();
    await escribir(paraTodos(), '20');
    await escribir(campoDe('1'), '600');
    expect(fila(10).textContent).toMatch(/Número no válido/);
    expect(guardar().disabled).toBe(true);
  });

  it('ya tiene: avisa en el renglón y pregunta una vez al guardar', async () => {
    api.getLluviaDelDia.mockResolvedValue({ data: { lecturas: [{ id: 1, potreroId: 10, mm: 15 }] } });
    await montar();
    expect(api.getLluviaDelDia).toHaveBeenCalledWith(1, hoy());
    expect(fila(10).textContent).toMatch(/ya tiene 15 mm/);
    await escribir(paraTodos(), '20');
    window.confirm.mockReturnValue(false);
    await act(async () => guardar().click());
    expect(window.confirm).toHaveBeenCalledTimes(1);
    expect(window.confirm.mock.calls[0][0]).toMatch(/Ya hay lluvia anotada ese día en 1 potrero/);
    expect(api.registrarLluvia).not.toHaveBeenCalled();
  });

  it('Ayer cambia la fecha que se manda (y vuelve a pedir lo de ese día)', async () => {
    await montar();
    await act(async () => boton('Ayer').click());
    const ayer = new Date(Date.now() - 86_400_000).toLocaleDateString('sv-SE');
    expect(api.getLluviaDelDia).toHaveBeenLastCalledWith(1, ayer);
    await escribir(paraTodos(), '5');
    await act(async () => guardar().click());
    expect(api.registrarLluvia.mock.calls[0][0].fecha).toBe(ayer);
  });

  it('con ?potrero= ese va primero, en su estancia aunque arriba diga "Todas"', async () => {
    estado.todas = true;
    await montar('/pecuaria/lluvia/nueva?potrero=12');
    expect(api.getPotrero).toHaveBeenCalledWith(12);
    expect(nombres()).toEqual(['3', '1', '2']);
  });

  it('con "Todas" pide la estancia; con los feedlots avisa', async () => {
    estado.todas = true;
    await montar();
    expect(contenedor.textContent).toMatch(/¿En qué estancia\?/);
    await act(async () => boton('Otra Estancia').click());
    expect(nombres()).toEqual(['1', '2', '3']);
    act(() => root.unmount());
    root = createRoot(contenedor);
    estado.esFeedlot = true;
    await montar();
    expect(contenedor.textContent).toMatch(/Los feedlots no llevan lluvia/);
  });
});
