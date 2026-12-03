import { describe, expect, it } from 'vitest';
import { encodeModel, decodeModel } from '../src/bigram';
import { rioplatense } from '../src/engine';
import { createForeignEngine } from '../src/foreign';
import { findRules } from '../src/reglas';
import { tokenize } from '../src/tokenize';
import { cleanLang, LANGS } from '../src/idioma';
import { combine } from '../src/combo';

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

describe('dos idiomas a la vez', () => {
  const es = createForeignEngine({ spell: (w) => ['hola', 'reunión', 'mañana'].includes(w.toLowerCase()), suggest: (w) => (w === 'reunon' ? ['reunión'] : []) }, 'pt');
  const en = createForeignEngine({ spell: (w) => ['meeting', 'deadline'].includes(w.toLowerCase()), suggest: (w) => (w === 'meetng' ? ['meeting'] : []) }, 'en');
  const both = combine(es, en);

  it('una palabra en inglés no es error; una mal escrita en los dos sí', () => {
    expect(both.check('Hola mañana meeting reunon').map((r) => r.word)).toEqual(['reunon']);
  });

  it('sugiere primero en el idioma principal y en inglés solo si no hay otra', () => {
    expect(both.suggest('reunon')).toEqual(['reunión']);
    expect(both.suggest('meetng')).toEqual(['meeting']);
  });

  it('las combinaciones existen con nombres parejos', () => {
    expect(LANGS['es+en'].label).toBe('Español (Rioplatense) + Inglés (Estados Unidos)');
    expect(LANGS['pt+en'].bases).toEqual(['pt', 'en']);
    expect(cleanLang('es+en')).toBe('es+en');
  });
});
