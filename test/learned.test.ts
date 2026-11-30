import { describe, expect, it } from 'vitest';
import { acceptPair, addBigrams, deltaCounts, emptyLearned, learnFix, learnTypo, MAX_ADDITIONS, MAX_BIGRAMS, MAX_CHOICES_PER_TYPO, MAX_TYPOS, parseLearned, peakCounts, typoChoices } from '../src/learned';

describe('aprendizaje del usuario', () => {
  it('guarda la corrección elegida para el par (anterior, palabra), en minúscula', () => {
    const l = learnFix(emptyLearned(), 'Que', 'Pazo', 'pasó');
    expect(l.fixes).toEqual({ 'que pazo': 'pasó' });
  });

  it('elegir la misma palabra no aprende nada', () => {
    expect(learnFix(emptyLearned(), 'que', 'pasó', 'Pasó')).toEqual(emptyLearned());
  });

  it('aceptar un par lo saca de las correcciones aprendidas, y aprender lo saca de los aceptados', () => {
    let l = learnFix(emptyLearned(), 'que', 'pazo', 'pasó');
    l = acceptPair(l, 'que', 'pazo');
    expect(l).toEqual({ ...emptyLearned(), accepted: ['que pazo'] });
    l = learnFix(l, 'que', 'pazo', 'pasó');
    expect(l).toEqual({ ...emptyLearned(), fixes: { 'que pazo': 'pasó' } });
  });

  it('no duplica pares aceptados', () => {
    const l = acceptPair(acceptPair(emptyLearned(), 'el', 'pazo'), 'el', 'pazo');
    expect(l.accepted).toEqual(['el pazo']);
  });

  it('lo guardado roto o ajeno se lee como vacío, sin romper', () => {
    expect(parseLearned(undefined)).toEqual(emptyLearned());
    expect(parseLearned({ fixes: { 'que pazo': 3, 'a b': 'c' }, accepted: ['x y', 4] })).toEqual({
      ...emptyLearned(),
      fixes: { 'a b': 'c' },
      accepted: ['x y'],
    });
  });
});

describe('typos frecuentes', () => {
  it('registra la corrección elegida en minúscula y suma el conteo', () => {
    let l = learnTypo(emptyLearned(), 'Cmo', 'cómo');
    expect(l.typos).toEqual({ cmo: { 'cómo': 1 } });
    l = learnTypo(l, 'cmo', 'Cómo');
    l = learnTypo(l, 'cmo', 'como');
    expect(l.typos).toEqual({ cmo: { 'cómo': 2, como: 1 } });
  });

  it('elegir la misma palabra no cuenta, y las más frecuentes van primero', () => {
    expect(learnTypo(emptyLearned(), 'cmo', 'CMO')).toEqual(emptyLearned());
    const l = learnTypo(learnTypo(learnTypo(emptyLearned(), 'cmo', 'como'), 'cmo', 'cómo'), 'cmo', 'cómo');
    expect(typoChoices(l, 'Cmo')).toEqual(['cómo', 'como']);
  });

  const name = (i: number) => [...String(i).padStart(4, '0')].map((d) => 'abcdefghij'[+d]).join('');

  it('si hay más typos que el tope, se quedan los de mayor conteo (empate: clave alfabética)', () => {
    let l = emptyLearned();
    for (let i = 0; i < MAX_TYPOS + 5; i++) {
      const word = `typo${name(i)}`;
      const count = i < 5 ? 1 : 2;
      for (let n = 0; n < count; n++) l = learnTypo(l, word, 'hola');
    }
    expect(Object.keys(l.typos!)).toHaveLength(MAX_TYPOS);
    for (let i = 0; i < 5; i++) expect(l.typos![`typo${name(i)}`]).toBeUndefined();
    expect(l.typos![`typo${name(5)}`]).toEqual({ hola: 2 });
    expect(l.typos![`typo${name(MAX_TYPOS + 4)}`]).toEqual({ hola: 2 });
  });
});

describe('bigramas locales', () => {
  const name = (i: number) => [...String(i).padStart(4, '0')].map((d) => 'abcdefghij'[+d]).join('');
  it('suma conteos con la misma clave de par que el resto de lo aprendido', () => {
    let l = addBigrams(emptyLearned(), { 'hola mundo': 1, 'mundo cruel': 2 });
    l = addBigrams(l, { 'hola mundo': 3 });
    expect(l.bigrams).toEqual({ 'hola mundo': 4, 'mundo cruel': 2 });
  });

  it('deltaCounts solo devuelve lo que creció, para no recontar lo ya visto', () => {
    expect(deltaCounts({ 'hola mundo': 1, '<s> hola': 1 }, { '<s> hola': 1, 'hola mundo': 1, 'mundo cruel': 1 })).toEqual({
      'mundo cruel': 1,
    });
    expect(deltaCounts({ 'hola mundo': 1 }, { 'hola mundo': 1 })).toEqual({});
  });

  it('si hay más bigramas que el tope, se quedan los de mayor conteo (empate: clave alfabética)', () => {
    const additions: Record<string, number> = {};
    for (let i = 0; i < MAX_BIGRAMS + 5; i++) {
      additions[`prev${name(i)} palabra`] = i < 5 ? 1 : 2;
    }
    let l = emptyLearned();
    const keys = Object.keys(additions);
    for (let i = 0; i < keys.length; i += MAX_ADDITIONS) {
      const batch: Record<string, number> = {};
      for (const k of keys.slice(i, i + MAX_ADDITIONS)) batch[k] = additions[k]!;
      l = addBigrams(l, batch);
    }
    expect(Object.keys(l.bigrams!)).toHaveLength(MAX_BIGRAMS);
    for (let i = 0; i < 5; i++) expect(l.bigrams![`prev${name(i)} palabra`]).toBeUndefined();
    expect(l.bigrams![`prev${name(5)} palabra`]).toBe(2);
  });
});

