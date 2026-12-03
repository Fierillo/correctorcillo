// Reescribir con la IA integrada del navegador (Gemini Nano en Chrome): corre en la PC, el texto no sale.
// Primero la Prompt API (LanguageModel), que entiende la consigna completa; si no está, la Rewriter API.
// Brave y otros Chromium no la traen: se avisa en claro en vez de fallar.
import type { Base } from './idioma';

export type Tone = 'formal' | 'natural' | 'claro';
export type RewriteError = 'sin-ia' | 'descargar' | 'fallo' | 'inventa';
export type RewriteResult = { ok: true; text: string } | { ok: false; error: RewriteError; detail?: string };
// Pedido estricto: palabras prohibidas (inventadas en un intento anterior) y menos creatividad.
export type Strict = { avoid: string[] };

type Avail = 'unavailable' | 'downloadable' | 'downloading' | 'available';
type Session = { prompt(text: string): Promise<string>; rewrite?(text: string, o?: object): Promise<string>; destroy(): void };
type Factory = { availability(o?: object): Promise<Avail>; create(o?: object): Promise<Session> };
export type AIGlobals = { LanguageModel?: Factory; Rewriter?: Factory & { create(o?: object): Promise<Session & { rewrite(text: string, o?: object): Promise<string> }> } };

const ASK: Record<Tone, string> = {
  formal: 'con un tono más formal y profesional',
  natural: 'con un tono más natural y cercano, como se habla',
  claro: 'más claro y fácil de entender, con oraciones simples y directas',
};

const VARIANT: Record<Base, string> = {
  es: 'Escribí en español rioplatense, con voseo (vos tenés, vos podés) si el texto lo usa.',
  en: 'Write in American English.',
  pt: 'Escreva em português do Brasil.',
};

export function systemPrompt(tone: Tone, lang: Base, strict?: Strict): string {
  return [
    `Sos un corrector de estilo. Reescribí el texto que te pasen ${ASK[tone]}.`,
    'Mantené el significado, los datos, los nombres y el mismo idioma del texto. Corregí ortografía y gramática.',
    VARIANT[lang],
    'Usá solo palabras reales que estén en el diccionario. No inventes palabras, no mezcles dos palabras en una ni crees juegos de palabras.',
    'Si no sabés cómo mejorar una parte, dejala igual.',
    ...(strict?.avoid.length ? [`Estas palabras NO existen y no las podés usar: ${strict.avoid.join(', ')}.`] : []),
    'Respondé solo con el texto reescrito: sin comillas, sin títulos y sin explicaciones.',
  ].join(' ');
}

// Saca comillas o prefijos que a veces agrega el modelo.
export function cleanOutput(out: string): string {
  let t = out.trim().replace(/^(?:texto reescrito|reescrito|rewritten text)\s*:\s*/i, '');
  if (/^["«“].*["»”]$/s.test(t)) t = t.slice(1, -1).trim();
  return t;
}

// La Prompt API todavía no acepta todos los idiomas declarados: si el nuestro no está, se pide sin declararlo.
async function promptApi(LM: Factory, text: string, tone: Tone, lang: Base, strict?: Strict): Promise<RewriteResult | null> {
  const typed = { expectedInputs: [{ type: 'text', languages: [lang] }], expectedOutputs: [{ type: 'text', languages: [lang] }] };
  let opts: object = typed;
  let a = await LM.availability(typed).catch(() => 'unavailable' as Avail);
  if (a === 'unavailable') {
    opts = {};
    a = await LM.availability().catch(() => 'unavailable' as Avail);
  }
  if (a === 'unavailable') return null;
  if (a !== 'available') return { ok: false, error: 'descargar' };
  const initialPrompts = [{ role: 'system', content: systemPrompt(tone, lang, strict) }];
  // En el reintento, menos azar: así no vuelve a "crear" palabras. Si el navegador no acepta los parámetros, sin ellos.
  const s = strict
    ? await LM.create({ ...opts, initialPrompts, temperature: 0.2, topK: 3 }).catch(() => LM.create({ ...opts, initialPrompts }))
    : await LM.create({ ...opts, initialPrompts });
  try {
    return { ok: true, text: cleanOutput(await s.prompt(text)) };
  } finally {
    s.destroy();
  }
}

