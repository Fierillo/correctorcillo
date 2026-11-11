// Lógica de la página de opciones, sin DOM: listar, borrar, exportar e importar.
import { acceptPair, emptyLearned, learnFix, type Learned } from './learned';
import { VALID } from './userDict';

export const WORDS_KEY = 'userWords';
export const LEARNED_KEY = 'learned';
export const FORMAT_VERSION = 1;
const START = '<s>';

export type Prefs = { userWords: string[]; learned: Learned };

const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const byEs = (a: string, b: string) => a.localeCompare(b, 'es', { sensitivity: 'base' });

export function listWords(words: readonly string[], filter: string): string[] {
  const f = fold(filter.trim());
  return words.filter((w) => fold(w).includes(f)).sort(byEs);
}

export const removeWord = (words: readonly string[], word: string) => words.filter((w) => w !== word);

export const describePair = (key: string) => key.replace(/^<s> /, 'inicio de oración ');
export const describeFix = (key: string, choice: string) => `${describePair(key)} → ${choice}`;

export function removeFix(l: Learned, key: string): Learned {
  const { [key]: _, ...fixes } = l.fixes;
  return { fixes, accepted: l.accepted };
}

export const removeAccepted = (l: Learned, key: string): Learned => ({ fixes: l.fixes, accepted: l.accepted.filter((k) => k !== key) });

export const exportData = (userWords: readonly string[], learned: Learned) => ({
  version: FORMAT_VERSION,
  userWords: [...userWords].sort(byEs),
  learned,
});

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const isPair = (k: unknown): k is string => {
  if (typeof k !== 'string') return false;
  const [prev, word, extra] = k.split(' ');
  return extra === undefined && (prev === START || VALID.test(prev ?? '')) && VALID.test(word ?? '');
};

// Valida un archivo importado; cualquier cosa fuera de forma se rechaza con un mensaje legible.
export function parseImport(raw: unknown): Prefs {
  if (!isObject(raw) || (!('userWords' in raw) && !('learned' in raw))) {
    throw new Error('El archivo no es una exportación de Correctorcillo.');
  }
  const userWords = raw.userWords ?? [];
  if (!Array.isArray(userWords)) throw new Error('El archivo tiene «userWords», pero no es una lista de palabras.');
  const bad = userWords.find((w) => typeof w !== 'string' || !VALID.test(w));
  if (bad !== undefined) throw new Error(`Palabra no válida en el archivo: ${JSON.stringify(bad)}`);

  const l = raw.learned ?? emptyLearned();
  if (!isObject(l) || !isObject(l.fixes ?? {}) || !Array.isArray(l.accepted ?? [])) {
    throw new Error('El archivo tiene «learned», pero no con la forma esperada.');
  }
  const fixes = (l.fixes ?? {}) as Record<string, unknown>;
  for (const [k, c] of Object.entries(fixes)) {
    if (!isPair(k)) throw new Error(`Par no válido en el archivo: ${JSON.stringify(k)}`);
    if (typeof c !== 'string' || !VALID.test(c)) throw new Error(`Corrección no válida para «${k}»: ${JSON.stringify(c)}`);
  }
  const accepted = (l.accepted ?? []) as unknown[];
  const badPair = accepted.find((k) => !isPair(k));
  if (badPair !== undefined) throw new Error(`Par no válido en el archivo: ${JSON.stringify(badPair)}`);
  return { userWords: userWords as string[], learned: { fixes: fixes as Record<string, string>, accepted: accepted as string[] } };
}

// Combina: lo de ahora se queda; lo importado se suma y, si choca, gana.
export function mergeImport(cur: Prefs, inc: Prefs): Prefs {
  let learned = cur.learned;
  for (const [k, c] of Object.entries(inc.learned.fixes)) {
    const [prev, word] = k.split(' ');
    learned = learnFix(learned, prev, word, c);
  }
  for (const k of inc.learned.accepted) {
    const [prev, word] = k.split(' ');
    learned = acceptPair(learned, prev, word);
  }
  return { userWords: [...new Set([...cur.userWords, ...inc.userWords])], learned };
}
