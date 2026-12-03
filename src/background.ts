import { acceptPair, addBigrams, isMap, learnFix, learnTypo, parseLearned, type Learned } from './learned';
import { cleanWords, IGNORED_KEY, LANG_KEY, LEARNED_KEY, RULES_OFF_KEY, WORDS_KEY } from './prefs';
import { cleanLang, type Lang } from './idioma';
import type { Range } from './check';
import { openUserDict, type Storage } from './userDict';

const OFFSCREEN = 'offscreen.html';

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
const readLearned = async () => parseLearned((await chrome.storage.local.get(LEARNED_KEY))[LEARNED_KEY]);
let learned: Promise<Learned> = readLearned();

// Reglas apagadas y casos ignorados («REGLA|texto»): se filtran antes de devolver el chequeo.
const readList = async (key: string) => new Set(cleanWords((await chrome.storage.local.get(key))[key]));
let lang: Promise<Lang> = chrome.storage.local.get(LANG_KEY).then((r) => cleanLang(r[LANG_KEY]));
let rulesOff: Promise<Set<string>> = readList(RULES_OFF_KEY);
let ignored: Promise<Set<string>> = readList(IGNORED_KEY);
export const ignoreKey = (rule: string, word: string) => `${rule}|${word.toLowerCase()}`;

async function addToList(key: string, value: string): Promise<void> {
  const list = await readList(key);
  list.add(value);
  await chrome.storage.local.set({ [key]: [...list] });
}

async function visible(res: unknown): Promise<unknown> {
  const r = res as { ok?: boolean; type?: string; ranges?: Range[] };
  if (!r?.ok || r.type !== 'check' || !Array.isArray(r.ranges)) return res;
  const off = await rulesOff;
  const ign = await ignored;
  return { ...r, ranges: r.ranges.filter((x) => !x.rule || (!off.has(x.rule) && !ign.has(ignoreKey(x.rule, x.word)))) };
}

// En cadena, para que dos aprendizajes seguidos no se pisen.
// Si guardar falla, se avisa y se sigue con lo anterior: la cadena nunca queda rechazada.
function updateLearned(change: (l: Learned) => Learned): Promise<Learned> {
  learned = learned.then(async (l) => {
    const next = change(l);
    try {
      await chrome.storage.local.set({ [LEARNED_KEY]: next });
      return next;
    } catch (err) {
      console.warn('[correctorcillo] no se pudo guardar lo aprendido', err);
      return l;
    }
  });
  return learned;
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  if (changes[WORDS_KEY]) {
    userWords = Promise.resolve(cleanWords(changes[WORDS_KEY].newValue));
    dict = openUserDict(storage);
  }
  if (changes[LEARNED_KEY]) learned = Promise.resolve(parseLearned(changes[LEARNED_KEY].newValue));
  if (changes[LANG_KEY]) lang = Promise.resolve(cleanLang(changes[LANG_KEY].newValue));
  if (changes[RULES_OFF_KEY]) rulesOff = Promise.resolve(new Set(cleanWords(changes[RULES_OFF_KEY].newValue)));
  if (changes[IGNORED_KEY]) ignored = Promise.resolve(new Set(cleanWords(changes[IGNORED_KEY].newValue)));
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
        await visible(
          await chrome.runtime.sendMessage({
            target: 'offscreen',
            type: 'check',
            text: msg.text,
            userWords: words,
            learned: await learned,
            lang: await lang,
          }),
        ),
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
          learned: await learned,
          lang: await lang,
        }),
      );
    })();
    return true;
  }
  // Sinónimos y reescritura: van directo al offscreen con el idioma elegido.
  if ((msg.type === 'synonyms' && typeof msg.word === 'string') || (msg.type === 'rewrite' && typeof msg.text === 'string')) {
    void (async () => {
      await ensureOffscreen();
      sendResponse(
        await chrome.runtime.sendMessage({ target: 'offscreen', type: msg.type, word: msg.word, text: msg.text, tone: msg.tone, lang: await lang, userWords: await userWords }),
      );
    })().catch((err: unknown) => sendResponse({ ok: false, error: 'fallo', detail: String(err) }));
    return true;
  }
  const { prev, word, choice } = msg;
  if (msg.type === 'learn' && typeof prev === 'string' && typeof word === 'string' && typeof choice === 'string') {
    void updateLearned((l) => {
      const fixed = learnFix(l, prev, word, choice);
      return msg.kind === 'context' ? fixed : learnTypo(fixed, word, choice);
    }).then(() => sendResponse({ ok: true }));
    return true;
  }
  if (msg.type === 'observe' && isMap(msg.additions)) {
    const additions = msg.additions as Record<string, number>;
    void updateLearned((l) => addBigrams(l, additions)).then(() => sendResponse({ ok: true }));
    return true;
  }
  if (msg.type === 'accept' && typeof prev === 'string' && typeof word === 'string') {
    void updateLearned((l) => acceptPair(l, prev, word)).then(() => sendResponse({ ok: true }));
    return true;
  }
  if (msg.type === 'ignore' && typeof msg.rule === 'string' && typeof msg.word === 'string') {
    const key = ignoreKey(msg.rule, msg.word);
    void addToList(IGNORED_KEY, key).then(() => {
      ignored = readList(IGNORED_KEY);
      sendResponse({ ok: true });
    });
    return true;
  }
  if (msg.type === 'disableRule' && typeof msg.rule === 'string') {
    void addToList(RULES_OFF_KEY, msg.rule).then(() => {
      rulesOff = readList(RULES_OFF_KEY);
      sendResponse({ ok: true });
    });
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
