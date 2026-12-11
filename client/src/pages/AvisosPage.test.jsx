// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Avisos al superadmin (11/12/2026): datos ficticios.
const api = vi.hoisted(() => ({
  getAvisos: vi.fn(),
  marcarAvisoVisto: vi.fn(),
  avisarCambioAvisos: vi.fn(),
}));
vi.mock('../api/avisos', () => api);

const { default: AvisosPage, cuandoFue } = await import('./AvisosPage.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let contenedor;
let root;

const NUEVO = {
  id: 7,
  accion: 'PASTO_ANULADO',
  que: 'Anuló el pasto de P 1 (Bajo, 10/12/2026)',
  motivo: 'Era otro potrero',
  quien: 'Jefe Test',
  cuando: '2026-12-11T13:05:00.000Z',
  visto: false,
};
const VISTO = { ...NUEVO, id: 8, que: 'Revirtió un movimiento', visto: true, vistoPor: 'Super Test' };

function Donde() {
  const { search } = useLocation();
  return <p data-testid="donde">{search}</p>;
}

async function montar(ruta = '/avisos') {
  await act(async () =>
    root.render(
      <MemoryRouter initialEntries={[ruta]}>
        <Routes>
          <Route
            path="/avisos"
            element={
              <>
                <AvisosPage />
                <Donde />
              </>
            }
          />
        </Routes>
      </MemoryRouter>,
    ),
  );
}

const boton = (texto) => [...contenedor.querySelectorAll('button')].find((b) => b.textContent.trim() === texto);

beforeEach(() => {
  vi.clearAllMocks();
  api.getAvisos.mockImplementation((ver) => Promise.resolve({ data: ver === 'vistos' ? [VISTO] : [NUEVO] }));
  api.marcarAvisoVisto.mockResolvedValue({ data: { ...NUEVO, visto: true } });
  contenedor = document.createElement('div');
  document.body.appendChild(contenedor);
  root = createRoot(contenedor);
});

afterEach(() => {
  act(() => root.unmount());
  contenedor.remove();
});

describe('AvisosPage', () => {
  it('muestra qué fue, el motivo, quién y cuándo (hora de Montevideo)', async () => {
    await montar();
    expect(api.getAvisos).toHaveBeenCalledWith('nuevos');
    const li = contenedor.querySelector('[data-testid="aviso-7"]');
    expect(li.textContent).toContain('Anuló el pasto de P 1');
    expect(li.textContent).toContain('Motivo: Era otro potrero');
    expect(li.textContent).toContain('Jefe Test · 11/12/2026 10:05');
  });

  it('"Visto" lo saca de la lista y avisa al menú', async () => {
    await montar();
    await act(async () => contenedor.querySelector('[data-testid="aviso-7"] button').click());
    expect(api.marcarAvisoVisto).toHaveBeenCalledWith(7);
    expect(contenedor.querySelector('[data-testid="aviso-7"]')).toBeNull();
    expect(api.avisarCambioAvisos).toHaveBeenCalled();
    expect(contenedor.textContent).toContain('No hay avisos nuevos.');
  });

  it('la pestaña Vistos: sin botón, con quién lo vio', async () => {
    await montar();
    await act(async () => boton('Vistos').click());
    expect(contenedor.querySelector('[data-testid="donde"]').textContent).toBe('?ver=vistos');
    expect(api.getAvisos).toHaveBeenLastCalledWith('vistos');
    const li = contenedor.querySelector('[data-testid="aviso-8"]');
    expect(li.textContent).toContain('visto por Super Test');
    expect(li.querySelector('button')).toBeNull();
  });

  it('si no se pueden cargar, lo dice', async () => {
    api.getAvisos.mockRejectedValue({ response: { status: 403, data: { errors: ['Solo el superadmin'] } } });
    await montar();
    expect(contenedor.textContent).toContain('Solo el superadmin');
  });

  it('cuandoFue: día y hora de Montevideo', () => {
    expect(cuandoFue('2026-12-11T02:30:00.000Z')).toBe('10/12/2026 23:30');
  });
});
