export type Replacement = { text: string; caret: number };

// Con at, en vez de reemplazar lo marcado se inserta la sugerencia en at (el ¿ o ¡ que falta);
// lo marcado solo confirma que el texto no cambió.
export function applySuggestion(text: string, start: number, expected: string, suggestion: string, at?: number): Replacement | null {
  if (text.slice(start, start + expected.length) !== expected) return null;
  if (at !== undefined) return { text: text.slice(0, at) + suggestion + text.slice(at), caret: at + suggestion.length };
  const word = matchCase(expected, suggestion);
  return { text: text.slice(0, start) + word + text.slice(start + expected.length), caret: start + word.length };
}

function matchCase(original: string, suggestion: string): string {
  if (original.length > 1 && original === original.toUpperCase()) return suggestion.toUpperCase();
  if (original[0] !== original[0].toLowerCase()) return suggestion[0].toUpperCase() + suggestion.slice(1);
  return suggestion;
}
