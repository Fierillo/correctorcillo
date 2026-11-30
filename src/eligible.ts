const TEXT_INPUTS = new Set(['text', 'search']);
// Autocompletado que delata datos sensibles: contraseñas, códigos y tarjetas.
const SENSITIVE = /^(current-password|new-password|one-time-code|cc-.+)$/;

const hidden = (el: Element) => !!el.closest('[hidden], [aria-hidden="true"]');
const sensitive = (el: Element) => el.getAttribute('autocomplete')?.trim().toLowerCase().split(/\s+/).some((t) => SENSITIVE.test(t)) ?? false;

export function isEligible(el: Element): boolean {
  if (el.closest('[spellcheck="false"]') || hidden(el) || sensitive(el)) return false;
  if (el instanceof HTMLTextAreaElement) return !el.readOnly && !el.disabled;
  if (el instanceof HTMLInputElement) return TEXT_INPUTS.has(el.type) && !el.readOnly && !el.disabled;
  const host = el.closest('[contenteditable]');
  if (!host) return false;
  return ['', 'true', 'plaintext-only'].includes(host.getAttribute('contenteditable')!.toLowerCase());
}
