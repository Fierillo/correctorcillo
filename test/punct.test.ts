import { describe, expect, it } from 'vitest';
import { parseOpeners, type Openers } from '../src/openers';
import { findOpeners, gapsOf, sentences } from '../src/punct';

// Preferencias chicas y deterministas que imitan al corpus: [aperturas, huecos] por contexto.
const MODEL = parseOpeners(
  [
    'abbr\tsr',
    '¿\t100\t200', '¿|<s>\t90\t100', '¿|,\t10\t100',
    '¿|<s>|qué\t99\t100', '¿|<s>|ayer\t1\t20', '¿|<s>|hola\t1\t20', '¿|<s>|juan\t1\t20', '¿|<s>|sr\t0\t20',
    '¿|,|viste\t9\t10', '¿|,|cómo\t50\t55', '¿|,|vienes\t8\t10', '¿|,|venís\t8\t10', '¿|,|papas\t0\t10',
    '¡\t100\t200', '¡|<s>\t80\t100', '¡|,\t5\t100', '¡|<s>|sr\t0\t20', '¡|,|qué\t20\t22',
  ].join('\n'),
);
// Inserta el signo elegido y devuelve el texto, para leer los casos de un vistazo.
const fixedWith = (m?: Openers) => (t: string) =>
  findOpeners(t, m).reduceRight((acc, r) => acc.slice(0, r.at) + r.suggestions[0] + acc.slice(r.at), t);

describe('findOpeners con el modelo de posición', () => {
  const fixed = fixedWith(MODEL);

  it('elige el hueco que el modelo prefiere, aunque no sea el inicio', () => {
    expect(fixed('Ayer fui, viste?')).toBe('Ayer fui, ¿viste?');
  });

  it('casos acordados: vocativo, saludo, lista, exclamación y comillas', () => {
    expect(fixed('Sr. García, vienes?')).toBe('Sr. García, ¿vienes?');
    expect(fixed('Hola, cómo estás?')).toBe('Hola, ¿cómo estás?');
    expect(fixed('Juan, venís?')).toBe('Juan, ¿venís?');
    expect(fixed('Juan, Pedro, venís?')).toBe('Juan, Pedro, ¿venís?');
    expect(fixed('Sr. García, qué lindo!')).toBe('Sr. García, ¡qué lindo!');
    expect(fixed('«Juan, venís?»')).toBe('«Juan, ¿venís?»');
  });

  it('cuando lo de antes de la coma es la pregunta, el signo va al inicio', () => {
    expect(fixed('Qué querés, papas?')).toBe('¿Qué querés, papas?');
    expect(fixed('Cómo estás?')).toBe('¿Cómo estás?');
  });

  it('si ya tiene su signo, en cualquiera de las posiciones válidas, no se marca', () => {
    for (const t of ['¿Cómo estás?', 'Sr. García, ¿vienes?', '¿Sr. García, vienes?', 'Mañana, ¿venís?', '¿Mañana, venís?']) {
      expect(findOpeners(t, MODEL), t).toEqual([]);
    }
  });
});


