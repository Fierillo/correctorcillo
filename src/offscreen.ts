import { readBytes, readModel } from './bigram';
import { createEngine, handleRequest, type Request, type SpellEngine } from './engine';
import { createForeignEngine } from './foreign';
import { combine } from './combo';
import { cleanLang, DICTS, LANGS, type Base, type Lang } from './idioma';
import { loadModule } from 'hunspell-asm';
import { parseComas } from './comas';
import { parseOpeners } from './openers';
import { rewriteChecked, type Tone } from './ia';
import { parseThesaurus, synonyms, type Thesaurus } from './sinonimos';

async function load(): Promise<SpellEngine> {
  const [aff, dic] = await Promise.all([
    fetch(chrome.runtime.getURL('dict/es_AR.aff')).then((r) => {
      if (!r.ok) throw new Error(`no se pudo leer es_AR.aff (${r.status})`);
      return r.text();
    }),
    fetch(chrome.runtime.getURL('dict/es_AR.dic')).then((r) => {
      if (!r.ok) throw new Error(`no se pudo leer es_AR.dic (${r.status})`);
      return r.text();
    }),
  ]);
  return createEngine(aff, dic);
}

const ready = load();

// El modelo de contexto llega después; mientras tanto solo se ven los errores comunes.
void ready
  .then(async (engine) => {
    const t = performance.now();
    const r = await fetch(chrome.runtime.getURL('model/contexto.bin.gz'));
    if (!r.ok || !r.body) throw new Error(`no se pudo leer el modelo de contexto (${r.status})`);
    engine.setModel(await readModel(r.body));
    console.info(`[correctorcillo] modelo de contexto listo en ${Math.round(performance.now() - t)} ms`);
  })
  .catch((err: unknown) => console.warn('[correctorcillo] sin revisión de contexto', err));

// El modelo de posición del ¿ y ¡: chico, pero aparte; sin él los signos se ofrecen al inicio.
void ready
  .then(async (engine) => {
    const r = await fetch(chrome.runtime.getURL('model/aperturas.tsv.gz'));
    if (!r.ok || !r.body) throw new Error(`no se pudo leer el modelo de aperturas (${r.status})`);
    engine.setOpeners(parseOpeners(new TextDecoder().decode(await readBytes(r.body))));
  })
  .catch((err: unknown) => console.warn('[correctorcillo] sin modelo de aperturas', err));

// El modelo de comas: hasta que carga no se marca ninguna coma (silencio, no adivinar).
void ready
  .then(async (engine) => {
    const r = await fetch(chrome.runtime.getURL('model/comas.tsv.gz'));
    if (!r.ok || !r.body) throw new Error(`no se pudo leer el modelo de comas (${r.status})`);
    engine.setComas(parseComas(new TextDecoder().decode(await readBytes(r.body))));
  })
  .catch((err: unknown) => console.warn('[correctorcillo] sin modelo de comas', err));

const fileBytes = async (path: string) => {
  const r = await fetch(chrome.runtime.getURL(path));
  if (!r.ok) throw new Error(`no se pudo leer ${path} (${r.status})`);
  return new Uint8Array(await r.arrayBuffer());
};

// Inglés y portugués: Hunspell en WebAssembly, solo si se eligen.
let hunspell: ReturnType<typeof loadModule> | undefined;
const foreign = new Map<Base, Promise<SpellEngine>>();
function baseEngine(lang: Base): Promise<SpellEngine> {
  if (lang === 'es') return ready;
  let e = foreign.get(lang);
  if (!e) {
    e = (async () => {
      hunspell ??= loadModule();
      const factory = await hunspell;
      const name = DICTS[lang];
      const [aff, dic] = await Promise.all([fileBytes(`dict/${name}.aff`), fileBytes(`dict/${name}.dic`)]);
      const h = factory.create(factory.mountBuffer(aff, `${name}.aff`), factory.mountBuffer(dic, `${name}.dic`));
      return createForeignEngine(h, lang);
    })();
    e.catch(() => foreign.delete(lang));
    foreign.set(lang, e);
  }
  return e;
}

// Un idioma o una combinación (el principal + inglés).
const combos = new Map<Lang, Promise<SpellEngine>>();
function engineFor(lang: Lang): Promise<SpellEngine> {
  const [main, extra] = LANGS[lang].bases;
  if (!extra) return baseEngine(main);
  let e = combos.get(lang);
  if (!e) {
    e = Promise.all([baseEngine(main), baseEngine(extra)]).then(([a, b]) => combine(a, b));
    e.catch(() => combos.delete(lang));
    combos.set(lang, e);
  }
  return e;
}

// Sinónimos: el tesauro se carga recién la primera vez que se piden.
let thesaurus: Promise<Thesaurus> | undefined;
const loadThesaurus = () =>
  (thesaurus ??= (async () => {
    const r = await fetch(chrome.runtime.getURL('model/sinonimos.tsv.gz'));
    if (!r.ok || !r.body) throw new Error(`no se pudo leer el tesauro (${r.status})`);
    return parseThesaurus(new TextDecoder().decode(await readBytes(r.body)));
  })().catch((err: unknown) => {
    thesaurus = undefined;
    throw err;
  }));

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || msg.target !== 'offscreen') return;
  const lang = cleanLang(msg.lang);
  if (msg.type === 'synonyms' && typeof msg.word === 'string') {
    const word = msg.word;
    // El tesauro es de español: en inglés o portugués solo no hay sinónimos.
    if (LANGS[lang].bases[0] !== 'es') return void sendResponse({ ok: true, synonyms: [] });
    void loadThesaurus()
      .then((t) => sendResponse({ ok: true, synonyms: synonyms(t, word) }))
      .catch((err: unknown) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }
  if (msg.type === 'rewrite' && typeof msg.text === 'string') {
    const text = msg.text;
    const userWords = Array.isArray(msg.userWords) ? (msg.userWords as string[]) : [];
    void engineFor(lang)
      .then((engine) => {
        // Inventada = lo que el corrector marca como error de ortografía en la versión de la IA.
        const invented = (out: string) => engine.check(out, userWords).filter((r) => !r.kind || r.kind === 'spell').map((r) => r.word);
        return rewriteChecked(text, msg.tone as Tone, LANGS[lang].bases[0], invented);
      })
      .then(sendResponse)
      .catch((err: unknown) => sendResponse({ ok: false, error: 'fallo', detail: String(err) }));
    return true;
  }
  if (msg.type !== 'check' && msg.type !== 'suggest') return;
  void engineFor(lang)
    .then((engine) => handleRequest(engine, msg as Request))
    .then(sendResponse)
    .catch((err: unknown) => sendResponse({ ok: false, error: String(err) }));
  return true;
});
