// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startCorrector, type Ports } from '../src/controller';
import { replaceInField } from '../src/replaceField';
import type { Range } from '../src/check';

const ports = (ranges: Range[] = []) => {
  const check = vi.fn(async () => ranges);
  const suggest = vi.fn(async () => ['cómo']);
  const addWord = vi.fn(async () => {});
  return { check, suggest, addWord } satisfies Ports;
};

const painted = () => {
  const paint = vi.fn();
  const clear = vi.fn();
  return { paint, clear };
};

describe('content script: qué revisa y cuándo pinta', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    document.body.innerHTML = '';
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('no revisa ni pinta en campos que no son elegibles', async () => {
    document.body.innerHTML = `
      <input id="pw" type="password">
      <input id="em" type="email">
      <textarea id="ro" readonly></textarea>
      <div class="cm-editor"><textarea id="code"></textarea></div>
      <p id="sent">mensaje enviado</p>
    `;
    const p = ports([{ word: 'cmo', start: 0, end: 3 }]);
    const painter = painted();
    const c = startCorrector(document, p, painter);
    for (const id of ['pw', 'em', 'ro', 'code', 'sent']) {
      const el = document.getElementById(id)!;
      el.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
      if ('value' in el) (el as HTMLInputElement | HTMLTextAreaElement).value = 'cmo ';
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }
    await vi.advanceTimersByTimeAsync(500);
    expect(p.check).not.toHaveBeenCalled();
    expect(painter.paint).not.toHaveBeenCalled();
    c.stop();
  });

  it('tras una pausa en un textarea, pide errores y pinta esos rangos', async () => {
    const ta = document.createElement('textarea');
    document.body.append(ta);
    const ranges = [{ word: 'cmo', start: 5, end: 8 }];
    const p = ports(ranges);
    const painter = painted();
    const c = startCorrector(document, p, painter);
    ta.focus();
    ta.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    ta.value = 'hola cmo ';
    ta.selectionStart = ta.selectionEnd = ta.value.length;
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    expect(p.check).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(300);
    expect(p.check).toHaveBeenCalledTimes(1);
    expect(p.check).toHaveBeenCalledWith('hola cmo ');
    expect(painter.paint).toHaveBeenCalledWith(ta, ranges);
    c.stop();
  });

  it('al perder el foco cancela la revisión pendiente y borra subrayados', async () => {
    const ta = document.createElement('textarea');
    document.body.append(ta);
    const p = ports([{ word: 'cmo', start: 5, end: 8 }]);
    const painter = painted();
    const c = startCorrector(document, p, painter);
    ta.focus();
    ta.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    ta.value = 'hola cmo ';
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    ta.blur();
    await vi.advanceTimersByTimeAsync(500);
    expect(p.check).not.toHaveBeenCalled();
    expect(painter.clear).toHaveBeenCalledWith(ta);
    expect(painter.paint).not.toHaveBeenCalled();
    c.stop();
  });

  it('una revisión que llega tarde, después de perder el foco, no pinta', async () => {
    const ta = document.createElement('textarea');
    document.body.append(ta);
    let release!: (r: Range[]) => void;
    const check = vi.fn(() => new Promise<Range[]>((ok) => { release = ok; }));
    const p = { check, suggest: vi.fn(async () => []), addWord: vi.fn(async () => {}) };
    const painter = painted();
    const c = startCorrector(document, p, painter);
    ta.focus();
    ta.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    ta.value = 'hola cmo ';
    ta.selectionStart = ta.selectionEnd = ta.value.length;
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    await vi.advanceTimersByTimeAsync(300);
    expect(check).toHaveBeenCalledTimes(1);
    ta.blur();
    release([{ word: 'cmo', start: 5, end: 8 }]);
    await Promise.resolve();
    expect(painter.paint).not.toHaveBeenCalled();
    c.stop();
  });

  it('en un contenteditable tampoco revisa si no es editable', async () => {
    document.body.innerHTML = `<div id="h" contenteditable="false">cmo </div>`;
    const p = ports();
    const painter = painted();
    const c = startCorrector(document, p, painter);
    const el = document.getElementById('h')!;
    el.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    el.dispatchEvent(new Event('input', { bubbles: true }));
    await vi.advanceTimersByTimeAsync(500);
    expect(p.check).not.toHaveBeenCalled();
    c.stop();
  });
});

