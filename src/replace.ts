export type Replacement = { text: string; caret: number };

export function applySuggestion(text: string, start: number, expected: string, suggestion: string): Replacement | null {
  if (text.slice(start, start + expected.length) !== expected) return null;
  const word = matchCase(expected, suggestion);
  return { text: text.slice(0, start) + word + text.slice(start + expected.length), caret: start + word.length };
}

function matchCase(original: string, suggestion: string): string {
  if (original.length > 1 && original === original.toUpperCase()) return suggestion.toUpperCase();
  if (original[0] !== original[0].toLowerCase()) return suggestion[0].toUpperCase() + suggestion.slice(1);
  return suggestion;
}
