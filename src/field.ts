import { isEligible } from './eligible';
import { caretOffset, mapEditable } from './offsets';

export function editableHost(el: Element): Element | null {
  if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) {
    return isEligible(el) ? el : null;
  }
  const host = el.closest('[contenteditable]');
  return host && isEligible(host) ? host : null;
}

export function readField(host: Element): { text: string; caret: number } {
  if (host instanceof HTMLTextAreaElement || host instanceof HTMLInputElement) {
    return { text: host.value, caret: host.selectionStart ?? host.value.length };
  }
  const map = mapEditable(host);
  const root = host.getRootNode() as ShadowRoot & { getSelection?: () => Selection | null };
  const sel = root.getSelection?.() ?? host.ownerDocument.defaultView?.getSelection();
  return {
    text: map.text,
    caret: caretOffset(map, sel ?? { focusNode: null, focusOffset: 0 }, host),
  };
}
