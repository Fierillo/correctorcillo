// Arma model/aperturas.tsv.gz desde corpus de Leipzig (un archivo *-sentences.txt por corpus).
// Uso: pnpm model:aperturas <salida.tsv.gz> <corpus-sentences.txt>...
// Variables: MIN_TOT (poda de contextos, def. 2), ABBR_MIN (def. 50), ABBR_RATIO (def. 0.5).
// Separa 1 de cada 50 oraciones para medir; esas no entran al modelo.
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { parseOpeners } from '../src/openers';
import { findOpeners, gapsOf, mask, sentences } from '../src/punct';
import { countGaps, learnAbbr, modelText } from './aperturas';

const [out, ...files] = process.argv.slice(2);
const MIN_TOT = Number(process.env.MIN_TOT ?? 2);
const HOLDOUT_EVERY = 50;

const train: string[] = [];
const heldout: string[] = [];
for (const f of files) {
  readFileSync(f, 'utf8').split('\n').forEach((l, i) => {
    const s = l.slice(l.indexOf('\t') + 1);
    (i % HOLDOUT_EVERY === 0 ? heldout : train).push(s);
  });
}
const t0 = Date.now();
const abbr = learnAbbr(train, { min: Number(process.env.ABBR_MIN ?? 50), ratio: Number(process.env.ABBR_RATIO ?? 0.5) });
console.log(`abreviaturas (${abbr.size}): ${[...abbr].sort().join(' ')}`);
const counts = countGaps(train, (w) => abbr.has(w.toLowerCase()));
const text = modelText(abbr, counts, MIN_TOT);
const gz = gzipSync(text, { level: 9 });
writeFileSync(out, gz);
console.log(`contextos ${counts.size} → guardados ${text.split('\n').length - abbr.size - 1}; texto ${text.length} B, gzip ${gz.length} B; ${(Date.now() - t0) / 1000}s`);

// Medición en el held-out: ¿el hueco elegido es el que tenía el texto original?
const model = parseOpeners(text);
const isAbbr = (w: string) => abbr.has(w.toLowerCase());
let n = 0, ok = 0, start = 0;
for (const line of heldout) {
  for (const { body, run } of sentences(mask(line), isAbbr)) {
    const o = run.includes('?') ? '¿' : run.includes('!') ? '¡' : '';
    const at = o ? body.indexOf(o) : -1;
    if (at < 0 || body.indexOf(o, at + 1) >= 0 || run.length !== 1) continue;
    const bare = body.slice(0, at) + body.slice(at + 1);
    const gaps = gapsOf(bare, 0);
    if (gaps.length < 2 || !gaps.some((g) => g.at === at)) continue;
    const [r] = findOpeners(bare + run, model);
    n++;
    if (r?.at === at) ok++;
    if (gaps[0].at === at) start++;
  }
}
console.log(`held-out con más de un hueco: ${n}; acierta ${ok} (${((100 * ok) / n).toFixed(1)}%); siempre al inicio ${start} (${((100 * start) / n).toFixed(1)}%)`);
