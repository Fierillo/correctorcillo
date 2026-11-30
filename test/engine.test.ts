import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { readModel } from '../src/bigram';
import { parseOpeners } from '../src/openers';
import { parseComas } from '../src/comas';
import { gunzipSync } from 'node:zlib';
import { createEngine, handleRequest, MAX_CHECK_LEN, type SpellEngine } from '../src/engine';
import { emptyLearned, type Learned } from '../src/learned';

const aff = readFileSync(join(import.meta.dirname, '../dict/es_AR.aff'), 'utf8');
const dic = readFileSync(join(import.meta.dirname, '../dict/es_AR.dic'), 'utf8');

describe('motor con es_AR real', () => {
  let engine: SpellEngine;

  beforeAll(() => {
    engine = createEngine(aff, dic);
  }, 30_000);

  it('check: "hola cmo estás " marca solo "cmo"', () => {
    const text = 'hola cmo estás ';
    expect(handleRequest(engine, { type: 'check', text })).toEqual({
      ok: true,
      type: 'check',
      ranges: [{ word: 'cmo', start: 5, end: 8 }],
    });
  });

  it('check suma la capa de oración: el ¿ faltante convive con los errores de palabra, en orden', () => {
    expect(engine.check('Hola. Cmo estás?')).toEqual([
      { word: 'Cmo', start: 6, end: 9 },
      { word: '?', start: 15, end: 16, kind: 'punct', suggestions: ['¿'], at: 6 },
    ]);
  });

  it('con el modelo de aperturas cargado, el ¿ va donde el modelo prefiere', () => {
    const e = createEngine(aff, dic);
    e.setOpeners(parseOpeners(gunzipSync(readFileSync(join(import.meta.dirname, '../model/aperturas.tsv.gz'))).toString()));
    expect(e.check('Hola, cómo estás?')).toEqual([{ word: '?', start: 16, end: 17, kind: 'punct', suggestions: ['¿'], at: 6 }]);
  });

  it('las comas solo se revisan cuando llega su modelo, y conviven en orden con lo demás', () => {
    const e = createEngine(aff, dic);
    const text = 'Fui a la tienda pero cmo no había.';
    expect(e.check(text)).toEqual([{ word: 'cmo', start: 21, end: 24 }]);
    e.setComas(parseComas('tau\t0.9\nlow\t0.01\n0\t50\t1000\n2 pero\t95\t100\n5 tienda pero\t19\t20'));
    expect(e.check(text)).toEqual([
      { word: ' ', start: 15, end: 16, kind: 'coma', suggestions: [', '] },
      { word: 'cmo', start: 21, end: 24 },
    ]);
  });

  it('suggest: "cmo" incluye "cómo" y como máximo 5 opciones', () => {
    const res = handleRequest(engine, { type: 'suggest', word: 'cmo' });
    expect(res.ok).toBe(true);
    if (!res.ok || res.type !== 'suggest') throw new Error('respuesta inesperada');
    expect(res.suggestions).toContain('cómo');
    expect(res.suggestions.length).toBeGreaterThan(0);
    expect(res.suggestions.length).toBeLessThanOrEqual(5);
  });

  it('diccionario propio: una palabra ausente en es_AR deja de marcarse', () => {
    const text = 'hola sats ';
    const before = handleRequest(engine, { type: 'check', text });
    expect(before.ok && before.type === 'check' ? before.ranges.map((r) => r.word) : []).toContain('sats');
    const after = handleRequest(engine, { type: 'check', text, userWords: ['sats'] });
    expect(after).toEqual({ ok: true, type: 'check', ranges: [] });
  });

  it('marca la palabra recién escrita aunque no tenga espacio después', () => {
    expect(handleRequest(engine, { type: 'check', text: 'hola cmo' })).toEqual({
      ok: true,
      type: 'check',
      ranges: [{ word: 'cmo', start: 5, end: 8 }],
    });
  });

  const marked = (text: string) => engine.check(text).map((r) => r.word);

  it('voseo: acepta presente e imperativo con tilde, también con pronombres', () => {
    const vos =
      'vos sos tenés jugás podés sabés querés pensás conocés andás vivís ' +
      'mirá vení andá hacé decí tomá comé probá cerrá ' +
      'fijate decime acordate sentate ponete dámelo decímelo Tenés';
    expect(marked(vos)).toEqual([]);
  });

  it('voseo: sin tilde sigue siendo error y sugiere la forma con tilde primero', () => {
    expect(marked('vos tenes jugas queres')).toEqual(['tenes', 'jugas', 'queres']);
    expect(engine.suggest('tenes')[0]).toBe('tenés');
    expect(engine.suggest('jugas')[0]).toBe('jugás');
  });

  it('voseo: no acepta cualquier palabra terminada en -ás/-és/-ate', () => {
    expect(marked('xyzás blorgés trumpate')).toEqual(['xyzás', 'blorgés', 'trumpate']);
  });

  it('sugiere errores típicos del español aunque sean dos cambios (s/c/z, tildes, h, b/v)', () => {
    expect(engine.suggest('cansion')[0]).toBe('canción');
    expect(engine.suggest('ortografia')[0]).toBe('ortografía');
    expect(engine.suggest('nesesito')).toContain('necesito');
    expect(engine.suggest('aser')).toContain('hacer');
    expect(engine.suggest('tanbien')).toContain('también');
    expect(engine.suggest('cmo')).toContain('cómo');
  });

  it('ofrece más de un puñado de opciones cuando las hay', () => {
    expect(engine.suggest('cansion').length).toBeGreaterThan(1);
    expect(engine.suggest('cansion').length).toBeLessThanOrEqual(8);
  });

  it('un pedido desconocido no tira: responde error', () => {
    expect(handleRequest(engine, { type: 'nope' } as never)).toEqual({
      ok: false,
      error: 'unknown',
    });
  });
});

