// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { errorAt } from '../src/menu';
import { closeMenu, openMenu } from '../src/menu';

afterEach(() => {
  closeMenu();
  document.body.innerHTML = '';
});

describe('errorAt', () => {
  const ranges = [
    { word: 'cmo', start: 5, end: 8 },
    { word: 'bein', start: 14, end: 18 },
  ];

  it('devuelve el error bajo el offset, también si el cursor está al final de la palabra', () => {
    expect(errorAt(ranges, 5)?.word).toBe('cmo');
    expect(errorAt(ranges, 7)?.word).toBe('cmo');
    expect(errorAt(ranges, 8)?.word).toBe('cmo');
  });

  it('no devuelve nada si el offset no cae en un error', () => {
    expect(errorAt(ranges, 0)).toBeUndefined();
    expect(errorAt(ranges, 4)).toBeUndefined();
    expect(errorAt(ranges, 9)).toBeUndefined();
  });
});

describe('menú de sugerencias', () => {
  it('si no hay error bajo el offset, no abre menú ni bloquea el menú nativo', () => {
    const ev = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 10, clientY: 10 });
    const opened = openMenu({
      event: ev,
      error: undefined,
      suggestions: ['cómo'],
      onSuggest: () => {},
      onAdd: () => {},
    });
    expect(opened).toBe(false);
    expect(ev.defaultPrevented).toBe(false);
    expect(document.querySelector('.correctorcillo-menu')).toBeNull();
  });

  it('sobre un error, muestra la categoría y la explicación, las sugerencias y al final "Agregar al diccionario"', () => {
    const ev = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 12, clientY: 20 });
    const opened = openMenu({
      event: ev,
      error: { word: 'cmo', start: 5, end: 8 },
      suggestions: ['cómo', 'como', 'cm'],
      onSuggest: () => {},
      onAdd: () => {},
    });
    expect(opened).toBe(true);
    expect(ev.defaultPrevented).toBe(true);
    const menu = document.querySelector('.correctorcillo-menu')!;
    const items = [...menu.querySelectorAll('button')].map((b) => b.textContent);
    expect(items).toEqual(['cómo', 'como', 'cm', 'Agregar al diccionario']);
    expect(menu.querySelector('.correctorcillo-cat')!.textContent).toBe('Ortografía');
    expect(menu.querySelector('.correctorcillo-msg')!.textContent).toBe('Posible error ortográfico.');
  });

  it('elegir una sugerencia llama el callback con esa palabra y cierra el menú', () => {
    const ev = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    const onSuggest = vi.fn();
    openMenu({
      event: ev,
      error: { word: 'cmo', start: 5, end: 8 },
      suggestions: ['cómo'],
      onSuggest,
      onAdd: () => {},
    });
    const btn = [...document.querySelectorAll<HTMLButtonElement>('.correctorcillo-menu button')].find((b) => b.textContent === 'cómo')!;
    btn.click();
    expect(onSuggest).toHaveBeenCalledWith('cómo');
    expect(document.querySelector('.correctorcillo-menu')).toBeNull();
  });

  it('Escape o un clic afuera cierra el menú', () => {
    const ev = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    openMenu({
      event: ev,
      error: { word: 'cmo', start: 5, end: 8 },
      suggestions: ['cómo'],
      onSuggest: () => {},
      onAdd: () => {},
    });
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(document.querySelector('.correctorcillo-menu')).toBeNull();

    openMenu({
      event: ev,
      error: { word: 'cmo', start: 5, end: 8 },
      suggestions: ['cómo'],
      onSuggest: () => {},
      onAdd: () => {},
    });
    document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    expect(document.querySelector('.correctorcillo-menu')).toBeNull();
  });
});

