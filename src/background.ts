import { acceptPair, learnFix, parseLearned, type Learned } from './learned';
import { LEARNED_KEY, WORDS_KEY } from './prefs';
import { openUserDict, type Storage } from './userDict';

const OFFSCREEN = 'offscreen.html';


const cleanWords = (raw: unknown) => (Array.isArray(raw) ? raw.filter((w): w is string => typeof w === 'string') : []);

const storage: Storage = {
  async load() {
    return cleanWords((await chrome.storage.local.get(WORDS_KEY))[WORDS_KEY]);
  },
  async save(words) {
    await chrome.storage.local.set({ [WORDS_KEY]: words });
  },
};

let dict = openUserDict(storage);
let userWords: Promise<string[]> = storage.load();

// Cambios hechos en otro lado (la página de opciones): el aviso ya trae el valor nuevo,
// así el chequeo siguiente lo usa sin esperar una relectura.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !changes[WORDS_KEY]) return;
  userWords = Promise.resolve(cleanWords(changes[WORDS_KEY].newValue));
  dict = openUserDict(storage);
});

const readLearned = async () => parseLearned((await chrome.storage.local.get(LEARNED_KEY))[LEARNED_KEY]);
let learned: Promise<Learned> = readLearned();

// En cadena, para que dos aprendizajes seguidos no se pisen.
function updateLearned(change: (l: Learned) => Learned): Promise<Learned> {
  learned = learned.then(async (l) => {
    const next = change(l);
    await chrome.storage.local.set({ [LEARNED_KEY]: next });
    return next;
  });
  return learned;
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes[LEARNED_KEY]) learned = Promise.resolve(parseLearned(changes[LEARNED_KEY].newValue));
});

async function ensureOffscreen(): Promise<void> {
  const url = chrome.runtime.getURL(OFFSCREEN);
  const existing = await chrome.runtime.getContexts?.({
    contextTypes: ['OFFSCREEN_DOCUMENT'],
    documentUrls: [url],
  });
  if (existing && existing.length > 0) return;
  try {
    await chrome.offscreen.createDocument({
      url: OFFSCREEN,
      reasons: ['DOM_PARSER'],
      justification: 'Cargar el diccionario de español una sola vez para revisar ortografía',
    });
  } catch (err) {
    const again = await chrome.runtime.getContexts?.({
      contextTypes: ['OFFSCREEN_DOCUMENT'],
      documentUrls: [url],
    });
    if (!again?.length) throw err;
  }
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || msg.target === 'offscreen') return;
  if (msg.type === 'check') {
    void (async () => {
      await ensureOffscreen();
      const words = await userWords;
      sendResponse(
        await chrome.runtime.sendMessage({
          target: 'offscreen',
          type: 'check',
          text: msg.text,
          userWords: words,
          learned: await learned,
        }),
      );
    })();
    return true;
  }
  if (msg.type === 'suggest') {
    void (async () => {
      await ensureOffscreen();
      sendResponse(
        await chrome.runtime.sendMessage({
          target: 'offscreen',
          type: 'suggest',
          word: msg.word,
          userWords: await userWords,
        }),
      );
    })();
    return true;
  }
  const { prev, word, choice } = msg;
  if (msg.type === 'learn' && typeof prev === 'string' && typeof word === 'string' && typeof choice === 'string') {
    void updateLearned((l) => learnFix(l, prev, word, choice)).then(() => sendResponse({ ok: true }));
    return true;
  }
  if (msg.type === 'accept' && typeof prev === 'string' && typeof word === 'string') {
    void updateLearned((l) => acceptPair(l, prev, word)).then(() => sendResponse({ ok: true }));
    return true;
  }
  if (msg.type === 'addWord' && typeof msg.word === 'string') {
    void (async () => {
      await (await dict).add(msg.word!);
      userWords = Promise.resolve([...(await dict).words()]);
      sendResponse({ ok: true });
    })();
    return true;
  }
});

chrome.action.onClicked.addListener(() => {
  void chrome.runtime.openOptionsPage();
});

chrome.runtime.onInstalled.addListener(() => {
  void ensureOffscreen();
});
chrome.runtime.onStartup.addListener(() => {
  void ensureOffscreen();
});