describe('motor con contexto (modelo real de bigramas)', () => {
  let engine: SpellEngine;
  let loadMs = 0;

  beforeAll(async () => {
    engine = createEngine(aff, dic);
    const t = performance.now();
    const gz = readFileSync(join(import.meta.dirname, '../model/contexto.bin.gz'));
    engine.setModel(await readModel(new Response(gz).body!));
    loadMs = performance.now() - t;
  }, 30_000);

  const check = (text: string, learned?: Learned) => engine.check(text, [], learned);

  it('el modelo carga rápido desde el gzip', () => {
    expect(loadMs).toBeLessThan(3000);
  });

  it('«y que pazo con la batalla» marca pazo como contexto con pasó primero', () => {
    const [r] = check('y que pazo con la batalla');
    expect(r).toMatchObject({ word: 'pazo', start: 6, end: 10, kind: 'context' });
    expect(r.suggestions?.[0]).toBe('pasó');
  });

  it('«echo de menos» no se marca', () => {
    expect(check('echo de menos a mi vieja')).toEqual([]);
  });

  it('los errores comunes siguen sin kind de contexto y conviven con los de contexto', () => {
    const ranges = check('y que pazo con la batlla');
    expect(ranges.map((r) => [r.word, r.kind ?? 'spell'])).toEqual([['pazo', 'context'], ['batlla', 'spell']]);
  });

  it('sin modelo cargado solo aparecen los errores comunes', () => {
    const bare = createEngine(aff, dic);
    expect(bare.check('y que pazo con la batlla').map((r) => r.word)).toEqual(['batlla']);
  });

  it('lo aprendido viaja en el pedido: el par aceptado no se marca y el aprendido se marca', () => {
    const accepted = { fixes: {}, accepted: ['que pazo'] };
    expect(handleRequest(engine, { type: 'check', text: 'y que pazo con', learned: accepted })).toEqual({ ok: true, type: 'check', ranges: [] });
    const fixes = { fixes: { 'la caza': 'casa' }, accepted: [] };
    expect(check('fuimos a la caza de mi abuela', fixes)).toEqual([
      { word: 'caza', start: 12, end: 16, kind: 'context', suggestions: expect.arrayContaining(['casa']) },
    ]);
    expect(check('fuimos a la caza de mi abuela', fixes)[0].suggestions?.[0]).toBe('casa');
  });

  it('una corrección aprendida para una palabra mal escrita queda como error común con esa sugerencia primero', () => {
    const fixes = { fixes: { 'la batlla': 'batalla' }, accepted: [] };
    expect(check('la batlla', fixes)).toEqual([{ word: 'batlla', start: 3, end: 9, suggestions: ['batalla'] }]);
  });
});