describe('fallos reportados en Brave', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    document.body.innerHTML = '';
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const typed = async (ta: HTMLTextAreaElement, text: string) => {
    ta.value = text;
    ta.selectionStart = ta.selectionEnd = text.length;
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    await vi.advanceTimersByTimeAsync(300);
  };

  // Simula un clic real: el navegador mueve el foco al botón salvo que mousedown haga preventDefault.
  const realClick = (btn: HTMLButtonElement) => {
    const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    btn.dispatchEvent(down);
    if (!down.defaultPrevented) btn.focus();
    btn.click();
  };

  it('elegir una sugerencia del menú reemplaza la palabra en el campo', async () => {
    const ta = document.createElement('textarea');
    document.body.append(ta);
    const p = ports([{ word: 'cmo', start: 5, end: 8 }]);
    const c = startCorrector(document, p, painted());
    ta.focus();
    await typed(ta, 'hola cmo estás');
    document.execCommand = vi.fn((cmd: string, _ui?: boolean, value?: string) => {
      if (cmd !== 'insertText' || typeof value !== 'string') return false;
      const s = ta.selectionStart ?? 0;
      const e = ta.selectionEnd ?? 0;
      ta.value = ta.value.slice(0, s) + value + ta.value.slice(e);
      return true;
    });
    ta.selectionStart = ta.selectionEnd = 6;
    ta.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    await vi.advanceTimersByTimeAsync(0);
    const btn = [...document.querySelectorAll<HTMLButtonElement>('.correctorcillo-menu button')].find((b) => b.textContent === 'cómo')!;
    expect(btn?.textContent).toBe('cómo');
    realClick(btn);
    expect(ta.value).toBe('hola cómo estás');
    c.stop();
  });

  it('cambiar de ventana o pestaña no borra los subrayados del campo enfocado', async () => {
    const ta = document.createElement('textarea');
    document.body.append(ta);
    const painter = painted();
    const c = startCorrector(document, ports([{ word: 'cmo', start: 5, end: 8 }]), painter);
    ta.focus();
    await typed(ta, 'hola cmo ');
    expect(painter.paint).toHaveBeenCalled();
    // Al irse de la ventana, el campo sigue siendo el elemento activo del documento.
    ta.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    expect(painter.clear).not.toHaveBeenCalled();
    c.stop();
  });

  it('mientras escribís, repinta al instante los errores que no tocaste, corridos a su nueva posición', async () => {
    const ta = document.createElement('textarea');
    document.body.append(ta);
    const painter = painted();
    const c = startCorrector(document, ports([{ word: 'cmo', start: 5, end: 8 }]), painter);
    ta.focus();
    await typed(ta, 'hola cmo ');
    painter.paint.mockClear();
    ta.value = 'ay hola cmo ';
    ta.selectionStart = ta.selectionEnd = 3;
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    expect(painter.paint).toHaveBeenLastCalledWith(ta, [{ word: 'cmo', start: 8, end: 11 }]);
    c.stop();
  });

  it('si editás dentro de la palabra marcada, deja de subrayarla hasta la próxima revisión', async () => {
    const ta = document.createElement('textarea');
    document.body.append(ta);
    const painter = painted();
    const c = startCorrector(document, ports([{ word: 'cmo', start: 5, end: 8 }]), painter);
    ta.focus();
    await typed(ta, 'hola cmo ');
    ta.value = 'hola como ';
    ta.selectionStart = ta.selectionEnd = 7;
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    expect(painter.paint).toHaveBeenLastCalledWith(ta, []);
    c.stop();
  });

  it('si el editor reconstruye su DOM sin evento input, vuelve a pintar los errores', async () => {
    document.body.innerHTML = '<div id="ed" contenteditable="true">hola cmo </div>';
    const ed = document.getElementById('ed')!;
    const painter = painted();
    const c = startCorrector(document, ports([{ word: 'cmo', start: 5, end: 8 }]), painter);
    ed.focus();
    ed.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    await vi.advanceTimersByTimeAsync(300);
    expect(painter.paint).toHaveBeenCalledTimes(1);
    ed.replaceChildren(document.createTextNode('hola cmo '));
    await vi.advanceTimersByTimeAsync(0);
    expect(painter.paint).toHaveBeenCalledTimes(2);
    expect(painter.paint).toHaveBeenLastCalledWith(ed, [{ word: 'cmo', start: 5, end: 8 }]);
    c.stop();
  });
});

