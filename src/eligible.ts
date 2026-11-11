const TEXT_INPUTS = new Set(['text', 'search']);

export function isEligible(el: Element): boolean {
  if (el.closest('[spellcheck="false"]')) return false;
  if (el instanceof HTMLTextAreaElement) return !el.readOnly && !el.disabled;
  if (el instanceof HTMLInputElement) return TEXT_INPUTS.has(el.type) && !el.readOnly && !el.disabled;
  const host = el.closest('[contenteditable]');
  if (!host) return false;
  return ['', 'true', 'plaintext-only'].includes(host.getAttribute('contenteditable')!.toLowerCase());
}