describe('menú de un error de contexto', () => {
  it('muestra las sugerencias y «No marcar acá», sin «Agregar al diccionario»', () => {
    const ev = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    const onAdd = vi.fn();
    openMenu({
      event: ev,
      error: { word: 'pazo', start: 6, end: 10, kind: 'context', suggestions: ['pasó', 'paso'] },
      suggestions: ['pasó', 'paso'],
      onSuggest: () => {},
      onAdd,
    });
    const items = [...document.querySelectorAll<HTMLButtonElement>('.correctorcillo-menu button')];
    expect(items.map((b) => b.textContent)).toEqual(['pasó', 'paso', 'No marcar acá']);
    items.at(-1)!.click();
    expect(onAdd).toHaveBeenCalledTimes(1);
  });
});

describe('menú de un ¿ o ¡ faltante', () => {
  const open = (mark: string, opener: string) => {
    const onSuggest = vi.fn();
    const onAdd = vi.fn();
    openMenu({
      event: new MouseEvent('contextmenu', { bubbles: true, cancelable: true }),
      error: { word: mark, start: 10, end: 11, kind: 'punct', suggestions: [opener], at: 0 },
      suggestions: [opener],
      onSuggest,
      onAdd,
    });
    const items = [...document.querySelectorAll<HTMLButtonElement>('.correctorcillo-menu button')];
    return { items, onSuggest, onAdd };
  };

  it('ofrece solo insertar el signo, dicho en claro, sin diccionario ni «No marcar acá»', () => {
    const { items, onSuggest, onAdd } = open('?', '¿');
    expect(items.map((b) => b.textContent)).toEqual(['Abrir la pregunta con «¿»']);
    items[0].click();
    expect(onSuggest).toHaveBeenCalledWith('¿');
    expect(onAdd).not.toHaveBeenCalled();
  });

  it('para el ! habla de exclamación', () => {
    expect(open('!', '¡').items.map((b) => b.textContent)).toEqual(['Abrir la exclamación con «¡»']);
  });
});

describe('menú de una coma faltante o sobrante', () => {
  const open = (word: string, fix: string) => {
    const onSuggest = vi.fn();
    const onAdd = vi.fn();
    openMenu({
      event: new MouseEvent('contextmenu', { bubbles: true, cancelable: true }),
      error: { word, start: 15, end: 15 + word.length, kind: 'coma', suggestions: [fix] },
      suggestions: [fix],
      onSuggest,
      onAdd,
    });
    const items = [...document.querySelectorAll<HTMLButtonElement>('.correctorcillo-menu button')];
    return { items, onSuggest, onAdd };
  };

  it('ofrece solo agregarla, sin diccionario ni «No marcar acá»', () => {
    const { items, onSuggest, onAdd } = open(' ', ', ');
    expect(items.map((b) => b.textContent)).toEqual(['Agregar coma']);
    items[0].click();
    expect(onSuggest).toHaveBeenCalledWith(', ');
    expect(onAdd).not.toHaveBeenCalled();
  });

  it('la sobrante ofrece solo quitarla', () => {
    expect(open(', ', ' ').items.map((b) => b.textContent)).toEqual(['Quitar coma']);
  });
});

describe('tarjeta de una regla de gramática', () => {
  it('muestra «Gramática», la explicación, la corrección y las opciones de ignorar o desactivar la regla', () => {
    const ev = new MouseEvent('click', { bubbles: true, cancelable: true });
    const onIgnore = vi.fn();
    const onDisableRule = vi.fn();
    openMenu({
      event: ev,
      error: { word: 'haber', start: 0, end: 5, kind: 'grammar', rule: 'HABER_SI', message: '«A ver» va separado.', suggestions: ['a ver'] },
      suggestions: ['a ver'],
      onSuggest: () => {},
      onAdd: () => {},
      onIgnore,
      onDisableRule,
    });
    const menu = document.querySelector('.correctorcillo-menu')!;
    expect(menu.querySelector('.correctorcillo-cat')!.textContent).toBe('Gramática');
    expect(menu.querySelector('.correctorcillo-msg')!.textContent).toBe('«A ver» va separado.');
    const items = [...menu.querySelectorAll<HTMLButtonElement>('button')];
    expect(items.map((b) => b.textContent)).toEqual(['a ver', 'Ignorar acá', 'Desactivar esta regla']);
    items[2].click();
    expect(onDisableRule).toHaveBeenCalledTimes(1);
  });
});
