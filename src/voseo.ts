// Voseo rioplatense: es_AR no trae estas formas, así que se deducen del infinitivo.
type Known = (word: string) => boolean;

const INF: Record<string, string> = { a: 'ar', e: 'er', i: 'ir', á: 'ar', é: 'er', í: 'ir' };
const ACCENT: Record<string, string> = { a: 'á', e: 'é', i: 'í' };
const CLITIC = /(?:me|te|se|nos|lo|la|le|los|las|les)$/;
const IRREGULAR = new Set(['sos']);

const isVerb = (stem: string, vowel: string, known: Known) => stem.length >= 1 && known(stem + INF[vowel]);

export function isVoseo(word: string, known: Known): boolean {
  if (IRREGULAR.has(word)) return true;
  // presente (tenés, jugás, vivís) e imperativo (mirá, hacé, vení)
  const m = /^(.+)([áéí])s?$/.exec(word);
  if (m && isVerb(m[1], m[2], known)) return true;
  // imperativo con pronombres: fijate, decime, dámelo, decímelo
  let rest = word;
  for (let i = 0; i < 2; i++) {
    const c = CLITIC.exec(rest);
    if (!c || c.index === 0) return false;
    rest = rest.slice(0, c.index);
    const v = /^(.+)([aeiáéí])$/.exec(rest);
    // un pronombre: sin tilde (fijate); dos: con tilde (dámelo)
    if (v && (i === 0) === 'aei'.includes(v[2]) && isVerb(v[1], v[2], known)) return true;
  }
  return false;
}

// «tenes» → «tenés», si esa forma con tilde es voseo válido.
export function voseoFix(word: string, known: Known): string | undefined {
  const m = /^(.+)([aei])(s?)$/.exec(word);
  if (!m) return undefined;
  const fixed = m[1] + ACCENT[m[2]] + m[3];
  return isVoseo(fixed, known) ? fixed : undefined;
}
