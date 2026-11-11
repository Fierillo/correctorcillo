import { describe, expect, it } from 'vitest';
import { findErrors, type Dictionary } from '../src/check';

const dict = (...w: string[]): Dictionary => {
  const set = new Set(w);
  return { correct: (word) => set.has(word) };
};
const es = dict('hola', 'cómo', 'estás', 'bien', 'buenos', 'días', 'en', 'la', 'Argentina');
const none = new Set<string>();
const errors = (text: string, user = none) => findErrors(text, es, user).map((r) => r.word);

describe('findErrors', () => {
  it('marca palabras mal escritas ya cerradas, con su rango exacto', () => {
    const text = 'hola cmo estás ';
    const result = findErrors(text, es, none);
    expect(result).toHaveLength(1);
    expect(text.slice(result[0].start, result[0].end)).toBe('cmo');
  });

  it('marca también la palabra pegada al cursor: no hace falta un espacio para ver el error', () => {
    expect(errors('hola cm')).toEqual(['cm']);
    expect(errors('cm hola')).toEqual(['cm']);
  });

  it('marca palabras cerradas con espacio o puntuación', () => {
    expect(errors('hola cm ')).toEqual(['cm']);
    expect(errors('hola cm,')).toEqual(['cm']);
  });

  it('acepta mayúscula inicial y todo mayúsculas si la minúscula existe', () => {
    expect(errors('Hola HOLA Cómo ')).toEqual([]);
  });

  it('no acepta minúscula si el diccionario solo tiene la forma con mayúscula', () => {
    expect(errors('argentina ')).toEqual(['argentina']);
  });

  it('acepta palabras del diccionario propio, también con mayúscula inicial', () => {
    expect(errors('hola sats Sats ', new Set(['sats']))).toEqual([]);
  });

  it('no marca nada en links, menciones ni código', () => {
    expect(errors('hola @fierillo https://x.com/asdf `cnst` ')).toEqual([]);
  });
});