describe('findOpeners: ¿ e ¡ de apertura faltantes', () => {
  it('marca el ? de una pregunta sin ¿ y ofrece insertarlo al inicio', () => {
    expect(findOpeners('Cómo estás?')).toEqual([
      { word: '?', start: 10, end: 11, kind: 'punct', suggestions: ['¿'], at: 0 },
    ]);
  });

  it('marca el ! de una exclamación sin ¡', () => {
    expect(findOpeners('Qué lindo!')).toEqual([
      { word: '!', start: 9, end: 10, kind: 'punct', suggestions: ['¡'], at: 0 },
    ]);
  });

  it('ya correctas no se marcan', () => {
    expect(findOpeners('¿Cómo estás?')).toEqual([]);
    expect(findOpeners('¡Hola!')).toEqual([]);
    expect(findOpeners('Hola.')).toEqual([]);
  });

  it('cada oración se evalúa sola: el ¿ va al inicio de la que lo necesita', () => {
    expect(findOpeners('Hola. Cómo estás?')).toEqual([
      { word: '?', start: 16, end: 17, kind: 'punct', suggestions: ['¿'], at: 6 },
    ]);
    expect(findOpeners('¿Vino? Qué raro!').map((r) => [r.start, r.at, r.suggestions[0]])).toEqual([[15, 7, '¡']]);
    expect(findOpeners('Vino?\nNo sé.').map((r) => [r.start, r.at])).toEqual([[4, 0]]);
  });

  it('no marca signos sueltos sin letras', () => {
    expect(findOpeners('???')).toEqual([]);
    expect(findOpeners('Listo. !!! 123?')).toEqual([]);
  });

  it('el signo va después de espacios, comillas y rayas de apertura', () => {
    const at = (t: string) => findOpeners(t).map((r) => r.at);
    expect(at('«Vienes?»')).toEqual([1]);
    expect(at('—Vienes?')).toEqual([1]);
    expect(at('– Vienes?')).toEqual([2]);
    expect(at('  "Vienes?"')).toEqual([3]);
    expect(at('“Vienes?”')).toEqual([1]);
    expect(at("'Vienes?'")).toEqual([1]);
    expect(at('- Vienes?')).toEqual([2]);
    expect(at('(Vienes?)')).toEqual([1]);
    // Lo que cierra la oración anterior (», ”) no es parte de la siguiente.
    expect(at('«Hola.» Vienes?')).toEqual([8]);
  });

  it('ignora links, mails, menciones, hashtags y código en línea, como tokenize', () => {
    expect(findOpeners('Mirá https://x.com/a?b=1 ya.')).toEqual([]);
    expect(findOpeners('Escribí a yo@x.com!')).toEqual([]);
    expect(findOpeners('@juan?')).toEqual([]);
    expect(findOpeners('#viernes!')).toEqual([]);
    expect(findOpeners('`a?b`')).toEqual([]);
    expect(findOpeners('Viste a @juan?').map((r) => [r.start, r.at])).toEqual([[13, 0]]);
  });

  it('un ¿ o ¡ a mitad de oración cuenta como apertura', () => {
    expect(findOpeners('Hola, ¿cómo estás?')).toEqual([]);
    expect(findOpeners('Y vos, ¡qué suerte!')).toEqual([]);
  });

  it('abrir con el signo del otro no alcanza: se ofrece el que falta, adelante (¡¿…!)', () => {
    expect(findOpeners('¿Hola!')).toEqual([{ word: '!', start: 5, end: 6, kind: 'punct', suggestions: ['¡'], at: 0 }]);
    expect(findOpeners('¡Hola?')).toEqual([{ word: '?', start: 5, end: 6, kind: 'punct', suggestions: ['¿'], at: 0 }]);
  });

  it('un cierre ?! pide los dos signos, cada uno sobre su cierre', () => {
    expect(findOpeners('Qué?!').map((r) => [r.word, r.start, r.suggestions[0], r.at])).toEqual([
      ['?', 3, '¿', 0],
      ['!', 4, '¡', 0],
    ]);
    expect(findOpeners('¡¿Qué?!')).toEqual([]);
  });

  it('el punto de una abreviatura aprendida por el modelo no corta la oración', () => {
    const m = parseOpeners('abbr\tgral\nabbr\tsr');
    expect(findOpeners('Vino el Gral. Paz?', m).map((r) => [r.start, r.at])).toEqual([[17, 0]]);
    expect(findOpeners('Vino el sr. García?', m).map((r) => r.at)).toEqual([0]);
    expect(findOpeners('Vino el Dr. Paz?', m).map((r) => r.at)).toEqual([12]);
  });

  it('si después de la última coma no queda nada que preguntar, el signo va al inicio', () => {
    expect(fixedWith()('Juan, ?')).toBe('¿Juan, ?');
  });

  it('sin modelo (todavía no cargó) todos los huecos empatan y gana el inicio', () => {
    expect(fixedWith()('Ayer fui, viste?')).toBe('¿Ayer fui, viste?');
  });
});


describe('sentences y gapsOf: abreviaturas y comas en textos largos', () => {
  const isDr = (w: string) => w.toLowerCase() === 'dr';

  it('miles de Dr. seguidos no cortan la oración y las comas siguen abriendo huecos, en menos de 100 ms', () => {
    // 8.000 abreviaturas (~32k caracteres) más 2.000 comas: con el recorte cuadrático esto pasaba de 100 ms.
    const text = 'Dr. '.repeat(8000) + 'Ana, Pedro, Luis, Clara, '.repeat(500) + 'cómo estás?';
    const t0 = performance.now();
    const sents = sentences(text, isDr);
    const gaps = gapsOf(sents[0].body, sents[0].start);
    const ms = performance.now() - t0;
    expect(sents).toHaveLength(1);
    expect(sents[0].run).toBe('?');
    expect(sents[0].body.startsWith('Dr. Dr.')).toBe(true);
    const commas = gaps.filter((g) => g.l1 === ',');
    expect(commas.length).toBe(2000);
    expect(findOpeners(text, { isAbbr: isDr, score: () => 0 }).map((r) => [r.word, r.at])).toEqual([['?', 0]]);
    expect(sentences(text, () => false).length).toBeGreaterThan(1);
    expect(ms).toBeLessThan(100);
  });
});
