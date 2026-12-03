import { startCorrector, type Ports } from './controller';
import type { Response } from './engine';
import type { RewriteResult } from './ia';

async function ask(msg: object): Promise<Response | { ok: boolean }> {
  try {
    return (await chrome.runtime.sendMessage(msg)) as Response;
  } catch (err) {
    console.warn('[correctorcillo] no se pudo hablar con el corrector', err);
    return { ok: false, error: 'unavailable' };
  }
}

const ports: Ports = {
  async check(text) {
    const res = await ask({ type: 'check', text });
    return res.ok && 'type' in res && res.type === 'check' ? res.ranges : [];
  },
  async suggest(word) {
    const res = await ask({ type: 'suggest', word });
    return res.ok && 'type' in res && res.type === 'suggest' ? res.suggestions : [];
  },
  async addWord(word) {
    await ask({ type: 'addWord', word });
  },
  async learn(prev, word, choice, kind) {
    await ask({ type: 'learn', prev, word, choice, kind });
  },
  async accept(prev, word) {
    await ask({ type: 'accept', prev, word });
  },
  async observe(additions) {
    await ask({ type: 'observe', additions });
  },
  async ignore(rule, word) {
    await ask({ type: 'ignore', rule, word });
  },
  async disableRule(rule) {
    await ask({ type: 'disableRule', rule });
  },
  async synonyms(word) {
    const res = (await ask({ type: 'synonyms', word })) as { ok: boolean; synonyms?: string[][] };
    return res.ok && Array.isArray(res.synonyms) ? res.synonyms : [];
  },
  async rewrite(text, tone) {
    const res = (await ask({ type: 'rewrite', text, tone })) as RewriteResult | { ok: false; error: string; detail?: string };
    if (res.ok && 'text' in res) return res;
    const known = ['sin-ia', 'descargar', 'inventa'] as const;
    const error = !res.ok && (known as readonly string[]).includes(res.error) ? (res.error as (typeof known)[number]) : 'fallo';
    return { ok: false, error, detail: 'detail' in res ? res.detail : undefined };
  },
};

startCorrector(document, ports, undefined, true);
