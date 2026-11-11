import { readModel } from './bigram';
import { createEngine, handleRequest, type Request, type SpellEngine } from './engine';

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

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || msg.target !== 'offscreen') return;
  if (msg.type !== 'check' && msg.type !== 'suggest') return;
  void ready
    .then((engine) => handleRequest(engine, msg as Request))
    .then(sendResponse)
    .catch((err: unknown) => sendResponse({ ok: false, error: String(err) }));
  return true;
});
