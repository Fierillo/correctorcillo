// Entrenamiento offline del modelo de comas (src/comas.ts). Funciones puras; el CLI está en comas-cli.ts.
import { comaGaps, comaKeys, combine } from '../src/comas';

export type Counts = Map<string, [number, number]>;

// Por cada hueco candidato de cada oración, suma un hueco visto en todas sus claves y una coma si la tenía.
// keep elige qué claves contar: el CLI reparte el conteo en tandas para que entre en memoria.
export function countComas(lines: Iterable<string>, counts: Counts = new Map(), keep: (key: string) => boolean = () => true): Counts {
  for (const line of lines) {
    for (const g of comaGaps(line)) {
      for (const k of comaKeys(g.l2, g.l1, g.r1, g.r2)) {
        if (!keep(k)) continue;
        const c = counts.get(k);
        if (c) {
          c[1]++;
          if (g.comma) c[0]++;
        } else counts.set(k, [g.comma ? 1 : 0, 1]);
      }
    }
  }
  return counts;
}

// Poda por información (al estilo Stolcke): un contexto se guarda si se vio al menos minTot veces y
// su estimación se aparta de lo que diría su nivel más general (huecos × KL ≥ theta). Lo que no se
// aparta no cambia nada en runtime: sin la clave, el modelo usa ese mismo valor general.
// El valor general se aproxima con los conteos sin podar; donde el runtime usaría una palabra que la
// clave no fija (L2 en el nivel 6, R2 en el 7), se usa el nivel de una sola palabra.
export function pruneComas(counts: Counts, { minTot, theta, mu }: { minTot: number; theta: number; mu: number }): Counts {
  const d = (key: string, prior: number) => {
    const c = counts.get(key);
    return c ? (c[0] + mu * prior) / (c[1] + mu) : prior;
  };
  const p0 = d('0', 0.5);
  const pL = (l1: string) => d(`1 ${l1}`, p0);
  const pR = (r1: string) => d(`2 ${r1}`, p0);
  const general = (key: string): number => {
    const [level, a, b, c] = key.split(' ');
    switch (level) {
      case '3': return pL(b);
      case '4': return pR(a);
      case '5': return combine(pL(a), pR(b), p0);
      case '6': return d(`5 ${a} ${b}`, combine(pL(a), d(`4 ${b} ${c}`, pR(b)), p0));
      case '7': return d(`5 ${b} ${c}`, combine(d(`3 ${a} ${b}`, pL(b)), pR(c), p0));
      default: return p0;
    }
  };
  const kept: Counts = new Map();
  for (const [k, c] of counts) {
    if (k === '0') kept.set(k, c);
    else if (c[1] >= minTot) {
      const prior = general(k);
      if (c[1] * kl(d(k, prior), prior) >= theta) kept.set(k, c);
    }
  }
  return kept;
}

function kl(p: number, q: number): number {
  const e = 1e-12;
  const cl = (x: number) => Math.min(1 - e, Math.max(e, x));
  p = cl(p);
  q = cl(q);
  return p * Math.log(p / q) + (1 - p) * Math.log((1 - p) / (1 - q));
}

// Texto que lee parseComas: primero la configuración elegida en el held-out, después los conteos ordenados.
export function modelText(conf: { mu: number; tau: number; low: number }, counts: Counts): string {
  const lines = [`mu\t${conf.mu}`, `tau\t${conf.tau}`, `low\t${conf.low}`];
  for (const [k, [pos, tot]] of [...counts].sort(([a], [b]) => (a < b ? -1 : 1))) lines.push(`${k}\t${pos}\t${tot}`);
  return lines.join('\n') + '\n';
}
