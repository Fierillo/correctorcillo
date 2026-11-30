// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mapEditable } from '../src/offsets';
import { clearPaint, paintErrors } from '../src/paint';

afterEach(() => {
  document.querySelectorAll('.correctorcillo-mirror').forEach((el) => el.remove());
  document.body.innerHTML = '';
});

describe('paintErrors en contenteditable', () => {
  it('arma Ranges DOM que cubren exactamente la palabra, también partida en nodos', () => {
    document.body.innerHTML = `<div id="h" contenteditable="true">hola <b>cmo</b> estás</div>`;
    const host = document.getElementById('h')!;
    const ranges = paintErrors(host, [{ word: 'cmo', start: 5, end: 8 }]);
    expect(ranges).toHaveLength(1);
    const r = ranges[0]!;
    const bold = host.querySelector('b')!.firstChild as Text;
    expect(r.startContainer).toBe(bold);
    expect(r.startOffset).toBe(0);
    expect(r.endContainer).toBe(bold);
    expect(r.endOffset).toBe(3);
    expect(r.toString()).toBe('cmo');
  });

  it('un rango que cruza un salto de bloque no se inventa: cada palabra queda en su nodo', () => {
    document.body.innerHTML = `<div id="h" contenteditable="true"><div>hola</div><div>cmo</div></div>`;
    const host = document.getElementById('h')!;
    const map = mapEditable(host);
    expect(map.text).toBe('hola\ncmo');
    const ranges = paintErrors(host, [{ word: 'cmo', start: 5, end: 8 }]);
    expect(ranges[0]!.toString()).toBe('cmo');
  });
});

describe('paintErrors en textarea', () => {
  it('el espejo contiene un span exactamente sobre la palabra errónea', () => {
    const ta = document.createElement('textarea');
    ta.value = 'hola cmo estás';
    document.body.append(ta);
    paintErrors(ta, [{ word: 'cmo', start: 5, end: 8 }]);
    const mirror = document.querySelector('.correctorcillo-mirror');
    expect(mirror).toBeTruthy();
    expect(mirror?.textContent).toBe('hola cmo estás');
    const err = mirror?.querySelector('.correctorcillo-err');
    expect(err?.textContent).toBe('cmo');
    expect((mirror as HTMLElement).style.pointerEvents).toBe('none');
  });

  it('el espejo se sincroniza con el scroll del campo', () => {
    const ta = document.createElement('textarea');
    ta.value = 'hola cmo estás';
    document.body.append(ta);
    paintErrors(ta, [{ word: 'cmo', start: 5, end: 8 }]);
    // jsdom no implementa el scroll real de un textarea; clavamos las props
    // para verificar que el listener las copia al espejo.
    Object.defineProperty(ta, 'scrollTop', { configurable: true, value: 12 });
    Object.defineProperty(ta, 'scrollLeft', { configurable: true, value: 3 });
    ta.dispatchEvent(new Event('scroll'));
    const inner = document.querySelector('.correctorcillo-mirror-inner') as HTMLElement | null;
    expect(inner?.style.transform).toBe('translate(-3px, -12px)');
  });

  it('al limpiar, el espejo desaparece', () => {
    const ta = document.createElement('textarea');
    ta.value = 'hola cmo';
    document.body.append(ta);
    paintErrors(ta, [{ word: 'cmo', start: 5, end: 8 }]);
    clearPaint(ta);
    expect(document.querySelector('.correctorcillo-mirror')).toBeNull();
  });
});

