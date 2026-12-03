import type { Range } from './check';
import { mapEditable, pointsForRange } from './offsets';

export type Painter = {
  paint(host: Element, ranges: Range[]): void;
  clear(host: Element): void;
};

const HIGHLIGHT = 'correctorcillo';
const HIGHLIGHT_CTX = 'correctorcillo-contexto';
const HIGHLIGHT_STYLE = 'correctorcillo-estilo';
const STYLE_CLASS = 'correctorcillo-sty';
const MIRROR_CLASS = 'correctorcillo-mirror';
const MIRROR_INNER = 'correctorcillo-mirror-inner';
const ERR_CLASS = 'correctorcillo-err';
const CTX_CLASS = 'correctorcillo-ctx';
const STYLE_ID = 'correctorcillo-style';

const STYLE = `::highlight(correctorcillo){text-decoration:underline wavy red}
.correctorcillo-mirror{position:fixed;margin:0;overflow:hidden;pointer-events:none;color:transparent;background:transparent;caret-color:transparent;z-index:2147483646}
.correctorcillo-mirror-inner{margin:0;color:transparent;background:transparent}
.correctorcillo-err{color:transparent;text-decoration:underline wavy red;text-decoration-color:red}
::highlight(correctorcillo-contexto){text-decoration:underline dotted 2px #f59e0b}
.correctorcillo-ctx{color:transparent;text-decoration:underline dotted 2px #f59e0b;text-decoration-color:#f59e0b}
::highlight(correctorcillo-estilo){text-decoration:underline dotted 2px #1a73e8}
.correctorcillo-sty{color:transparent;text-decoration:underline dotted 2px #1a73e8;text-decoration-color:#1a73e8}`;

// Subrayado suave: palabra fuera de contexto, ¿/¡ faltante o coma (avisos, no errores de ortografía).
const isContext = (r: Range) => r.kind === 'context' || r.kind === 'punct' || r.kind === 'coma' || r.kind === 'grammar';
const isStyle = (r: Range) => r.kind === 'style';

const COPY_STYLES = [
  'boxSizing',
  'borderTopWidth',
  'borderRightWidth',
  'borderBottomWidth',
  'borderLeftWidth',
  'borderTopStyle',
  'borderRightStyle',
  'borderBottomStyle',
  'borderLeftStyle',
  'paddingTop',
  'paddingRight',
  'paddingBottom',
  'paddingLeft',
  'fontStyle',
  'fontVariant',
  'fontWeight',
  'fontStretch',
  'fontSize',
  'fontFamily',
  'letterSpacing',
  'wordSpacing',
  'textAlign',
  'textTransform',
  'textIndent',
  'lineHeight',
  'whiteSpace',
  'wordWrap',
  'overflowWrap',
  'tabSize',
  'direction',
  'writingMode',
] as const;

type Mirror = { wrap: HTMLElement; inner: HTMLElement; cleanup: () => void };
const mirrors = new WeakMap<Element, Mirror>();

export function createPainter(_doc: Document): Painter {
  return {
    paint(host, ranges) {
      paintErrors(host, ranges);
    },
    clear(host) {
      clearPaint(host);
    },
  };
}

export function paintErrors(host: Element, ranges: Range[]): globalThis.Range[] {
  ensureStyle(host.ownerDocument);
  const root = host.getRootNode();
  if (typeof ShadowRoot !== 'undefined' && root instanceof ShadowRoot) ensureShadowStyle(root);
  if (isTextControl(host)) {
    paintMirror(host, ranges);
    return [];
  }
  return paintHighlight(host, ranges);
}

export function clearPaint(host: Element): void {
  if (isTextControl(host)) clearMirror(host);
  else clearHighlight(host.ownerDocument);
}

function isTextControl(el: Element): el is HTMLTextAreaElement | HTMLInputElement {
  return el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement;
}

function paintHighlight(host: Element, ranges: Range[]): globalThis.Range[] {
  const map = mapEditable(host);
  const doc = host.ownerDocument;
  const spell: globalThis.Range[] = [];
  const context: globalThis.Range[] = [];
  const style: globalThis.Range[] = [];
  for (const r of ranges) {
    const pts = pointsForRange(map, r.start, r.end);
    if (!pts) continue;
    const range = doc.createRange();
    range.setStart(pts.start.node, pts.start.offset);
    range.setEnd(pts.end.node, pts.end.offset);
    (isStyle(r) ? style : isContext(r) ? context : spell).push(range);
  }
  const css = doc.defaultView?.CSS;
  if (css?.highlights && typeof Highlight !== 'undefined') {
    css.highlights.set(HIGHLIGHT, new Highlight(...spell));
    css.highlights.set(HIGHLIGHT_CTX, new Highlight(...context));
    css.highlights.set(HIGHLIGHT_STYLE, new Highlight(...style));
  }
  return [...spell, ...context, ...style];
}

