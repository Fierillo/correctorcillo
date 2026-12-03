// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { isEligible } from '../src/eligible';

const el = (html: string) => {
  document.body.innerHTML = html;
  return document.body.firstElementChild!;
};

describe('isEligible', () => {
  it('corrige textarea, inputs de texto y editores contenteditable', () => {
    expect(isEligible(el('<textarea></textarea>'))).toBe(true);
    expect(isEligible(el('<input>'))).toBe(true);
    expect(isEligible(el('<input type="search">'))).toBe(true);
    expect(isEligible(el('<div contenteditable="true"></div>'))).toBe(true);
    expect(isEligible(el('<div contenteditable=""></div>'))).toBe(true);
  });

  it('nunca toca contraseñas ni campos que no son texto libre', () => {
    for (const type of ['password', 'email', 'url', 'number', 'tel', 'checkbox'])
      expect(isEligible(el(`<input type="${type}">`)), type).toBe(false);
  });

  it('ignora campos de solo lectura o deshabilitados', () => {
    expect(isEligible(el('<textarea readonly></textarea>'))).toBe(false);
    expect(isEligible(el('<input disabled>'))).toBe(false);
  });

  it('ignora texto que no se puede editar (mensajes ya enviados)', () => {
    expect(isEligible(el('<p>mensaje enviado</p>'))).toBe(false);
    expect(isEligible(el('<div contenteditable="false"></div>'))).toBe(false);
  });

  it('como LanguageTool, corrige aunque el sitio apague el corrector del navegador con spellcheck="false"', () => {
    expect(isEligible(el('<textarea spellcheck="false"></textarea>'))).toBe(true);
    expect(isEligible(el('<div contenteditable="true" spellcheck="false"></div>'))).toBe(true);
  });

  it('no corrige editores de código ni campos que lo piden explícitamente', () => {
    expect(isEligible(el('<div class="cm-editor"><div contenteditable="true"></div></div>').querySelector('[contenteditable]')!)).toBe(false);
    expect(isEligible(el('<div class="monaco-editor"><textarea></textarea></div>').querySelector('textarea')!)).toBe(false);
    expect(isEligible(el('<textarea data-gramm="false"></textarea>'))).toBe(false);
    expect(isEligible(el('<textarea data-correctorcillo="off"></textarea>'))).toBe(false);
  });

  it('ignora campos ocultos (hidden o aria-hidden)', () => {
    expect(isEligible(el('<textarea hidden></textarea>'))).toBe(false);
    expect(isEligible(el('<textarea aria-hidden="true"></textarea>'))).toBe(false);
    expect(isEligible(el('<div hidden><textarea></textarea></div>').querySelector('textarea')!)).toBe(false);
    expect(isEligible(el('<div aria-hidden="true"><div contenteditable="true"></div></div>').firstElementChild!)).toBe(false);
    expect(isEligible(el('<textarea aria-hidden="false"></textarea>'))).toBe(true);
  });

  it('ignora autocomplete sensible (contraseña, código, tarjeta)', () => {
    for (const ac of ['current-password', 'new-password', 'one-time-code', 'cc-number', 'cc-csc', 'cc-exp', 'cc-name']) {
      expect(isEligible(el(`<input type="text" autocomplete="${ac}">`)), ac).toBe(false);
    }
    expect(isEligible(el('<input type="text" autocomplete="username">'))).toBe(true);
  });
});
