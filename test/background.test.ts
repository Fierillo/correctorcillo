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
    const learned = { fixes: { 'que pazo': 'pasó' }, accepted: ['el pazo'], typos: {}, bigrams: {} };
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
      learned: expect.objectContaining({ typos: expect.any(Object), bigrams: expect.any(Object) }),
      lang: 'es',
    });
  });

  it('el idioma elegido en las opciones viaja con cada pedido', async () => {
    await optionsWrite({ idioma: 'pt' });
    await send({ type: 'check', text: 'voce' });
    expect(toOffscreen.mock.calls.at(-1)![0]).toMatchObject({ type: 'check', lang: 'pt' });
    await optionsWrite({ idioma: 'es' });
  });

  it('el pedido de sugerencias también lleva lo aprendido (typos y bigramas)', async () => {
    const learned = { fixes: {}, accepted: [], typos: { cmo: { 'cómo': 2 } }, bigrams: { 'hola mundo': 3 } };
    await optionsWrite({ learned });
    await send({ type: 'suggest', word: 'cmo' });
    expect(toOffscreen.mock.calls.at(-1)![0]).toMatchObject({
      target: 'offscreen',
      type: 'suggest',
      word: 'cmo',
      learned,
    });
  });

  it('al aprender una corrección de typo, suma el conteo en lo guardado', async () => {
    await optionsWrite({ learned: { fixes: {}, accepted: [], typos: {}, bigrams: {} } });
    await send({ type: 'learn', prev: '<s>', word: 'cmo', choice: 'cómo' });
    await send({ type: 'learn', prev: 'que', word: 'cmo', choice: 'cómo' });
    const stored = data.learned as { typos: Record<string, Record<string, number>> };
    expect(stored.typos.cmo).toEqual({ 'cómo': 2 });
  });

  it('observe suma bigramas en cadena, sin pisar una escritura anterior', async () => {
    await optionsWrite({ learned: { fixes: {}, accepted: [], typos: {}, bigrams: {} } });
    const a = send({ type: 'observe', additions: { 'hola mundo': 1 } });
    const b = send({ type: 'observe', additions: { 'hola mundo': 1, 'mundo cruel': 2 } });
    await Promise.all([a, b]);
    const stored = data.learned as { bigrams: Record<string, number> };
    expect(stored.bigrams).toEqual({ 'hola mundo': 2, 'mundo cruel': 2 });
  });

  it('si storage.set falla, el chequeo y el aprendizaje siguientes siguen andando', async () => {
    await optionsWrite({ learned: { fixes: {}, accepted: [], typos: {}, bigrams: {} } });
    const realSet = fakeChrome.storage.local.set;
    let failed = false;
    fakeChrome.storage.local.set = async (items: Record<string, unknown>) => {
      if (!failed && items.learned) {
        failed = true;
        throw new Error('quota');
      }
      return realSet(items);
    };
    await send({ type: 'learn', prev: '<s>', word: 'cmo', choice: 'cómo' });
    await send({ type: 'check', text: 'hola' });
    expect(lastCheck().learned).toBeDefined();
    fakeChrome.storage.local.set = realSet;
    await send({ type: 'learn', prev: '<s>', word: 'cmo', choice: 'cómo' });
    const stored = data.learned as { typos?: Record<string, Record<string, number>> };
    expect(stored.typos?.cmo?.['cómo']).toBeGreaterThanOrEqual(1);
  });

  it('una corrección de contexto no se guarda como typo; una ortográfica sí', async () => {
    await optionsWrite({ learned: { fixes: {}, accepted: [], typos: {}, bigrams: {} } });
    await send({ type: 'learn', prev: 'que', word: 'pazo', choice: 'pasó', kind: 'context' });
    let stored = data.learned as { fixes?: object; typos?: object; bigrams?: object };
    expect(stored.fixes).toEqual({ 'que pazo': 'pasó' });
    expect(stored.typos).toEqual({});
    await send({ type: 'learn', prev: '<s>', word: 'cmo', choice: 'cómo' });
    stored = data.learned as typeof stored;
    expect(stored.typos).toEqual({ cmo: { 'cómo': 1 } });
  });

  it('observe no acepta más pares que el tope por llamada', async () => {
    await optionsWrite({ learned: { fixes: {}, accepted: [], typos: {}, bigrams: {} } });
    const { MAX_ADDITIONS } = await import('../src/learned');
    const additions: Record<string, number> = {};
    for (let i = 0; i < MAX_ADDITIONS + 20; i++) {
      additions[`hola ${'palabra' + [...String(i).padStart(3, '0')].map((d) => 'abcdefghij'[+d]).join('')}`] = 1;
    }
    await send({ type: 'observe', additions });
    const stored = data.learned as { bigrams?: Record<string, number> };
    expect(Object.keys(stored.bigrams ?? {})).toHaveLength(MAX_ADDITIONS);
  });
});
