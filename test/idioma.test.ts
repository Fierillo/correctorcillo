import { describe, expect, it } from 'vitest';
import { encodeModel, decodeModel } from '../src/bigram';
import { rioplatense } from '../src/engine';
import { createForeignEngine } from '../src/foreign';
import { findRules } from '../src/reglas';
import { tokenize } from '../src/tokenize';
import { cleanLang } from '../src/idioma';

const model = () => {
  const buf = encodeModel({ ahí: 90000, ah: 4000, phi: 20, voy: 50000 }, new Map());
  return decodeModel(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer);
};

describe('sugerencias rioplatenses', () => {
  it('se queda con las palabras que se usan acá y las ordena por frecuencia («ahi» → «ahí», sin «phi»)', () => {
    expect(rioplatense([], ['ah', 'phi', 'ahí'], model())).toEqual(['ahí', 'ah']);
  });
  it('las variantes de tilde usadas van primero', () => {
    expect(rioplatense(['ahí'], ['ah'], model())).toEqual(['ahí', 'ah']);
  });
  it('si ninguna aparece en el corpus, deja la lista como venía', () => {
    expect(rioplatense(['zzz'], ['yyy'], model())).toEqual(['zzz', 'yyy']);
  });
  it('sin modelo cargado, no filtra', () => {
    expect(rioplatense(['a'], ['b'], null)).toEqual(['a', 'b']);
  });
});

describe('inglés y portugués', () => {
  const words = new Set(["don't", 'hello', 'world', 'você', 'não', 'there']);
  const speller = { spell: (w: string) => words.has(w.toLowerCase()), suggest: (w: string) => (w === 'voce' ? ['você', 'vo ce'] : ['there']) };

  it('el apóstrofo es parte de la palabra, también el tipográfico', () => {
    expect(tokenize("I don't know", true).map((t) => t.word)).toEqual(['I', "don't", 'know']);
    const en = createForeignEngine(speller, 'en');
    expect(en.check('Hello world don’t').map((r) => r.word)).toEqual([]);
  });

  it('marca la ortografía y solo reglas generales, nunca las del español', () => {
    const pt = createForeignEngine(speller, 'pt');
    const found = pt.check('Hello voce não  world');
    expect(found.map((r) => r.word)).toEqual(['voce', '  ']);
    expect(findRules('Haber si vienes', 'en')).toEqual([]);
    expect(findRules('the the', 'en')[0]?.rule).toBe('PALABRA_REPETIDA');
  });

  it('no sugiere palabras partidas', () => {
    expect(createForeignEngine(speller, 'pt').suggest('voce')).toEqual(['você']);
    expect(createForeignEngine(speller, 'pt').suggest('Voce')).toEqual(['você']);
  });

  it('un idioma desconocido vuelve al español', () => {
    expect(cleanLang('fr')).toBe('es');
    expect(cleanLang('pt')).toBe('pt');
  });
});
