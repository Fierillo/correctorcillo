// Sinónimos locales (tesauro OpenThesaurus de LibreOffice, sin red).
// Formato empaquetado (model/sinonimos.tsv.gz): una línea por entrada,
//   palabra \t sentido1 \t sentido2 ...   y cada sentido es  sinónimo|sinónimo|...
export type Thesaurus = Map<string, string[][]>;

// Del .dat de MyThes (ya en texto): «palabra|n» seguido de n líneas «(categoría)|sin|sin…».
export function parseMyThes(text: string): Thesaurus {
  const out: Thesaurus = new Map();
  const lines = text.split(/\r?\n/);
  let i = /^[A-Z0-9-]+$/i.test(lines[0] ?? '') ? 1 : 0;
  while (i < lines.length) {
    const head = /^(.+)\|(\d+)$/.exec(lines[i++] ?? '');
    if (!head) continue;
    const word = head[1]!.toLowerCase();
    const senses: string[][] = [];
    for (let k = 0; k < Number(head[2]) && i < lines.length; k++) {
      const syns = lines[i++]!.split('|').slice(1).map((s) => s.trim()).filter((s) => s && s.toLowerCase() !== word);
      if (syns.length) senses.push([...new Set(syns)]);
    }
    if (senses.length) out.set(word, [...(out.get(word) ?? []), ...senses]);
  }
  return out;
}

export const encodeThesaurus = (t: Thesaurus) => [...t].map(([w, senses]) => [w, ...senses.map((s) => s.join('|'))].join('\t')).join('\n');

export function parseThesaurus(text: string): Thesaurus {
  const out: Thesaurus = new Map();
  for (const line of text.split('\n')) {
    const [w, ...senses] = line.split('\t');
    if (w && senses.length) out.set(w, senses.map((s) => s.split('|')));
  }
  return out;
}

const VOWEL = /[aeiouáéíóú]$/i;
const plural = (w: string) => (/z$/i.test(w) ? `${w.slice(0, -1)}ces` : VOWEL.test(w) ? `${w}s` : `${w}es`);
const feminine = (w: string) => (/o$/i.test(w) ? `${w.slice(0, -1)}a` : w);

// La palabra tal cual o, si no está, su forma de diccionario (singular, masculino);
// los sinónimos de una sola palabra se llevan al mismo género y número.
export function synonyms(t: Thesaurus, word: string, max = 4): string[][] {
  const w = word.toLowerCase();
  const tries: Array<[string, (s: string) => string]> = [[w, (s) => s]];
  if (w.endsWith('as')) tries.push([`${w.slice(0, -2)}o`, (s) => plural(feminine(s))]);
  if (w.endsWith('a')) tries.push([`${w.slice(0, -1)}o`, feminine]);
  if (w.endsWith('ces')) tries.push([`${w.slice(0, -3)}z`, plural]);
  if (w.endsWith('es')) tries.push([w.slice(0, -2), plural]);
  if (w.endsWith('s')) tries.push([w.slice(0, -1), plural]);
  for (const [base, adapt] of tries) {
    const senses = t.get(base);
    if (!senses) continue;
    const seen = new Set<string>([w]);
    const out: string[][] = [];
    for (const sense of senses) {
      const list = sense.map((s) => (s.includes(' ') ? s : adapt(s))).filter((s) => !seen.has(s.toLowerCase()));
      list.forEach((s) => seen.add(s.toLowerCase()));
      if (list.length) out.push(list.slice(0, 8));
      if (out.length >= max) break;
    }
    return out;
  }
  return [];
}
