// Motor para inglés (EE. UU.) y portugués (Brasil): Hunspell (el mismo de los navegadores) compilado a
// WebAssembly, que carga el diccionario grande de pt_BR en milisegundos. Sin modelos de contexto:
// ortografía, diccionario personal y reglas generales (espacios, puntuación, palabra repetida, mayúscula).
import type { Range } from './check';
import { findErrors } from './check';
import type { SpellEngine } from './engine';
import type { Lang } from './idioma';
import { expandWords, fold } from './inflect';
import { MAX_SUGGESTIONS, MAX_WORD, typoChoices, emptyLearned } from './learned';
import { findRules } from './reglas';

export type Speller = { spell(word: string): boolean; suggest(word: string): string[] };

// Apóstrofo tipográfico (don’t) igual que el recto (don't), que es como viene en el diccionario.
const straight = (w: string) => w.replace(/’/g, "'");

export function createForeignEngine(speller: Speller, lang: Exclude<Lang, 'es'>): SpellEngine {
  const dict = { correct: (w: string) => speller.spell(straight(w)) };
  return {
    check(text, userWords = []) {
      if (text.length > 50_000) return [];
      const spell = findErrors(text, dict, expandWords(userWords), { apostrophe: true });
      const rules = findRules(text, lang);
      const free = (r: Range) => !rules.some((g) => r.start < g.end && r.end > g.start);
      return [...spell.filter(free), ...rules].sort((a, b) => a.start - b.start);
    },
    suggest(word, userWords = [], learned = emptyLearned()) {
      if (fold(word).length > MAX_WORD) return [];
      const mine = [...expandWords(userWords)].filter((w) => fold(w) === fold(word));
      // Sin separar palabras ni guiones raros («co lour»): solo palabras enteras.
      // Con mayúscula inicial Hunspell sugiere rarezas: se pide en minúscula y el reemplazo respeta la mayúscula.
      const lower = word.charAt(0) === word.charAt(0).toUpperCase() && word.slice(1) === word.slice(1).toLowerCase() ? word.toLowerCase() : word;
      const own = speller.suggest(straight(lower)).filter((s) => !/[\s-]/.test(s) || /[\s-]/.test(word));
      return [...new Set([...typoChoices(learned, word), ...mine, ...own])].slice(0, Math.min(5, MAX_SUGGESTIONS));
    },
    setModel() {},
    setOpeners() {},
    setComas() {},
  };
}
