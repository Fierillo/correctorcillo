// Modelo de posición del ¿ y ¡: en qué hueco de la oración suele abrir la pregunta o exclamación.
// Se arma offline desde el corpus (scripts/aperturas.ts) y en runtime solo se consulta.
// Formato de texto, una entrada por línea:
//   abbr<TAB>palabra                      abreviatura aprendida: su punto no corta oración
//   clave<TAB>aperturas<TAB>huecos        conteos por contexto del hueco
// Claves, de general a específica: o | o|L1 | o|L1|R1 | o|L1|R1|R2 | o|L2|L1|R1
// (o = ¿ o ¡; L1 = <s>, «,», «:» o «—» antes del hueco; L2 la palabra antes; R1 y R2 las de después).
export type Openers = {
  isAbbr(word: string): boolean;
  score(opener: string, l2: string, l1: string, r1: string, r2: string): number;
};

const MU = 3;

export function parseOpeners(text: string): Openers {
  const abbr = new Set<string>();
  const counts = new Map<string, [number, number]>();
  for (const line of text.split('\n')) {
    const [key, a, b] = line.split('\t');
    if (key === 'abbr') abbr.add(a);
    else if (b !== undefined) {
      const pos = Number(a), tot = Number(b);
      if (!Number.isFinite(pos) || !Number.isFinite(tot) || tot <= 0 || pos < 0 || pos > tot) continue;
      counts.set(key, [pos, tot]);
    }
  }
  // P(abre | contexto), suavizada hacia el contexto más general (Dirichlet).
  const p = (key: string, prior: number) => {
    const [pos, tot] = counts.get(key) ?? [0, 0];
    return (pos + MU * prior) / (tot + MU);
  };
  return {
    isAbbr: (w) => abbr.has(w.toLowerCase()),
    score(o, l2, l1, r1, r2) {
      const [all, left, pair, right, wide] = gapKeys(o, l2, l1, r1, r2);
      const pc = p(pair, p(left, p(all, 0.5)));
      return Math.log(p(right, pc)) + Math.log(p(wide, pc));
    },
  };
}

// Las claves de un hueco, de general a específica; el entrenamiento cuenta con estas mismas.
export const gapKeys = (o: string, l2: string, l1: string, r1: string, r2: string) => [
  o,
  `${o}|${l1}`,
  `${o}|${l1}|${r1}`,
  `${o}|${l1}|${r1}|${r2}`,
  `${o}|${l2}|${l1}|${r1}`,
];
