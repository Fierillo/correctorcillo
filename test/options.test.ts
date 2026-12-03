// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { startOptions, type Area } from '../src/options';

const area = (initial: Record<string, unknown>): Area & { data: Record<string, unknown> } => {
  const a = {
    data: structuredClone(initial),
    get: async (k: string) => ({ [k]: structuredClone(a.data[k]) }),
    set: async (items: Record<string, unknown>) => { Object.assign(a.data, structuredClone(items)); },
  };
  return a;
};
const tick = () => new Promise((r) => setTimeout(r, 0));
const texts = (sel: string) => [...document.querySelectorAll(`${sel} li .texto`)].map((e) => e.textContent);
const status = () => document.querySelector('[role="status"]')!.textContent;
const learned = { fixes: { 'que pazo': 'pasó', '<s> ola': 'hola' }, accepted: ['el pazo'], typos: {}, bigrams: {} };

let store: ReturnType<typeof area>;
let deps: { confirm: Mock<(msg: string) => boolean>; download: Mock<(name: string, json: string) => void> };
beforeEach(async () => {
  document.body.innerHTML = '';
  store = area({ userWords: ['sats', 'Árbol', 'bitcoin'], learned });
  deps = { confirm: vi.fn(() => true), download: vi.fn(() => {}) };
  await startOptions(document, store, deps);
});