describe('diccionario propio inteligente', () => {
  let engine: SpellEngine;
  beforeAll(() => {
    engine = createEngine(aff, dic);
  }, 30_000);
  const marked = (text: string, words: string[]) => engine.check(text, words).map((r) => r.word);

  it('agregar «pelotudo» acepta plural y femenino, también con mayúscula inicial', () => {
    expect(marked('pelotudo pelotudos pelotuda Pelotudas', [])).toEqual(['pelotudo', 'pelotudos', 'pelotuda', 'Pelotudas']);
    expect(marked('pelotudo pelotudos pelotuda Pelotudas', ['pelotudo'])).toEqual([]);
  });

  it('agregar el plural acepta el singular; lo derivado raro sigue marcado', () => {
    expect(marked('pelotudo pelotudez pelotudoss', ['pelotudos'])).toEqual(['pelotudez', 'pelotudoss']);
  });

  it('sugiere de inmediato una palabra agregada, y va antes que las del diccionario base', () => {
    const s = engine.suggest('Fierilo', ['Fierillo']);
    expect(s[0]).toBe('Fierillo');
    expect(s.filter((w) => w === 'Fierillo')).toHaveLength(1);
  });

  it('también sugiere el plural y el género cerca de lo escrito, con la mayúscula guardada', () => {
    expect(engine.suggest('Fierilos', ['Fierillo'])).toContain('Fierillos');
    expect(engine.suggest('Fierila', ['Fierillo'])).toContain('Fierilla');
    expect(engine.suggest('fierilo', ['Fierillo'])[0]).toBe('Fierillo');
    expect(engine.suggest('FIERILO', ['Fierillo'])[0]).toBe('Fierillo');
  });

  it('una palabra lejana del diccionario propio no entra en las sugerencias', () => {
    const s = engine.suggest('Fierilo', ['Fierillo', 'Bitcoinxyz']);
    expect(s).toContain('Fierillo');
    expect(s).not.toContain('Bitcoinxyz');
  });

  it('sin tilde sugiere la forma guardada; no se pasa de 8 ni se repite', () => {
    expect(engine.suggest('fierille', ['Fierillé'])[0]).toBe('Fierillé');
    const many = [
      'Fierillo',
      'Fieriilo',
      'Fearilo',
      'Fiarilo',
      'Pierilo',
      'Fyerilo',
      'Gierilo',
      'Fieril',
      'Xierilo',
      'Fieriloo',
    ];
    const s = engine.suggest('Fierilo', many);
    expect(s[0]).toBe('Fierillo');
    expect(s.length).toBeLessThanOrEqual(8);
    expect(new Set(s).size).toBe(s.length);
  });

  it('una palabra vacía o de una o dos letras no arrastra palabras largas del diccionario propio', () => {
    expect(engine.suggest('', ['Fierillo'])).not.toContain('Fierillo');
    expect(engine.suggest('F', ['Fierillo'])).not.toContain('Fierillo');
    expect(engine.suggest('Fi', ['Fierillo'])).not.toContain('Fierillo');
    expect(engine.suggest('fe', ['fé'])[0]).toBe('fé');
  });

  it('handleRequest de suggest pasa las palabras del diccionario propio', () => {
    const res = handleRequest(engine, { type: 'suggest', word: 'Fierilo', userWords: ['Fierillo'] });
    expect(res).toMatchObject({ ok: true, type: 'suggest' });
    if (!res.ok || res.type !== 'suggest') throw new Error('respuesta inesperada');
    expect(res.suggestions[0]).toBe('Fierillo');
    const without = handleRequest(engine, { type: 'suggest', word: 'Fierilo' });
    if (!without.ok || without.type !== 'suggest') throw new Error('respuesta inesperada');
    expect(without.suggestions).not.toContain('Fierillo');
  });

  it('sigue reconociendo transposición, omisión, inserción y sustitución en el diccionario propio', () => {
    expect(engine.suggest('Fierlilo', ['Fierillo'])[0]).toBe('Fierillo');
    expect(engine.suggest('Fierilo', ['Fierillo'])[0]).toBe('Fierillo');
    expect(engine.suggest('Fierilllo', ['Fierillo'])[0]).toBe('Fierillo');
    expect(engine.suggest('Fierillx', ['Fierillo'])[0]).toBe('Fierillo');
  });

  it('una palabra de 10.000 letras no cuelga y no entra en las sugerencias', () => {
    const huge = 'A'.repeat(10_000);
    const query = 'B'.repeat(10_000);
    const t = performance.now();
    const s = engine.suggest(query, [huge, 'Fierillo']);
    expect(performance.now() - t).toBeLessThan(100);
    expect(s).not.toContain(huge);
  }, 1000);

  it('una palabra guardada en NFD se sugiere igual que en NFC', () => {
    const nfd = 'Fierille\u0301';
    const nfc = 'Fierillé';
    expect(nfd).not.toBe(nfc);
    expect(engine.suggest('Fierilxo', [nfd])[0]).toBe(nfd);
    expect(engine.suggest('Fierilxo', [nfc])[0]).toBe(nfc);
  });
});

