import { WORD } from './tokenize';
export type Storage = { load(): Promise<string[]>; save(words: string[]): Promise<void> };
export type UserDict = {
  add(word: string): Promise<boolean>;
  remove(word: string): Promise<void>;
  words(): ReadonlySet<string>;
};

// Una palabra: solo letras (con tildes y diacríticos), sin espacios ni números.
export const VALID = WORD;

export async function openUserDict(storage: Storage): Promise<UserDict> {
  const set = new Set(await storage.load());
  return {
    async add(raw) {
      const word = raw.trim();
      if (!VALID.test(word) || set.has(word)) return false;
      await storage.save([...set, word]);
      set.add(word);
      return true;
    },
    async remove(word) {
      if (!set.has(word)) return;
      await storage.save([...set].filter((w) => w !== word));
      set.delete(word);
    },
    words: () => set,
  };
}
