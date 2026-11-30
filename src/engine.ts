import nspell from 'nspell';
import type { Bigram } from './bigram';
import { findErrors, type Range } from './check';
import { findComas, type Comas } from './comas';
import { findContext } from './context';
import { expandWords } from './inflect';
import { emptyLearned, type Learned } from './learned';
import type { Openers } from './openers';
import { findOpeners } from './punct';
import { spanishVariants } from './variants';
import { isVoseo, voseoFix } from './voseo';

export const MAX_SUGGESTIONS = 8;
export const MAX_CHECK_LEN = 50_000;

export type SpellEngine = {
  check(text: string, userWords?: Iterable<string>, learned?: Learned): Range[];
  suggest(word: string): string[];
  // El modelo de contexto llega después: hasta entonces solo hay errores comunes.
  setModel(model: Bigram): void;
  // El modelo de posición del ¿ y ¡ también llega después: hasta entonces van al inicio.
  setOpeners(model: Openers): void;
  // Y el de comas: hasta que llega no se marca ninguna (silencio, no adivinar).
  setComas(model: Comas): void;
};

export type Request =
  | { type: 'check'; text: string; userWords?: string[]; learned?: Learned }
  | { type: 'suggest'; word: string };

export type Response =
  | { ok: true; type: 'check'; ranges: Range[] }
  | { ok: true; type: 'suggest'; suggestions: string[] }
  | { ok: false; error: string };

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
      return [...merged, ...at.values(), ...findOpeners(text, openers), ...findComas(text, comas)].sort((a, b) => a.start - b.start);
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
    suggest(word) {
      const fix = voseoFix(word.toLowerCase(), known);
      const all = [...(fix ? [fix] : []), ...spanishVariants(word, dict.correct), ...spell.suggest(word)];
      return [...new Set(all)].slice(0, MAX_SUGGESTIONS);
    },
  };
}

export function handleRequest(engine: SpellEngine, req: Request): Response {
  if (req.type === 'check') {
    return { ok: true, type: 'check', ranges: engine.check(req.text, req.userWords, req.learned) };
  }
  if (req.type === 'suggest') {
    return { ok: true, type: 'suggest', suggestions: engine.suggest(req.word) };
  }
  return { ok: false, error: 'unknown' };
}
