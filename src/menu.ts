import type { Range } from './check';

const MENU_CLASS = 'correctorcillo-menu';

export function errorAt(ranges: readonly Range[], offset: number): Range | undefined {
  return ranges.find((r) => offset >= r.start && offset <= r.end);
}

// Categoría, color y explicación de cada hallazgo, como las tarjetas de LanguageTool.
export const COLORS = { spell: '#d93025', grammar: '#e37400', style: '#1a73e8' } as const;

export function category(r: Range): { label: string; color: string } {
  switch (r.kind) {
    case 'grammar':
      return { label: 'Gramática', color: COLORS.grammar };
    case 'style':
      return { label: 'Estilo', color: COLORS.style };
    case 'context':
      return { label: 'Contexto', color: COLORS.grammar };
    case 'punct':
    case 'coma':
      return { label: 'Puntuación', color: COLORS.grammar };
    default:
      return { label: 'Ortografía', color: COLORS.spell };
  }
}

export function explain(r: Range): string {
  if (r.message) return r.message;
  switch (r.kind) {
    case 'context':
      return 'La palabra existe, pero no suele ir en este contexto. ¿Quisiste decir otra?';
    case 'punct':
      return `En español, la ${r.word === '?' ? 'pregunta' : 'exclamación'} abre con «${r.word === '?' ? '¿' : '¡'}».`;
    case 'coma':
      return r.suggestions?.some((s) => s.includes(',')) ? 'Parece faltar una coma acá.' : 'Esta coma parece sobrar.';
    default:
      return 'Posible error ortográfico.';
  }
}

// Texto del botón de cada sugerencia.
export function suggestionLabel(r: Range, s: string): string {
  if (r.kind === 'punct') return `Abrir la ${s === '¿' ? 'pregunta' : 'exclamación'} con «${s}»`;
  if (r.kind === 'coma') return s.includes(',') ? 'Agregar coma' : 'Quitar coma';
  if (r.rule === 'ESPACIO_ANTES_DE_SIGNO') return 'Quitar el espacio';
  if (r.rule === 'FALTA_ESPACIO_COMA' || r.rule === 'FALTA_ESPACIO_PUNTO') return 'Agregar espacio';
  if (s.trim() === '') return s.length ? 'Un solo espacio' : 'Quitar';
  return s;
}

export type MenuOpts = {
  event: MouseEvent;
  error: Range | undefined;
  suggestions: string[];
  onSuggest: (word: string) => void;
  onAdd: () => void;
  // Solo reglas de gramática y estilo: ignorar este caso o apagar la regla entera.
  onIgnore?: () => void;
  onDisableRule?: () => void;
  // Debajo del clic (clic común) en vez de en el punto (clic derecho).
  below?: boolean;
};

let open: { el: HTMLElement; off: () => void } | null = null;

export function closeMenu(): void {
  if (!open) return;
  open.off();
  open.el.remove();
  open = null;
}

export const menuOpen = () => open !== null;

