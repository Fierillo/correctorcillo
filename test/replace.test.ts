import { describe, expect, it } from 'vitest';
import { applySuggestion } from '../src/replace';

describe('applySuggestion', () => {
  it('reemplaza solo la palabra y deja el cursor al final de ella', () => {
    expect(applySuggestion('hola cmo estás', 5, 'cmo', 'cómo')).toEqual({ text: 'hola cómo estás', caret: 9 });
  });

  it('no toca nada si el texto cambió desde que se marcó el error', () => {
    expect(applySuggestion('hola como estás', 5, 'cmo', 'cómo')).toBeNull();
    expect(applySuggestion('hola', 5, 'cmo', 'cómo')).toBeNull();
  });

  it('respeta mayúscula inicial y todo mayúsculas', () => {
    expect(applySuggestion('Cmo va', 0, 'Cmo', 'cómo')?.text).toBe('Cómo va');
    expect(applySuggestion('CMO va', 0, 'CMO', 'cómo')?.text).toBe('CÓMO va');
  });

  it('con at inserta la sugerencia ahí, tal cual, si el signo marcado sigue en su lugar', () => {
    expect(applySuggestion('Hola. Cómo estás?', 16, '?', '¿', 6)).toEqual({ text: 'Hola. ¿Cómo estás?', caret: 7 });
    expect(applySuggestion('Hola. Cómo estás.', 16, '?', '¿', 6)).toBeNull();
  });
});
