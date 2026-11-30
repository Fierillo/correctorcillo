// Lo que el corrector aprende de vos, por par (palabra anterior, palabra) en minúscula:
// fixes: «que pazo» → «pasó» (elegiste esa sugerencia); accepted: «el pazo» (No marcar acá).
export type Learned = { fixes: Record<string, string>; accepted: string[] };

export const emptyLearned = (): Learned => ({ fixes: {}, accepted: [] });
export const pairKey = (prev: string, word: string) => `${prev.toLowerCase()} ${word.toLowerCase()}`;

export const SENTENCE_START = '<s>';
export const SENTENCE_END = '</s>';

export function learnFix(l: Learned, prev: string, word: string, choice: string): Learned {
  if (word.toLowerCase() === choice.toLowerCase()) return l;
  const key = pairKey(prev, word);
  return { fixes: { ...l.fixes, [key]: choice.toLowerCase() }, accepted: l.accepted.filter((k) => k !== key) };
}

export function acceptPair(l: Learned, prev: string, word: string): Learned {
  const key = pairKey(prev, word);
  const { [key]: _, ...fixes } = l.fixes;
  return { fixes, accepted: l.accepted.includes(key) ? l.accepted : [...l.accepted, key] };
}

export function parseLearned(raw: unknown): Learned {
  const r = (raw ?? {}) as { fixes?: unknown; accepted?: unknown };
  const fixes = Object.fromEntries(
    Object.entries(r.fixes && typeof r.fixes === 'object' ? r.fixes : {}).filter(([, v]) => typeof v === 'string'),
  ) as Record<string, string>;
  const accepted = Array.isArray(r.accepted) ? r.accepted.filter((k): k is string => typeof k === 'string') : [];
  return { fixes, accepted };
}
