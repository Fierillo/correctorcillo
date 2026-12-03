// Empaqueta el tesauro de LibreOffice (th_es_v2.dat, ISO-8859-1) en model/sinonimos.tsv.gz.
// Uso: pnpm model:sinonimos model/sinonimos.tsv.gz th_es_v2.dat
// Fuente: https://github.com/LibreOffice/dictionaries/tree/master/es (OpenThesaurus, LGPL 2.1).
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { encodeThesaurus, parseMyThes } from '../src/sinonimos';

const [out, src] = process.argv.slice(2);
if (!out || !src) {
  console.error('Uso: pnpm model:sinonimos <salida.tsv.gz> <th_es_v2.dat>');
  process.exit(1);
}
const raw = readFileSync(src);
const enc = raw.subarray(0, 20).toString('latin1').split(/\r?\n/)[0]!.trim().toUpperCase();
const text = new TextDecoder(enc === 'UTF-8' ? 'utf-8' : 'latin1').decode(raw);
const t = parseMyThes(text);
writeFileSync(out, gzipSync(Buffer.from(encodeThesaurus(t), 'utf8'), { level: 9 }));
console.log(`${t.size} entradas → ${out}`);
