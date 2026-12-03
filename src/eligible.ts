const TEXT_INPUTS = new Set(['text', 'search']);
// Autocompletado que delata datos sensibles: contraseñas, códigos y tarjetas.
const SENSITIVE = /^(current-password|new-password|one-time-code|cc-.+)$/;

// Editores de código: ahí no se corrige aunque sea texto editable.
const CODE = '.cm-editor, .CodeMirror, .monaco-editor, .ace_editor, [class*="code-editor"], pre[contenteditable], code';

const hidden = (el: Element) => !!el.closest('[hidden], [aria-hidden="true"]');
const sensitive = (el: Element) => el.getAttribute('autocomplete')?.trim().toLowerCase().split(/\s+/).some((t) => SENSITIVE.test(t)) ?? false;

export function isEligible(el: Element): boolean {
  if (hidden(el) || sensitive(el) || el.closest(CODE)) return false;
  // Muchos sitios (WhatsApp, X, Gmail) ponen spellcheck="false" solo para apagar el corrector del navegador.
  // Se respeta solo si el campo lo pide explícitamente con data-gramm="false" o data-correctorcillo="off".
  if (el.closest('[data-gramm="false"], [data-correctorcillo="off"]')) return false;
  if (el instanceof HTMLTextAreaElement) return !el.readOnly && !el.disabled;
  if (el instanceof HTMLInputElement) return TEXT_INPUTS.has(el.type) && !el.readOnly && !el.disabled;
  const host = el.closest('[contenteditable]');
  if (!host) return false;
  return ['', 'true', 'plaintext-only'].includes(host.getAttribute('contenteditable')!.toLowerCase());
}
