// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { caretOffset, mapEditable, pointAt, pointsForRange } from '../src/offsets';

const host = (html: string) => {
  document.body.innerHTML = `<div id="h" contenteditable="true">${html}</div>`;
  return document.getElementById('h')!;
};

describe('mapEditable', () => {
  it('un solo nodo: el texto y los offsets coinciden con lo escrito', () => {
    const map = mapEditable(host('hola cmo'));
    expect(map.text).toBe('hola cmo');
    const p = pointAt(map, 5);
    expect(p?.node.data).toBe('hola cmo');
    expect(p?.offset).toBe(5);
    expect(map.text.slice(5, 8)).toBe('cmo');
  });

  it('varios nodos en línea no insertan saltos ni pegan mal las palabras', () => {
    const el = host('hola <b>cmo</b> estás');
    const map = mapEditable(el);
    expect(map.text).toBe('hola cmo estás');
    const r = pointsForRange(map, 5, 8);
    expect(r?.start.node.data).toBe('cmo');
    expect(r?.start.offset).toBe(0);
    expect(r?.end.node.data).toBe('cmo');
    expect(r?.end.offset).toBe(3);
  });

  it('bloques distintos no pegan palabras de párrafos distintos', () => {
    const map = mapEditable(host('<div>hola</div><div>cmo</div>'));
    expect(map.text).toBe('hola\ncmo');
    const p = pointAt(map, 5);
    expect(p?.node.data).toBe('cmo');
    expect(p?.offset).toBe(0);
  });

  it('un <br> también separa palabras', () => {
    expect(mapEditable(host('hola<br>cmo')).text).toBe('hola\ncmo');
  });

  it('párrafos con <p> se comportan como bloques', () => {
    const map = mapEditable(host('<p>hola</p><p>cmo</p>'));
    expect(map.text).toBe('hola\ncmo');
    const r = pointsForRange(map, 0, 4);
    expect(r?.end.node.data).toBe('hola');
    expect(r?.end.offset).toBe(4);
    expect(pointsForRange(map, 5, 8)?.start.node.data).toBe('cmo');
  });

  it('emojis usan offsets UTF-16, como el DOM', () => {
    const map = mapEditable(host('😀 hola'));
    expect(map.text).toBe('😀 hola');
    expect(map.text.slice(3)).toBe('hola');
    const p = pointAt(map, 3);
    expect(p?.node.data.slice(p.offset)).toBe('hola');
  });

  it('pointAt al final de una palabra que cierra el nodo apunta al final de ese nodo', () => {
    const el = host('hola <b>cmo</b>');
    const map = mapEditable(el);
    const p = pointAt(map, 8, 'end');
    expect(p?.node.data).toBe('cmo');
    expect(p?.offset).toBe(3);
  });
});

describe('caretOffset', () => {
  it('mapea la selección en un nodo interno al offset global', () => {
    const el = host('hola <b>cmo</b>');
    const map = mapEditable(el);
    const bold = el.querySelector('b')!.firstChild as Text;
    expect(caretOffset(map, { focusNode: bold, focusOffset: 2 }, el)).toBe(7);
  });

  it('cursor al inicio y al final de un único nodo', () => {
    const el = host('hola');
    const map = mapEditable(el);
    const text = el.firstChild as Text;
    expect(caretOffset(map, { focusNode: text, focusOffset: 0 }, el)).toBe(0);
    expect(caretOffset(map, { focusNode: text, focusOffset: 4 }, el)).toBe(4);
  });

  it('cursor en el límite entre dos nodos da el mismo offset desde ambos lados', () => {
    const el = host('hola<b>cmo</b>');
    const map = mapEditable(el);
    const first = el.firstChild as Text;
    const bold = el.querySelector('b')!.firstChild as Text;
    expect(caretOffset(map, { focusNode: first, focusOffset: 4 }, el)).toBe(4);
    expect(caretOffset(map, { focusNode: bold, focusOffset: 0 }, el)).toBe(4);
  });

  it('si el cursor apunta a un elemento (índice de hijos), lo traduce al texto', () => {
    const el = host('<div>hola</div>');
    const map = mapEditable(el);
    const div = el.firstElementChild!;
    expect(caretOffset(map, { focusNode: div, focusOffset: 0 }, el)).toBe(0);
    expect(caretOffset(map, { focusNode: div, focusOffset: 1 }, el)).toBe(4);
  });

  it('si no hay selección dentro del campo, usa el final del texto', () => {
    const el = host('hola');
    const map = mapEditable(el);
    expect(caretOffset(map, { focusNode: null, focusOffset: 0 }, el)).toBe(4);
    expect(caretOffset(map, { focusNode: document.body, focusOffset: 0 }, el)).toBe(4);
  });
});
