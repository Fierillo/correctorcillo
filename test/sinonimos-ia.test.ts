import { describe, expect, it } from 'vitest';
import { wordAround } from '../src/controller';
import { cleanOutput, rewrite, systemPrompt, type AIGlobals } from '../src/ia';
import { encodeThesaurus, parseMyThes, parseThesaurus, synonyms } from '../src/sinonimos';

const DAT = `UTF-8
lindo|2
-|bello|bonito|hermoso|lindo
-|guapo|atractivo
casa|1
-|hogar|vivienda|morada
feliz|1
-|contento|alegre
`;

describe('sinónimos', () => {
  const t = parseThesaurus(encodeThesaurus(parseMyThes(DAT)));

  it('agrupa por sentido y no repite la palabra buscada', () => {
    expect(synonyms(t, 'lindo')).toEqual([['bello', 'bonito', 'hermoso'], ['guapo', 'atractivo']]);
  });

  it('encuentra plurales y femeninos y los adapta', () => {
    expect(synonyms(t, 'linda')[0]).toEqual(['bella', 'bonita', 'hermosa']);
    expect(synonyms(t, 'lindas')[0]).toEqual(['bellas', 'bonitas', 'hermosas']);
    expect(synonyms(t, 'casas')[0]).toEqual(['hogares', 'viviendas', 'moradas']);
    expect(synonyms(t, 'felices')[0]).toEqual(['contentos', 'alegres']);
  });

  it('sin entrada, nada', () => {
    expect(synonyms(t, 'zzz')).toEqual([]);
  });
});

describe('palabra bajo el doble clic', () => {
  it('toma la palabra seleccionada o la del cursor; una frase no', () => {
    expect(wordAround('hola lindo día', 5, 10)).toEqual({ word: 'lindo', start: 5, end: 10 });
    expect(wordAround('hola lindo día', 7, 7)).toEqual({ word: 'lindo', start: 5, end: 10 });
    expect(wordAround('hola lindo día', 5, 11)).toEqual({ word: 'lindo', start: 5, end: 10 });
    expect(wordAround('hola lindo día', 0, 10)).toBeNull();
  });
});

describe('reescribir con IA', () => {
  const session = (out: string) => ({ prompt: async () => out, rewrite: async () => out, destroy() {} });

  it('sin IA en el navegador, avisa', async () => {
    expect(await rewrite('hola que tal', 'formal', 'es', {})).toEqual({ ok: false, error: 'sin-ia' });
  });

  it('con el modelo sin descargar, pide descargarlo', async () => {
    const g: AIGlobals = { LanguageModel: { availability: async () => 'downloadable', create: async () => session('') } };
    expect(await rewrite('hola que tal', 'formal', 'es', g)).toEqual({ ok: false, error: 'descargar' });
  });

  it('usa la Prompt API con la consigna del tono y en rioplatense', async () => {
    let sys = '';
    const g: AIGlobals = {
      LanguageModel: {
        availability: async () => 'available',
        create: async (o?: object) => {
          sys = (o as { initialPrompts: Array<{ content: string }> }).initialPrompts[0]!.content;
          return session('«Buenos días, ¿cómo está usted?»');
        },
      },
    };
    expect(await rewrite('hola que tal', 'formal', 'es', g)).toEqual({ ok: true, text: 'Buenos días, ¿cómo está usted?' });
    expect(sys).toContain('más formal');
    expect(sys).toContain('voseo');
  });

  it('si no hay Prompt API, usa la Rewriter API', async () => {
    const g: AIGlobals = { Rewriter: { availability: async () => 'available', create: async () => session('Hola, ¿qué tal?') } };
    expect(await rewrite('hola que tal', 'natural', 'es', g)).toEqual({ ok: true, text: 'Hola, ¿qué tal?' });
  });

  it('limpia prefijos y comillas que agrega el modelo', () => {
    expect(cleanOutput('Texto reescrito: "Hola."')).toBe('Hola.');
    expect(systemPrompt('claro', 'pt')).toContain('português do Brasil');
  });
});
