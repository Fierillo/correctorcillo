import { describe, expect, it } from 'vitest';
import { countGaps, learnAbbr, modelText } from '../scripts/aperturas';
import { parseOpeners } from '../src/openers';
import { findOpeners } from '../src/punct';

describe('learnAbbr: abreviaturas al estilo Punkt, desde oraciones ya separadas', () => {
  // En el corpus cada línea es una oración: un punto a mitad de línea no cortó.
  const lines = [
    ...Array(30).fill('Llegó el Sr. García a la casa.'),
    ...Array(30).fill('Terminó el año. Y siguió igual.'),
    ...Array(300).fill('Fue un buen año para todos.'),
  ];

  it('marca palabras que casi siempre llevan punto a mitad de oración', () => {
    const abbr = learnAbbr(lines, { min: 20, ratio: 0.5 });
    expect(abbr.has('sr')).toBe(true);
    expect(abbr.has('año')).toBe(false);
  });
});

describe('learnAbbr con cortes del segmentador del corpus', () => {
  it('cuenta también el punto a fin de línea: el corpus a veces cortó mal en «Dr.»', () => {
    const lines = [
      ...Array(40).fill('Lo atendió el Dr.'),
      ...Array(20).fill('El Dr. Paz vino.'),
      ...Array(30).fill('Fue un buen año.'),
      ...Array(300).fill('El año pasado fue bueno.'),
    ];
    const abbr = learnAbbr(lines, { min: 20, ratio: 0.5 });
    expect(abbr.has('dr')).toBe(true);
    expect(abbr.has('año')).toBe(false);
  });
});

describe('countGaps + modelText: del corpus al modelo que lee la extensión', () => {
  const train = (lines: string[], abbr = new Set<string>()) =>
    parseOpeners(modelText(abbr, countGaps(lines, (w) => abbr.has(w.toLowerCase())), 1));
  const fixed = (t: string, m = model) => findOpeners(t, m).reduceRight((a, r) => a.slice(0, r.at) + r.suggestions[0] + a.slice(r.at), t);
  const model = train([
    ...Array(20).fill('¿Qué querés, papas?'),
    ...Array(20).fill('Hola, ¿cómo estás?'),
    ...Array(20).fill('Juan, ¿venís?'),
    ...Array(20).fill('Vamos, ¡qué lindo!'),
  ]);

  it('aprende dónde abre la pregunta o exclamación según lo que la rodea', () => {
    expect(fixed('Qué querés, papas?')).toBe('¿Qué querés, papas?');
    expect(fixed('Hola, cómo estás?')).toBe('Hola, ¿cómo estás?');
    expect(fixed('Juan, venís?')).toBe('Juan, ¿venís?');
    expect(fixed('Vamos, qué lindo!')).toBe('Vamos, ¡qué lindo!');
  });
});

describe('countGaps: solo aprende de oraciones con algo que decidir', () => {
  it('una oración con un solo hueco posible no suma nada (no infla el inicio)', () => {
    expect(countGaps(['¿Vienes?', '¡Qué lindo!'], () => false).size).toBe(0);
  });
});

describe('modelText: poda', () => {
  it('descarta contextos específicos con pocos huecos pero conserva los generales', () => {
    const counts = new Map<string, [number, number]>([
      ['¿', [1, 1]],
      ['¿|,', [1, 1]],
      ['¿|,|raro', [1, 1]],
      ['¿|,|cómo', [5, 6]],
    ]);
    expect(modelText(['sr'], counts, 2).split('\n')).toEqual(['abbr\tsr', '¿\t1\t1', '¿|,\t1\t1', '¿|,|cómo\t5\t6', '']);
  });
});

