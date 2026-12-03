// Lógica de la página de opciones, sin DOM: listar, borrar, exportar e importar.
import {
  acceptPair, addBigrams, addTypos, bigramsError, emptyLearned, isMap, isPairKey, learnFix, parseLearned, SENTENCE_START, typosError, type Learned,
} from './learned';
import { fold } from './inflect';
import { VALID } from './userDict';

export const WORDS_KEY = 'userWords';
export const LEARNED_KEY = 'learned';
// Reglas de gramática apagadas y casos ignorados («REGLA|texto»).
export const RULES_OFF_KEY = 'reglasApagadas';
export const IGNORED_KEY = 'reglasIgnoradas';
export const LANG_KEY = 'idioma';
export const FORMAT_VERSION = 2;
const VERSIONS = new Set([undefined, 1, 2]);

export type Prefs = { userWords: string[]; learned: Learned };

export const cleanWords = (raw: unknown) => (Array.isArray(raw) ? raw.filter((w): w is string => typeof w === 'string') : []);

const byEs = (a: string, b: string) => a.localeCompare(b, 'es', { sensitivity: 'base' });

export function listWords(words: readonly string[], filter: string): string[] {
  const f = fold(filter.trim());
  return words.filter((w) => fold(w).includes(f)).sort(byEs);
}

export const removeWord = (words: readonly string[], word: string) => words.filter((w) => w !== word);

export const describePair = (key: string) => (key.startsWith(`${SENTENCE_START} `) ? `inicio de oración ${key.slice(SENTENCE_START.length + 1)}` : key);
export const describeFix = (key: string, choice: string) => `${describePair(key)} → ${choice}`;

export function removeFix(l: Learned, key: string): Learned {
  const { [key]: _, ...fixes } = l.fixes;
  return { ...l, fixes };
}

export const removeAccepted = (l: Learned, key: string): Learned => ({ ...l, accepted: l.accepted.filter((k) => k !== key) });

export const exportData = (userWords: readonly string[], learned: Learned) => ({
  version: FORMAT_VERSION,
  userWords: [...userWords].sort(byEs),
  learned,
});

// Valida un archivo importado; cualquier cosa fuera de forma se rechaza con un mensaje legible.
export function parseImport(raw: unknown): Prefs {
  if (!isMap(raw) || (!('userWords' in raw) && !('learned' in raw))) {
    throw new Error('El archivo no es una exportación de Correctorcillo.');
  }
  if (!VERSIONS.has(raw.version as number | undefined)) throw new Error(`Versión de archivo no soportada: ${JSON.stringify(raw.version)}`);
  const userWords = raw.userWords ?? [];
  if (!Array.isArray(userWords)) throw new Error('El archivo tiene «userWords», pero no es una lista de palabras.');
  const bad = userWords.find((w) => typeof w !== 'string' || !VALID.test(w));
  if (bad !== undefined) throw new Error(`Palabra no válida en el archivo: ${JSON.stringify(bad)}`);

  const l = raw.learned ?? emptyLearned();
  if (!isMap(l) || !isMap(l.fixes ?? {}) || !Array.isArray(l.accepted ?? [])) {
    throw new Error('El archivo tiene «learned», pero no con la forma esperada.');
  }
  const fixes = (l.fixes ?? {}) as Record<string, unknown>;
  for (const [k, c] of Object.entries(fixes)) {
    if (!isPairKey(k)) throw new Error(`Par no válido en el archivo: ${JSON.stringify(k)}`);
    if (typeof c !== 'string' || !VALID.test(c)) throw new Error(`Corrección no válida para «${k}»: ${JSON.stringify(c)}`);
  }
  const accepted = (l.accepted ?? []) as unknown[];
  const badPair = accepted.find((k) => !isPairKey(k));
  if (badPair !== undefined) throw new Error(`Par no válido en el archivo: ${JSON.stringify(badPair)}`);

  const problem = typosError(l.typos ?? {}) ?? bigramsError(l.bigrams ?? {});
  if (problem) throw new Error(problem);

  return { userWords: userWords as string[], learned: parseLearned({ ...l, fixes, accepted }) };
}

// Combina: lo de ahora se queda; lo importado se suma y, si choca, gana.
export function mergeImport(cur: Prefs, inc: Prefs): Prefs {
  let learned = parseLearned(cur.learned);
  for (const [k, c] of Object.entries(inc.learned.fixes)) {
    const [prev, word] = k.split(' ');
    learned = learnFix(learned, prev, word, c);
  }
  for (const k of inc.learned.accepted) {
    const [prev, word] = k.split(' ');
    learned = acceptPair(learned, prev, word);
  }
  learned = addTypos(learned, inc.learned.typos ?? {});
  learned = addBigrams(learned, inc.learned.bigrams ?? {});
  return { userWords: [...new Set([...cur.userWords, ...inc.userWords])], learned };
}
