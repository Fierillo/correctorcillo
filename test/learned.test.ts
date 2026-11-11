import { describe, expect, it } from 'vitest';
import { acceptPair, emptyLearned, learnFix, parseLearned } from '../src/learned';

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
    expect(l).toEqual({ fixes: {}, accepted: ['que pazo'] });
    l = learnFix(l, 'que', 'pazo', 'pasó');
    expect(l).toEqual({ fixes: { 'que pazo': 'pasó' }, accepted: [] });
  });

  it('no duplica pares aceptados', () => {
    const l = acceptPair(acceptPair(emptyLearned(), 'el', 'pazo'), 'el', 'pazo');
    expect(l.accepted).toEqual(['el pazo']);
  });

  it('lo guardado roto o ajeno se lee como vacío, sin romper', () => {
    expect(parseLearned(undefined)).toEqual(emptyLearned());
    expect(parseLearned({ fixes: { 'que pazo': 3, 'a b': 'c' }, accepted: ['x y', 4] })).toEqual({
      fixes: { 'a b': 'c' },
      accepted: ['x y'],
    });
  });
});
