import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { decodeModel, encodeModel, readModel } from '../src/bigram';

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
