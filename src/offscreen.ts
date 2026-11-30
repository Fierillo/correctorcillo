import { readBytes, readModel } from './bigram';
import { createEngine, handleRequest, type Request, type SpellEngine } from './engine';
import { parseComas } from './comas';
import { parseOpeners } from './openers';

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

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || msg.target !== 'offscreen') return;
  if (msg.type !== 'check' && msg.type !== 'suggest') return;
  void ready
    .then((engine) => handleRequest(engine, msg as Request))
    .then(sendResponse)
    .catch((err: unknown) => sendResponse({ ok: false, error: String(err) }));
  return true;
});
