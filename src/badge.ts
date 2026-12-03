// Contador en la esquina del campo (como LanguageTool): cuántos problemas hay y,
// al hacer clic, un panel con todos, su explicación y las correcciones a un clic.
import type { Range } from './check';
import { category, COLORS, explain, suggestionLabel } from './menu';

export type Badge = {
  show(host: Element, ranges: readonly Range[]): void;
  hide(): void;
  isOpen(): boolean;
};

export type BadgeDeps = {
  // Sugerencias de un error de ortografía (las de las reglas ya vienen calculadas).
  suggest(r: Range): Promise<string[]>;
  apply(r: Range, s: string): void;
};

const BADGE = 'correctorcillo-badge';
const PANEL = 'correctorcillo-panel';
const SIZE = 22;

function worst(ranges: readonly Range[]): string {
  if (!ranges.length) return '#188038';
  if (ranges.some((r) => !r.kind || r.kind === 'spell')) return COLORS.spell;
  if (ranges.some((r) => r.kind !== 'style')) return COLORS.grammar;
  return COLORS.style;
}

export function createBadge(doc: Document, deps: BadgeDeps): Badge {
  let host: Element | null = null;
  let ranges: readonly Range[] = [];
  let badge: HTMLElement | null = null;
  let panel: HTMLElement | null = null;
  const win = doc.defaultView;

  const place = () => {
    if (!host || !badge) return;
    const r = host.getBoundingClientRect();
    const hidden = r.width < 60 || r.height < 16 || r.bottom < 0 || r.top > (win?.innerHeight ?? Infinity);
    badge.style.display = hidden ? 'none' : 'flex';
    const inset = r.height < SIZE + 8 ? (r.height - SIZE) / 2 : 6;
    badge.style.left = `${r.right - SIZE - 6}px`;
    badge.style.top = `${r.bottom - SIZE - inset}px`;
    if (panel) {
      const w = Math.min(340, (win?.innerWidth ?? 400) - 16);
      panel.style.width = `${w}px`;
      panel.style.left = `${Math.max(8, Math.min(r.right - w, (win?.innerWidth ?? 0) - w - 8))}px`;
      const below = r.bottom + 6;
      const room = (win?.innerHeight ?? 800) - below;
      if (room >= 220) {
        panel.style.top = `${below}px`;
        panel.style.bottom = '';
        panel.style.maxHeight = `${Math.min(380, room - 8)}px`;
      } else {
        panel.style.top = '';
        panel.style.bottom = `${(win?.innerHeight ?? 800) - r.top + 6}px`;
        panel.style.maxHeight = `${Math.min(380, r.top - 14)}px`;
      }
    }
  };

  const onMove = () => place();

  // Escape o un clic afuera (que no sea en el contador) cierran el panel.
  const onKey = (e: Event) => {
    if ((e as KeyboardEvent).key === 'Escape') closePanel();
  };
  const onDown = (e: Event) => {
    const t = e.target as Node;
    if (panel?.contains(t) || badge?.contains(t)) return;
    closePanel();
  };

  const closePanel = () => {
    if (!panel) return;
    panel.remove();
    panel = null;
    doc.removeEventListener('keydown', onKey, true);
    doc.removeEventListener('mousedown', onDown, true);
  };

  const renderPanel = () => {
    if (!panel) return;
    const h = (tag: string, css: Partial<CSSStyleDeclaration>, text?: string) => {
      const e = doc.createElement(tag);
      Object.assign(e.style, css);
      if (text !== undefined) e.textContent = text;
      return e;
    };
    const top = h('div', { display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 12px', borderBottom: '1px solid #e8eaed', fontWeight: '600' });
    top.append(h('span', {}, ranges.length ? `${ranges.length} ${ranges.length === 1 ? 'problema' : 'problemas'}` : 'Sin problemas ✓'));
    const x = h('button', { border: '0', background: 'transparent', cursor: 'pointer', fontSize: '16px', color: '#5f6368', padding: '0 4px' }, '×') as HTMLButtonElement;
    x.type = 'button';
    x.setAttribute('aria-label', 'Cerrar');
    x.addEventListener('click', closePanel);
    top.append(x);
    const items: HTMLElement[] = ranges.map((r) => {
      const { label, color } = category(r);
      const item = h('div', { padding: '8px 12px', borderBottom: '1px solid #f1f3f4', borderLeft: `3px solid ${color}` });
      item.className = 'correctorcillo-item';
      const line = h('div', { display: 'flex', gap: '6px', alignItems: 'baseline' });
      line.append(h('span', { fontSize: '10px', fontWeight: '700', textTransform: 'uppercase', color }, label));
      line.append(h('span', { fontWeight: '600', color: '#202124', whiteSpace: 'pre' }, `«${r.word}»`));
      item.append(line, h('div', { color: '#5f6368', margin: '2px 0 4px' }, explain(r)));
      const chips = h('div', { display: 'flex', flexWrap: 'wrap', gap: '4px' });
      const fill = (list: string[]) => {
        chips.replaceChildren();
        for (const s of list.slice(0, 5)) {
          const b = h('button', { border: '0', borderRadius: '4px', background: '#1a73e8', color: '#fff', padding: '2px 8px', cursor: 'pointer', font: 'inherit', fontWeight: '600' }, suggestionLabel(r, s)) as HTMLButtonElement;
          b.type = 'button';
          b.addEventListener('click', () => deps.apply(r, s));
          chips.append(b);
        }
      };
      fill(r.suggestions ?? []);
      if (!r.kind || r.kind === 'spell') {
        void deps.suggest(r).then((more) => fill([...new Set([...(r.suggestions ?? []), ...more])])).catch(() => {});
      }
      item.append(chips);
      return item;
    });
    panel.replaceChildren(top, ...items);
  };

  const openPanel = () => {
    if (panel) return closePanel();
    panel = doc.createElement('div');
    panel.className = PANEL;
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Correctorcillo: problemas encontrados');
    Object.assign(panel.style, {
      position: 'fixed', zIndex: '2147483647', background: '#fff', color: '#202124', border: '1px solid #dadce0', borderRadius: '8px',
      boxShadow: '0 4px 16px rgba(0,0,0,.18)', overflow: 'auto', font: '13px/1.4 system-ui,sans-serif', textAlign: 'left',
    } satisfies Partial<CSSStyleDeclaration>);
    panel.addEventListener('mousedown', (e) => e.preventDefault());
    doc.body.append(panel);
    doc.addEventListener('keydown', onKey, true);
    doc.addEventListener('mousedown', onDown, true);
    renderPanel();
    place();
  };

  const ensure = () => {
    if (badge) return badge;
    badge = doc.createElement('div');
    badge.className = BADGE;
    badge.setAttribute('role', 'button');
    badge.title = 'Correctorcillo';
    Object.assign(badge.style, {
      position: 'fixed', zIndex: '2147483646', width: `${SIZE}px`, height: `${SIZE}px`, borderRadius: '50%', color: '#fff',
      font: '700 11px/1 system-ui,sans-serif', alignItems: 'center', justifyContent: 'center', cursor: 'pointer',
      boxShadow: '0 1px 3px rgba(0,0,0,.3)', userSelect: 'none',
    } satisfies Partial<CSSStyleDeclaration>);
    // El foco se queda en el campo: si no, el corrector lo suelta antes del clic.
    badge.addEventListener('mousedown', (e) => e.preventDefault());
    badge.addEventListener('click', (e) => {
      e.preventDefault();
      openPanel();
    });
    doc.body.append(badge);
    win?.addEventListener('scroll', onMove, true);
    win?.addEventListener('resize', onMove);
    return badge;
  };

  return {
    show(next, list) {
      if (host !== next) closePanel();
      host = next;
      ranges = list;
      const b = ensure();
      b.style.background = worst(list);
      b.textContent = list.length ? String(Math.min(list.length, 99)) : '✓';
      b.title = list.length ? `Correctorcillo: ${list.length} ${list.length === 1 ? 'problema' : 'problemas'} (clic para ver)` : 'Correctorcillo: sin problemas';
      renderPanel();
      place();
    },
    hide() {
      closePanel();
      badge?.remove();
      badge = null;
      host = null;
      ranges = [];
      win?.removeEventListener('scroll', onMove, true);
      win?.removeEventListener('resize', onMove);
    },
    isOpen: () => panel !== null,
  };
}
