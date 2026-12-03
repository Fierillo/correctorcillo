// Modelo de bigramas de palabras con backoff a unigramas (suavizado de Dirichlet).
// Formato binario (little endian), pensado para cargar sin armar millones de objetos:
//   'CCB1' | V | B | bytes de palabras | total | μ           (6 × u32)
//   uni[V] | inicio de fila[V+1] | siguiente[B] | conteo[B]  (u32)
//   palabras en UTF-8 separadas por '\n' (el índice es el id)
export type Bigram = { has(w: string): boolean; pBi(a: string, b: string): number };

const MAGIC = 0x31424343; // 'CCB1'
export const MAX_MODEL_BYTES = 32 * 1024 * 1024;
const DAMAGED = 'modelo de contexto: archivo dañado';

export function encodeModel(uni: Record<string, number>, bi: Map<string, number>, mu = 50): Uint8Array {
  const words = Object.keys(uni).sort((x, y) => uni[y] - uni[x]);
  const id = new Map(words.map((w, i) => [w, i]));
  const rows: Array<Array<[number, number]>> = words.map(() => []);
  for (const [k, c] of bi) {
    const [a, b] = k.split(' ');
    const ia = id.get(a), ib = id.get(b);
    if (ia !== undefined && ib !== undefined) rows[ia].push([ib, c]);
  }
  const V = words.length;
  const B = rows.reduce((n, r) => n + r.length, 0);
  const text = new TextEncoder().encode(words.join('\n'));
  const u32 = new Uint32Array(6 + V + V + 1 + 2 * B);
  let total = 0;
  for (const w of words) total += uni[w];
  u32.set([MAGIC, V, B, text.length, total, mu]);
  let o = 6;
  for (const w of words) u32[o++] = uni[w];
  const starts = o;
  o += V + 1;
  const cols = o, counts = o + B;
  let j = 0;
  rows.forEach((r, i) => {
    u32[starts + i] = j;
    for (const [ib, c] of r.sort((x, y) => x[0] - y[0])) {
      u32[cols + j] = ib;
      u32[counts + j++] = c;
    }
  });
  u32[starts + V] = j;
  const out = new Uint8Array(u32.byteLength + text.length);
  out.set(new Uint8Array(u32.buffer), 0);
  out.set(text, u32.byteLength);
  return out;
}

export function decodeModel(buf: ArrayBuffer): Bigram {
  if (buf.byteLength < 24) throw new Error(DAMAGED);
  const [magic, V, B, textLen, total, mu] = new Uint32Array(buf, 0, 6);
  if (magic !== MAGIC) throw new Error('modelo de contexto: formato desconocido');
  if (mu === 0) throw new Error(DAMAGED);
  const tables = 2 * V + 1 + 2 * B;
  if (tables > (buf.byteLength - 24 - textLen) / 4) throw new Error(DAMAGED);
  const textOffset = 24 + 4 * tables;
  if (textOffset + textLen > buf.byteLength) throw new Error(DAMAGED);
  const uni = new Uint32Array(buf, 24, V);
  const starts = new Uint32Array(buf, 24 + 4 * V, V + 1);
  const cols = new Uint32Array(buf, 24 + 4 * (2 * V + 1), B);
  const counts = new Uint32Array(buf, 24 + 4 * (2 * V + 1 + B), B);
  const text = new TextDecoder().decode(new Uint8Array(buf, textOffset, textLen));
  const words = text.length ? text.split('\n') : [];
  if (words.length !== V) throw new Error(DAMAGED);
  if (starts[0] !== 0 || starts[V] !== B) throw new Error(DAMAGED);
  for (let i = 1; i <= V; i++) {
    if (starts[i] < starts[i - 1] || starts[i] > B) throw new Error(DAMAGED);
  }
  for (let i = 0; i < B; i++) {
    if (cols[i] >= V) throw new Error(DAMAGED);
  }
  const id = new Map<string, number>();
  words.forEach((w, i) => id.set(w, i));

  const count = (w: string) => { const i = id.get(w); return i === undefined ? 0 : uni[i]; };
  const pUni = (w: string) => (V === 0 ? 0 : (count(w) + 0.5) / (total + 0.5 * V));
  const pair = (a: string, b: string) => {
    const ia = id.get(a), ib = id.get(b);
    if (ia === undefined || ib === undefined) return 0;
    let lo = starts[ia], hi = starts[ia + 1] - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (cols[mid] === ib) return counts[mid];
      if (cols[mid] < ib) lo = mid + 1;
      else hi = mid - 1;
    }
    return 0;
  };
  const model: Bigram = {
    has: (w) => id.has(w),
    // P(b|a) = (C(a b) + μ·P(b)) / (C(a) + μ)
    pBi: (a, b) => (pair(a, b) + mu * pUni(b)) / (count(a) + mu),
  };
  stats.set(model, { pair, count, total, mu, V });
  return model;
}

