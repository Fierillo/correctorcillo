// El modelo de aperturas empaquetado (model/aperturas.tsv.gz) con los casos acordados.
// Documenta el comportamiento real: si se reentrena y alguno cambia, que se note acá.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { parseOpeners } from '../src/openers';
import { findOpeners } from '../src/punct';

const model = parseOpeners(gunzipSync(readFileSync(join(import.meta.dirname, '../model/aperturas.tsv.gz'))).toString());
const fixed = (t: string) => findOpeners(t, model).reduceRight((a, r) => a.slice(0, r.at) + r.suggestions[0] + a.slice(r.at), t);

describe('modelo real de aperturas', () => {
  it('pone el ¿ o ¡ donde corresponde en los casos acordados', () => {
    expect(fixed('Sr. García, vienes?')).toBe('Sr. García, ¿vienes?');
    expect(fixed('Ayer fui, viste?')).toBe('Ayer fui, ¿viste?');
    expect(fixed('Qué querés, papas?')).toBe('¿Qué querés, papas?');
    expect(fixed('Hola, cómo estás?')).toBe('Hola, ¿cómo estás?');
    expect(fixed('Juan, Pedro, venís?')).toBe('Juan, Pedro, ¿venís?');
    expect(fixed('Cómo estás?')).toBe('¿Cómo estás?');
    expect(fixed('Sr. García, qué lindo!')).toBe('Sr. García, ¡qué lindo!');
  });

  it('no marca lo que ya tiene su signo en una posición válida', () => {
    for (const t of ['¿Cómo estás?', 'Sr. García, ¿vienes?', '¿Sr. García, vienes?', 'Mañana, ¿venís?', '¿Mañana, venís?']) {
      expect(findOpeners(t, model), t).toEqual([]);
    }
  });

  it('aprendió del corpus que los tratamientos abreviados no cortan la oración', () => {
    for (const w of ['Sr', 'Sra', 'Dr', 'Dra', 'Lic', 'Ing', 'Prof', 'Gral']) expect(model.isAbbr(w), w).toBe(true);
    for (const w of ['casa', 'año', 'García']) expect(model.isAbbr(w), w).toBe(false);
  });

  it('sigue respetando comillas, SKIP, signos cruzados, ?! y basura sin letras', () => {
    expect(fixed('«Cómo estás?»')).toBe('«¿Cómo estás?»');
    expect(findOpeners('Mirá https://x.com/a?b=1 ya.', model)).toEqual([]);
    expect(findOpeners('`a?b`', model)).toEqual([]);
    expect(fixed('¿Hola!')).toBe('¡¿Hola!');
    expect(findOpeners('Qué?!', model).map((r) => [r.suggestions[0], r.at])).toEqual([['¿', 0], ['¡', 0]]);
    expect(findOpeners('???', model)).toEqual([]);
  });
});
