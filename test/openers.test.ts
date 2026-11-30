import { describe, expect, it } from 'vitest';
import { parseOpeners } from '../src/openers';

// Conteos chicos y a mano: [aperturas en ese hueco, huecos vistos] por contexto.
const FIXTURE = `abbr\tsr
¿\t100\t200
¿|<s>\t90\t100
¿|,\t10\t100
¿|,|viste\t9\t10
¿|<s>|ayer\t1\t20
`;

describe('parseOpeners: modelo de posición del ¿ y ¡', () => {
  it('un hueco con más aperturas vistas en su contexto puntúa más', () => {
    const m = parseOpeners(FIXTURE);
    const comma = m.score('¿', 'fui', ',', 'viste', '?');
    const start = m.score('¿', '<s>', '<s>', 'ayer', 'fui');
    expect(comma).toBeGreaterThan(start);
  });

  it('las abreviaturas aprendidas se consultan sin importar mayúsculas', () => {
    const m = parseOpeners(FIXTURE);
    expect(m.isAbbr('Sr')).toBe(true);
    expect(m.isAbbr('García')).toBe(false);
  });
});


describe('parseOpeners: descarta conteos inválidos', () => {
  const good = `abbr\tsr
¿\t100\t200
¿|<s>\t90\t100
`;

  it('líneas con números no finitos, negativos o incoherentes no cambian el puntaje', () => {
    const dirty = [
      good,
      '¿|,\tfoo\tbar',
      '¿|,\t-1\t10',
      '¿|,\t11\t10',
      '¿|,\t1\t0',
      '¿|,\t1\t-5',
      '¿|,\tInfinity\t10',
      '¿|,\t1\tNaN',
    ].join('\n');
    const clean = parseOpeners(good);
    const parsed = parseOpeners(dirty);
    expect(parsed.isAbbr('Sr')).toBe(true);
    expect(parsed.score('¿', '<s>', '<s>', 'ayer', 'fui')).toBe(clean.score('¿', '<s>', '<s>', 'ayer', 'fui'));
    expect(parsed.score('¿', 'fui', ',', 'viste', '?')).toBe(clean.score('¿', 'fui', ',', 'viste', '?'));
  });
});