describe('parseLearned: retrocompatible y seguro', () => {
  it('un archivo o storage viejo, sin typo ni bigramas, arranca esos mapas vacíos', () => {
    expect(parseLearned({ fixes: { 'que pazo': 'pasó' }, accepted: ['el pazo'] })).toEqual({
      ...emptyLearned(),
      fixes: { 'que pazo': 'pasó' },
      accepted: ['el pazo'],
    });
  });

  it('descarta conteos inválidos, palabras enormes y claves peligrosas, sin contaminar Object.prototype', () => {
    const raw = {
      typos: Object.fromEntries([
        ['__proto__', { hacked: 1 }],
        ['constructor', { hola: 2 }],
        ['cmo', { 'cómo': 2, como: 0, malo: -1, raro: 1.5, vacio: '', proto: 1 }],
        ['x'.repeat(80), { hola: 1 }],
        ['ok', { ['y'.repeat(80)]: 1, 'cómo': 3 }],
      ]),
      bigrams: Object.fromEntries([
        ['__proto__', 9],
        ['constructor', 3],
        ['hola mundo', 2],
        ['mal', 1],
        ['hola mundo cruel', 1],
        ['a b', 0],
        ['a b2', 1.5],
        ['a ' + 'z'.repeat(80), 1],
      ]),
    };
    const l = parseLearned(raw);
    expect(l.typos).toEqual({ cmo: { 'cómo': 2, proto: 1 }, ok: { 'cómo': 3 } });
    expect(l.bigrams).toEqual({ 'hola mundo': 2 });
    expect(Object.hasOwn(l.typos ?? {}, '__proto__')).toBe(false);
    expect(Object.hasOwn(l.bigrams ?? {}, '__proto__')).toBe(false);
    expect(Object.prototype).not.toHaveProperty('hacked');
  });
});

describe('límites de typo, observe y picos de conteo', () => {
  it('un typo no guarda más correcciones que el tope, y se quedan las de mayor conteo', () => {
    let l = emptyLearned();
    for (let i = 0; i < MAX_CHOICES_PER_TYPO + 5; i++) {
      const choice = 'hola' + [...String(i).padStart(2, '0')].map((d) => 'abcdefghij'[+d]).join('');
      const times = i < 5 ? 1 : 2;
      for (let n = 0; n < times; n++) l = learnTypo(l, 'cmo', choice);
    }
    const choices = l.typos!.cmo;
    expect(Object.keys(choices)).toHaveLength(MAX_CHOICES_PER_TYPO);
    for (let i = 0; i < 5; i++) {
      const choice = 'hola' + [...String(i).padStart(2, '0')].map((d) => 'abcdefghij'[+d]).join('');
      expect(choices[choice]).toBeUndefined();
    }
  });

  it('parseLearned recorta las correcciones de un typo al tope', () => {
    const many: Record<string, number> = {};
    for (let i = 0; i < MAX_CHOICES_PER_TYPO + 5; i++) {
      many['hola' + [...String(i).padStart(2, '0')].map((d) => 'abcdefghij'[+d]).join('')] = i < 5 ? 1 : 2;
    }
    const l = parseLearned({ typos: { cmo: many } });
    expect(Object.keys(l.typos!.cmo)).toHaveLength(MAX_CHOICES_PER_TYPO);
  });

  it('addBigrams no procesa más pares que el tope por llamada', () => {
    const additions: Record<string, number> = {};
    for (let i = 0; i < MAX_ADDITIONS + 20; i++) {
      additions[`hola ${'palabra' + [...String(i).padStart(3, '0')].map((d) => 'abcdefghij'[+d]).join('')}`] = 1;
    }
    const l = addBigrams(emptyLearned(), additions);
    expect(Object.keys(l.bigrams!)).toHaveLength(MAX_ADDITIONS);
  });

  it('peakCounts no baja un conteo ya visto, para no recontar al borrar y reescribir', () => {
    const peak = peakCounts({ 'hola mundo': 1, '<s> hola': 1 }, { '<s> hola': 1 });
    expect(peak).toEqual({ 'hola mundo': 1, '<s> hola': 1 });
    expect(deltaCounts(peak, { '<s> hola': 1, 'hola mundo': 1 })).toEqual({});
  });
});

describe('constantes compartidas', () => {
  it('una sola fuente para el inicio de oración y el largo máximo de palabra', async () => {
    const learned = await import('../src/learned');
    const context = await import('../src/context');
    expect(learned.SENTENCE_START).toBe('<s>');
    expect(context.SENTENCE_START).toBe(learned.SENTENCE_START);
    expect(learned.MAX_WORD).toBe(64);
    expect(learned.isMap({})).toBe(true);
    expect(learned.isMap([])).toBe(false);
    expect(learned.isMap(null)).toBe(false);
  });
});
