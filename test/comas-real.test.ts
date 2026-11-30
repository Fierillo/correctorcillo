// El modelo de comas empaquetado (model/comas.tsv.gz) con los casos acordados.
// Documenta el comportamiento real: si se reentrena y alguno cambia, que se note acá.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { findComas, parseComas } from '../src/comas';
import { findOpeners } from '../src/punct';
import { parseOpeners } from '../src/openers';

const model = parseComas(gunzipSync(readFileSync(join(import.meta.dirname, '../model/comas.tsv.gz'))).toString());
const fixed = (t: string) => findComas(t, model).reduceRight((a, r) => a.slice(0, r.start) + r.suggestions[0] + a.slice(r.end), t);

describe('modelo real de comas', () => {
  it('pide la coma que casi todo texto bien escrito pone', () => {
    expect(fixed('Es caro pero vale la pena.')).toBe('Es caro, pero vale la pena.');
    expect(fixed('Sin embargo no vino nadie.')).toBe('Sin embargo, no vino nadie.');
    expect(fixed('Además el precio subió mucho.')).toBe('Además, el precio subió mucho.');
    expect(fixed('Bueno la verdad es que no sé.')).toBe('Bueno, la verdad es que no sé.');
    expect(fixed('Llegó cansado sin embargo siguió trabajando.')).toBe('Llegó cansado, sin embargo, siguió trabajando.');
    expect(fixed('Mientras tanto el gobierno anunció nuevas medidas.')).toBe('Mientras tanto, el gobierno anunció nuevas medidas.');
  });

  it('quita la coma que casi nunca va (entre artículo y sustantivo)', () => {
    expect(fixed('El, perro come carne.')).toBe('El perro come carne.');
    expect(fixed('La, casa es grande.')).toBe('La casa es grande.');
  });

  it('se calla en la zona gris: comas opcionales o que el contexto local no alcanza a decidir', () => {
    for (const t of [
      'Fui a la tienda pero no había pan.', // P≈0.87: muchos textos bien escritos la omiten
      'Ayer, fui al cine con mis amigos.', // opcional en los dos sentidos
      'Ayer fui al cine con mis amigos.',
      'Mañana, venís?',
      'Quiero, comer ahora.', // espuria, pero el modelo no está casi seguro: no se arriesga
      'Me dijo, que no vendría.',
    ]) {
      expect(findComas(t, model), t).toEqual([]);
    }
  });

  it('límite conocido: vocativos y enumeraciones de sustantivos quedan sin marcar (silencio, no ruido)', () => {
    for (const t of ['Hola Juan cómo estás.', 'Juan venís mañana.', 'Compré manzanas peras naranjas y bananas.']) {
      expect(findComas(t, model), t).toEqual([]);
    }
  });

  it('no toca números: ni decimales con coma ni miles con punto', () => {
    expect(findComas('Tengo 1,5 kilos y 1.234 pesos.', model)).toEqual([]);
  });

  it('convive con el ¿ y ¡: lo ya correcto de aperturas no se marca por comas', () => {
    const openers = parseOpeners(gunzipSync(readFileSync(join(import.meta.dirname, '../model/aperturas.tsv.gz'))).toString());
    for (const t of ['Mañana, ¿venís?', '¿Mañana, venís?', 'Hola, ¿cómo estás?', 'Sr. García, ¿vienes?']) {
      expect([...findOpeners(t, openers), ...findComas(t, model)], t).toEqual([]);
    }
  });

  it('el modelo trae sus umbrales: pide coma con P ≥ 0.9 y la quita con P ≤ 0.001', () => {
    expect([model.tau, model.low]).toEqual([0.9, 0.001]);
  });
});
