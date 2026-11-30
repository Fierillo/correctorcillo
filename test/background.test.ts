import { beforeAll, describe, expect, it, vi } from 'vitest';

// chrome falso: storage responde con demora, como el real, y avisa cambios después de escribir.
type Listener = (...args: any[]) => any;
const data: Record<string, unknown> = { userWords: ['sats'], learned: { fixes: {}, accepted: [] } };
const onChanged: Listener[] = [];
const onMessage: Listener[] = [];
const onClicked: Listener[] = [];
const later = <T>(v: T) => new Promise<T>((r) => setTimeout(() => r(v), 5));
const toOffscreen = vi.fn(async (_m: unknown) => ({ ok: true, type: 'check', ranges: [] }));
const openOptionsPage = vi.fn(async () => {});

const fakeChrome = {
  runtime: {
    getURL: (p: string) => p,
    sendMessage: toOffscreen,
    onMessage: { addListener: (cb: Listener) => onMessage.push(cb) },
    onInstalled: { addListener: () => {} },
    onStartup: { addListener: () => {} },
    getContexts: async () => [{ contextType: 'OFFSCREEN_DOCUMENT' }],
    openOptionsPage,
  },
  offscreen: { createDocument: async () => {} },
  action: { onClicked: { addListener: (cb: Listener) => onClicked.push(cb) } },
  storage: {
    local: {
      get: (k: string) => later({ [k]: structuredClone(data[k]) }),
      set: async (items: Record<string, unknown>) => {
        Object.assign(data, structuredClone(items));
        const changes = Object.fromEntries(Object.entries(items).map(([k, v]) => [k, { newValue: v }]));
        setTimeout(() => onChanged.forEach((cb) => cb(changes, 'local')), 1);
      },
    },
    onChanged: { addListener: (cb: Listener) => onChanged.push(cb) },
  },
};

const send = (msg: object) =>
  new Promise((resolve) => {
    for (const cb of onMessage) if (cb(msg, {}, resolve) === true) return;
    resolve(undefined);
  });

// Lo que la página de opciones escribe y el aviso de cambio que dispara.
const optionsWrite = async (items: Record<string, unknown>) => {
  await fakeChrome.storage.local.set(items);
  await new Promise((r) => setTimeout(r, 2));
};

beforeAll(async () => {
  vi.stubGlobal('chrome', fakeChrome);
  await import('../src/background');
  await new Promise((r) => setTimeout(r, 20));
});

const lastCheck = () => toOffscreen.mock.calls.at(-1)![0] as { userWords: string[]; learned: unknown };

describe('background: lo que cambia la página de opciones llega al próximo chequeo', () => {
  it('palabras borradas o agregadas desde opciones se usan en el chequeo siguiente', async () => {
    await send({ type: 'check', text: 'hola' });
    expect(lastCheck().userWords).toEqual(['sats']);
    await optionsWrite({ userWords: ['bitcoin'] });
    await send({ type: 'check', text: 'hola' });
    expect(lastCheck().userWords).toEqual(['bitcoin']);
    await optionsWrite({ userWords: [] });
    await send({ type: 'check', text: 'hola' });
    expect(lastCheck().userWords).toEqual([]);
  });

  it('lo aprendido que cambia en opciones también llega al chequeo siguiente', async () => {
    const learned = { fixes: { 'que pazo': 'pasó' }, accepted: ['el pazo'] };
    await optionsWrite({ learned });
    await send({ type: 'check', text: 'hola' });
    expect(lastCheck().learned).toEqual(learned);
  });

  it('el ícono de la barra abre la página de opciones', () => {
    expect(onClicked).toHaveLength(1);
    onClicked[0]();
    expect(openOptionsPage).toHaveBeenCalled();
  });

  it('el pedido de sugerencias también lleva las palabras del diccionario propio', async () => {
    await optionsWrite({ userWords: ['Fierillo'] });
    await send({ type: 'suggest', word: 'Fierilo' });
    expect(toOffscreen.mock.calls.at(-1)![0]).toEqual({
      target: 'offscreen',
      type: 'suggest',
      word: 'Fierilo',
      userWords: ['Fierillo'],
    });
  });
});
