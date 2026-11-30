// Lo que el corrector aprende de vos, por par (palabra anterior, palabra) en minúscula:
// fixes: «que pazo» → «pasó» (elegiste esa sugerencia); accepted: «el pazo» (No marcar acá).
// typos: «cmo» → { «cómo»: 3 } (cuántas veces elegiste cada corrección para ese error).
// bigrams: «hola mundo» → 4 (pares que escribiste, sumados al modelo de contexto).
import { VALID } from './userDict';

type Counts = Record<string, number>;
export type Learned = { fixes: Record<string, string>; accepted: string[]; typos?: Record<string, Counts>; bigrams?: Counts };

export const emptyLearned = (): Learned => ({ fixes: {}, accepted: [], typos: {}, bigrams: {} });
export const pairKey = (prev: string, word: string) => `${prev.toLowerCase()} ${word.toLowerCase()}`;

export const SENTENCE_START = '<s>';
export const SENTENCE_END = '</s>';
export const MAX_SUGGESTIONS = 8;
export const MAX_WORD = 64;
// Topes: 2000 errores y 2000 pares en total, 16 correcciones por error, 500 pares por observe; poda por menor conteo (empate alfabético).
export const MAX_TYPOS = 2000;
export const MAX_BIGRAMS = 2000;
export const MAX_CHOICES_PER_TYPO = 16;
export const MAX_ADDITIONS = 500;
const MAX_COUNT = 1_000_000;
const FORBIDDEN = new Set(['__proto__', 'constructor', 'prototype']);

export const isMap = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const isCount = (n: unknown): n is number => Number.isSafeInteger(n) && (n as number) >= 1 && (n as number) <= MAX_COUNT;
const isLearnedWord = (w: unknown): w is string =>
  typeof w === 'string' && w.length <= MAX_WORD && VALID.test(w) && !FORBIDDEN.has(w);
export const isPairKey = (k: unknown): k is string => {
  if (typeof k !== 'string') return false;
  const [prev, word, extra] = k.split(' ');
  return extra === undefined && (prev === SENTENCE_START || isLearnedWord(prev)) && isLearnedWord(word);
};

// Poda en lote, O(n log n): mayor peso primero, empate por clave.
function top<V>(map: Record<string, V>, weight: (v: V) => number, max: number): Record<string, V> {
  const entries = Object.entries(map);
  if (entries.length <= max) return map;
  return Object.fromEntries(entries.sort((a, b) => weight(b[1]) - weight(a[1]) || (a[0] < b[0] ? -1 : 1)).slice(0, max));
}
const sum = (c: Counts) => Object.values(c).reduce((a, b) => a + b, 0);
const self = (n: number) => n;
const cleanCounts = (raw: unknown, ok: (k: string) => boolean): Counts =>
  isMap(raw) ? Object.fromEntries(Object.entries(raw).filter((e): e is [string, number] => ok(e[0]) && isCount(e[1]))) : {};
const add = (a: Counts, b: Counts): Counts => {
  const out = { ...a };
  for (const [k, n] of Object.entries(b)) out[k] = Math.min(MAX_COUNT, (out[k] ?? 0) + n);
  return out;
};

export function learnFix(l: Learned, prev: string, word: string, choice: string): Learned {
  if (word.toLowerCase() === choice.toLowerCase()) return l;
  const key = pairKey(prev, word);
  return { ...l, fixes: { ...l.fixes, [key]: choice.toLowerCase() }, accepted: l.accepted.filter((k) => k !== key) };
}

export function acceptPair(l: Learned, prev: string, word: string): Learned {
  const key = pairKey(prev, word);
  const { [key]: _, ...rest } = l.fixes;
  return { ...l, fixes: rest, accepted: l.accepted.includes(key) ? l.accepted : [...l.accepted, key] };
}

export function learnTypo(l: Learned, word: string, choice: string): Learned {
  const w = word.toLowerCase(), c = choice.toLowerCase();
  if (w === c) return l;
  return addTypos(l, { [w]: { [c]: 1 } });
}

function evictLowest<V>(map: Record<string, V>, weight: (v: V) => number): void {
  let worst: string | undefined;
  let n = Infinity;
  for (const [k, v] of Object.entries(map)) {
    const w = weight(v);
    if (w < n || (w === n && (worst === undefined || k < worst))) {
      n = w;
      worst = k;
    }
  }
  if (worst !== undefined) delete map[worst];
}

