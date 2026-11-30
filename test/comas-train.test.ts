import { describe, expect, it } from 'vitest';
import { countComas, modelText, pruneComas } from '../scripts/comas';
import { findComas, parseComas } from '../src/comas';

const CONF = { mu: 3, tau: 0.9, low: 0.01 };
const train = (lines: string[]) => parseComas(modelText(CONF, pruneComas(countComas(lines), { minTot: 1, theta: 0, mu: CONF.mu })));

describe('countComas + modelText: del corpus al modelo que lee la extensión', () => {
  const model = train([
    ...Array(30).fill('Fui a la tienda, pero no había pan.'),
    ...Array(30).fill('El perro come carne y duerme.'),
  ]);

  it('aprende dónde suele ir la coma y dónde nunca va, sin reglas', () => {
    expect(findComas('Fui a la tienda pero no había pan.', model).map((r) => [r.start, r.suggestions[0]])).toEqual([[15, ', ']]);
    expect(findComas('El perro, come carne y duerme.', model).map((r) => [r.word, r.suggestions[0]])).toEqual([[', ', ' ']]);
    expect(findComas('Fui a la tienda, pero no había pan.', model)).toEqual([]);
  });

  it('cuenta por clave: huecos vistos y cuántos tenían coma', () => {
    const c = countComas(['Hola, che vení.', 'Hola che.']);
    expect(c.get('0')).toEqual([1, 3]);
    expect(c.get('1 hola')).toEqual([1, 2]);
    expect(c.get('5 che vení')).toEqual([0, 1]);
  });

  it('con keep cuenta solo las claves pedidas (para repartir el conteo en tandas)', () => {
    const c = countComas(['Hola, che vení.'], new Map(), (k) => k.startsWith('1 '));
    expect([...c.keys()].sort()).toEqual(['1 che', '1 hola']);
  });
});

describe('pruneComas: poda', () => {
  const counts = new Map<string, [number, number]>([
    ['0', [50, 1000]],
    ['1 raro', [1, 2]],
    ['1 igual', [5, 100]],
    ['2 pero', [80, 100]],
    ['5 tienda pero', [0, 40]],
    ['5 lindo pero', [32, 40]],
  ]);

  it('descarta lo poco visto y lo que no se aparta de lo general; conserva el global', () => {
    const kept = pruneComas(counts, { minTot: 5, theta: 2, mu: 3 });
    expect([...kept.keys()].sort()).toEqual(['0', '2 pero', '5 tienda pero']);
  });

  it('modelText escribe la configuración y los conteos, ordenados', () => {
    expect(modelText(CONF, new Map([['2 pero', [80, 100]], ['0', [50, 1000]]])).split('\n')).toEqual([
      'mu\t3',
      'tau\t0.9',
      'low\t0.01',
      '0\t50\t1000',
      '2 pero\t80\t100',
      '',
    ]);
  });
});
