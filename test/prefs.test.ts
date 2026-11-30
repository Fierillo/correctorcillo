import { describe, expect, it } from 'vitest';
import { emptyLearned, MAX_CHOICES_PER_TYPO } from '../src/learned';
import { cleanWords, describeFix, describePair, exportData, FORMAT_VERSION, listWords, mergeImport, parseImport, removeAccepted, removeFix, removeWord } from '../src/prefs';

describe('mis palabras', () => {
  it('lista ordenada en español, sin importar mayúsculas', () => {
    expect(listWords(['sats', 'Ñandú', 'bitcoin', 'Árbol', 'nodo'], '')).toEqual(['Árbol', 'bitcoin', 'nodo', 'Ñandú', 'sats']);
  });

  it('el filtro ignora mayúsculas y tildes', () => {
    expect(listWords(['Árbol', 'arbolito', 'sats'], 'ARB')).toEqual(['Árbol', 'arbolito']);
    expect(listWords(['Árbol', 'sats'], '  ')).toEqual(['Árbol', 'sats']);
  });

  it('el filtro no confunde ñ con n', () => {
    expect(listWords(['año', 'ano'], 'ano')).toEqual(['ano']);
    expect(listWords(['Ñandú', 'nando'], 'ñand')).toEqual(['Ñandú']);
  });

  it('cleanWords deja solo las entradas que son texto', () => {
    expect(cleanWords(['sats', 1, null, 'nodo', undefined])).toEqual(['sats', 'nodo']);
    expect(cleanWords('sats')).toEqual([]);
    expect(cleanWords(undefined)).toEqual([]);
  });

  it('borrar saca solo esa palabra', () => {
    expect(removeWord(['sats', 'Sats', 'nodo'], 'Sats')).toEqual(['sats', 'nodo']);
  });
});

describe('aprendido por contexto', () => {
  const learned = { fixes: { 'que pazo': 'pasó', '<s> ola': 'hola' }, accepted: ['el pazo', '<s> echo'] };

  it('muestra el inicio de oración con palabras', () => {
    expect(describePair('<s> echo')).toBe('inicio de oración echo');
    expect(describePair('el pazo')).toBe('el pazo');
    expect(describeFix('que pazo', 'pasó')).toBe('que pazo → pasó');
    expect(describeFix('<s> ola', 'hola')).toBe('inicio de oración ola → hola');
  });

  it('borrar una corrección o un par aceptado no toca lo demás', () => {
    expect(removeFix(learned, 'que pazo')).toEqual({ fixes: { '<s> ola': 'hola' }, accepted: learned.accepted });
    expect(removeAccepted(learned, 'el pazo')).toEqual({ fixes: learned.fixes, accepted: ['<s> echo'] });
  });
});

describe('exportar e importar', () => {
  const learned = { fixes: { 'que pazo': 'pasó' }, accepted: ['el pazo'] };

  it('lo exportado se puede volver a importar tal cual', () => {
    const json = JSON.parse(JSON.stringify(exportData(['sats', 'nodo'], learned)));
    expect(json.version).toBe(2);
    expect(parseImport(json)).toEqual({ userWords: ['nodo', 'sats'], learned: { ...emptyLearned(), ...learned } });
  });

  it('acepta un archivo con solo una de las dos partes', () => {
    expect(parseImport({ userWords: ['sats'] })).toEqual({ userWords: ['sats'], learned: emptyLearned() });
    expect(parseImport({ learned: { fixes: {}, accepted: ['el pazo'] } }).learned.accepted).toEqual(['el pazo']);
  });

  it.each([
    ['algo que no es objeto', 'hola'],
    ['un objeto sin nada reconocible', { foo: 1 }],
    ['palabras que no son una lista', { userWords: 'sats' }],
    ['una palabra con espacios o números', { userWords: ['sats', 'no vale'] }],
    ['una corrección que no es texto', { learned: { fixes: { 'que pazo': 3 }, accepted: [] } }],
    ['un par mal formado', { learned: { fixes: {}, accepted: ['solo'] } }],
    ['aprendido sin forma', { learned: [] }],
  ])('rechaza basura con un mensaje: %s', (_, raw) => {
    expect(() => parseImport(raw)).toThrow(/archivo|palabra|par|corrección/i);
  });

  it('importar combina: suma palabras sin duplicar y suma lo aprendido', () => {
    const cur = { userWords: ['sats'], learned: { fixes: { 'que pazo': 'pasó' }, accepted: ['el pazo'] } };
    const inc = { userWords: ['sats', 'nodo'], learned: { fixes: { 'la caza': 'casa' }, accepted: ['<s> echo'] } };
    expect(mergeImport(cur, inc)).toEqual({
      userWords: ['sats', 'nodo'],
      learned: { ...emptyLearned(), fixes: { 'que pazo': 'pasó', 'la caza': 'casa' }, accepted: ['el pazo', '<s> echo'] },
    });
  });

  it('si un par llega aceptado y estaba corregido (o al revés), gana lo importado sin dejarlo en los dos lados', () => {
    const cur = { userWords: [], learned: { fixes: { 'que pazo': 'pasó' }, accepted: ['la caza'] } };
    const inc = { userWords: [], learned: { fixes: { 'la caza': 'casa' }, accepted: ['que pazo'] } };
    expect(mergeImport(cur, inc).learned).toEqual({ ...emptyLearned(), fixes: { 'la caza': 'casa' }, accepted: ['que pazo'] });
  });
});

