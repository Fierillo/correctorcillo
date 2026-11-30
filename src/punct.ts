// Capa de oración: una pregunta o exclamación que cierra con ? o ! sin su ¿ o ¡ de apertura.
// No reemplaza el chequeo por palabra: suma hallazgos aparte, sobre el signo de cierre.
import type { Range } from './check';
import { SENTENCE_END, SENTENCE_START } from './learned';
import { parseOpeners, type Openers } from './openers';
import { SKIP } from './tokenize';

export type PunctRange = Range & { kind: 'punct'; suggestions: [string]; at: number };

export const OPENER: Record<string, string> = { '?': '¿', '!': '¡' };
// Oración = lo que hay hasta una tanda de cierres. A diferencia del BREAK de contexto,
// ¿ y ¡ no cortan: pueden abrir a mitad de oración («Hola, ¿cómo estás?»).
const SENTENCE = /([^.?!…\n]*)([.?!…\n]+)/g;
// Lo que va antes del ¿ o ¡: espacios, comillas y rayas que abren, o lo que cerró la oración anterior.
const LEAD = /[\s«»"“”‘’'—–\-()[\]]*/uy;
export const HIDDEN = '\u0001';
const LETTER = /\p{L}/u;
const LETTER_G = /\p{L}/gu;
// Lo que cuenta para el contexto de un hueco: palabras, números, tramos tapados y la puntuación que abre huecos.
const TOKEN = new RegExp(`[\\p{L}\\p{M}]+|\\p{N}+|${HIDDEN}+|[,:—–¿¡]`, 'gu');
const AFTER = new Set([',', ':', '—', '–']);
const NO_MODEL = parseOpeners('');

export function findOpeners(text: string, model: Openers = NO_MODEL): PunctRange[] {
  const out: PunctRange[] = [];
  for (const { start: from, body, run } of sentences(mask(text), model.isAbbr)) {
    if (!LETTER.test(body)) continue;
    const gaps = gapsOf(body, from);
    const runStart = from + body.length;
    for (const mark of new Set(run)) {
      const opener = OPENER[mark];
      if (!opener || body.includes(opener)) continue;
      const start = runStart + run.indexOf(mark);
      out.push({ word: mark, start, end: start + 1, kind: 'punct', suggestions: [opener], at: best(gaps, opener, model) });
    }
  }
  return out;
}

// Los tramos que no son prosa se tapan sin cambiar el largo: ni cortan oraciones ni cuentan como letras.
export const mask = (text: string) => text.replace(SKIP, (s) => HIDDEN.repeat(s.length));

// La palabra de letras justo antes de `end`, sin copiar todo el prefijo de la oración.
function lastWord(prose: string, begin: number, end: number): string | undefined {
  let i = end;
  while (i > begin && LETTER.test(prose[i - 1]!)) i--;
  return i < end ? prose.slice(i, end) : undefined;
}

function leadLen(s: string, from: number): number {
  LEAD.lastIndex = from;
  return LEAD.exec(s)![0].length;
}

function hasLetterFrom(s: string, from: number): boolean {
  LETTER_G.lastIndex = from;
  return LETTER_G.exec(s) !== null;
}

// Oraciones del texto tapado. Un punto justo después de una abreviatura aprendida («Sr.») no corta.
export function sentences(prose: string, isAbbr: (w: string) => boolean): Array<{ start: number; body: string; run: string }> {
  const out: Array<{ start: number; body: string; run: string }> = [];
  let begin = 0;
  for (const m of prose.matchAll(SENTENCE)) {
    const end = m.index + m[1].length;
    const last = lastWord(prose, begin, end);
    if (m[2] === '.' && last && isAbbr(last)) continue;
    out.push({ start: begin, body: prose.slice(begin, end), run: m[2] });
    begin = m.index + m[0].length;
  }
  return out;
}

export type Gap = { at: number; l2: string; l1: string; r1: string; r2: string };

// Huecos donde puede abrir la pregunta: el inicio (tras comillas y rayas) y después de cada , : o raya,
// siempre que después quede algo con letras. offset lleva las posiciones al texto completo.
export function gapsOf(body: string, offset: number): Gap[] {
  const toks = [...body.matchAll(TOKEN)].map((t) => ({ end: t.index + t[0].length, w: norm(t[0]) }));
  const word = (k: number, edge: string) => (k >= 0 && k < toks.length ? toks[k].w : edge);
  const gaps: Gap[] = [];
  const add = (at: number, k: number, l2: string, l1: string) => {
    if (hasLetterFrom(body, at)) gaps.push({ at: offset + at, l2, l1, r1: word(k, SENTENCE_END), r2: word(k + 1, SENTENCE_END) });
  };
  add(leadLen(body, 0), 0, SENTENCE_START, SENTENCE_START);
  toks.forEach((t, k) => {
    if (AFTER.has(t.w)) add(t.end + leadLen(body, t.end), k + 1, word(k - 1, SENTENCE_START), t.w);
  });
  return gaps;
}

export function norm(tok: string): string {
  if (tok[0] === HIDDEN) return '<x>';
  if (/^\p{N}/u.test(tok)) return '<n>';
  if (/^["«»“”]$/u.test(tok)) return '"';
  if (tok === '–') return '—';
  return tok.toLowerCase();
}

// El hueco que el modelo prefiere; a igual puntaje gana el primero (el inicio).
function best(gaps: Gap[], opener: string, model: Openers): number {
  let top = gaps[0];
  let topScore = -Infinity;
  for (const g of gaps) {
    const s = model.score(opener, g.l2, g.l1, g.r1, g.r2);
    if (s > topScore) [top, topScore] = [g, s];
  }
  return top.at;
}
