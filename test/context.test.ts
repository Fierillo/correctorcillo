import { describe, expect, it } from 'vitest';
import { decodeModel, encodeModel } from '../src/bigram';
import { findContext, prevWord, SENTENCE_START, textPairs } from '../src/context';
import { emptyLearned, type Learned } from '../src/learned';

// Modelo de juguete: «que pasó con» frecuente; «el pazo gallego» poco, pero coherente.
const model = decodeModel(
  encodeModel(
    { que: 1000, pasó: 300, paso: 100, pazo: 2, con: 800, la: 900, de: 1200, el: 1000, gallego: 5, y: 900, casa: 50, caza: 40 },
    new Map([['que pasó', 120], ['pasó con', 60], ['el pazo', 2], ['pazo gallego', 2], ['el paso', 30], ['paso de', 20], ['que paso', 10], ['la casa', 30], ['la caza', 25]]),
  ).buffer as ArrayBuffer,
);
const DICT = new Set(['que', 'pasó', 'paso', 'pazo', 'con', 'la', 'de', 'el', 'gallego', 'y', 'casa', 'caza']);
const known = (w: string) => DICT.has(w);
const none = emptyLearned();
const run = (text: string, learned: Learned = none, m: typeof model | null = model) => findContext(text, { model: m, known, learned });

describe('findContext', () => {
  it('marca como contexto la palabra válida improbable, con la mejor candidata primero', () => {
    const [r] = run('y que pazo con la');
    expect(r).toMatchObject({ word: 'pazo', start: 6, end: 10, kind: 'context' });
    expect(r.suggestions[0]).toBe('pasó');
  });

  it('no marca la palabra cuando su contexto la favorece', () => {
    expect(run('el pazo gallego')).toEqual([]);
  });

  it('un par aprendido se marca con esa corrección primero aunque el modelo no lo pida', () => {
    const learned = { fixes: { 'la caza': 'casa' }, accepted: [] };
    expect(run('la caza', none)).toEqual([]);
    const [r] = run('la caza', learned);
    expect(r).toMatchObject({ word: 'caza', kind: 'context' });
    expect(r.suggestions[0]).toBe('casa');
  });

  it('un par aprendido funciona sin modelo cargado; sin modelo no hay otras marcas de contexto', () => {
    expect(run('y que pazo con la', none, null)).toEqual([]);
    const [r] = run('y que pazo con la', { fixes: { 'que pazo': 'pasó' }, accepted: [] }, null);
    expect(r).toMatchObject({ word: 'pazo', suggestions: ['pasó'] });
  });

  it('un par aceptado no se marca nunca después de esa palabra, pero sí después de otra', () => {
    const learned = { fixes: {}, accepted: ['que pazo'] };
    expect(run('y que pazo con la', learned)).toEqual([]);
    expect(run('y que pazo con la', { fixes: {}, accepted: ['el pazo'] })).not.toEqual([]);
  });

  it('al inicio de oración el anterior es el comienzo de oración', () => {
    expect(prevWord('Pazo con la', 0)).toBe(SENTENCE_START);
    expect(prevWord('hola. Pazo con', 6)).toBe(SENTENCE_START);
    expect(prevWord('y que pazo', 6)).toBe('que');
    expect(prevWord('y Que, pazo', 7)).toBe(SENTENCE_START);
    const [r] = run('Pazo', { fixes: { [`${SENTENCE_START} pazo`]: 'pasó' }, accepted: [] });
    expect(r).toMatchObject({ word: 'Pazo', suggestions: ['pasó'] });
  });

  it('ignora nombres propios en medio de la oración', () => {
    expect(run('y que Pazo con la')).toEqual([]);
  });
});

describe('pares del texto y bigramas locales en contexto', () => {
  it('arma los pares de palabras adyacentes, y salta las que son error ortográfico', () => {
    expect(textPairs('Hola mundo cruel', new Set())).toEqual({ '<s> hola': 1, 'hola mundo': 1, 'mundo cruel': 1 });
    expect(textPairs('Hola xyzz cruel', new Set([5]))).toEqual({ '<s> hola': 1 });
    expect(textPairs('Hola mundo xyzz', new Set([11]))).toEqual({ '<s> hola': 1, 'hola mundo': 1 });
  });

  it('si el usuario usó varias veces un par raro, deja de marcarse como contexto', () => {
    expect(run('y que pazo con la')).not.toEqual([]);
    const learned: Learned = { ...emptyLearned(), bigrams: { 'que pazo': 200, 'pazo con': 200 } };
    expect(run('y que pazo con la', learned)).toEqual([]);
  });

  it('el par habitual del usuario gana frente a una alternativa que el modelo base prefería', () => {
    const learned: Learned = { ...emptyLearned(), bigrams: { 'que pazo': 200, 'pazo con': 200 } };
    // sin aprendizaje, el modelo prefiere «pasó»; con los conteos locales, no se ofrece esa corrección
    expect(run('y que pazo con la')[0].suggestions[0]).toBe('pasó');
    expect(run('y que pazo con la', learned)).toEqual([]);
  });
});
