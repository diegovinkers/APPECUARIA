// @vitest-environment jsdom
// La Manga abierta arriba del Inicio (11/12): "Manga abierta: N lotes, desde
// tal hora · Seguir".
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { textoDesdeHora } from './manga';

const api = vi.hoisted(() => ({ getManga: vi.fn(), getMangas: vi.fn() }));
vi.mock('../api/pecuaria', () => api);
const estado = vi.hoisted(() => ({ todas: false, esFeedlot: false }));
vi.mock('../context/EstanciaContext', () => ({
  useEstancia: () => ({ campoId: 1, campo: { id: 1, sigla: 'EJ', nombre: 'Estancia Ejemplo', tipo: 'ESTANCIA' }, todas: estado.todas, esFeedlot: estado.esFeedlot }),
}));
const { default: MangaAbierta } = await import('./MangaAbierta.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let contenedor;
let root;
beforeEach(() => {
  contenedor = document.createElement('div');
  root = createRoot(contenedor);
  estado.todas = false;
  estado.esFeedlot = false;
});
afterEach(() => act(() => root.unmount()));

const MANGA = {
  campo: { id: 1, sigla: 'EJ' },
  operaciones: [
    {
      operacion: { id: 45, titulo: 'Vacunación', estado: 'ABIERTA', creadoEn: '2026-12-11T12:40:00Z' },
      desde: '2026-12-11',
      cabezas: 120,
      lotes: [
        { loteId: 1, categoria: 'Terneros', cabezas: 100 },
        { loteId: 2, categoria: 'Terneras', cabezas: 20 },
      ],
    },
  ],
};

const montar = () => act(async () => root.render(<MemoryRouter><MangaAbierta /></MemoryRouter>));

describe('MangaAbierta', () => {
  it('una operación abierta: lotes, desde qué hora y Seguir a su ficha', async () => {
    api.getManga.mockResolvedValue({ data: MANGA });
    await montar();
    const enlace = contenedor.querySelector('[data-testid="manga-abierta"] a');
    expect(enlace.getAttribute('href')).toBe('/pecuaria/operaciones/45');
    expect(enlace.textContent).toMatch(/^Manga abierta: 2 lotes, desde .*09:40/);
    expect(enlace.textContent).toContain('100 Terneros · 20 Terneras');
    expect(enlace.textContent).toContain('Seguir');
  });

  it('sin nada abierto, o en un feedlot, no se ve', async () => {
    api.getManga.mockResolvedValue({ data: { ...MANGA, operaciones: [] } });
    await montar();
    expect(contenedor.querySelector('[data-testid="manga-abierta"]')).toBeNull();
    estado.esFeedlot = true;
    api.getManga.mockClear();
    await montar();
    expect(api.getManga).not.toHaveBeenCalled();
  });

  it('textoDesdeHora: hoy, ayer u otro día, con la hora de Montevideo', () => {
    expect(textoDesdeHora('2026-12-11T12:40:00Z', '2026-12-11')).toBe('desde las 09:40');
    expect(textoDesdeHora('2026-12-10T12:40:00Z', '2026-12-11')).toBe('desde ayer 09:40');
    expect(textoDesdeHora('2026-12-08T12:40:00Z', '2026-12-11')).toBe('desde el 08/12 09:40');
    expect(textoDesdeHora(null, '2026-12-11')).toBe('');
  });
});
