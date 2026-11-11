import { describe, expect, it } from 'vitest';
import { tokenize } from '../src/tokenize';

const words = (text: string) => tokenize(text).map((t) => t.word);

describe('tokenize', () => {
  it('cada token apunta exactamente a su palabra en el texto', () => {
    const text = '  Hola, ¿cómo   estás?\nBien.';
    for (const t of tokenize(text)) expect(text.slice(t.start, t.end)).toBe(t.word);
    expect(words(text)).toEqual(['Hola', 'cómo', 'estás', 'Bien']);
  });

  it('no parte palabras con tildes, ñ ni ü', () => {
    expect(words('pingüino Ñandú acción año')).toEqual(['pingüino', 'Ñandú', 'acción', 'año']);
  });

  it('usa offsets de string JS (UTF-16), como el DOM, aunque haya emojis', () => {
    const text = '😀 hola';
    const [t] = tokenize(text);
    expect(t.start).toBe(3);
    expect(text.slice(t.start, t.end)).toBe('hola');
  });

  it('separa palabras unidas por guion', () => {
    expect(words('franco-argentino')).toEqual(['franco', 'argentino']);
  });

  it('ignora links, mails, menciones, hashtags y código en línea', () => {
    const text = 'mirá https://lacrypta.ar/x?y=1 y www.nutnovember.org o fier@mail.com, @sesi_the_man #NutNovember `npm instal` listo';
    expect(words(text)).toEqual(['mirá', 'y', 'o', 'listo']);
  });

  it('ignora números y palabras con dígitos', () => {
    expect(words('son 400k sats en v22 el 27/11')).toEqual(['son', 'sats', 'en', 'el']);
  });

  it('texto vacío o sin letras no da tokens', () => {
    expect(tokenize('')).toEqual([]);
    expect(tokenize(' 123 ¡! ')).toEqual([]);
  });
});