function clearHighlight(doc: Document): void {
  doc.defaultView?.CSS?.highlights?.delete(HIGHLIGHT);
  doc.defaultView?.CSS?.highlights?.delete(HIGHLIGHT_CTX);
  doc.defaultView?.CSS?.highlights?.delete(HIGHLIGHT_STYLE);
}

function paintMirror(host: HTMLTextAreaElement | HTMLInputElement, ranges: Range[]): void {
  const doc = host.ownerDocument;
  let entry = mirrors.get(host);
  if (!entry) {
    const wrap = doc.createElement('div');
    wrap.className = MIRROR_CLASS;
    wrap.setAttribute('aria-hidden', 'true');
    wrap.style.pointerEvents = 'none';
    const inner = doc.createElement('div');
    inner.className = MIRROR_INNER;
    wrap.append(inner);
    doc.body.append(wrap);

    const onScroll = () => syncScroll(host, inner);
    const onWin = () => syncBox(host, wrap, inner);
    host.addEventListener('scroll', onScroll);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onWin) : undefined;
    ro?.observe(host);
    doc.defaultView?.addEventListener('scroll', onWin, true);
    doc.defaultView?.addEventListener('resize', onWin);
    entry = {
      wrap,
      inner,
      cleanup: () => {
        host.removeEventListener('scroll', onScroll);
        ro?.disconnect();
        doc.defaultView?.removeEventListener('scroll', onWin, true);
        doc.defaultView?.removeEventListener('resize', onWin);
      },
    };
    mirrors.set(host, entry);
  }
  entry.inner.replaceChildren(...mirrorNodes(doc, host.value, ranges));
  syncBox(host, entry.wrap, entry.inner);
}

function mirrorNodes(doc: Document, text: string, ranges: Range[]): Array<Text | HTMLElement> {
  const nodes: Array<Text | HTMLElement> = [];
  let i = 0;
  for (const r of [...ranges].sort((a, b) => a.start - b.start)) {
    if (r.start > i) nodes.push(doc.createTextNode(text.slice(i, r.start)));
    const span = doc.createElement('span');
    span.className = isStyle(r) ? STYLE_CLASS : isContext(r) ? CTX_CLASS : ERR_CLASS;
    span.textContent = text.slice(r.start, r.end);
    nodes.push(span);
    i = Math.max(i, r.end);
  }
  if (i < text.length) nodes.push(doc.createTextNode(text.slice(i)));
  return nodes;
}

function syncBox(host: HTMLTextAreaElement | HTMLInputElement, wrap: HTMLElement, inner: HTMLElement): void {
  const rect = host.getBoundingClientRect();
  wrap.style.left = `${rect.left}px`;
  wrap.style.top = `${rect.top}px`;
  wrap.style.width = `${rect.width}px`;
  wrap.style.height = `${rect.height}px`;
  const cs = host.ownerDocument.defaultView?.getComputedStyle(host);
  if (cs) {
    for (const key of COPY_STYLES) {
      inner.style[key] = cs[key];
    }
    wrap.style.borderColor = 'transparent';
    wrap.style.borderStyle = cs.borderStyle;
    wrap.style.borderWidth = cs.borderWidth;
  }
  syncScroll(host, inner);
}

function syncScroll(host: HTMLTextAreaElement | HTMLInputElement, inner: HTMLElement): void {
  inner.style.transform = `translate(-${host.scrollLeft}px, -${host.scrollTop}px)`;
}

function clearMirror(host: HTMLTextAreaElement | HTMLInputElement): void {
  const entry = mirrors.get(host);
  if (!entry) return;
  entry.cleanup();
  entry.wrap.remove();
  mirrors.delete(host);
}

function ensureShadowStyle(root: ShadowRoot): void {
  if (root.getElementById(STYLE_ID)) return;
  const style = root.ownerDocument.createElement('style');
  style.id = STYLE_ID;
  style.textContent = STYLE;
  root.append(style);
}

function ensureStyle(doc: Document): void {
  if (doc.getElementById(STYLE_ID)) return;
  const style = doc.createElement('style');
  style.id = STYLE_ID;
  style.textContent = STYLE;
  (doc.head ?? doc.documentElement).append(style);
}
