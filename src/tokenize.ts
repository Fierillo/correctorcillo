export type Token = { word: string; start: number; end: number };

// Tramos que no son prosa: links, mails, menciones, hashtags y código en línea.
export const SKIP = /https?:\/\/\S+|www\.\S+|[^\s@`]+@[^\s@`]+\.[^\s@`]+|[@#][\p{L}\p{N}_.]+|`[^`]*`/gu;
const CANDIDATE = /[\p{L}\p{M}\p{N}_]+/gu;
export const WORD = /^[\p{L}\p{M}]+$/u;
// Inglés y portugués: el apóstrofo interno es parte de la palabra (don't, d'água).
const CANDIDATE_APOS = /[\p{L}\p{M}\p{N}_]+(?:['’][\p{L}\p{M}]+)*/gu;
const WORD_APOS = /^[\p{L}\p{M}]+(?:['’][\p{L}\p{M}]+)*$/u;

export function tokenize(text: string, apostrophe = false): Token[] {
  const candidate = apostrophe ? CANDIDATE_APOS : CANDIDATE;
  const word = apostrophe ? WORD_APOS : WORD;
  const skipped: Array<[number, number]> = [];
  for (const m of text.matchAll(SKIP)) skipped.push([m.index, m.index + m[0].length]);

  const tokens: Token[] = [];
  for (const m of text.matchAll(candidate)) {
    const start = m.index;
    const end = start + m[0].length;
    if (!word.test(m[0])) continue;
    if (skipped.some(([s, e]) => start < e && end > s)) continue;
    tokens.push({ word: m[0], start, end });
  }
  return tokens;
}
