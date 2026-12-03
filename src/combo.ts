// Dos idiomas a la vez (español o portugués + inglés): corrige el principal con todo lo suyo
// (contexto, signos, comas, reglas) y una palabra que existe en el segundo no cuenta como error de ortografía.
import type { Range } from './check';
import type { SpellEngine } from './engine';

const isSpell = (r: Range) => !r.kind || r.kind === 'spell';

export function combine(primary: SpellEngine, extra: SpellEngine): SpellEngine {
  const knows = (word: string) => !extra.check(word).some(isSpell);
  return {
    check(text, userWords, learned) {
      return primary.check(text, userWords, learned).filter((r) => !isSpell(r) || !knows(r.word));
    },
    // Primero el idioma principal; las del segundo solo si el principal no tiene ninguna
    // (así un typo en español no se llena de palabras inglesas parecidas).
    suggest(word, userWords, learned) {
      const own = primary.suggest(word, userWords, learned);
      return own.length ? own : extra.suggest(word, userWords, learned);
    },
    setModel: (m) => primary.setModel(m),
    setOpeners: (m) => primary.setOpeners(m),
    setComas: (m) => primary.setComas(m),
  };
}
