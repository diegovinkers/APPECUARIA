// El código de envío (plan 2026-12-02-partidas-fase1): si se cortó la señal
// antes de la respuesta, volver a mandar lo mismo va con el mismo código.
import { beforeEach, describe, expect, it, vi } from 'vitest';

import api from './axios';
import { enviarConUid, registrarMovimiento } from './pecuaria';

vi.mock('./axios', () => ({ default: { post: vi.fn() } }));

const uidDe = (n) => api.post.mock.calls[n][1].uid;
const sinSenal = () => Object.assign(new Error('Network Error'), { response: undefined });

describe('enviarConUid', () => {
  beforeEach(() => api.post.mockReset());

  it('cada envío lleva un código; con respuesta, el siguiente es otro', async () => {
    api.post.mockResolvedValue({ data: {} });
    await registrarMovimiento({ cabezas: 5 });
    await registrarMovimiento({ cabezas: 5 });
    expect(api.post.mock.calls[0][1]).toMatchObject({ cabezas: 5 });
    expect(uidDe(0)).toMatch(/^[0-9a-f-]{36}$/);
    expect(uidDe(1)).not.toBe(uidDe(0));
  });

  it('sin señal, repetir lo mismo usa el mismo código', async () => {
    api.post.mockRejectedValueOnce(sinSenal()).mockResolvedValueOnce({ data: {} });
    await expect(enviarConUid('/x', { a: 1 })).rejects.toThrow('Network Error');
    await enviarConUid('/x', { a: 1 });
    expect(uidDe(1)).toBe(uidDe(0));
  });

  it('si cambió lo que se manda, o el servidor contestó un error, va otro código', async () => {
    api.post.mockRejectedValueOnce(sinSenal()).mockResolvedValueOnce({ data: {} });
    await expect(enviarConUid('/x', { a: 1 })).rejects.toThrow();
    await enviarConUid('/x', { a: 2 });
    expect(uidDe(1)).not.toBe(uidDe(0));

    api.post.mockReset();
    api.post.mockRejectedValueOnce(Object.assign(new Error('400'), { response: { status: 400 } })).mockResolvedValueOnce({ data: {} });
    await expect(enviarConUid('/y', { a: 1 })).rejects.toThrow();
    await enviarConUid('/y', { a: 1 });
    expect(uidDe(1)).not.toBe(uidDe(0));
  });
});
