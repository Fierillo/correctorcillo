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
const learned = { fixes: { 'que pazo': 'pasó', '<s> ola': 'hola' }, accepted: ['el pazo'] };

let store: ReturnType<typeof area>;
let deps: { confirm: Mock<(msg: string) => boolean>; download: Mock<(name: string, json: string) => void> };
beforeEach(async () => {
  document.body.innerHTML = '';
  store = area({ userWords: ['sats', 'Árbol', 'bitcoin'], learned });
  deps = { confirm: vi.fn((_: string) => true), download: vi.fn((_n: string, _j: string) => {}) };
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
    expect(store.data.learned).toEqual({ fixes: { '<s> ola': 'hola' }, accepted: [] });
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
    expect(JSON.parse(json)).toEqual({ version: 1, userWords: ['Árbol', 'bitcoin', 'sats'], learned });
  });

  it('borrar todo pide confirmación; si cancelás no toca nada', async () => {
    deps.confirm.mockReturnValueOnce(false);
    document.querySelector<HTMLButtonElement>('#borrar-todo')!.click();
    await tick();
    expect(store.data.userWords).toHaveLength(3);
    document.querySelector<HTMLButtonElement>('#borrar-todo')!.click();
    await tick();
    expect(deps.confirm).toHaveBeenCalledTimes(2);
    expect(store.data).toEqual({ userWords: [], learned: { fixes: {}, accepted: [] } });
    expect(texts('#palabras')).toEqual([]);
  });
});