// Cuántas veces aparece la palabra en el corpus del modelo (0 si no está o no es un modelo cargado).
export const wordCount = (model: Bigram, w: string): number => stats.get(model)?.count(w) ?? 0;

type Stats = { pair(a: string, b: string): number; count(w: string): number; total: number; mu: number; V: number };
const stats = new WeakMap<Bigram, Stats>();

// Suma conteos locales al bigrama, al unigrama de cada lado y al total, con la misma fórmula de backoff.
export function withLocal(model: Bigram, local?: Record<string, number>): Bigram {
  const s = stats.get(model);
  if (!s || !local) return model;
  const uniPrev: Record<string, number> = Object.create(null);
  const uniWord: Record<string, number> = Object.create(null);
  let extraTotal = 0;
  for (const [k, c] of Object.entries(local)) {
    if (!Number.isSafeInteger(c) || c <= 0) continue;
    const [a, b, extra] = k.split(' ');
    if (extra !== undefined || !a || !b) continue;
    uniPrev[a] = (uniPrev[a] ?? 0) + c;
    uniWord[b] = (uniWord[b] ?? 0) + c;
    extraTotal += c;
  }
  if (!extraTotal) return model;
  const pUni = (w: string) => (s.count(w) + (uniWord[w] ?? 0) + 0.5) / (s.total + extraTotal + 0.5 * s.V);
  return {
    has: (w) => model.has(w),
    pBi: (a, b) => (s.pair(a, b) + (local[`${a} ${b}`] ?? 0) + s.mu * pUni(b)) / (s.count(a) + (uniPrev[a] ?? 0) + s.mu),
  };
}

export async function readModel(body: ReadableStream<Uint8Array>): Promise<Bigram> {
  return decodeModel(await readBytes(body));
}

async function readLimited(stream: ReadableStream<Uint8Array>, max: number): Promise<ArrayBuffer> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > max) {
        await reader.cancel().catch(() => undefined);
        throw new Error('modelo demasiado grande');
      }
      chunks.push(value);
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      /* ya cancelado o liberado */
    }
  }
  const out = new Uint8Array(size);
  let o = 0;
  for (const c of chunks) {
    out.set(c, o);
    o += c.byteLength;
  }
  return out.buffer;
}

// Acepta el gzip tal cual o ya descomprimido (según cómo lo sirva el navegador).
export async function readBytes(body: ReadableStream<Uint8Array>, max = MAX_MODEL_BYTES): Promise<ArrayBuffer> {
  const buf = await readLimited(body, max);
  const head = new Uint8Array(buf, 0, Math.min(2, buf.byteLength));
  if (head.length < 2 || head[0] !== 0x1f || head[1] !== 0x8b) return buf;
  const raw = new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip') as unknown as ReadableWritablePair<Uint8Array, Uint8Array>);
  return readLimited(raw, max);
}