export function openMenu(opts: MenuOpts): boolean {
  if (!opts.error) return false;
  opts.event.preventDefault();
  opts.event.stopPropagation();
  closeMenu();

  const err = opts.error;
  const doc = opts.event.view?.document ?? document;
  const { label, color } = category(err);
  const el = doc.createElement('div');
  el.className = MENU_CLASS;
  el.setAttribute('role', 'menu');
  Object.assign(el.style, {
    position: 'fixed',
    left: `${opts.event.clientX}px`,
    top: `${opts.event.clientY + (opts.below ? 14 : 0)}px`,
    zIndex: '2147483647',
    background: '#fff',
    color: '#202124',
    border: '1px solid #dadce0',
    borderTop: `3px solid ${color}`,
    borderRadius: '8px',
    boxShadow: '0 4px 16px rgba(0,0,0,.18)',
    padding: '8px 0 6px',
    width: '18rem',
    maxWidth: 'calc(100vw - 16px)',
    font: '13px/1.4 system-ui,sans-serif',
    textAlign: 'left',
  } satisfies Partial<CSSStyleDeclaration>);

  const head = doc.createElement('div');
  head.className = 'correctorcillo-cat';
  head.textContent = label;
  Object.assign(head.style, { padding: '0 12px', fontSize: '11px', fontWeight: '600', letterSpacing: '.04em', textTransform: 'uppercase', color });
  const msg = doc.createElement('div');
  msg.className = 'correctorcillo-msg';
  msg.textContent = explain(err);
  Object.assign(msg.style, { padding: '2px 12px 6px', color: '#3c4043' });
  el.append(head, msg);

  const addBtn = (text: string, action: () => void, chip: boolean) => {
    const b = doc.createElement('button');
    b.type = 'button';
    b.setAttribute('role', 'menuitem');
    b.textContent = text;
    Object.assign(
      b.style,
      chip
        ? { display: 'inline-block', margin: '2px 0 2px 12px', padding: '3px 10px', border: '0', borderRadius: '4px', background: '#1a73e8', color: '#fff', fontWeight: '600', cursor: 'pointer', font: 'inherit' }
        : { display: 'block', width: '100%', textAlign: 'left', padding: '4px 12px', border: '0', background: 'transparent', cursor: 'pointer', font: 'inherit', color: '#5f6368' },
    );
    if (chip) b.style.fontWeight = '600';
    b.addEventListener('click', (e) => {
      e.preventDefault();
      closeMenu();
      action();
    });
    el.append(b);
  };

  // Sin esto, el mousedown le saca el foco al campo y el corrector lo suelta antes del clic.
  el.addEventListener('mousedown', (e) => e.preventDefault());

  for (const s of opts.suggestions) addBtn(suggestionLabel(err, s), () => opts.onSuggest(s), true);
  if (!opts.suggestions.length && err.kind !== 'punct' && err.kind !== 'coma') {
    const none = doc.createElement('div');
    none.textContent = 'Sin sugerencias.';
    Object.assign(none.style, { padding: '0 12px 4px', color: '#80868b', fontStyle: 'italic' });
    el.append(none);
  }
  const hr = doc.createElement('div');
  Object.assign(hr.style, { borderTop: '1px solid #e8eaed', margin: '6px 0 2px' });
  el.append(hr);
  // Un signo (¿, ¡ o coma) no se agrega al diccionario ni se acepta: solo se ofrece corregirlo.
  if (err.kind === 'grammar' || err.kind === 'style') {
    if (opts.onIgnore) addBtn('Ignorar acá', opts.onIgnore, false);
    if (opts.onDisableRule) addBtn('Desactivar esta regla', opts.onDisableRule, false);
  } else if (err.kind !== 'punct' && err.kind !== 'coma') {
    addBtn(err.kind === 'context' ? 'No marcar acá' : 'Agregar al diccionario', () => opts.onAdd(), false);
  } else {
    hr.remove();
  }
  doc.body.append(el);
  keepInView(el, opts.event.clientY);

  const onKey = (e: Event) => {
    if ((e as KeyboardEvent).key === 'Escape') closeMenu();
  };
  const onDown = (e: Event) => {
    if (el.contains(e.target as Node)) return;
    closeMenu();
  };
  doc.addEventListener('keydown', onKey, true);
  doc.addEventListener('mousedown', onDown, true);
  open = {
    el,
    off: () => {
      doc.removeEventListener('keydown', onKey, true);
      doc.removeEventListener('mousedown', onDown, true);
    },
  };
  return true;
}

// Si no entra abajo o a la derecha, se acomoda arriba del clic o contra el borde.
function keepInView(el: HTMLElement, y: number): void {
  const win = el.ownerDocument.defaultView;
  if (!win) return;
  const r = el.getBoundingClientRect();
  if (r.bottom > win.innerHeight && y - r.height - 8 >= 0) el.style.top = `${y - r.height - 8}px`;
  if (r.right > win.innerWidth) el.style.left = `${Math.max(8, win.innerWidth - r.width - 8)}px`;
}
