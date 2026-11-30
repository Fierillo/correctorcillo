import type { Range } from './check';

const MENU_CLASS = 'correctorcillo-menu';

export function errorAt(ranges: readonly Range[], offset: number): Range | undefined {
  return ranges.find((r) => offset >= r.start && offset <= r.end);
}

export type MenuOpts = {
  event: MouseEvent;
  error: Range | undefined;
  suggestions: string[];
  onSuggest: (word: string) => void;
  onAdd: () => void;
};

let open: { el: HTMLElement; off: () => void } | null = null;

export function closeMenu(): void {
  if (!open) return;
  open.off();
  open.el.remove();
  open = null;
}

export function openMenu(opts: MenuOpts): boolean {
  if (!opts.error) return false;
  opts.event.preventDefault();
  opts.event.stopPropagation();
  closeMenu();

  const doc = opts.event.view?.document ?? document;
  const el = doc.createElement('div');
  el.className = MENU_CLASS;
  el.setAttribute('role', 'menu');
  Object.assign(el.style, {
    position: 'fixed',
    left: `${opts.event.clientX}px`,
    top: `${opts.event.clientY}px`,
    zIndex: '2147483647',
    background: '#fff',
    color: '#111',
    border: '1px solid #c8c8c8',
    borderRadius: '6px',
    boxShadow: '0 2px 8px rgba(0,0,0,.2)',
    padding: '4px 0',
    minWidth: '12rem',
    font: '13px/1.4 system-ui,sans-serif',
  } satisfies Partial<CSSStyleDeclaration>);

  const addBtn = (label: string, action: () => void) => {
    const b = doc.createElement('button');
    b.type = 'button';
    b.setAttribute('role', 'menuitem');
    b.textContent = label;
    Object.assign(b.style, {
      display: 'block',
      width: '100%',
      textAlign: 'left',
      padding: '4px 12px',
      border: '0',
      background: 'transparent',
      cursor: 'pointer',
      font: 'inherit',
      color: 'inherit',
    } satisfies Partial<CSSStyleDeclaration>);
    b.addEventListener('click', (e) => {
      e.preventDefault();
      closeMenu();
      action();
    });
    el.append(b);
  };

  // Sin esto, el mousedown le saca el foco al campo y el corrector lo suelta antes del clic.
  el.addEventListener('mousedown', (e) => e.preventDefault());

  // Primero, para que no quede cortado abajo de la pantalla.
  // Un signo (¿, ¡ o coma) no se agrega al diccionario ni se acepta: solo se ofrece corregirlo.
  const openerLabel = (s: string) => `Abrir la ${s === '¿' ? 'pregunta' : 'exclamación'} con «${s}»`;
  const comaLabel = (s: string) => (s.includes(',') ? 'Agregar coma' : 'Quitar coma');
  const kind = opts.error.kind;
  const label = kind === 'punct' ? openerLabel : kind === 'coma' ? comaLabel : (s: string) => s;
  if (kind !== 'punct' && kind !== 'coma') addBtn(kind === 'context' ? 'No marcar acá' : 'Agregar al diccionario', () => opts.onAdd());
  for (const s of opts.suggestions) addBtn(label(s), () => opts.onSuggest(s));
  doc.body.append(el);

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