describe('editores que no avisan con input (X, Discord)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    document.body.innerHTML = '';
  });
  afterEach(() => vi.useRealTimers());

  it('si el texto cambia sin evento input, igual lo revisa tras la pausa', async () => {
    document.body.innerHTML = '<div id="ed" contenteditable="true">hola</div>';
    const ed = document.getElementById('ed')!;
    const p = ports([]);
    const c = startCorrector(document, p, painted());
    ed.focus();
    ed.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    await vi.advanceTimersByTimeAsync(300);
    p.check.mockClear();
    ed.firstChild!.textContent = 'hola cansion';
    await vi.advanceTimersByTimeAsync(300);
    expect(p.check).toHaveBeenCalledWith('hola cansion');
    c.stop();
  });
});

describe('replaceInField', () => {
  it('no toca el campo si el texto cambió desde que se marcó el error', () => {
    const ta = document.createElement('textarea');
    ta.value = 'hola como estás';
    document.body.append(ta);
    const exec = vi.fn();
    document.execCommand = exec;
    expect(replaceInField(ta, 5, 'cmo', 'cómo')).toBe(false);
    expect(ta.value).toBe('hola como estás');
    expect(exec).not.toHaveBeenCalled();
  });

  it('si el texto sigue igual, selecciona la palabra e inserta la sugerencia', () => {
    const ta = document.createElement('textarea');
    ta.value = 'hola cmo estás';
    document.body.append(ta);
    const exec = vi.fn((cmd: string, _ui?: boolean, value?: string) => {
      if (cmd !== 'insertText' || typeof value !== 'string') return false;
      const start = ta.selectionStart ?? 0;
      const end = ta.selectionEnd ?? 0;
      ta.value = ta.value.slice(0, start) + value + ta.value.slice(end);
      return true;
    });
    document.execCommand = exec;
    expect(replaceInField(ta, 5, 'cmo', 'cómo')).toBe(true);
    expect(exec).toHaveBeenCalledWith('insertText', false, 'cómo');
    expect(ta.value).toBe('hola cómo estás');
  });

  it('respeta la mayúscula de la palabra original al insertar', () => {
    const ta = document.createElement('textarea');
    ta.value = 'Cmo va';
    document.body.append(ta);
    const exec = vi.fn((cmd: string, _ui?: boolean, value?: string) => {
      if (cmd !== 'insertText' || typeof value !== 'string') return false;
      const start = ta.selectionStart ?? 0;
      const end = ta.selectionEnd ?? 0;
      ta.value = ta.value.slice(0, start) + value + ta.value.slice(end);
      return true;
    });
    document.execCommand = exec;
    expect(replaceInField(ta, 0, 'Cmo', 'cómo')).toBe(true);
    expect(exec).toHaveBeenCalledWith('insertText', false, 'Cómo');
  });
  it('con at no reemplaza: deja el cursor en at e inserta el signo (textarea)', () => {
    const ta = document.createElement('textarea');
    ta.value = 'Hola. Cómo estás?';
    document.body.append(ta);
    const exec = vi.fn((cmd: string, _ui?: boolean, value?: string) => {
      if (cmd !== 'insertText' || typeof value !== 'string') return false;
      ta.value = ta.value.slice(0, ta.selectionStart ?? 0) + value + ta.value.slice(ta.selectionEnd ?? 0);
      return true;
    });
    document.execCommand = exec;
    expect(replaceInField(ta, 16, '?', '¿', 6)).toBe(true);
    expect(exec).toHaveBeenCalledWith('insertText', false, '¿');
    expect(ta.value).toBe('Hola. ¿Cómo estás?');
  });

  it('con at en un contenteditable inserta con la selección colapsada en at', () => {
    document.body.innerHTML = '<div id="ed" contenteditable="true">Hola. <b>Cómo</b> estás?</div>';
    const ed = document.getElementById('ed')!;
    let at: [Node | null, number] = [null, -1];
    const exec = vi.fn((cmd: string, _ui?: boolean, value?: string) => {
      const sel = document.getSelection()!;
      if (cmd !== 'insertText' || value !== '¿' || !sel.isCollapsed) return false;
      at = [sel.anchorNode, sel.anchorOffset];
      return true;
    });
    document.execCommand = exec;
    expect(replaceInField(ed, 16, '?', '¿', 6)).toBe(true);
    const [node, offset] = at;
    expect(node!.textContent!.slice(offset)).toMatch(/^Cómo|^$/);
  });
});

