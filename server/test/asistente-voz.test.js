// La voz del asistente (docs/superpowers/specs/2026-11-30-asistente-voz-design.md):
// el servidor pasa el texto a Azure y devuelve el audio. Azure está simulado.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import app from '../src/app.js';
import { armarSsml, dependenciasVoz, vozConfigurada } from '../src/asistente/voz.js';
import { ALICE, BOB, loggedAgent, useTestDatabase, usuarioCon } from './helpers.js';

useTestDatabase();

const fetchOriginal = dependenciasVoz.fetch;
const envOriginal = { key: process.env.AZURE_SPEECH_KEY, region: process.env.AZURE_SPEECH_REGION, voz: process.env.AZURE_VOZ };
const restaurar = (nombre, valor) => (valor === undefined ? delete process.env[nombre] : (process.env[nombre] = valor));
beforeEach(() => {
  delete process.env.AZURE_SPEECH_KEY;
  delete process.env.AZURE_SPEECH_REGION;
  delete process.env.AZURE_VOZ;
});
afterEach(() => {
  dependenciasVoz.fetch = fetchOriginal;
  restaurar('AZURE_SPEECH_KEY', envOriginal.key);
  restaurar('AZURE_SPEECH_REGION', envOriginal.region);
  restaurar('AZURE_VOZ', envOriginal.voz);
});

const conAzure = () => {
  process.env.AZURE_SPEECH_KEY = 'clave-de-prueba';
  process.env.AZURE_SPEECH_REGION = 'brazilsouth';
};

// Un Azure de mentira que anota lo que le pidieron.
function azureFalso(status = 200) {
  const pedidos = [];
  dependenciasVoz.fetch = async (url, opciones) => {
    pedidos.push({ url, ...opciones });
    return new Response(status === 200 ? new Uint8Array([1, 2, 3]) : 'límite', { status });
  };
  return pedidos;
}

const binario = (res, cb) => {
  const partes = [];
  res.on('data', (c) => partes.push(c));
  res.on('end', () => cb(null, Buffer.concat(partes)));
};

describe('armarSsml y vozConfigurada', () => {
  it('lleva la voz y escapa el texto', () => {
    const ssml = armarSsml('Hay <100> & "más" en el 8.1', 'es-UY-ValentinaNeural');
    expect(ssml).toContain("<voice name='es-UY-ValentinaNeural'>");
    expect(ssml).toContain('Hay &lt;100&gt; &amp; &quot;más&quot; en el 8.1');
    expect(ssml).toContain("xml:lang='es-UY'");
  });

  it('está configurada solo con clave y región', () => {
    expect(vozConfigurada({})).toBe(false);
    expect(vozConfigurada({ AZURE_SPEECH_KEY: 'x' })).toBe(false);
    expect(vozConfigurada({ AZURE_SPEECH_KEY: 'x', AZURE_SPEECH_REGION: 'brazilsouth' })).toBe(true);
  });
});

describe('POST /api/asistente/voz', () => {
  it('pide sesión y pecuaria:VER', async () => {
    await request(app).post('/api/asistente/voz').send({ texto: 'hola' }).expect(401);
    await usuarioCon(BOB, { permisos: [] });
    await (await loggedAgent(BOB)).post('/api/asistente/voz').send({ texto: 'hola' }).expect(403);
  });

  it('sin clave de Azure: 503 SIN_VOZ (el celular usa su voz)', async () => {
    await usuarioCon(ALICE, { permisos: ['pecuaria:VER'] });
    const agent = await loggedAgent(ALICE);
    const { body } = await agent.post('/api/asistente/voz').send({ texto: 'hola' }).expect(503);
    expect(body.code).toBe('SIN_VOZ');
    const { body: estado } = await agent.get('/api/asistente/estado').expect(200);
    expect(estado.voz).toBe('celular');
  });

  it('con clave: devuelve el mp3 de Azure, con la voz uruguaya', async () => {
    conAzure();
    const pedidos = azureFalso();
    await usuarioCon(ALICE, { permisos: ['pecuaria:VER'] });
    const agent = await loggedAgent(ALICE);
    const res = await agent.post('/api/asistente/voz').send({ texto: 'Hay 100 terneros.' }).buffer(true).parse(binario).expect(200);
    expect(res.headers['content-type']).toBe('audio/mpeg');
    expect([...res.body]).toEqual([1, 2, 3]);
    expect(pedidos[0].url).toBe('https://brazilsouth.tts.speech.microsoft.com/cognitiveservices/v1');
    expect(pedidos[0].headers['Ocp-Apim-Subscription-Key']).toBe('clave-de-prueba');
    expect(pedidos[0].headers['X-Microsoft-OutputFormat']).toBe('audio-24khz-48kbitrate-mono-mp3');
    expect(pedidos[0].body).toContain('es-UY-ValentinaNeural');
    expect(pedidos[0].body).toContain('Hay 100 terneros.');
    const { body: estado } = await agent.get('/api/asistente/estado').expect(200);
    expect(estado.voz).toBe('azure');
  });

  it('AZURE_VOZ cambia la voz', async () => {
    conAzure();
    process.env.AZURE_VOZ = 'es-AR-TomasNeural';
    const pedidos = azureFalso();
    await usuarioCon(ALICE, { permisos: ['pecuaria:VER'] });
    await (await loggedAgent(ALICE)).post('/api/asistente/voz').send({ texto: 'hola' }).buffer(true).parse(binario).expect(200);
    expect(pedidos[0].body).toContain("<voice name='es-AR-TomasNeural'>");
    expect(pedidos[0].body).toContain("xml:lang='es-AR'");
  });

  it('si Azure falla o pasó el límite: 503 VOZ_NO_DISPONIBLE, sin la clave en el mensaje', async () => {
    conAzure();
    azureFalso(429);
    await usuarioCon(ALICE, { permisos: ['pecuaria:VER'] });
    const { body } = await (await loggedAgent(ALICE)).post('/api/asistente/voz').send({ texto: 'hola' }).expect(503);
    expect(body.code).toBe('VOZ_NO_DISPONIBLE');
    expect(JSON.stringify(body)).not.toContain('clave-de-prueba');
  });

  it('valida el texto', async () => {
    conAzure();
    azureFalso();
    await usuarioCon(ALICE, { permisos: ['pecuaria:VER'] });
    const agent = await loggedAgent(ALICE);
    await agent.post('/api/asistente/voz').send({ texto: '  ' }).expect(400);
    await agent.post('/api/asistente/voz').send({ texto: 'x'.repeat(3001) }).expect(400);
  });
});

describe('CSP', () => {
  it('deja reproducir el audio generado (media-src blob:)', async () => {
    const res = await request(app).get('/health').expect(200);
    expect(res.headers['content-security-policy']).toMatch(/media-src 'self' blob:/);
  });
});
