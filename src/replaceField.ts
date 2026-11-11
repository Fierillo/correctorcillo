import { readField } from './field';
import { mapEditable, pointsForRange } from './offsets';
import { applySuggestion } from './replace';

export function replaceInField(host: Element, start: number, expected: string, suggestion: string): boolean {
  const { text } = readField(host);
  const next = applySuggestion(text, start, expected, suggestion);
  if (!next) return false;
  const word = next.text.slice(start, next.caret);

  if (host instanceof HTMLTextAreaElement || host instanceof HTMLInputElement) {
    host.focus();
    host.setSelectionRange(start, start + expected.length);
    return host.ownerDocument.execCommand('insertText', false, word);
  }

  const pts = pointsForRange(mapEditable(host), start, start + expected.length);
  if (!pts) return false;
  const doc = host.ownerDocument;
  const range = doc.createRange();
  range.setStart(pts.start.node, pts.start.offset);
  range.setEnd(pts.end.node, pts.end.offset);
  const sel = doc.defaultView?.getSelection();
  if (!sel) return false;
  sel.removeAllRanges();
  sel.addRange(range);
  return doc.execCommand('insertText', false, word);
}