describe('contexto y aprendizaje desde el menú', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    document.body.innerHTML = '';
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const setup = async (text: string, ranges: Range[]) => {
    const ta = document.createElement('textarea');
    document.body.append(ta);
    const p = { ...ports(ranges), learn: vi.fn(async () => {}), accept: vi.fn(async () => {}) };
    const c = startCorrector(document, p, painted());
    ta.focus();
    ta.value = text;
    ta.selectionStart = ta.selectionEnd = text.length;
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    await vi.advanceTimersByTimeAsync(300);
    document.execCommand = vi.fn((cmd: string, _ui?: boolean, value?: string) => {
      if (cmd !== 'insertText' || typeof value !== 'string') return false;
      const s = ta.selectionStart ?? 0;
      ta.value = ta.value.slice(0, s) + value + ta.value.slice(ta.selectionEnd ?? 0);
      return true;
    });
    return { ta, p, c };
  };
  const openAt = async (ta: HTMLTextAreaElement, offset: number) => {
    ta.selectionStart = ta.selectionEnd = offset;
    ta.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    await vi.advanceTimersByTimeAsync(0);
    return [...document.querySelectorAll<HTMLButtonElement>('.correctorcillo-menu button')];
  };
  const ctx: Range = { word: 'pazo', start: 6, end: 10, kind: 'context', suggestions: ['pasó', 'paso'] };

  it('un error de contexto ofrece sus propias sugerencias, sin pedir otras al corrector', async () => {
    const { ta, p, c } = await setup('y que pazo con', [ctx]);
    const items = await openAt(ta, 8);
    expect(items.map((b) => b.textContent)).toEqual(['pasó', 'paso', 'No marcar acá']);
    expect(p.suggest).not.toHaveBeenCalled();
    c.stop();
  });

  it('elegir una sugerencia reemplaza y aprende el par (anterior, palabra → elegida)', async () => {
    const { ta, p, c } = await setup('y que pazo con', [ctx]);
    const items = await openAt(ta, 8);
    items.find((b) => b.textContent === 'pasó')!.click();
    expect(ta.value).toBe('y que pasó con');
    expect(p.learn).toHaveBeenCalledWith('que', 'pazo', 'pasó', 'context');
    c.stop();
  });

  it('también aprende al corregir un error común; sin palabra anterior usa el inicio de oración', async () => {
    const { ta, p, c } = await setup('cmo estás', [{ word: 'cmo', start: 0, end: 3 }]);
    const items = await openAt(ta, 1);
    items.find((b) => b.textContent === 'cómo')!.click();
    expect(p.learn).toHaveBeenCalledWith('<s>', 'cmo', 'cómo');
    c.stop();
  });

  it('«No marcar acá» acepta el par y vuelve a revisar, sin tocar el diccionario', async () => {
    const { ta, p, c } = await setup('y que pazo con', [ctx]);
    const items = await openAt(ta, 8);
    p.check.mockClear();
    items.at(-1)!.click();
    await vi.advanceTimersByTimeAsync(300);
    expect(p.accept).toHaveBeenCalledWith('que', 'pazo');
    expect(p.addWord).not.toHaveBeenCalled();
    expect(p.check).toHaveBeenCalled();
    c.stop();
  });

  it('un ¿ faltante ofrece insertarlo al inicio de la oración, sin pedir sugerencias ni aprender', async () => {
    const punct: Range = { word: '?', start: 16, end: 17, kind: 'punct', suggestions: ['¿'], at: 6 };
    const { ta, p, c } = await setup('Hola. Cómo estás?', [punct]);
    const items = await openAt(ta, 17);
    expect(items.map((b) => b.textContent)).toEqual(['Abrir la pregunta con «¿»']);
    expect(p.suggest).not.toHaveBeenCalled();
    items[0].click();
    expect(ta.value).toBe('Hola. ¿Cómo estás?');
    expect(p.learn).not.toHaveBeenCalled();
    c.stop();
  });

  it('una coma faltante o sobrante se corrige reemplazando el tramo entre palabras, sin pedir sugerencias ni aprender', async () => {
    const missing: Range = { word: ' ', start: 15, end: 16, kind: 'coma', suggestions: [', '] };
    const { ta, p, c } = await setup('Fui a la tienda pero no.', [missing]);
    const items = await openAt(ta, 16);
    expect(items.map((b) => b.textContent)).toEqual(['Agregar coma']);
    items[0].click();
    expect(ta.value).toBe('Fui a la tienda, pero no.');
    expect(p.suggest).not.toHaveBeenCalled();
    expect(p.learn).not.toHaveBeenCalled();
    c.stop();

    const extra: Range = { word: ', ', start: 2, end: 4, kind: 'coma', suggestions: [' '] };
    const s2 = await setup('El, perro come.', [extra]);
    const items2 = await openAt(s2.ta, 3);
    expect(items2.map((b) => b.textContent)).toEqual(['Quitar coma']);
    items2[0].click();
    expect(s2.ta.value).toBe('El perro come.');
    expect(s2.p.suggest).not.toHaveBeenCalled();
    expect(s2.p.learn).not.toHaveBeenCalled();
    s2.c.stop();
  });

  it('un error común con sugerencia aprendida la muestra primero, antes que las del corrector', async () => {
    const { ta, c } = await setup('la cmo', [{ word: 'cmo', start: 3, end: 6, suggestions: ['como'] }]);
    const items = await openAt(ta, 4);
    expect(items.map((b) => b.textContent)).toEqual(['como', 'cómo', 'Agregar al diccionario']);
    c.stop();
  });
});

