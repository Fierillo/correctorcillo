import { startCorrector, type Ports } from './controller';
import type { Response } from './engine';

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
};

startCorrector(document, ports, undefined, true);
