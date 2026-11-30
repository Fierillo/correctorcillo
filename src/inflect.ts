// Diccionario propio inteligente: de una palabra guardada se aceptan su plural y su género.
// Solo eso (nada de diminutivos ni derivados), para no aceptar cualquier cosa.
const ACUTE: Record<string, string> = { a: 'á', e: 'é', i: 'í', o: 'ó', u: 'ú' };
const PLAIN: Record<string, string> = { á: 'a', é: 'e', í: 'i', ó: 'o', ú: 'u', ü: 'u' };
const GROUPS = /[aeiouáéíóúü]+/gi;
const ACCENT = /[áéíóú]/;
// Plural en -es; como el diccionario propio suele tener préstamos (bitcoin, token),
// en -n/-l/-r/-d/-j también vale -s. Las demás consonantes (bit, club, chat) van con -s.
const ES_OR_S = /[lnrdj]$/;

const strip = (s: string) => s.replace(/[áéíóú]/g, (c) => PLAIN[c]);

// Minúsculas y tildes/diéresis unificadas (NFC); la ñ sigue distinta de la n.
export function fold(s: string): string {
  return s.normalize('NFC').toLowerCase().replace(/[áéíóúü]/g, (c) => PLAIN[c]!);
}
const groups = (w: string) => [...w.matchAll(GROUPS)];

// Tilde sobre el grupo vocálico n-ésimo desde el final (0 = último), en la vocal fuerte si la hay.
function accentGroup(w: string, fromEnd: number): string {
  const g = groups(w);
  const m = g[g.length - 1 - fromEnd];
  if (!m) return w;
  const strong = m[0].search(/[aeo]/);
  const i = m.index! + (strong >= 0 ? strong : m[0].length - 1);
  return w.slice(0, i) + (ACUTE[w[i]] ?? w[i]) + w.slice(i + 1);
}

function plurals(w: string): string[] {
  const last = w.slice(-1);
  const g = groups(w);
  const tonicLast = ACCENT.test(g[g.length - 1]?.[0] ?? '');
  if (/[aeiouáéíóú]$/.test(w)) return [w + 's'];
  if (last === 'z') return [w.slice(0, -1) + 'ces'];
  // camión → camiones, inglés → ingleses
  if (tonicLast && /[ns]$/.test(w)) return [strip(w) + 'es'];
  if (last === 's' || last === 'x') {
    // mes → meses, gas → gases; lunes, crisis y tórax no cambian
    return g.length === 1 && /[aeiou]s$/.test(w) ? [w + 'es'] : [];
  }
  // examen → exámenes, joven → jóvenes: la llana en -en pasa a esdrújula
  if (w.endsWith('en') && g.length >= 2 && !ACCENT.test(w)) return [accentGroup(w, 1) + 'es', w + 's'];
  if (ES_OR_S.test(w)) return [w + 'es', w + 's'];
  return [w + (last === 'y' ? 'es' : 's')];
}

function genders(w: string): string[] {
  if (w.length < 3) return [];
  if (/[dtsñ]ora$/.test(w)) return [w.slice(0, -1)]; // programadora, doctora, profesora, señora
  if (w.endsWith('or')) return [w + 'a'];
  if (w.endsWith('o')) return [w.slice(0, -1) + 'a'];
  if (w.endsWith('a')) return [w.slice(0, -1) + 'o'];
  return [];
}

// Si la palabra parece plural, sus singulares posibles.
function singulars(w: string): string[] {
  const out: string[] = [];
  if (/[aeoáéó]s$/.test(w) && !/[áéó]s$/.test(w)) out.push(w.slice(0, -1)); // pelotudos → pelotudo
  if (/[aeiouáéíóú]ces$/.test(w)) out.push(w.slice(0, -3) + 'z'); // lápices → lápiz
  const stem = w.slice(0, -2);
  // Un singular en consonante termina en vocal + una consonante (papel, camión, reloj).
  if (w.endsWith('es') && /[aeiouáéíóú][^aeiouáéíóúc]$/.test(stem)) {
    if (/[ns]$/.test(stem) && ACCENT.test(stem)) out.push(strip(stem)); // jóvenes → joven
    else if (/[ns]$/.test(stem) && groups(stem).length >= 2) out.push(accentGroup(stem, 0)); // camiones → camión
    else out.push(stem); // papeles → papel
  }
  return out;
}

export function inflections(word: string): string[] {
  if (word.length > 1 && word === word.toUpperCase()) return []; // siglas
  const bases = new Set([word, ...singulars(word)]);
  const out = new Set<string>();
  for (const b of bases) {
    out.add(b);
    for (const f of [b, ...genders(b)]) {
      out.add(f);
      for (const p of plurals(f)) out.add(p);
    }
  }
  out.delete(word);
  return [...out];
}

// Lo que el corrector acepta a partir de las palabras guardadas.
export function expandWords(words: Iterable<string>): Set<string> {
  const set = new Set<string>();
  for (const w of words) {
    set.add(w);
    for (const f of inflections(w)) set.add(f);
  }
  return set;
}
