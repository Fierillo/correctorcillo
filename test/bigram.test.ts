import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { decodeModel, encodeModel, MAX_MODEL_BYTES, readBytes, readModel, withLocal } from '../src/bigram';

const uni = { que: 1000, pasó: 300, pazo: 2, con: 800 };
const bi = new Map([['que pasó', 120], ['pasó con', 60], ['que pazo', 1]]);

describe('modelo de bigramas binario', () => {
  it('codificar y decodificar conserva vocabulario y probabilidades', () => {
    const m = decodeModel(encodeModel(uni, bi).buffer as ArrayBuffer);
    expect(m.has('pasó')).toBe(true);
    expect(m.has('casa')).toBe(false);
    expect(m.pBi('que', 'pasó')).toBeGreaterThan(m.pBi('que', 'pazo'));
    expect(m.pBi('con', 'pasó')).toBeLessThan(m.pBi('que', 'pasó'));
    // backoff: un par no visto y una palabra desconocida no dan cero
    expect(m.pBi('con', 'que')).toBeGreaterThan(0);
    expect(m.pBi('nada', 'casa')).toBeGreaterThan(0);
  });

  it('el par visto vale (C(a b) + μ·P(b)) / (C(a) + μ)', () => {
    const m = decodeModel(encodeModel(uni, bi, 50).buffer as ArrayBuffer);
    const total = 2102;
    const pU = (300 + 0.5) / (total + 0.5 * 4);
    expect(m.pBi('que', 'pasó')).toBeCloseTo((120 + 50 * pU) / (1000 + 50), 10);
  });

  it('lee el modelo desde un stream gzip, como lo entrega fetch', async () => {
    const gz = gzipSync(encodeModel(uni, bi));
    const m = await readModel(new Response(gz).body!);
    expect(m.pBi('que', 'pasó')).toBeGreaterThan(m.pBi('que', 'pazo'));
  });

  it('si el navegador ya lo entregó descomprimido, también lo lee', async () => {
    const m = await readModel(new Response(encodeModel(uni, bi).buffer as ArrayBuffer).body!);
    expect(m.pBi('que', 'pasó')).toBeGreaterThan(m.pBi('que', 'pazo'));
  });
});

describe('conteos locales sumados al modelo', () => {
  it('un par raro o ausente sube su probabilidad al sumar conteos del usuario', () => {
    const base = decodeModel(encodeModel(uni, bi, 50).buffer as ArrayBuffer);
    const rare = base.pBi('que', 'pazo');
    const common = base.pBi('que', 'pasó');
    const local = withLocal(base, { 'que pazo': 80, 'que pasó': 1 });
    expect(local.pBi('que', 'pazo')).toBeGreaterThan(rare);
    expect(local.pBi('que', 'pazo')).toBeGreaterThan(base.pBi('que', 'pazo'));
    // el par habitual del usuario se acerca o supera al que el modelo prefería
    expect(local.pBi('que', 'pazo') / local.pBi('que', 'pasó')).toBeGreaterThan(rare / common);
    // sin conteos locales, el modelo no cambia
    expect(withLocal(base, {}).pBi('que', 'pazo')).toBe(rare);
  });
});


describe('tope de lectura y validación del modelo binario', () => {
  it('el tope de descompresión es 32 MB', () => {
    expect(MAX_MODEL_BYTES).toBe(32 * 1024 * 1024);
  });

  it('un stream sin comprimir más grande que el tope se rechaza', async () => {
    const body = new Response(new Uint8Array(200)).body!;
    await expect(readBytes(body, 100)).rejects.toThrow(/demasiado grande/i);
  });

  it('un gzip que se expande por encima del tope se rechaza', async () => {
    const gz = gzipSync(new Uint8Array(200));
    expect(gz.length).toBeLessThan(100);
    await expect(readBytes(new Response(gz).body!, 100)).rejects.toThrow(/demasiado grande/i);
  });

  it('por debajo del tope sigue leyendo gzip y sin comprimir', async () => {
    const raw = encodeModel(uni, bi);
    const got = new Uint8Array(await readBytes(new Response(raw.buffer as ArrayBuffer).body!, raw.length));
    expect(got).toEqual(raw);
    const fromGz = new Uint8Array(await readBytes(new Response(gzipSync(raw)).body!, raw.length));
    expect(fromGz).toEqual(raw);
  });

  it('un buffer truncado o con header incoherente no genera NaN: tira un error limpio', () => {
    const valid = encodeModel(uni, bi);
    expect(() => decodeModel(valid.buffer.slice(0, 20) as ArrayBuffer)).toThrow(/dañado|desconocido/i);
    expect(() => decodeModel(new ArrayBuffer(8))).toThrow(/dañado|desconocido/i);

    const broken = new Uint8Array(valid);
    const header = new Uint32Array(broken.buffer, 0, 6);
    header[1] = 1_000_000; // V enorme, el archivo no da
    expect(() => decodeModel(broken.buffer)).toThrow(/dañado|desconocido/i);

    const zeroMu = new Uint8Array(valid);
    new Uint32Array(zeroMu.buffer, 0, 6)[5] = 0;
    expect(() => decodeModel(zeroMu.buffer)).toThrow(/dañado|desconocido/i);
  });
});
