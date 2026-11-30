import { describe, expect, it } from 'vitest';
import type { Range } from '../src/check';
import { shiftRanges } from '../src/shift';

describe('shiftRanges con un ¿ faltante (tramo desde at hasta el cierre)', () => {
  const prev = 'Hola. Cómo estás?';
  const punct: Range = { word: '?', start: 16, end: 17, kind: 'punct', suggestions: ['¿'], at: 6 };

  it('una edición antes de la oración corre también el punto de inserción', () => {
    expect(shiftRanges(prev, 'Ey. ' + prev, [punct])).toEqual([{ ...punct, start: 20, end: 21, at: 10 }]);
  });

  it('una edición dentro de la oración lo descarta hasta la próxima revisión', () => {
    expect(shiftRanges(prev, 'Hola. ¿Cómo estás?', [punct])).toEqual([]);
    expect(shiftRanges(prev, 'Hola. Cómo estás vos?', [punct])).toEqual([]);
  });

  it('una edición después del cierre (sin tocarlo) lo deja igual', () => {
    expect(shiftRanges(prev + ' Bien', prev + ' Bien.', [punct])).toEqual([punct]);
  });
});

describe('shiftRanges con una coma faltante o sobrante (tramo entre dos palabras)', () => {
  const prev = 'Fui a la tienda pero no.';
  const missing: Range = { word: ' ', start: 15, end: 16, kind: 'coma', suggestions: [', '] };

  it('una edición antes lo corre; una después lo deja igual', () => {
    expect(shiftRanges(prev, 'Ya. ' + prev, [missing])).toEqual([{ ...missing, start: 19, end: 20 }]);
    expect(shiftRanges(prev, 'Fui a la tienda pero no hay.', [missing])).toEqual([missing]);
  });

  it('escribir la coma (o tocar el hueco) lo descarta hasta la próxima revisión', () => {
    expect(shiftRanges(prev, 'Fui a la tienda, pero no.', [missing])).toEqual([]);
    expect(shiftRanges(prev, 'Fui a la tiendapero no.', [missing])).toEqual([]);
  });
});
