// Comas faltantes o sobrantes: en cada hueco entre dos palabras se consulta P(coma | contexto),
// aprendida offline del corpus (scripts/comas.ts). Una consulta por hueco; nada de probar combinaciones.
// Solo se marca lo que el modelo da casi seguro; las comas opcionales quedan en la zona gris y no se tocan.
// Formato de texto, una entrada por línea:
//   mu|tau|low<TAB>valor          suavizado y umbrales, elegidos en el held-out al entrenar
//   clave<TAB>comas<TAB>huecos    conteos por contexto del hueco
// Claves: nivel y palabras separados por espacios, de general a específica:
//   0 | 1 L1 | 2 R1 | 3 L2 L1 | 4 R1 R2 | 5 L1 R1 | 6 L1 R1 R2 | 7 L2 L1 R1
// (L1 y R1 las palabras a cada lado del hueco; L2 y R2 los tokens siguientes hacia afuera).
import type { Range } from './check';
import { SENTENCE_END, SENTENCE_START } from './learned';
import { HIDDEN, mask, norm } from './punct';
import { WORD } from './tokenize';

export type ComaRange = Range & { kind: 'coma'; suggestions: [string] };
export type Gap = { start: number; end: number; comma: boolean; l2: string; l1: string; r1: string; r2: string };
export type Comas = { tau: number; low: number; p(l2: string, l1: string, r1: string, r2: string): number };

// Las comas no cuentan como contexto: así P es la misma con o sin la coma del hueco,
// y tampoco depende de las otras comas que el texto tenga o le falten.
const TOKEN = new RegExp(`[\\p{L}\\p{M}]+|\\p{N}+|${HIDDEN}+|[^\\s,]`, 'gu');
// Entre dos palabras, solo espacios o una coma: cualquier otro signo ya decide (y un salto de línea también).
const SEP = /^[^\S\n]*(,?)[^\S\n]*$/;

export function parseComas(text: string): Comas {
  const conf = new Map<string, number>();
  const counts = new Map<string, [number, number]>();
  for (const line of text.split('\n')) {
    const [key, a, b] = line.split('\t');
    if (b !== undefined) {
      const pos = Number(a), tot = Number(b);
      if (!Number.isFinite(pos) || !Number.isFinite(tot) || tot <= 0 || pos < 0 || pos > tot) continue;
      counts.set(key, [pos, tot]);
    } else if (a !== undefined) conf.set(key, Number(a));
  }
  const muRaw = conf.get('mu');
  const tauRaw = conf.get('tau');
  const lowRaw = conf.get('low');
  const mu = muRaw !== undefined && Number.isFinite(muRaw) && muRaw > 0 ? muRaw : 3;
  const d = (key: string, prior: number) => {
    const c = counts.get(key);
    return c ? (c[0] + mu * prior) / (c[1] + mu) : prior;
  };
  return {
    tau: tauRaw !== undefined && Number.isFinite(tauRaw) && tauRaw >= 0 && tauRaw <= 1 ? tauRaw : 1,
    low: lowRaw !== undefined && Number.isFinite(lowRaw) && lowRaw >= 0 && lowRaw <= 1 ? lowRaw : 0,
    p(l2, l1, r1, r2) {
      const k = comaKeys(l2, l1, r1, r2);
      const p0 = d(k[0], 0.5);
      const pLL = d(k[3], d(k[1], p0));
      const pRR = d(k[4], d(k[2], p0));
      // Izquierda y derecha se suman como evidencia independiente (en log-odds), y lo específico ajusta encima.
      const pP = d(k[5], combine(pLL, pRR, p0));
      return combine(d(k[6], pP), d(k[7], pP), pP);
    },
  };
}

// Las claves de un hueco, de general a específica; el entrenamiento cuenta con estas mismas.
export const comaKeys = (l2: string, l1: string, r1: string, r2: string) => [
  '0',
  `1 ${l1}`,
  `2 ${r1}`,
  `3 ${l2} ${l1}`,
  `4 ${r1} ${r2}`,
  `5 ${l1} ${r1}`,
  `6 ${l1} ${r1} ${r2}`,
  `7 ${l2} ${l1} ${r1}`,
];

const logit = (p: number) => Math.log(p / (1 - p));
export const combine = (a: number, b: number, base: number) => 1 / (1 + Math.exp(-(logit(a) + logit(b) - logit(base))));

// Huecos candidatos: entre dos palabras de letras (no números: «1,5» es decimal), fuera de links y código.
export function comaGaps(text: string): Gap[] {
  const prose = mask(text);
  const toks = [...prose.matchAll(TOKEN)].map((m) => ({ start: m.index, end: m.index + m[0].length, w: m[0] }));
  const gaps: Gap[] = [];
  for (let i = 0; i + 1 < toks.length; i++) {
    const a = toks[i], b = toks[i + 1];
    if (!WORD.test(a.w) || !WORD.test(b.w)) continue;
    const m = prose.slice(a.end, b.start).match(SEP);
    if (!m || a.end === b.start) continue;
    gaps.push({
      start: a.end,
      end: b.start,
      comma: m[1] === ',',
      l2: i > 0 ? norm(toks[i - 1].w) : SENTENCE_START,
      l1: norm(a.w),
      r1: norm(b.w),
      r2: i + 2 < toks.length ? norm(toks[i + 2].w) : SENTENCE_END,
    });
  }
  return gaps;
}

export function findComas(text: string, model?: Comas): ComaRange[] {
  if (!model) return [];
  const out: ComaRange[] = [];
  for (const g of comaGaps(text)) {
    const p = model.p(g.l2, g.l1, g.r1, g.r2);
    // El tramo marcado es lo que hay entre las dos palabras: al elegir, se reemplaza entero.
    const fix = !g.comma && p >= model.tau ? ', ' : g.comma && p <= model.low ? ' ' : '';
    if (fix) out.push({ word: text.slice(g.start, g.end), start: g.start, end: g.end, kind: 'coma', suggestions: [fix] });
  }
  return out;
}
