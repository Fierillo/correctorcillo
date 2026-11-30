import { describe, expect, it } from 'vitest';
import { findComas, parseComas } from '../src/comas';

// Conteos chicos y a mano: clave<TAB>comas<TAB>huecos. Claves por nivel (ver src/comas.ts):
// 0 global | 1 L1 | 2 R1 | 3 L2 L1 | 4 R1 R2 | 5 L1 R1 | 6 L1 R1 R2 | 7 L2 L1 R1.
const MODEL = parseComas(
  ['mu\t3', 'tau\t0.9', 'low\t0.01', '0\t50\t1000', '2 pero\t95\t100', '5 tienda pero\t19\t20', '1 el\t0\t200'].join('\n'),
);

describe('findComas: coma faltante o sobrante según P(coma | contexto)', () => {
  it('marca el hueco donde el modelo está muy seguro de que falta una coma y ofrece agregarla', () => {
    const t = 'Fui a la tienda pero no había pan.';
    expect(findComas(t, MODEL)).toEqual([{ word: ' ', start: 15, end: 16, kind: 'coma', suggestions: [', '] }]);
  });

  it('marca la coma que el modelo casi nunca vio en ese contexto y ofrece quitarla, con lo que la rodea', () => {
    expect(findComas('El, perro come.', MODEL)).toEqual([{ word: ', ', start: 2, end: 4, kind: 'coma', suggestions: [' '] }]);
    // Pegada a las dos palabras, al quitarla queda un espacio para que no se junten.
    expect(findComas('El,perro come.', MODEL)).toEqual([{ word: ',', start: 2, end: 3, kind: 'coma', suggestions: [' '] }]);
  });

  it('en la zona gris se calla: ni pide la coma opcional ni quita la que está', () => {
    // Sin contexto aprendido, P es la tasa global (5 %): ni casi segura ni casi nula.
    expect(findComas('Ayer fui al cine.', MODEL)).toEqual([]);
    expect(findComas('Ayer, fui al cine.', MODEL)).toEqual([]);
  });

  it('sin modelo (todavía no cargó) no marca nada: no adivina', () => {
    expect(findComas('Fui a la tienda pero no había pan.')).toEqual([]);
    expect(findComas('El, perro come.')).toEqual([]);
  });
});

describe('comaGaps: qué huecos son candidatos', () => {
  // Un modelo que pide coma en todos lados deja ver cuáles huecos se consideran.
  const EVERYWHERE = parseComas('tau\t0.5\nlow\t0\n0\t990\t1000');
  const flagged = (t: string) => findComas(t, EVERYWHERE).map((r) => t.slice(0, r.start).split(/\s+/).pop() + '_' + t.slice(r.end).split(/\s+/)[0]);

  it('solo entre dos palabras de letras: ni números ni decimales con coma ni miles con punto', () => {
    expect(findComas('Tengo 1,5 kilos y 1.234 pesos', EVERYWHERE).map((r) => r.word)).toEqual([' ']);
    expect(flagged('Tengo 1,5 kilos y 1.234 pesos')).toEqual(['kilos_y']);
    expect(findComas('1,5 2,25 3.000', EVERYWHERE)).toEqual([]);
  });

  it('no entra en links, mails, menciones, hashtags ni código', () => {
    expect(flagged('mirá https://x.com/a b c ya')).toEqual(['b_c', 'c_ya']);
    expect(findComas('`foo bar baz` yo@x.com @juan #viernes', EVERYWHERE)).toEqual([]);
  });

  it('otro signo o un salto de línea entre las palabras ya decide: no es candidato', () => {
    expect(findComas('Hola. Chau; sí: no (ya) «eso»', EVERYWHERE)).toEqual([]);
    expect(findComas('Hola\nchau', EVERYWHERE)).toEqual([]);
  });
});

describe('parseComas: P(coma | contexto) con suavizado hacia lo general', () => {
  const m = parseComas(['mu\t3', '0\t50\t1000', '2 pero\t95\t100', '3 <s> además\t98\t100', '7 y además el\t0\t50', '6 el perro come\t0\t40'].join('\n'));

  it('sin contexto conocido es la tasa global; cada nivel aprendido la mueve hacia sus conteos', () => {
    expect(m.p('a', 'b', 'c', 'd')).toBeCloseTo(0.05, 2);
    expect(m.p('la', 'tienda', 'pero', 'no')).toBeGreaterThan(0.9);
    expect(m.p('<s>', 'además', 'el', 'precio')).toBeGreaterThan(0.9);
  });

  it('lo específico manda sobre lo general, de cualquiera de los dos lados', () => {
    expect(m.p('y', 'además', 'el', 'precio')).toBeLessThan(0.1);
    expect(m.p('<s>', 'el', 'perro', 'come')).toBeLessThan(0.01);
  });

  it('sin umbrales en el archivo no marca nada', () => {
    expect([m.tau, m.low]).toEqual([1, 0]);
  });
});


describe('parseComas: conteos y umbrales inválidos', () => {
  it('descarta líneas con números no finitos, negativos o incoherentes', () => {
    const clean = parseComas('0\t50\t1000');
    const dirty = parseComas(['0\t50\t1000', '2 pero\tfoo\tbar', '2 pero\t-1\t10', '2 pero\t11\t10', '2 pero\t1\t0', '2 pero\tInfinity\t10', '2 pero\t1\tNaN'].join('\n'));
    expect(dirty.p('a', 'b', 'c', 'd')).toBeCloseTo(clean.p('a', 'b', 'c', 'd'), 10);
    expect(dirty.p('la', 'tienda', 'pero', 'no')).toBeCloseTo(clean.p('la', 'tienda', 'pero', 'no'), 10);
  });

  it('si mu, tau o low no son finitos o están fuera de rango, usa los defaults seguros', () => {
    const fallback = parseComas('0\t50\t1000');
    for (const header of ['mu\t-1\ntau\t2\nlow\t-0.5', 'mu\t0\ntau\t-0.1\nlow\t1.5', 'mu\tNaN\ntau\tInfinity\nlow\tNaN', 'mu\t\ntau\tabc\nlow\t']) {
      const m = parseComas(header + '\n0\t50\t1000');
      expect([m.tau, m.low], header).toEqual([1, 0]);
      expect(m.p('a', 'b', 'c', 'd')).toBeCloseTo(fallback.p('a', 'b', 'c', 'd'), 10);
    }
  });
});