describe('errores de contexto: subrayado propio, más suave', () => {
  const spell = { word: 'batlla', start: 18, end: 24 };
  const ctx = { word: 'pazo', start: 6, end: 10, kind: 'context' as const, suggestions: ['pasó'] };

  it('en contenteditable usa un segundo highlight y deja los comunes en el de siempre', () => {
    const highlights = new Map<string, { ranges: globalThis.Range[] }>();
    class FakeHighlight { ranges: globalThis.Range[]; constructor(...r: globalThis.Range[]) { this.ranges = r; } }
    vi.stubGlobal('Highlight', FakeHighlight);
    Object.defineProperty(window, 'CSS', { configurable: true, value: { highlights } });
    document.body.innerHTML = `<div id="h" contenteditable="true">y que pazo con la batlla</div>`;
    const host = document.getElementById('h')!;
    paintErrors(host, [ctx, spell]);
    expect(highlights.get('correctorcillo')?.ranges.map(String)).toEqual(['batlla']);
    expect(highlights.get('correctorcillo-contexto')?.ranges.map(String)).toEqual(['pazo']);
    const css = document.getElementById('correctorcillo-style')!.textContent!;
    expect(css).toMatch(/::highlight\(correctorcillo-contexto\)\{[^}]*dotted/);
    expect(css).toMatch(/::highlight\(correctorcillo\)\{[^}]*wavy red/);
    clearPaint(host);
    expect(highlights.size).toBe(0);
    vi.unstubAllGlobals();
  });

  it('en el espejo del textarea el error de contexto lleva su propia clase', () => {
    const ta = document.createElement('textarea');
    ta.value = 'y que pazo con la batlla';
    document.body.append(ta);
    paintErrors(ta, [spell, ctx]);
    const mirror = document.querySelector('.correctorcillo-mirror')!;
    expect([...mirror.querySelectorAll('.correctorcillo-ctx')].map((e) => e.textContent)).toEqual(['pazo']);
    expect([...mirror.querySelectorAll('.correctorcillo-err')].map((e) => e.textContent)).toEqual(['batlla']);
    expect(mirror.textContent).toBe('y que pazo con la batlla');
  });
});

describe('¿ o ¡ faltante: se subraya el signo de cierre con el estilo suave', () => {
  const punct = { word: '?', start: 10, end: 11, kind: 'punct' as const, suggestions: ['¿'], at: 0 };
  const spell = { word: 'estas', start: 5, end: 10 };

  it('en contenteditable va al highlight de contexto, no al de errores comunes', () => {
    const highlights = new Map<string, { ranges: globalThis.Range[] }>();
    class FakeHighlight { ranges: globalThis.Range[]; constructor(...r: globalThis.Range[]) { this.ranges = r; } }
    vi.stubGlobal('Highlight', FakeHighlight);
    Object.defineProperty(window, 'CSS', { configurable: true, value: { highlights } });
    document.body.innerHTML = `<div id="h" contenteditable="true">Cómo estas?</div>`;
    paintErrors(document.getElementById('h')!, [spell, punct]);
    expect(highlights.get('correctorcillo')?.ranges.map(String)).toEqual(['estas']);
    expect(highlights.get('correctorcillo-contexto')?.ranges.map(String)).toEqual(['?']);
    vi.unstubAllGlobals();
  });

  it('en el espejo del textarea el signo lleva la clase suave y el texto queda intacto', () => {
    const ta = document.createElement('textarea');
    ta.value = 'Cómo estas?';
    document.body.append(ta);
    paintErrors(ta, [spell, punct]);
    const mirror = document.querySelector('.correctorcillo-mirror')!;
    expect([...mirror.querySelectorAll('.correctorcillo-ctx')].map((e) => e.textContent)).toEqual(['?']);
    expect(mirror.textContent).toBe('Cómo estas?');
  });
});

describe('coma faltante o sobrante: se subraya el tramo entre palabras con el estilo suave', () => {
  it('en el espejo del textarea el hueco (o la coma) lleva la clase suave, sin pisar las palabras vecinas', () => {
    const ta = document.createElement('textarea');
    ta.value = 'Fui a la tienda pero el, perro';
    document.body.append(ta);
    paintErrors(ta, [
      { word: ' ', start: 15, end: 16, kind: 'coma', suggestions: [', '] },
      { word: ', ', start: 23, end: 25, kind: 'coma', suggestions: [' '] },
    ]);
    const mirror = document.querySelector('.correctorcillo-mirror')!;
    expect([...mirror.querySelectorAll('.correctorcillo-ctx')].map((e) => e.textContent)).toEqual([' ', ', ']);
    expect(mirror.querySelectorAll('.correctorcillo-err')).toHaveLength(0);
    expect(mirror.textContent).toBe('Fui a la tienda pero el, perro');
  });
});
