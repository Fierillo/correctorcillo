// Entrenamiento offline del modelo de posición del ¿ y ¡ (src/openers.ts).
import { gapKeys } from '../src/openers';
import { gapsOf, mask, OPENER, sentences } from '../src/punct';

// Funciones puras sobre oraciones del corpus (una por línea); el CLI está en aperturas-cli.ts.

// Punkt simplificado, sobre un corpus ya separado en oraciones (una por línea). Una abreviatura:
// - aparece seguido con punto a mitad de línea (min veces): ahí el punto no cortó, y
// - casi siempre lleva punto (ratio), contando el de fin de línea: el segmentador del corpus
//   a veces cortó mal justo ahí («Lo atendió el Dr.» | «Paz.»).
export function learnAbbr(lines: Iterable<string>, { min = 50, ratio = 0.5 } = {}): Set<string> {
  const seen = new Map<string, number>();
  const mid = new Map<string, number>();
  const dotted = new Map<string, number>();
  const bump = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) ?? 0) + 1);
  for (const line of lines) {
    for (const w of line.matchAll(/\p{L}+/gu)) bump(seen, w[0].toLowerCase());
    for (const w of line.matchAll(/(?<!\p{L})(\p{L}+)\.(?!\p{L})(\s+\S)?/gu)) {
      bump(dotted, w[1].toLowerCase());
      if (w[2]) bump(mid, w[1].toLowerCase());
    }
  }
  const out = new Set<string>();
  for (const [w, n] of mid) if (n >= min && dotted.get(w)! / seen.get(w)! >= ratio) out.add(w);
  return out;
}

export type Counts = Map<string, [number, number]>;

// Por cada pregunta o exclamación bien escrita (un solo signo de apertura, en un hueco candidato,
// con más de un hueco: si hay uno solo no hay nada que decidir y solo inflaría el inicio),
// suma un hueco visto en cada candidato y una apertura en el que la tenía. Lo demás se ignora.
export function countGaps(lines: Iterable<string>, isAbbr: (w: string) => boolean, counts: Counts = new Map()): Counts {
  for (const line of lines) {
    for (const { body, run } of sentences(mask(line), isAbbr)) {
      for (const mark of new Set(run)) {
        const o = OPENER[mark];
        if (!o) continue;
        const at = body.indexOf(o);
        if (at < 0 || body.indexOf(o, at + 1) >= 0) continue;
        const gaps = gapsOf(body.slice(0, at) + body.slice(at + 1), 0);
        if (gaps.length < 2 || !gaps.some((g) => g.at === at)) continue;
        for (const g of gaps) {
          for (const k of gapKeys(o, g.l2, g.l1, g.r1, g.r2)) {
            const c = counts.get(k) ?? [0, 0];
            if (g.at === at) c[0]++;
            c[1]++;
            counts.set(k, c);
          }
        }
      }
    }
  }
  return counts;
}

// Texto que lee parseOpeners. Los contextos con menos de minTot huecos se descartan
// (salvo los generales: o y o|L1), para que el modelo quede chico.
export function modelText(abbr: Iterable<string>, counts: Counts, minTot: number): string {
  const lines = [...abbr].sort().map((w) => `abbr\t${w}`);
  for (const [k, [pos, tot]] of [...counts].sort(([a], [b]) => (a < b ? -1 : 1))) {
    if (tot >= minTot || k.split('|').length <= 2) lines.push(`${k}\t${pos}\t${tot}`);
  }
  return lines.join('\n') + '\n';
}