describe('aprendizaje de typos y bigramas desde el campo', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    document.body.innerHTML = '';
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const setup = async (text: string, ranges: Range[]) => {
    const ta = document.createElement('textarea');
    document.body.append(ta);
    const p = { ...ports(ranges), learn: vi.fn(async () => {}), observe: vi.fn(async (_pairs: Record<string, number>) => {}) };
    const c = startCorrector(document, p, painted());
    ta.focus();
    ta.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    ta.value = text;
    ta.selectionStart = ta.selectionEnd = text.length;
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    await vi.advanceTimersByTimeAsync(300);
    document.execCommand = vi.fn((cmd: string, _ui?: boolean, value?: string) => {
      if (cmd !== 'insertText' || typeof value !== 'string') return false;
      const s = ta.selectionStart ?? 0;
      ta.value = ta.value.slice(0, s) + value + ta.value.slice(ta.selectionEnd ?? 0);
      return true;
    });
    return { ta, p, c };
  };

  it('al elegir una sugerencia de ortografía, aprende el typo (palabra → elegida)', async () => {
    const { ta, p, c } = await setup('cmo estás', [{ word: 'cmo', start: 0, end: 3 }]);
    ta.selectionStart = ta.selectionEnd = 1;
    ta.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    await vi.advanceTimersByTimeAsync(0);
    const items = [...document.querySelectorAll<HTMLButtonElement>('.correctorcillo-menu button')];
    items.find((b) => b.textContent === 'cómo')!.click();
    expect(p.learn).toHaveBeenCalledWith('<s>', 'cmo', 'cómo');
    c.stop();
  });

  it('tras una revisión estable, registra solo los pares de palabras sin error ortográfico', async () => {
    const { p, c } = await setup('hola xyzz cruel', [{ word: 'xyzz', start: 5, end: 9 }]);
    expect(p.observe).toHaveBeenCalledTimes(1);
    expect(p.observe).toHaveBeenCalledWith({ '<s> hola': 1 });
    c.stop();
  });

  it('no infla conteos: al tipear otra palabra solo suma los pares nuevos, y el mismo texto no se recuenta', async () => {
    const ranges: Range[] = [];
    const { ta, p, c } = await setup('hola mundo', ranges);
    expect(p.observe).toHaveBeenCalledTimes(1);
    expect(p.observe).toHaveBeenCalledWith({ '<s> hola': 1, 'hola mundo': 1 });
    p.observe.mockClear();
    p.check.mockResolvedValue([]);
    ta.value = 'hola mundo cruel';
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    await vi.advanceTimersByTimeAsync(300);
    expect(p.observe).toHaveBeenCalledTimes(1);
    expect(p.observe).toHaveBeenCalledWith({ 'mundo cruel': 1 });
    p.observe.mockClear();
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    await vi.advanceTimersByTimeAsync(300);
    expect(p.observe).not.toHaveBeenCalled();
    c.stop();
  });

  it('al solo enfocar un campo con texto, no observa bigramas', async () => {
    const ta = document.createElement('textarea');
    ta.value = 'hola mundo';
    document.body.append(ta);
    const p = { ...ports([]), observe: vi.fn(async (_pairs: Record<string, number>) => {}) };
    const c = startCorrector(document, p, painted());
    ta.focus();
    ta.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    await vi.advanceTimersByTimeAsync(300);
    expect(p.check).toHaveBeenCalled();
    expect(p.observe).not.toHaveBeenCalled();
    c.stop();
  });

  it('borrar y volver a escribir el mismo par no vuelve a sumar bigramas', async () => {
    const { ta, p, c } = await setup('hola mundo', []);
    expect(p.observe).toHaveBeenCalledWith({ '<s> hola': 1, 'hola mundo': 1 });
    p.observe.mockClear();
    p.check.mockResolvedValue([]);
    ta.value = 'hola';
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    await vi.advanceTimersByTimeAsync(300);
    p.observe.mockClear();
    ta.value = 'hola mundo';
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    await vi.advanceTimersByTimeAsync(300);
    expect(p.observe).not.toHaveBeenCalled();
    c.stop();
  });

  it('no registra bigramas de un par marcado como error de contexto', async () => {
    const { p, c } = await setup('y que pazo con', [{ word: 'pazo', start: 6, end: 10, kind: 'context', suggestions: ['pasó'] }]);
    expect(p.observe).toHaveBeenCalledTimes(1);
    const added = p.observe.mock.calls[0][0] as Record<string, number>;
    expect(added).not.toHaveProperty('que pazo');
    expect(added).not.toHaveProperty('pazo con');
    c.stop();
  });

  it('al elegir una sugerencia de contexto, avisa que es de contexto y no un typo', async () => {
    const ta = document.createElement('textarea');
    document.body.append(ta);
    const ctx = { word: 'pazo', start: 6, end: 10, kind: 'context' as const, suggestions: ['pasó', 'paso'] };
    const p = { ...ports([ctx]), learn: vi.fn(async () => {}), observe: vi.fn(async (_pairs: Record<string, number>) => {}) };
    const c = startCorrector(document, p, painted());
    ta.focus();
    ta.value = 'y que pazo con';
    ta.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    await vi.advanceTimersByTimeAsync(300);
    document.execCommand = vi.fn((cmd: string, _ui?: boolean, value?: string) => {
      if (cmd !== 'insertText' || typeof value !== 'string') return false;
      const s = ta.selectionStart ?? 0;
      ta.value = ta.value.slice(0, s) + value + ta.value.slice(ta.selectionEnd ?? 0);
      return true;
    });
    ta.selectionStart = ta.selectionEnd = 8;
    ta.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    await vi.advanceTimersByTimeAsync(0);
    [...document.querySelectorAll<HTMLButtonElement>('.correctorcillo-menu button')].find((b) => b.textContent === 'pasó')!.click();
    expect(p.learn).toHaveBeenCalledWith('que', 'pazo', 'pasó', 'context');
    c.stop();
  });
});
