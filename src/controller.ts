import type { Range } from './check';
import { prevWord, textPairs } from './context';
import { deltaCounts, peakCounts } from './learned';
import { editableHost, readField } from './field';
import { closeMenu, errorAt, openMenu } from './menu';
import { createPainter, type Painter } from './paint';
import { replaceInField } from './replaceField';
import { createScheduler } from './scheduler';
import { shiftRanges } from './shift';

export type Ports = {
  check(text: string): Promise<Range[]>;
  suggest(word: string): Promise<string[]>;
  addWord(word: string): Promise<void>;
  // Aprendizaje por par (palabra anterior, palabra); opcional para no exigirlo en cada puerto.
  // kind 'context' = corrección de contexto (no se cuenta como error de tipeo).
  learn?(prev: string, word: string, choice: string, kind?: 'context'): Promise<void>;
  accept?(prev: string, word: string): Promise<void>;
  // Delta de bigramas locales (solo pares nuevos respecto al último texto de este campo).
  observe?(additions: Record<string, number>): Promise<void>;
};

export function startCorrector(doc: Document, ports: Ports, painter: Painter = createPainter(doc)): { stop(): void } {
  let host: Element | null = null;
  let ranges: Range[] = [];
  let lastText = '';
  let observer: MutationObserver | null = null;
  let seq = 0;
  let scheduler: ReturnType<typeof createScheduler>;
  // Máximo visto por par en cada campo: borrar y reescribir no vuelve a sumar.
  const seenPairs = new WeakMap<Element, Record<string, number>>();
  // Solo se aprende de campos donde el usuario escribió de verdad (no de un simple foco).
  const edited = new WeakSet<Element>();

  // Palabras marcadas (ortografía o contexto) no cuentan como pares buenos; los signos no son palabras.
  const markedStarts = (found: Range[]) => new Set(found.filter((r) => r.kind !== 'punct' && r.kind !== 'coma').map((r) => r.start));

  const observeField = (el: Element, text: string, found: Range[]) => {
    if (!ports.observe || !text || !edited.has(el)) return;
    const after = textPairs(text, markedStarts(found));
    const seen = seenPairs.get(el) ?? {};
    const added = deltaCounts(seen, after);
    seenPairs.set(el, peakCounts(seen, after));
    if (Object.keys(added).length) void ports.observe(added);
  };

  const leave = () => {
    scheduler.cancel();
    seq++;
    closeMenu();
    observer?.disconnect();
    observer = null;
    if (host) painter.clear(host);
    ranges = [];
    lastText = '';
    host = null;
  };

  const review = async () => {
    const el = host;
    if (!el) return;
    const my = ++seq;
    const { text } = readField(el);
    if (!text) {
      ranges = [];
      painter.clear(el);
      return;
    }
    try {
      const found = await ports.check(text);
      if (my !== seq || host !== el) return;
      ranges = found;
      lastText = text;
      painter.paint(el, found);
      observeField(el, text, found);
    } catch (err) {
      console.warn('[correctorcillo] revisión fallida', err);
    }
  };

  // Repinta al instante lo ya marcado, sin esperar la próxima revisión:
  // los editores que reconstruyen su DOM rompen los subrayados viejos.
  const refresh = () => {
    if (!host || !ranges.length) return;
    const { text } = readField(host);
    if (text !== lastText) {
      ranges = shiftRanges(lastText, text, ranges);
      lastText = text;
    }
    painter.paint(host, ranges);
  };

  const watch = (el: Element) => {
    if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) return;
    if (typeof MutationObserver === 'undefined') return;
    // Algunos editores insertan el texto sin disparar input: el cambio de DOM también cuenta.
    let seen = readField(el).text;
    observer = new MutationObserver(() => {
      if (host !== el) return;
      refresh();
      const { text } = readField(el);
      if (text === seen) return;
      seen = text;
      scheduler.touch();
    });
    observer.observe(el, { childList: true, subtree: true, characterData: true });
  };

  scheduler = createScheduler(300, () => {
    void review();
  }, 1000);

  const inHost = (t: EventTarget | null): t is Element =>
    t instanceof Element && !!host && (t === host || host.contains(t));

  const onFocusIn = (ev: Event) => {
    const t = ev.target;
    if (!(t instanceof Element)) return;
    const next = editableHost(t);
    if (!next) return;
    if (host && host !== next) leave();
    if (host !== next) {
      host = next;
      watch(next);
    }
    scheduler.touch();
  };

  const onFocusOut = (ev: Event) => {
    if (!inHost(ev.target)) return;
    const next = (ev as FocusEvent).relatedTarget;
    if (next instanceof Node && host!.contains(next)) return;
    // Al cambiar de ventana o pestaña el campo sigue siendo el elemento activo.
    const active = host!.ownerDocument.activeElement;
    if (active && (active === host || host!.contains(active))) return;
    leave();
  };

  const onInput = (ev: Event) => {
    if (!inHost(ev.target)) return;
    edited.add(host!);
    closeMenu();
    refresh();
    scheduler.touch();
  };

  const onKeyDown = (ev: Event) => {
    if (!inHost(ev.target)) return;
    const ke = ev as KeyboardEvent;
    if (ke.key !== 'Enter' || ke.shiftKey) return;
    if (host instanceof HTMLTextAreaElement && !ke.ctrlKey && !ke.metaKey) return;
    scheduler.cancel();
    closeMenu();
    painter.clear(host!);
    ranges = [];
    seq++;
    scheduler.touch();
  };

  const onSubmit = (ev: Event) => {
    if (!host || !(ev.target instanceof Element) || !ev.target.contains(host)) return;
    leave();
  };

  const onContextMenu = (ev: Event) => {
    if (!host || !ranges.length || !inHost(ev.target)) return;
    const { caret } = readField(host);
    const err = errorAt(ranges, caret);
    if (!err) return;
    const me = ev as MouseEvent;
    me.preventDefault();
    me.stopPropagation();
    const el = host;
    const prev = prevWord(readField(el).text, err.start);
    const known = err.suggestions ?? [];
    // Un signo (¿, ¡ o coma) no es una corrección de palabra: ni se piden sugerencias ni hay par que aprender.
    const sign = err.kind === 'punct' || err.kind === 'coma';
    // Las de contexto y puntuación ya vienen calculadas; a las comunes se suman las del corrector.
    const asked = err.kind === 'context' || sign ? Promise.resolve([] as string[]) : ports.suggest(err.word);
    void asked
      .catch((e) => {
        console.warn('[correctorcillo] sugerencias fallidas', e);
        return [] as string[];
      })
      .then((more) => {
        if (host !== el) return;
        openMenu({
          event: me,
          error: err,
          suggestions: [...new Set([...known, ...more])],
          onSuggest: (word) => {
            if (host !== el) return;
            if (replaceInField(el, err.start, err.word, word, err.at) && !sign) {
              if (err.kind === 'context') void ports.learn?.(prev, err.word, word, 'context');
              else void ports.learn?.(prev, err.word, word);
            }
            scheduler.touch();
          },
          onAdd: () => {
            if (host !== el) return;
            const done = err.kind === 'context' ? ports.accept?.(prev, err.word) : ports.addWord(err.word);
            void Promise.resolve(done).then(() => scheduler.touch());
          },
        });
      });
  };

  const cap: AddEventListenerOptions = { capture: true };
  doc.addEventListener('focusin', onFocusIn, cap);
  doc.addEventListener('focusout', onFocusOut, cap);
  doc.addEventListener('input', onInput, cap);
  doc.addEventListener('keydown', onKeyDown, cap);
  doc.addEventListener('submit', onSubmit, cap);
  doc.addEventListener('contextmenu', onContextMenu, cap);

  return {
    stop() {
      leave();
      doc.removeEventListener('focusin', onFocusIn, cap);
      doc.removeEventListener('focusout', onFocusOut, cap);
      doc.removeEventListener('input', onInput, cap);
      doc.removeEventListener('keydown', onKeyDown, cap);
      doc.removeEventListener('submit', onSubmit, cap);
      doc.removeEventListener('contextmenu', onContextMenu, cap);
    },
  };
}