// Suma correcciones; si un mapa está lleno, entra lo nuevo y sale lo de menor conteo.
export function addTypos(l: Learned, inc: Record<string, Counts>): Learned {
  const next = { ...l.typos };
  for (const [w, choices] of Object.entries(inc)) {
    if (!isLearnedWord(w)) continue;
    const inner = { ...next[w] };
    for (const [c, n] of Object.entries(cleanCounts(choices, isLearnedWord))) {
      if (!Object.hasOwn(inner, c)) while (Object.keys(inner).length >= MAX_CHOICES_PER_TYPO) evictLowest(inner, self);
      inner[c] = Math.min(MAX_COUNT, (inner[c] ?? 0) + n);
    }
    if (!Object.keys(inner).length) continue;
    if (!Object.hasOwn(next, w)) while (Object.keys(next).length >= MAX_TYPOS) evictLowest(next, sum);
    next[w] = inner;
  }
  return { ...l, typos: next };
}

export const typoChoices = (l: Learned, word: string): string[] =>
  Object.entries(l.typos?.[word.toLowerCase()] ?? {}).sort((a, b) => b[1] - a[1]).map(([c]) => c);

// Suma pares observados: como mucho MAX_ADDITIONS válidos por llamada, y una sola poda al final.
export function addBigrams(l: Learned, inc: Counts): Learned {
  const valid = Object.entries(cleanCounts(inc, isPairKey)).slice(0, MAX_ADDITIONS);
  return { ...l, bigrams: top(add(l.bigrams ?? {}, Object.fromEntries(valid)), self, MAX_BIGRAMS) };
}

// Solo lo que creció respecto a lo ya visto: retipear el mismo texto no suma nada.
export function deltaCounts(before: Counts, after: Counts): Counts {
  return Object.fromEntries(Object.entries(after).map(([k, n]) => [k, n - (Object.hasOwn(before, k) ? before[k] : 0)] as const).filter(([, d]) => d > 0));
}

// El máximo visto por par: borrar texto no baja el conteo, así reescribirlo no vuelve a sumar.
export function peakCounts(peak: Counts, after: Counts): Counts {
  const out = { ...peak };
  for (const [k, n] of Object.entries(after)) out[k] = Math.max(Object.hasOwn(out, k) ? out[k] : 0, n);
  return out;
}

// Validación estricta compartida con la importación: devuelve el primer problema, o nada.
export function typosError(raw: unknown): string | undefined {
  if (!isMap(raw)) return 'El archivo tiene «typos», pero no con la forma esperada.';
  for (const [w, choices] of Object.entries(raw)) {
    if (!isLearnedWord(w)) return `Typo no válido en el archivo: ${JSON.stringify(w)}`;
    if (!isMap(choices)) return `Corrección no válida para «${w}».`;
    for (const [c, n] of Object.entries(choices)) {
      if (!isLearnedWord(c) || !isCount(n)) return `Corrección no válida para «${w}»: ${JSON.stringify(c)}`;
    }
  }
}

export function bigramsError(raw: unknown): string | undefined {
  if (!isMap(raw)) return 'El archivo tiene bigramas, pero no con la forma esperada.';
  for (const [k, n] of Object.entries(raw)) {
    if (!isPairKey(k) || !isCount(n)) return `Par no válido en el archivo: ${JSON.stringify(k)}`;
  }
}

// Lectura permisiva de lo guardado: lo inválido se descarta y lo que falta arranca vacío.
export function parseLearned(raw: unknown): Learned {
  const r = isMap(raw) ? raw : {};
  const fixes = Object.fromEntries(Object.entries(isMap(r.fixes) ? r.fixes : {}).filter(([, v]) => typeof v === 'string')) as Record<string, string>;
  const accepted = Array.isArray(r.accepted) ? r.accepted.filter((k): k is string => typeof k === 'string') : [];
  const typoRaw = isMap(r.typos) ? r.typos : {};
  const typos: Record<string, Counts> = {};
  for (const [w, choices] of Object.entries(typoRaw)) {
    if (!isLearnedWord(w)) continue;
    const inner = top(cleanCounts(choices, isLearnedWord), self, MAX_CHOICES_PER_TYPO);
    if (Object.keys(inner).length) typos[w] = inner;
  }
  return { fixes, accepted, typos: top(typos, sum, MAX_TYPOS), bigrams: top(cleanCounts(r.bigrams, isPairKey), self, MAX_BIGRAMS) };
}
