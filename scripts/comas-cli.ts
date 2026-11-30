// Arma model/comas.tsv.gz desde corpus de Leipzig (un archivo *-sentences.txt por corpus, «id<TAB>oración»).
// Uso: pnpm model:comas <salida.tsv.gz> <corpus-sentences.txt>...
// Variables: MU (suavizado, def. 3), MIN_TOT (poda por frecuencia, def. 20), THETA (poda por información, def. 5),
//   TAU (P mínima para pedir una coma, def. 0.9), LOW (P máxima para quitarla, def. 0.001),
//   SHARDS (tandas de conteo, def. 8) y JOBS (tandas en paralelo, def. 4): el conteo completo no entra en memoria.
// Separa 1 de cada 50 oraciones para medir; esas no entran al modelo.
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { comaGaps, findComas, parseComas } from '../src/comas';
import { countComas, modelText, pruneComas, type Counts } from './comas';

const [out, ...files] = process.argv.slice(2);
const env = (k: string, def: number) => Number(process.env[k] ?? def);
const MU = env('MU', 3), MIN_TOT = env('MIN_TOT', 20), THETA = env('THETA', 5);
const TAU = env('TAU', 0.9), LOW = env('LOW', 0.001), SHARDS = env('SHARDS', 8), JOBS = env('JOBS', 4);
const HOLDOUT_EVERY = 50;

function split(): { train: string[]; heldout: string[] } {
  const train: string[] = [];
  const heldout: string[] = [];
  for (const f of files) {
    readFileSync(f, 'utf8').split('\n').forEach((l, i) => {
      if (!l) return;
      (i % HOLDOUT_EVERY === 0 ? heldout : train).push(l.slice(l.indexOf('\t') + 1));
    });
  }
  return { train, heldout };
}

const shardOf = (k: string) => {
  let h = 2166136261;
  for (let i = 0; i < k.length; i++) h = Math.imul(h ^ k.charCodeAt(i), 16777619);
  return (h >>> 0) % SHARDS;
};

if (process.env.COMAS_SHARD !== undefined) {
  // Una tanda: cuenta solo sus claves y guarda las que pasan la poda por frecuencia.
  const me = Number(process.env.COMAS_SHARD);
  const counts = countComas(split().train, new Map(), (k) => shardOf(k) === me);
  const lines: string[] = [];
  for (const [k, [pos, tot]] of counts) if (tot >= MIN_TOT || k === '0') lines.push(`${k}\t${pos}\t${tot}`);
  writeFileSync(join(process.env.COMAS_DIR!, `${me}.tsv`), lines.join('\n') + '\n');
  process.exit(0);
}

const t0 = Date.now();
const dir = mkdtempSync(join(tmpdir(), 'comas-'));
const run = (shard: number) =>
  new Promise<void>((ok, fail) => {
    const p = spawn(process.execPath, ['--max-old-space-size=3000', process.argv[1], ...process.argv.slice(2)], {
      env: { ...process.env, COMAS_SHARD: String(shard), COMAS_DIR: dir },
      stdio: 'inherit',
    });
    p.on('exit', (code) => (code === 0 ? ok() : fail(new Error(`tanda ${shard}: salida ${code}`))));
  });
const queue = [...Array(SHARDS).keys()];
await Promise.all([...Array(JOBS)].map(async () => {
  while (queue.length) await run(queue.shift()!);
}));
const counts: Counts = new Map();
for (let s = 0; s < SHARDS; s++) {
  for (const l of readFileSync(join(dir, `${s}.tsv`), 'utf8').split('\n')) {
    const [k, a, b] = l.split('\t');
    if (b !== undefined) counts.set(k, [Number(a), Number(b)]);
  }
}
rmSync(dir, { recursive: true });
const kept = pruneComas(counts, { minTot: MIN_TOT, theta: THETA, mu: MU });
const text = modelText({ mu: MU, tau: TAU, low: LOW }, kept);
const gz = gzipSync(text, { level: 9 });
writeFileSync(out, gz);
console.log(`contextos con ≥${MIN_TOT} huecos ${counts.size} → guardados ${kept.size} (θ=${THETA}); texto ${text.length} B, gzip ${gz.length} B; ${(Date.now() - t0) / 1000}s`);

// Medición en el held-out. La P de un hueco no depende de si tiene coma: con eso alcanza para ver,
// con cada umbral, cuántas comas del texto se pedirían si faltaran (recall) y cuántos huecos sin coma
// se marcarían en texto bien escrito (falsas alarmas); y al revés para las sobrantes.
const { heldout } = split();
const t1 = performance.now();
const model = parseComas(text);
const parseMs = performance.now() - t1;
const withComma: number[] = [];
const without: number[] = [];
for (const line of heldout) for (const g of comaGaps(line)) (g.comma ? withComma : without).push(model.p(g.l2, g.l1, g.r1, g.r2));
const n = withComma.length + without.length;
const pct = (a: number, b: number) => `${((100 * a) / b).toFixed(1)}%`;
const perK = (a: number) => (1000 * a / n).toFixed(2);
console.log(`held-out: ${n} huecos, ${withComma.length} con coma (${pct(withComma.length, n)}); parse ${parseMs.toFixed(0)} ms`);
for (const tau of [0.7, 0.8, 0.85, 0.9, 0.95]) {
  const tp = withComma.filter((p) => p >= tau).length, fp = without.filter((p) => p >= tau).length;
  console.log(`  faltante τ=${tau}${tau === TAU ? ' ←' : ''}: precisión ${pct(tp, tp + fp)}, recall ${pct(tp, withComma.length)}, falsas alarmas ${perK(fp)} c/1000 huecos`);
}
for (const low of [0.0003, 0.001, 0.003, 0.01]) {
  const fp = withComma.filter((p) => p <= low).length, tp = without.filter((p) => p <= low).length;
  console.log(`  sobrante low=${low}${low === LOW ? ' ←' : ''}: comas buenas marcadas ${pct(fp, withComma.length)} (${perK(fp)} c/1000 huecos), coma al azar detectada ${pct(tp, without.length)}`);
}
// Costo en runtime sobre un texto representativo (≈ un mail largo).
const sample = heldout.slice(0, 40).join(' ');
const t2 = performance.now();
for (let i = 0; i < 100; i++) findComas(sample, model);
console.log(`runtime: ${((performance.now() - t2) / 100).toFixed(2)} ms por revisión de ${sample.split(/\s+/).length} palabras`);