describe('página de opciones', () => {
  it('muestra mis palabras ordenadas y lo aprendido legible', () => {
    expect(texts('#palabras')).toEqual(['Árbol', 'bitcoin', 'sats']);
    expect(texts('#correcciones')).toEqual(['inicio de oración ola → hola', 'que pazo → pasó']);
    expect(texts('#aceptados')).toEqual(['el pazo']);
  });

  it('el filtro achica la lista mientras escribís', () => {
    const f = document.querySelector<HTMLInputElement>('#filtro')!;
    f.value = 'arb';
    f.dispatchEvent(new Event('input', { bubbles: true }));
    expect(texts('#palabras')).toEqual(['Árbol']);
  });

  it('borrar una palabra la saca de la lista y del almacenamiento', async () => {
    document.querySelector<HTMLButtonElement>('#palabras button[aria-label="Borrar «sats»"]')!.click();
    await tick();
    expect(texts('#palabras')).toEqual(['Árbol', 'bitcoin']);
    expect(store.data.userWords).toEqual(['Árbol', 'bitcoin']);
  });

  it('borrar una corrección o un par aceptado escribe lo aprendido', async () => {
    document.querySelector<HTMLButtonElement>('#correcciones button[aria-label="Borrar «que pazo → pasó»"]')!.click();
    await tick();
    document.querySelector<HTMLButtonElement>('#aceptados button')!.click();
    await tick();
    expect(store.data.learned).toEqual({ fixes: { '<s> ola': 'hola' }, accepted: [], typos: {}, bigrams: {} });
    expect(texts('#correcciones')).toEqual(['inicio de oración ola → hola']);
    expect(texts('#aceptados')).toEqual([]);
  });

  it('agregar a mano: suma una palabra válida y avisa si no vale', async () => {
    const input = document.querySelector<HTMLInputElement>('#nueva')!;
    const form = input.form!;
    input.value = ' nodo ';
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    await tick();
    expect(store.data.userWords).toEqual(['sats', 'Árbol', 'bitcoin', 'nodo']);
    expect(input.value).toBe('');
    input.value = 'no vale';
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    await tick();
    expect(status()).toMatch(/no se agregó/i);
    expect(store.data.userWords).toHaveLength(4);
  });

  const importFile = async (content: string) => {
    const input = document.querySelector<HTMLInputElement>('#importar')!;
    Object.defineProperty(input, 'files', { configurable: true, value: [new File([content], 'x.json')] });
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await tick();
    await tick();
  };

  it('importar combina con lo que hay', async () => {
    await importFile(JSON.stringify({ version: 1, userWords: ['nodo', 'sats'], learned: { fixes: { 'la caza': 'casa' }, accepted: [] } }));
    expect(store.data.userWords).toEqual(['sats', 'Árbol', 'bitcoin', 'nodo']);
    expect((store.data.learned as typeof learned).fixes).toEqual({ ...learned.fixes, 'la caza': 'casa' });
    expect(texts('#palabras')).toContain('nodo');
    expect(status()).toMatch(/importad/i);
  });

  it('importar basura muestra un error visible y no toca nada', async () => {
    const before = structuredClone(store.data);
    await importFile('esto no es json');
    expect(status()).toMatch(/no se pudo importar/i);
    await importFile(JSON.stringify({ userWords: ['no vale'] }));
    expect(status()).toMatch(/palabra no válida/i);
    expect(store.data).toEqual(before);
  });

  it('exportar descarga {version, userWords, learned}', () => {
    document.querySelector<HTMLButtonElement>('#exportar')!.click();
    const [name, json] = deps.download.mock.calls[0];
    expect(name).toMatch(/\.json$/);
    expect(JSON.parse(json)).toEqual({ version: 2, userWords: ['Árbol', 'bitcoin', 'sats'], learned });
  });

  it('borrar todo pide confirmación; si cancelás no toca nada', async () => {
    deps.confirm.mockReturnValueOnce(false);
    document.querySelector<HTMLButtonElement>('#borrar-todo')!.click();
    await tick();
    expect(store.data.userWords).toHaveLength(3);
    document.querySelector<HTMLButtonElement>('#borrar-todo')!.click();
    await tick();
    expect(deps.confirm).toHaveBeenCalledTimes(2);
    expect(store.data).toEqual({ userWords: [], learned: { fixes: {}, accepted: [], typos: {}, bigrams: {} } });
    expect(texts('#palabras')).toEqual([]);
  });

  it('importar un archivo viejo no rompe; uno nuevo suma typo y bigramas', async () => {
    await importFile(JSON.stringify({ version: 1, userWords: [], learned: { fixes: {}, accepted: [] } }));
    expect(status()).toMatch(/importad/i);
    await importFile(JSON.stringify({
      version: 1,
      userWords: [],
      learned: { fixes: {}, accepted: [], typos: { cmo: { 'cómo': 2 } }, bigrams: { 'hola mundo': 3 } },
    }));
    const l = store.data.learned as { typos: Record<string, Record<string, number>>; bigrams: Record<string, number> };
    expect(l.typos).toEqual({ cmo: { 'cómo': 2 } });
    expect(l.bigrams).toEqual({ 'hola mundo': 3 });
  });

  it('muestra cuántos typo y bigramas hay y permite borrarlos por sección', async () => {
    document.body.innerHTML = '';
    store = area({
      userWords: [],
      learned: { fixes: {}, accepted: [], typos: { cmo: { 'cómo': 2 }, tenes: { tenés: 1 } }, bigrams: { 'hola mundo': 3 } },
    });
    await startOptions(document, store, deps);
    expect(document.querySelector('#typos')!.textContent).toMatch(/2/);
    expect(document.querySelector('#bigramas')!.textContent).toMatch(/1/);
    document.querySelector<HTMLButtonElement>('#borrar-typos')!.click();
    await tick();
    expect((store.data.learned as { typos: object; bigrams: object }).typos).toEqual({});
    expect((store.data.learned as { typos: object; bigrams: object }).bigrams).toEqual({ 'hola mundo': 3 });
    expect(document.querySelector('#typos')!.textContent).toMatch(/0/);
    document.querySelector<HTMLButtonElement>('#borrar-bigramas')!.click();
    await tick();
    expect((store.data.learned as { typos: object; bigrams: object }).bigrams).toEqual({});
  });

  it('el mensaje de importación menciona typo y bigramas', async () => {
    await importFile(JSON.stringify({
      version: 2,
      userWords: [],
      learned: { fixes: {}, accepted: [], typos: { cmo: { 'cómo': 2 } }, bigrams: { 'hola mundo': 3 } },
    }));
    expect(status()).toMatch(/typo/i);
    expect(status()).toMatch(/bigrama/i);
  });
});

