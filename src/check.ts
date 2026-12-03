import { tokenize } from './tokenize';

export type Dictionary = { correct(word: string): boolean };
// kind ausente = error ortográfico común ('spell'); 'context' = palabra válida fuera de contexto.
// 'punct' = falta el ¿ o ¡ de apertura: el tramo marcado es el signo de cierre y at es dónde va el de apertura.
// 'coma' = falta o sobra una coma: el tramo marcado es lo que hay entre las dos palabras y la sugerencia lo reemplaza.
// 'grammar' / 'style' = regla de gramática o estilo (ver reglas.ts), con rule y message.
// suggestions: opciones ya calculadas que van primero (las de contexto y las aprendidas).
export type Range = {
  word: string;
  start: number;
  end: number;
  kind?: 'spell' | 'context' | 'punct' | 'coma' | 'grammar' | 'style';
  suggestions?: string[];
  at?: number;
  // Reglas de gramática y estilo: qué regla lo marcó y por qué.
  rule?: string;
  message?: string;
};

export function findErrors(text: string, dict: Dictionary, userWords: ReadonlySet<string>, opts: { apostrophe?: boolean } = {}): Range[] {
  const known = (w: string) => userWords.has(w) || dict.correct(w);
  return tokenize(text, opts.apostrophe).filter((t) => !isAccepted(t.word, known));
}

function isAccepted(word: string, known: (w: string) => boolean): boolean {
  if (known(word)) return true;
  const lower = word.toLowerCase();
  const capitalized = lower.charAt(0).toUpperCase() + lower.slice(1);
  if (word === capitalized) return known(lower);
  if (word.length > 1 && word === word.toUpperCase()) return known(lower) || known(capitalized);
  return false;
}