describe('sugerencias con typos aprendidos', () => {
  let engine: SpellEngine;
  beforeAll(() => {
    engine = createEngine(aff, dic);
  }, 30_000);

  it('la corrección que más elegiste para ese typo va primero, por frecuencia', () => {
    const learned: Learned = { ...emptyLearned(), typos: { cmo: { como: 1, 'cómo': 3 } } };
    const s = engine.suggest('cmo', [], learned);
    expect(s[0]).toBe('cómo');
    expect(s.indexOf('cómo')).toBeLessThan(s.indexOf('como'));
    expect(s.filter((w) => w === 'cómo')).toHaveLength(1);
    expect(s.length).toBeLessThanOrEqual(8);
  });

  it('una corrección de typo frecuente va antes que las del diccionario propio', () => {
    const learned: Learned = { ...emptyLearned(), typos: { fierilo: { fiorillo: 2 } } };
    expect(engine.suggest('Fierilo', ['Fierillo'], learned)[0]).toBe('fiorillo');
    expect(engine.suggest('Fierilo', ['Fierillo'])[0]).toBe('Fierillo');
  });

  it('handleRequest de suggest pasa lo aprendido', () => {
    const learned: Learned = { ...emptyLearned(), typos: { cmo: { como: 5 } } };
    const res = handleRequest(engine, { type: 'suggest', word: 'cmo', learned });
    expect(res).toMatchObject({ ok: true, type: 'suggest' });
    if (!res.ok || res.type !== 'suggest') throw new Error('respuesta inesperada');
    expect(res.suggestions[0]).toBe('como');
    const without = handleRequest(engine, { type: 'suggest', word: 'cmo' });
    if (!without.ok || without.type !== 'suggest') throw new Error('respuesta inesperada');
    expect(without.suggestions[0]).not.toBe('como');
  });

  it('un texto de más de 50.000 caracteres no se revisa: devuelve [] rápido', () => {
    expect(MAX_CHECK_LEN).toBe(50_000);
    const ok = 'cmo' + ' '.repeat(MAX_CHECK_LEN - 3);
    expect(ok.length).toBe(MAX_CHECK_LEN);
    expect(engine.check(ok).map((r) => r.word)).toEqual(['cmo']);
    const huge = 'cmo ' + 'x'.repeat(MAX_CHECK_LEN);
    expect(huge.length).toBeGreaterThan(MAX_CHECK_LEN);
    const t0 = performance.now();
    expect(engine.check(huge)).toEqual([]);
    expect(handleRequest(engine, { type: 'check', text: huge })).toEqual({ ok: true, type: 'check', ranges: [] });
    expect(performance.now() - t0).toBeLessThan(50);
  });
});