describe('typos y bigramas en exportar e importar', () => {
  it('un archivo viejo, sin typo ni bigramas, se lee con esos mapas vacíos', () => {
    const inc = parseImport({ userWords: ['sats'], learned: { fixes: { 'que pazo': 'pasó' }, accepted: [] } });
    expect(inc.learned).toEqual({ ...emptyLearned(), fixes: { 'que pazo': 'pasó' } });
  });

  it('exportar conserva typo y bigramas, e importar + fusionar suma los conteos', () => {
    const learned = {
      ...emptyLearned(),
      fixes: { 'que pazo': 'pasó' },
      accepted: ['el pazo'],
      typos: { cmo: { 'cómo': 2, como: 1 } },
      bigrams: { 'hola mundo': 3 },
    };
    const json = JSON.parse(JSON.stringify(exportData(['sats'], learned)));
    expect(parseImport(json).learned).toEqual(learned);

    const cur = { userWords: ['sats'], learned };
    const inc = {
      userWords: [],
      learned: { ...emptyLearned(), typos: { cmo: { 'cómo': 3, como: 1 } }, bigrams: { 'hola mundo': 1, 'mundo cruel': 4 } },
    };
    expect(mergeImport(cur, inc).learned).toEqual({
      ...learned,
      typos: { cmo: { 'cómo': 5, como: 2 } },
      bigrams: { 'hola mundo': 4, 'mundo cruel': 4 },
    });
  });

  it.each([
    ['un typo con conteo inválido', { learned: { typos: { cmo: { 'cómo': 0 } } } }],
    ['un bigrama mal formado', { learned: { bigrams: { hola: 1 } } }],
    ['una clave peligrosa en typo', { learned: { typos: Object.fromEntries([['__proto__', { hola: 1 }]]) } }],
  ])('rechaza typo o bigramas inválidos: %s', (_, raw) => {
    expect(() => parseImport(raw)).toThrow(/archivo|palabra|par|corrección|typo|bigrama/i);
  });
});

describe('versión del archivo e importación estricta', () => {
  it('exporta versión 2 y sigue aceptando archivos 1 y 2', () => {
    expect(FORMAT_VERSION).toBe(2);
    expect(parseImport({ version: 1, userWords: ['sats'] }).userWords).toEqual(['sats']);
    expect(parseImport({ version: 2, userWords: ['sats'] }).userWords).toEqual(['sats']);
  });

  it('al fusionar un typo con más correcciones que el tope, se quedan las de mayor conteo', () => {
    const many: Record<string, number> = {};
    for (let i = 0; i < MAX_CHOICES_PER_TYPO + 5; i++) {
      many['hola' + [...String(i).padStart(2, '0')].map((d) => 'abcdefghij'[+d]).join('')] = i < 5 ? 1 : 2;
    }
    const inc = { userWords: [], learned: { ...emptyLearned(), typos: { cmo: many } } };
    const merged = mergeImport({ userWords: [], learned: emptyLearned() }, inc);
    expect(Object.keys(merged.learned.typos!.cmo)).toHaveLength(MAX_CHOICES_PER_TYPO);
  });

  it('un par que no pasa isPairKey se rechaza (misma regla que en lo aprendido)', () => {
    expect(() => parseImport({ learned: { fixes: { 'constructor pazo': 'pasó' }, accepted: [] } })).toThrow(/par|corrección/i);
    expect(() => parseImport({ learned: { fixes: {}, accepted: ['constructor pazo'] } })).toThrow(/par|corrección/i);
  });
});
