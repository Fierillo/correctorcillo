import { describe, expect, it } from 'vitest';
import { openUserDict, type Storage } from '../src/userDict';

const memoryStorage = (initial: string[] = []): Storage & { saved: string[] } => {
  const s = {
    saved: [...initial],
    load: async () => [...s.saved],
    save: async (w: string[]) => { s.saved = [...w]; },
  };
  return s;
};

describe('diccionario propio', () => {
  it('una palabra agregada sobrevive a reabrir el diccionario', async () => {
    const storage = memoryStorage();
    await (await openUserDict(storage)).add('Codiguillo');
    expect((await openUserDict(storage)).words().has('Codiguillo')).toBe(true);
  });

  it('carga lo que ya estaba guardado', async () => {
    const d = await openUserDict(memoryStorage(['sats', 'LaWallet']));
    expect([...d.words()].sort()).toEqual(['LaWallet', 'sats']);
  });

  it('recorta espacios y no duplica', async () => {
    const storage = memoryStorage();
    const d = await openUserDict(storage);
    expect(await d.add(' sats ')).toBe(true);
    expect(await d.add('sats')).toBe(false);
    expect(storage.saved).toEqual(['sats']);
  });

  it('rechaza vacíos, varias palabras y cosas que no son palabras', async () => {
    const storage = memoryStorage();
    const d = await openUserDict(storage);
    for (const bad of ['', '   ', 'dos palabras', 'v22', 'https://x.com']) expect(await d.add(bad)).toBe(false);
    expect(storage.saved).toEqual([]);
  });

  it('se puede quitar una palabra agregada por error', async () => {
    const storage = memoryStorage(['hloa']);
    const d = await openUserDict(storage);
    await d.remove('hloa');
    expect(d.words().has('hloa')).toBe(false);
    expect(storage.saved).toEqual([]);
  });

  it('si falla el guardado no queda la palabra a medias en memoria', async () => {
    const storage: Storage = { load: async () => [], save: async () => { throw new Error('disco'); } };
    const d = await openUserDict(storage);
    await expect(d.add('sats')).rejects.toThrow();
    expect(d.words().has('sats')).toBe(false);
  });
});