async function rewriterApi(RW: NonNullable<AIGlobals['Rewriter']>, text: string, tone: Tone, lang: Base, strict?: Strict): Promise<RewriteResult | null> {
  const opts = {
    tone: tone === 'formal' ? 'more-formal' : tone === 'natural' ? 'more-casual' : 'as-is',
    format: 'plain-text',
    length: tone === 'claro' ? 'shorter' : 'as-is',
    expectedInputLanguages: [lang],
    outputLanguage: lang,
    sharedContext: systemPrompt(tone, lang, strict),
  };
  const a = await RW.availability(opts).catch(() => 'unavailable' as Avail);
  if (a === 'unavailable') return null;
  if (a !== 'available') return { ok: false, error: 'descargar' };
  const s = (await RW.create(opts)) as Session & { rewrite(text: string): Promise<string> };
  try {
    return { ok: true, text: cleanOutput(await s.rewrite(text)) };
  } finally {
    s.destroy();
  }
}

export async function rewrite(text: string, tone: Tone, lang: Base, g: AIGlobals = globalThis as AIGlobals, strict?: Strict): Promise<RewriteResult> {
  try {
    if (g.LanguageModel) {
      const r = await promptApi(g.LanguageModel, text, tone, lang, strict);
      if (r) return r;
    }
    if (g.Rewriter) {
      const r = await rewriterApi(g.Rewriter, text, tone, lang, strict);
      if (r) return r;
    }
    return { ok: false, error: 'sin-ia' };
  } catch (err) {
    return { ok: false, error: 'fallo', detail: err instanceof Error ? err.message : String(err) };
  }
}

// Estado para la página de opciones.
export async function aiStatus(g: AIGlobals = globalThis as AIGlobals): Promise<Avail | 'sin-ia'> {
  const f = g.LanguageModel ?? g.Rewriter;
  if (!f) return 'sin-ia';
  return f.availability().catch(() => 'unavailable' as Avail);
}

// Descarga el modelo (necesita un clic del usuario: se llama desde la página de opciones).
export async function downloadModel(onProgress: (pct: number) => void, g: AIGlobals = globalThis as AIGlobals): Promise<boolean> {
  const f = g.LanguageModel ?? g.Rewriter;
  if (!f) return false;
  const s = await f.create({
    monitor(m: EventTarget) {
      m.addEventListener('downloadprogress', (e) => onProgress(Math.round(((e as Event & { loaded: number }).loaded ?? 0) * 100)));
    },
  });
  s.destroy();
  return true;
}

// La IA no puede inventar palabras: cada versión pasa por el corrector. Las que no existen (y no estaban
// en el texto original, como nombres propios) se prohíben y se vuelve a pedir; tras 3 intentos, no se muestra.
export async function rewriteChecked(
  text: string,
  tone: Tone,
  lang: Base,
  invented: (out: string) => string[],
  g: AIGlobals = globalThis as AIGlobals,
  tries = 3,
): Promise<RewriteResult> {
  const before = new Set((text.match(/[\p{L}\p{M}'’]+/gu) ?? []).map((w) => w.toLowerCase()));
  const avoid = new Set<string>();
  for (let i = 0; i < tries; i++) {
    const res = await rewrite(text, tone, lang, g, i ? { avoid: [...avoid] } : undefined);
    if (!res.ok) return res;
    const bad = invented(res.text).filter((w) => !before.has(w.toLowerCase()));
    if (!bad.length) return res;
    bad.forEach((w) => avoid.add(w));
  }
  return { ok: false, error: 'inventa', detail: [...avoid].join(', ') };
}

export const REWRITE_ERRORS: Record<RewriteError, string> = {
  inventa: 'La IA propuso palabras que no existen, así que no la muestro. Probá con otro tono.',
  'sin-ia': 'Este navegador no trae IA integrada. Reescribir funciona en Google Chrome 138 o más nuevo (Brave no la incluye).',
  descargar: 'Falta descargar el modelo de IA: abrí las opciones de Correctorcillo y tocá «Descargar modelo».',
  fallo: 'No se pudo reescribir el texto.',
};