describe('editar una palabra de mi diccionario', () => {
  it('se cambia ahí mismo y se guarda; no acepta inválidas ni repetidas', async () => {
    const store: Record<string, unknown> = { userWords: ['Fierilo', 'sats'] };
    const area = { get: async (k: string) => ({ [k]: store[k] }), set: async (o: Record<string, unknown>) => void Object.assign(store, o) };
    document.body.innerHTML = '';
    await startOptions(document, area, { confirm: () => true, download: () => {} });
    const li = () => [...document.querySelectorAll('#palabras li')].find((l) => l.textContent?.includes('Fierilo'))!;
    (li().querySelector('.editar') as HTMLButtonElement).click();
    const input = document.querySelector<HTMLInputElement>('#palabras .edicion')!;
    input.value = 'sats';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    await new Promise((r) => setTimeout(r, 5));
    expect(document.querySelector('.estado')!.textContent).toContain('ya está');
    input.value = 'Fierillo';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    await new Promise((r) => setTimeout(r, 5));
    expect(store.userWords).toEqual(['Fierillo', 'sats']);
    expect(document.querySelector('#palabras h2')!.textContent).toBe('Mi diccionario (2 palabras)');
  });
});

describe('mi diccionario con muchas palabras', () => {
  it('muestra de a 10, pasa de página y busca', async () => {
    const many = Array.from({ length: 45 }, (_, i) => `palabra${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + Math.floor(i / 26))}`);
    const store: Record<string, unknown> = { userWords: many };
    const area = { get: async (k: string) => ({ [k]: store[k] }), set: async (o: Record<string, unknown>) => void Object.assign(store, o) };
    document.body.innerHTML = '';
    await startOptions(document, area, { confirm: () => true, download: () => {} });
    const items = () => document.querySelectorAll('#palabras ul li').length;
    expect(items()).toBe(10);
    expect(document.querySelector('#pagina')!.textContent).toContain('1–10 de 45');
    for (let i = 0; i < 4; i++) (document.querySelector('#siguiente') as HTMLButtonElement).click();
    expect(items()).toBe(5);
    expect((document.querySelector('#siguiente') as HTMLButtonElement).disabled).toBe(true);
    const f = document.querySelector<HTMLInputElement>('#filtro')!;
    f.value = 'palabraab';
    f.dispatchEvent(new Event('input'));
    expect(items()).toBe(1);
    expect((document.querySelector('.paginas') as HTMLElement).hidden).toBe(true);
    f.value = 'zzz';
    f.dispatchEvent(new Event('input'));
    expect(document.querySelector('#palabras ul')!.textContent).toContain('No hay palabras con «zzz»');
  });
});

describe('borrar varias palabras a la vez', () => {
  it('se marcan (también todas las de la página), se confirma y se borran juntas', async () => {
    const many = Array.from({ length: 15 }, (_, i) => `palabra${String.fromCharCode(97 + i)}`);
    const store: Record<string, unknown> = { userWords: many };
    const area = { get: async (k: string) => ({ [k]: store[k] }), set: async (o: Record<string, unknown>) => void Object.assign(store, o) };
    const confirm = vi.fn(() => true);
    document.body.innerHTML = '';
    await startOptions(document, area, { confirm, download: () => {} });
    const del = () => document.querySelector<HTMLButtonElement>('#borrar-seleccionadas')!;
    expect(del().disabled).toBe(true);
    const all = document.querySelector<HTMLInputElement>('#todas')!;
    all.checked = true;
    all.dispatchEvent(new Event('change'));
    expect(del().textContent).toBe('Borrar seleccionadas (10)');
    (document.querySelector('#siguiente') as HTMLButtonElement).click();
    const box = document.querySelector<HTMLInputElement>('#palabras li .marca')!;
    box.checked = true;
    box.dispatchEvent(new Event('change'));
    expect(del().textContent).toBe('Borrar seleccionadas (11)');
    del().click();
    await new Promise((r) => setTimeout(r, 5));
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('¿Borrar 11 palabras'));
    expect(store.userWords).toEqual(['palabral', 'palabram', 'palabran', 'palabrao']);
    expect(document.querySelector('.estado')!.textContent).toBe('Borradas 11 palabras.');
  });
});
