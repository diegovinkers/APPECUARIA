// @vitest-environment jsdom
// El asistente como cajón de la derecha (27/11); la respuesta llega de a poco y
// dice qué está buscando. Desde el 30/11, varias conversaciones por persona.
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  estadoAsistente: vi.fn(),
  listarConversaciones: vi.fn(),
  verConversacion: vi.fn(),
  renombrarConversacion: vi.fn(),
  borrarConversacion: vi.fn(),
  preguntarAlAsistente: vi.fn(),
  confirmarPropuesta: vi.fn(),
  cancelarPropuesta: vi.fn(),
}));
vi.mock('../api/asistente', () => api);
// La voz (30/11): los hooks simulados (sus tests están en hooks/).
const voz = vi.hoisted(() => ({ hablando: false, leer: null, callar: null, desbloquear: null }));
const oido = vi.hoisted(() => ({ disponible: false, escuchando: false, error: null, empezar: null, parar: null, onTexto: null }));
vi.mock('../hooks/useVoz', () => ({ default: () => voz }));
vi.mock('../hooks/useEscuchar', () => ({
  default: ({ onTexto }) => {
    oido.onTexto = onTexto;
    return oido;
  },
}));

const { default: PanelAsistente, EJEMPLOS, EJEMPLO_ACCION, conPropuesta, etiquetaDia, mensajesDeHistorial } = await import('./PanelAsistente.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

describe('etiquetaDia y mensajesDeHistorial', () => {
  it('Hoy, Ayer o la fecha (hora de Uruguay)', () => {
    const ahora = new Date('2026-11-27T15:00:00Z');
    expect(etiquetaDia('2026-11-27T13:00:00Z', ahora)).toBe('Hoy');
    expect(etiquetaDia('2026-11-26T20:00:00Z', ahora)).toBe('Ayer');
    expect(etiquetaDia('2026-11-20T12:00:00Z', ahora)).toBe('20/11/2026');
  });

  it('cada consulta da la pregunta y la respuesta (o el error)', () => {
    expect(mensajesDeHistorial([{ id: 4, pregunta: 'p', respuesta: null, error: 'falló', creadaEn: 'f' }])).toEqual([
      { clave: 'p4', rol: 'persona', texto: 'p', fecha: 'f' },
      { clave: 'r4', rol: 'asistente', texto: '', error: 'falló', propuestas: [] },
    ]);
  });

  it('conPropuesta cambia solo esa propuesta', () => {
    const ms = [
      { clave: 'r1', propuestas: [{ id: 1, estado: 'PENDIENTE' }, { id: 2, estado: 'PENDIENTE' }] },
      { clave: 'r2', texto: 'x' },
    ];
    expect(conPropuesta(ms, { id: 2, estado: 'CONFIRMADA' })[0].propuestas).toEqual([
      { id: 1, estado: 'PENDIENTE' },
      { id: 2, estado: 'CONFIRMADA' },
    ]);
  });
});

describe('el cajón del asistente', () => {
  let contenedor;
  let root;
  const onCerrar = vi.fn();
  beforeEach(() => {
    contenedor = document.createElement('div');
    document.body.appendChild(contenedor);
    root = createRoot(contenedor);
    onCerrar.mockReset();
    api.estadoAsistente.mockReset().mockResolvedValue({ configurado: true, modelo: 'claude-haiku-5-5' });
    api.listarConversaciones.mockReset().mockResolvedValue([]);
    api.verConversacion.mockReset();
    api.renombrarConversacion.mockReset();
    api.borrarConversacion.mockReset().mockResolvedValue();
    Object.assign(voz, { hablando: false, leer: vi.fn(() => Promise.resolve()), callar: vi.fn(), desbloquear: vi.fn() });
    Object.assign(oido, { disponible: false, escuchando: false, error: null, empezar: vi.fn(), parar: vi.fn(), onTexto: null });
    api.preguntarAlAsistente.mockReset();
    api.confirmarPropuesta.mockReset();
    api.cancelarPropuesta.mockReset();
  });
  afterEach(() => {
    act(() => root.unmount());
    contenedor.remove();
  });

  const montar = async (abierto = true) => {
    act(() =>
      root.render(
        <MemoryRouter>
          <PanelAsistente abierto={abierto} onCerrar={onCerrar} />
        </MemoryRouter>,
      ),
    );
    await act(async () => {});
  };
  const campo = () => contenedor.querySelector('textarea');
  const escribir = (valor) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
    act(() => {
      setter.call(campo(), valor);
      campo().dispatchEvent(new Event('input', { bubbles: true }));
    });
  };
  const enviarBoton = () => contenedor.querySelector('button[aria-label="Enviar"]');
  const respuestas = () => [...contenedor.querySelectorAll('[data-testid="respuesta"]')].map((r) => r.textContent);
  const boton = (t) => [...contenedor.querySelectorAll('button')].find((b) => b.textContent.trim() === t || b.getAttribute('aria-label') === t);
  // Una conversación guardada, la más nueva: el cajón la abre al entrar.
  const conConversacion = (consultas, extra = {}) => {
    api.listarConversaciones.mockResolvedValue([{ id: 'a', titulo: 'Charla de hoy', actualizadaEn: new Date().toISOString(), preguntas: consultas.length }]);
    api.verConversacion.mockResolvedValue({ id: 'a', titulo: 'Charla de hoy', consultas, sePuedeSeguir: true, motivo: null, ...extra });
  };

  it('cerrado no pide nada; al abrirse trae el estado y la lista una sola vez', async () => {
    await montar(false);
    expect(api.listarConversaciones).not.toHaveBeenCalled();
    expect(contenedor.querySelector('[data-testid="panel-asistente"]').className).toContain('translate-x-full');
    await montar(true);
    await montar(false);
    await montar(true);
    expect(api.listarConversaciones).toHaveBeenCalledTimes(1);
    expect(api.verConversacion).not.toHaveBeenCalled();
    expect(contenedor.textContent).toContain('Nueva conversación');
    expect(contenedor.querySelector('[data-testid="panel-asistente"]').className).toContain('translate-x-0');
  });

  it('al abrir, sigue en la conversación más nueva, con sus días y su título', async () => {
    conConversacion([{ id: 8, pregunta: '¿Y en el 12?', respuesta: 'Está vacío.', creadaEn: new Date().toISOString() }]);
    await montar();
    expect(api.verConversacion).toHaveBeenCalledWith('a');
    expect(contenedor.textContent).toContain('Hoy');
    expect(contenedor.textContent).toContain('Charla de hoy');
    expect(respuestas()).toEqual(['Está vacío.']);
    expect(contenedor.textContent).not.toContain(EJEMPLOS[0]);
  });

  it('la segunda pregunta sigue la conversación que empezó la primera', async () => {
    api.preguntarAlAsistente.mockImplementation(async ({ alEvento }) => {
      alEvento({ tipo: 'conversacion', id: 'c1' });
      alEvento({ tipo: 'texto', texto: 'ok' });
      alEvento({ tipo: 'fin' });
    });
    await montar();
    escribir('uno');
    await act(async () => enviarBoton().click());
    escribir('dos');
    await act(async () => enviarBoton().click());
    expect(api.preguntarAlAsistente.mock.calls[0][0].conversacionId).toBeUndefined();
    expect(api.preguntarAlAsistente.mock.calls[1][0].conversacionId).toBe('c1');
    expect(contenedor.textContent).toContain('uno');
  });

  it('si la primera pregunta de una nueva falla, la siguiente empieza otra', async () => {
    api.preguntarAlAsistente
      .mockImplementationOnce(async ({ alEvento }) => {
        alEvento({ tipo: 'conversacion', id: 'c1' });
        alEvento({ tipo: 'error', mensaje: 'Algo salió mal.' });
      })
      .mockImplementationOnce(async ({ alEvento }) => alEvento({ tipo: 'conversacion', id: 'c2' }));
    await montar();
    escribir('uno');
    await act(async () => enviarBoton().click());
    escribir('dos');
    await act(async () => enviarBoton().click());
    expect(api.preguntarAlAsistente.mock.calls[1][0].conversacionId).toBeUndefined();
  });

  it('"Conversaciones" muestra la lista; "Nueva conversación" deja el chat vacío y pregunta sin id', async () => {
    conConversacion([{ id: 8, pregunta: 'p', respuesta: 'Está vacío.', creadaEn: new Date().toISOString() }]);
    api.preguntarAlAsistente.mockImplementation(async ({ alEvento }) => alEvento({ tipo: 'fin' }));
    await montar();
    await act(async () => boton('Conversaciones').click());
    expect(contenedor.querySelector('[data-testid="conversacion-a"]')).not.toBeNull();
    expect(campo()).toBeNull();
    await act(async () => boton('Nueva conversación').click());
    expect(respuestas()).toEqual([]);
    expect(contenedor.textContent).toContain(EJEMPLOS[0]);
    escribir('otra');
    await act(async () => enviarBoton().click());
    expect(api.preguntarAlAsistente.mock.calls[0][0].conversacionId).toBeUndefined();
  });

  it('elegir otra conversación de la lista la abre', async () => {
    conConversacion([{ id: 8, pregunta: 'p', respuesta: 'Está vacío.', creadaEn: new Date().toISOString() }]);
    const hoy = new Date().toISOString();
    api.listarConversaciones.mockResolvedValue([
      { id: 'a', titulo: 'Charla de hoy', actualizadaEn: hoy, preguntas: 1 },
      { id: 'b', titulo: 'Otra charla', actualizadaEn: hoy, preguntas: 1 },
    ]);
    await montar();
    api.verConversacion.mockResolvedValueOnce({
      id: 'b',
      titulo: 'Otra charla',
      consultas: [{ id: 9, pregunta: 'q', respuesta: 'Otra cosa.', creadaEn: new Date().toISOString() }],
      sePuedeSeguir: true,
      motivo: null,
    });
    await act(async () => boton('Conversaciones').click());
    await act(async () => contenedor.querySelector('[data-testid="conversacion-b"] button').click());
    expect(api.verConversacion).toHaveBeenLastCalledWith('b');
    expect(respuestas()).toEqual(['Otra cosa.']);
    expect(contenedor.querySelector('[data-testid="titulo-conversacion"]').textContent).toBe('Otra charla');
    expect(campo()).not.toBeNull();
  });

  it('una conversación que no se puede seguir: sin caja de escribir, con "Nueva conversación"', async () => {
    conConversacion([{ id: 8, pregunta: 'p', respuesta: 'r', creadaEn: new Date().toISOString() }], { sePuedeSeguir: false, motivo: 'VIEJA' });
    await montar();
    expect(campo()).toBeNull();
    expect(contenedor.textContent).toContain('es de una versión anterior');
    await act(async () => boton('Empezar una nueva').click());
    expect(campo()).not.toBeNull();
    expect(respuestas()).toEqual([]);
  });

  it('si al preguntar la API dice que ya es muy larga, ofrece una nueva', async () => {
    conConversacion([{ id: 8, pregunta: 'p', respuesta: 'r', creadaEn: new Date().toISOString() }]);
    api.preguntarAlAsistente.mockRejectedValue(Object.assign(new Error('Esta conversación ya es muy larga. Empezá una nueva.'), { status: 400, code: 'CONVERSACION_LARGA' }));
    await montar();
    escribir('otra');
    await act(async () => enviarBoton().click());
    expect(campo()).toBeNull();
    expect(contenedor.textContent).toContain('ya es muy larga');
  });

  it('si la conversación ya no existe (se borró en otro aparato), ofrece una nueva', async () => {
    conConversacion([{ id: 8, pregunta: 'p', respuesta: 'r', creadaEn: new Date().toISOString() }]);
    api.preguntarAlAsistente.mockRejectedValue(Object.assign(new Error('Esa conversación ya no existe. Empezá una nueva.'), { status: 404 }));
    await montar();
    escribir('otra');
    await act(async () => enviarBoton().click());
    expect(campo()).toBeNull();
    expect(contenedor.querySelector('[data-testid="no-se-sigue"]').textContent).toContain('ya no existe');
  });

  it('borrar la conversación abierta deja una nueva', async () => {
    conConversacion([{ id: 8, pregunta: 'p', respuesta: 'Está vacío.', creadaEn: new Date().toISOString() }]);
    await montar();
    await act(async () => boton('Conversaciones').click());
    act(() => contenedor.querySelector('[data-testid="conversacion-a"] button[aria-label="Borrar"]').click());
    await act(async () => boton('Sí').click());
    expect(api.borrarConversacion).toHaveBeenCalledWith('a');
    expect(contenedor.querySelector('[data-testid="conversacion-a"]')).toBeNull();
    await act(async () => boton('Volver al chat').click());
    expect(respuestas()).toEqual([]);
    expect(contenedor.textContent).toContain(EJEMPLOS[0]);
  });

  it('sin conversaciones muestra los ejemplos; tocar uno lo pregunta (sin id: empieza una nueva)', async () => {
    api.preguntarAlAsistente.mockImplementation(async ({ alEvento }) => {
      alEvento({ tipo: 'conversacion', id: 'c1' });
      alEvento({ tipo: 'texto', texto: 'Hay 6 estancias.' });
      alEvento({ tipo: 'fin' });
    });
    await montar();
    await act(async () => boton(EJEMPLOS[0]).click());
    expect(api.preguntarAlAsistente).toHaveBeenCalledWith(expect.objectContaining({ pregunta: EJEMPLOS[0] }));
    expect(api.preguntarAlAsistente.mock.calls[0][0].conversacionId).toBeUndefined();
    expect(respuestas()).toEqual(['Hay 6 estancias.']);
  });

  it('muestra qué busca mientras tanto y arma la respuesta de a poco, con enlaces', async () => {
    let terminar;
    api.preguntarAlAsistente.mockImplementationOnce(
      ({ alEvento }) =>
        new Promise((resolve) => {
          alEvento({ tipo: 'buscando', texto: 'Buscando el potrero 8.1…' });
          terminar = () => {
            alEvento({ tipo: 'texto', texto: 'En [EG 8.1](/pecuaria/potreros/8) hay ' });
            alEvento({ tipo: 'texto', texto: '**272 terneros chicos**.' });
            alEvento({ tipo: 'fin' });
            resolve();
          };
        }),
    );
    await montar();
    escribir('¿Qué hay en el 8.1?');
    await act(async () => enviarBoton().click());
    expect(contenedor.querySelector('[role="status"]').textContent).toBe('Buscando el potrero 8.1…');
    expect(enviarBoton().disabled).toBe(true);
    await act(async () => terminar());
    expect(respuestas()).toEqual(['En EG 8.1 hay 272 terneros chicos.']);
    expect(contenedor.querySelector('[data-testid="respuesta"] a').getAttribute('href')).toBe('/pecuaria/potreros/8');
    expect(contenedor.querySelector('[role="status"]')).toBeNull();
  });

  it('en el celular, tocar un enlace de la respuesta cierra el cajón', async () => {
    conConversacion([{ id: 1, pregunta: 'p', respuesta: 'Mirá [EG 8.1](/pecuaria/potreros/8).', creadaEn: new Date().toISOString() }]);
    window.matchMedia = vi.fn(() => ({ matches: false }));
    await montar();
    await act(async () => contenedor.querySelector('[data-testid="respuesta"] a').click());
    expect(onCerrar).toHaveBeenCalled();
  });

  it('fase 2: la propuesta llega como tarjeta; Confirmar la registra una sola vez', async () => {
    const venceEn = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const propuesta = {
      id: 7,
      estado: 'PENDIENTE',
      venceEn,
      tarjeta: {
        titulo: 'Mover 30 Terneros de 8.1 a 12',
        renglones: ['8.1: 100 → 70 cab.', '12: vacío → 30 cab.'],
        avisos: ['Quedan juntas dos categorías'],
        link: '/pecuaria/potreros/12',
      },
    };
    api.estadoAsistente.mockResolvedValue({ configurado: true, puedeRegistrar: true });
    api.preguntarAlAsistente.mockImplementation(async ({ alEvento }) => {
      alEvento({ tipo: 'propuesta', propuesta });
      alEvento({ tipo: 'texto', texto: 'Te dejé la propuesta para confirmar.' });
      alEvento({ tipo: 'fin' });
    });
    let terminar;
    api.confirmarPropuesta.mockImplementation(() => new Promise((resolve) => (terminar = () => resolve({ ...propuesta, estado: 'CONFIRMADA' }))));
    await montar();
    expect(boton(EJEMPLO_ACCION)).toBeDefined();
    escribir('Mové 30 terneros del 8.1 al 12');
    await act(async () => enviarBoton().click());
    const tarjeta = contenedor.querySelector('[data-testid="tarjeta-propuesta"]');
    expect(tarjeta.textContent).toContain('Mover 30 Terneros de 8.1 a 12');
    expect(tarjeta.textContent).toContain('12: vacío → 30 cab.');
    expect(tarjeta.querySelector('[data-testid="avisos-propuesta"]').textContent).toContain('Quedan juntas dos categorías');

    await act(async () => boton('Confirmar').click());
    expect(boton('Registrando…').disabled).toBe(true);
    await act(async () => boton('Registrando…').click());
    expect(api.confirmarPropuesta).toHaveBeenCalledTimes(1);
    expect(api.confirmarPropuesta).toHaveBeenCalledWith(7);
    await act(async () => terminar());
    expect(contenedor.querySelector('[data-testid="estado-propuesta"]').textContent).toBe('✓ Registrado · Ver');
    expect(contenedor.querySelector('[data-testid="estado-propuesta"] a').getAttribute('href')).toBe('/pecuaria/potreros/12');
    expect(boton('Confirmar')).toBeUndefined();
  });

  it('fase 2: sin permiso de registrar, no hay ejemplo de acción', async () => {
    api.estadoAsistente.mockResolvedValue({ configurado: true, puedeRegistrar: false });
    await montar();
    expect(boton(EJEMPLO_ACCION)).toBeUndefined();
    expect(contenedor.textContent).not.toContain('Confirmar');
  });

  it('fase 2: Cancelar no confirma; la conversación trae cada tarjeta con su estado', async () => {
    const hoy = new Date().toISOString();
    const venceEn = new Date(Date.now() + 30 * 60 * 1000).toISOString();
    conConversacion([
        {
          id: 2,
          pregunta: 'pasto',
          respuesta: 'Listo.',
          creadaEn: hoy,
          propuestas: [
            { id: 1, estado: 'CANCELADA', venceEn, tarjeta: { titulo: 'Pasto de 1 potrero' } },
            { id: 2, estado: 'PENDIENTE', venceEn, tarjeta: { titulo: 'Pasto de 2 potreros' } },
          ],
        },
      ]);
    api.cancelarPropuesta.mockResolvedValue({ id: 2, estado: 'CANCELADA', venceEn, tarjeta: { titulo: 'Pasto de 2 potreros' } });
    await montar();
    const tarjetas = () => [...contenedor.querySelectorAll('[data-testid="tarjeta-propuesta"]')];
    expect(tarjetas()[0].textContent).toContain('Cancelada');
    await act(async () => boton('Cancelar').click());
    expect(api.cancelarPropuesta).toHaveBeenCalledWith(2);
    expect(api.confirmarPropuesta).not.toHaveBeenCalled();
    expect(tarjetas()[1].textContent).toContain('Cancelada');
  });

  it('Enter manda y Shift+Enter no', async () => {
    api.preguntarAlAsistente.mockImplementation(async ({ alEvento }) => alEvento({ tipo: 'texto', texto: 'Listo.' }));
    await montar();
    escribir('hola');
    await act(async () => campo().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true, bubbles: true })));
    expect(api.preguntarAlAsistente).not.toHaveBeenCalled();
    await act(async () => campo().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
    expect(api.preguntarAlAsistente).toHaveBeenCalledTimes(1);
  });

  it('el teclado (27/11): en el celular no se abre solo; Enviar no lo cierra; al cerrar el cajón, se va', async () => {
    const antes = window.matchMedia;
    try {
      // Celular (dedo): al abrir, el cursor no va a la caja (no salta el teclado).
      window.matchMedia = vi.fn(() => ({ matches: false }));
      await montar();
      expect(document.activeElement).not.toBe(campo());
      const aside = contenedor.querySelector('[data-testid="panel-asistente"]');
      expect(aside.className).toContain('sigue-teclado');
      expect(campo().getAttribute('enterkeyhint')).toBe('send');
      // Tocar Enviar no le saca el cursor a la caja.
      const toque = new Event('pointerdown', { bubbles: true, cancelable: true });
      enviarBoton().dispatchEvent(toque);
      expect(toque.defaultPrevented).toBe(true);
      // Al cerrar el cajón, la caja pierde el cursor (se cierra el teclado).
      campo().focus();
      expect(document.activeElement).toBe(campo());
      await montar(false);
      expect(document.activeElement).not.toBe(campo());
      // En la compu (mouse), al abrir el cursor va a la caja.
      window.matchMedia = vi.fn(() => ({ matches: true }));
      await montar(true);
      expect(document.activeElement).toBe(campo());
    } finally {
      window.matchMedia = antes;
    }
  });

  it('los errores se ven en la respuesta', async () => {
    api.preguntarAlAsistente
      .mockImplementationOnce(async ({ alEvento }) => alEvento({ tipo: 'error', mensaje: 'Se terminó el saldo de Anthropic.' }))
      .mockRejectedValueOnce(Object.assign(new Error('x'), { status: 401 }));
    await montar();
    escribir('uno');
    await act(async () => enviarBoton().click());
    expect(respuestas()[0]).toContain('Se terminó el saldo de Anthropic.');
    escribir('dos');
    await act(async () => enviarBoton().click());
    expect(respuestas()[1]).toContain('Tu sesión venció');
  });

  describe('la voz (30/11)', () => {
    const hablar = () => contenedor.querySelector('button[aria-label="Hablar"]');
    const barraVoz = () => contenedor.querySelector('[data-testid="modo-voz"]');
    const enter = () =>
      act(async () => campo().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })));
    const respondeYTermina = (texto) =>
      api.preguntarAlAsistente.mockImplementation(async ({ alEvento }) => {
        alEvento({ tipo: 'conversacion', id: 'c1' });
        alEvento({ tipo: 'texto', texto });
        alEvento({ tipo: 'fin' });
      });

    it('con la caja vacía el botón es ⦀ (Hablar); con texto, Enviar. Sin micrófono en el navegador, no hay ⦀', async () => {
      oido.disponible = true;
      await montar();
      expect(hablar()).not.toBeNull();
      expect(enviarBoton()).toBeNull();
      escribir('hola');
      expect(hablar()).toBeNull();
      expect(enviarBoton()).not.toBeNull();
      escribir('');
      oido.disponible = false;
      await montar();
      expect(hablar()).toBeNull();
      expect(enviarBoton().disabled).toBe(true);
    });

    it('⦀ prende el modo voz: escucha y lo dicho va a la caja; Enter lo manda y deja de escuchar', async () => {
      oido.disponible = true;
      respondeYTermina('Hay 100 terneros.');
      await montar();
      await act(async () => hablar().click());
      expect(voz.desbloquear).toHaveBeenCalled();
      expect(oido.empezar).toHaveBeenCalledWith('');
      expect(barraVoz().textContent).toContain('Te escucho');
      act(() => oido.onTexto('cuántos terneros hay'));
      expect(campo().value).toBe('cuántos terneros hay');
      await enter();
      expect(oido.parar).toHaveBeenCalled();
      expect(api.preguntarAlAsistente).toHaveBeenCalledWith(expect.objectContaining({ pregunta: 'cuántos terneros hay' }));
    });

    it('en modo voz, la respuesta se lee en voz alta y después vuelve a escuchar', async () => {
      oido.disponible = true;
      respondeYTermina('Hay **100** terneros en [EG 8.1](/pecuaria/potreros/8).');
      await montar();
      await act(async () => hablar().click());
      act(() => oido.onTexto('cuántos'));
      await enter();
      expect(voz.leer).toHaveBeenCalledWith('Hay 100 terneros en EG 8.1.');
      expect(oido.empezar).toHaveBeenCalledTimes(2);
      expect(oido.empezar).toHaveBeenLastCalledWith('');
    });

    it('fuera del modo voz, la respuesta no se lee sola', async () => {
      respondeYTermina('Hola.');
      await montar();
      escribir('hola');
      await act(async () => enviarBoton().click());
      expect(voz.leer).not.toHaveBeenCalled();
    });

    it('salir del modo voz (o cerrar el cajón) deja de escuchar y de hablar', async () => {
      oido.disponible = true;
      await montar();
      await act(async () => hablar().click());
      await act(async () => contenedor.querySelector('button[aria-label="Salir del modo voz"]').click());
      expect(oido.parar).toHaveBeenCalled();
      expect(voz.callar).toHaveBeenCalled();
      expect(barraVoz()).toBeNull();

      await act(async () => hablar().click());
      oido.parar.mockClear();
      voz.callar.mockClear();
      await montar(false);
      expect(oido.parar).toHaveBeenCalled();
      expect(voz.callar).toHaveBeenCalled();
      await montar(true);
      expect(barraVoz()).toBeNull();
    });

    it('con el micrófono bloqueado, lo dice en la barra', async () => {
      oido.disponible = true;
      oido.error = 'El micrófono está bloqueado. Habilitalo para esta app en el navegador.';
      await montar();
      await act(async () => hablar().click());
      expect(barraVoz().textContent).toContain('micrófono está bloqueado');
    });

    it('🔊 en cada respuesta: la lee; mientras suena, "Parar" la calla', async () => {
      conConversacion([{ id: 8, pregunta: 'p', respuesta: 'Está **vacío**.', creadaEn: new Date().toISOString() }]);
      voz.leer = vi.fn(() => new Promise(() => {}));
      await montar();
      const escuchar = () => contenedor.querySelector('[data-testid="respuesta"] button[aria-label="Escuchar"]');
      await act(async () => escuchar().click());
      expect(voz.desbloquear).toHaveBeenCalled();
      expect(voz.leer).toHaveBeenCalledWith('Está vacío.');
      const parar = contenedor.querySelector('[data-testid="respuesta"] button[aria-label="Parar"]');
      expect(parar).not.toBeNull();
      await act(async () => parar.click());
      expect(voz.callar).toHaveBeenCalled();
      expect(escuchar()).not.toBeNull();
    });
  });

  it('sin configurar, lo dice y no muestra dónde escribir', async () => {
    api.estadoAsistente.mockResolvedValue({ configurado: false });
    await montar();
    expect(contenedor.textContent).toContain('todavía no está configurado');
    expect(campo()).toBeNull();
  });
});
