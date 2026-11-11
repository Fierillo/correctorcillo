// Errores típicos al escribir en español: tildes, s/c/z, b/v, y/ll, g/j, h, n/ñ.
// Devuelve candidatos a uno o dos cambios, los de un cambio primero.
const ACCENTS: Record<string, string> = { a: 'á', e: 'é', i: 'í', o: 'ó', u: 'ú', á: 'a', é: 'e', í: 'i', ó: 'o', ú: 'u' };

function edits(w: string): string[] {
  const out: string[] = [];
  const at = (i: number, len: number, rep: string) => out.push(w.slice(0, i) + rep + w.slice(i + len));
  for (let i = 0; i < w.length; i++) {
    const c = w[i];
    const next = w[i + 1] ?? '';
    const soft = next === 'e' || next === 'i';
    if (ACCENTS[c]) at(i, 1, ACCENTS[c]);
    if (c === 'u') at(i, 1, 'ü');
    if (c === 's') { at(i, 1, 'z'); at(i, 1, 'c'); }
    if (c === 'z') { at(i, 1, 's'); if (soft) at(i, 1, 'c'); }
    if (c === 'c' && soft) { at(i, 1, 's'); at(i, 1, 'z'); }
    if (c === 'c' && !soft) at(i, 1, 's');
    if (c === 'b') at(i, 1, 'v');
    if (c === 'v') at(i, 1, 'b');
    if (c === 'g' && soft) at(i, 1, 'j');
    if (c === 'j' && soft) at(i, 1, 'g');
    if (c === 'y') at(i, 1, 'll');
    if (c === 'l' && next === 'l') at(i, 2, 'y');
    if (c === 'n') { at(i, 1, 'ñ'); if (next === 'b' || next === 'p') at(i, 1, 'm'); }
    if (c === 'ñ') at(i, 1, 'n');
    if (c === 'h') at(i, 1, '');
  }
  for (let i = 0; i <= w.length; i++) if (i === 0 || /[aeiouáéíóú]/.test(w[i] ?? '')) at(i, 0, 'h');
  return out;
}

export function spanishVariants(word: string, known: (w: string) => boolean): string[] {
  const w = word.toLowerCase();
  const one = edits(w);
  const two = one.flatMap(edits);
  const seen = new Set<string>([w]);
  const found: string[] = [];
  for (const cand of [...one, ...two]) {
    if (seen.has(cand)) continue;
    seen.add(cand);
    if (known(cand)) found.push(cand);
  }
  return found;
}
