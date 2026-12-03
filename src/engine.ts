import nspell from 'nspell';
import { wordCount, type Bigram } from './bigram';
import type { Lang } from './idioma';
import { findErrors, type Range } from './check';
import { findComas, type Comas } from './comas';
import { findContext } from './context';
import { expandWords, fold } from './inflect';
import { emptyLearned, MAX_SUGGESTIONS, MAX_WORD, typoChoices, type Learned } from './learned';
import type { Openers } from './openers';
import { findOpeners } from './punct';
import { findRules } from './reglas';
import { spanishVariants } from './variants';
import { isVoseo, voseoFix } from './voseo';

export const MAX_CHECK_LEN = 50_000;
export { MAX_SUGGESTIONS };

export type SpellEngine = {
  check(text: string, userWords?: Iterable<string>, learned?: Learned): Range[];
  suggest(word: string, userWords?: Iterable<string>, learned?: Learned): string[];
  // El modelo de contexto llega después: hasta entonces solo hay errores comunes.
  setModel(model: Bigram): void;
  // El modelo de posición del ¿ y ¡ también llega después: hasta entonces van al inicio.
  setOpeners(model: Openers): void;
  // Y el de comas: hasta que llega no se marca ninguna (silencio, no adivinar).
  setComas(model: Comas): void;
};

export type Request =
  | { type: 'check'; text: string; userWords?: string[]; learned?: Learned; lang?: Lang }
  | { type: 'suggest'; word: string; userWords?: string[]; learned?: Learned; lang?: Lang };

export type Response =
  | { ok: true; type: 'check'; ranges: Range[] }
  | { ok: true; type: 'suggest'; suggestions: string[] }
  | { ok: false; error: string };

// En palabras cortas solo cuenta la forma (tilde o mayúscula); en las largas, 1 o 2 ediciones.
function closeLimit(len: number): number {
  if (len <= 0) return -1;
  if (len <= 2) return 0;
  if (len <= 5) return 1;
  return 2;
}

// Damerau-Levenshtein en 3 filas (memoria O(m)), con corte si la fila ya supera el umbral.
function damerau(a: string, b: string, limit: number): number {
  const n = a.length;
  const m = b.length;
  if (Math.abs(n - m) > limit) return limit + 1;
  let prev2 = Array.from({ length: m + 1 }, () => 0);
  let prev = Array.from({ length: m + 1 }, () => 0);
  let curr = Array.from({ length: m + 1 }, () => 0);
  for (let j = 0; j <= m; j++) prev[j] = j;
  for (let i = 1; i <= n; i++) {
    curr[0] = i;
    let rowMin = curr[0];
    for (let j = 1; j <= m; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let dist = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        dist = Math.min(dist, prev2[j - 2] + 1);
      }
      curr[j] = dist;
      if (dist < rowMin) rowMin = dist;
    }
    if (rowMin > limit) return limit + 1;
    const tmp = prev2;
    prev2 = prev;
    prev = curr;
    curr = tmp;
  }
  return prev[m];
}

function nearUserWords(word: string, userWords: Iterable<string>): string[] {
  const folded = fold(word);
  const limit = closeLimit(folded.length);
  if (limit < 0 || folded.length > MAX_WORD) return [];
  const seen = new Set<string>();
  const hits: { word: string; dist: number }[] = [];
  for (const cand of expandWords(userWords)) {
    const key = fold(cand);
    if (seen.has(key) || key.length > MAX_WORD) continue;
    if (Math.abs(key.length - folded.length) > limit) continue;
    const dist = damerau(folded, key, limit);
    if (dist > limit) continue;
    seen.add(key);
    hits.push({ word: cand, dist });
  }
  hits.sort((a, b) => a.dist - b.dist);
  return hits.map((h) => h.word);
}

export function createEngine(aff: string, dic: string): SpellEngine {
  const spell = nspell(aff, dic);
  const known = (w: string) => spell.correct(w);
  const dict = { correct: (w: string) => known(w) || isVoseo(w, known) };
  let model: Bigram | null = null;
  let openers: Openers | undefined;
  let comas: Comas | undefined;
  return {
    check(text, userWords = [], learned = emptyLearned()) {
      if (text.length > MAX_CHECK_LEN) return [];
      const spell = findErrors(text, dict, expandWords(userWords));
      const context = findContext(text, { model, known: dict.correct, learned });
      const at = new Map(context.map((c) => [c.start, c]));
      // Si la palabra ya es error común, lo aprendido solo adelanta su sugerencia.
      const merged = spell.map((r) => {
        const c = at.get(r.start);
        at.delete(r.start);
        return c ? { ...r, suggestions: c.suggestions } : r;
      });
      // Las reglas explican mejor el problema: si pisan otro hallazgo, quedan ellas.
      // Salvo la mayúscula: si la palabra además está mal escrita, primero va la ortografía.
      const rules = findRules(text).filter((g) => g.rule !== 'MAYUSCULA_INICIO' || !spell.some((r) => r.start < g.end && r.end > g.start));
      const free = (r: Range) => !rules.some((g) => r.start < g.end && r.end > g.start);
      const rest = [...merged, ...at.values(), ...findOpeners(text, openers), ...findComas(text, comas)].filter(free);
      return [...rest, ...rules].sort((a, b) => a.start - b.start);
    },
    setModel(m) {
      model = m;
    },
    setOpeners(m) {
      openers = m;
    },
    setComas(m) {
      comas = m;
    },
    suggest(word, userWords = [], learned = emptyLearned()) {
      // Variantes y nspell también explotan con una palabra enorme; el tope vale para todo el pedido.
      if (fold(word).length > MAX_WORD) return [];
      const fix = voseoFix(word.toLowerCase(), known);
      const all = [
        ...typoChoices(learned, word),
        ...nearUserWords(word, userWords),
        ...(fix ? [fix] : []),
        ...rioplatense(spanishVariants(word, dict.correct), spell.suggest(word), model),
      ];
      return [...new Set(all)].slice(0, MAX_SUGGESTIONS);
    },
  };
}

// Las sugerencias del diccionario se quedan con las palabras que de verdad se usan en el Río de la Plata
// (las que aparecen en el corpus del modelo de contexto, sin rarezas) y se ordenan por frecuencia: «ahi» → «ahí», no «phi».
// Primero las variantes de tilde; si ninguna aparece en el corpus, se deja la lista como venía.
export function rioplatense(variants: string[], suggested: string[], model: Bigram | null): string[] {
  if (!model) return [...variants, ...suggested];
  const freq = (w: string) => wordCount(model, w.toLowerCase());
  // Fuera también las rarezas: cien veces menos usadas que la mejor opción («phi» al lado de «ahí»).
  const top = Math.max(0, ...[...variants, ...suggested].map(freq));
  const common = (w: string) => freq(w) > 0 && freq(w) * 100 >= top;
  const used = (list: string[]) => list.filter(common).sort((a, b) => freq(b) - freq(a));
  const v = used(variants);
  const s = used(suggested);
  return v.length || s.length ? [...v, ...s] : [...variants, ...suggested];
}

export function handleRequest(engine: SpellEngine, req: Request): Response {
  if (req.type === 'check') {
    return { ok: true, type: 'check', ranges: engine.check(req.text, req.userWords, req.learned) };
  }
  if (req.type === 'suggest') {
    return { ok: true, type: 'suggest', suggestions: engine.suggest(req.word, req.userWords, req.learned) };
  }
  return { ok: false, error: 'unknown' };
}
