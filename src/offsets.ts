export type TextSpan = { node: Text; start: number; end: number };
export type TextMap = { text: string; spans: TextSpan[] };
export type CaretSel = { focusNode: Node | null; focusOffset: number };

const BLOCK = new Set([
  'ADDRESS',
  'ARTICLE',
  'ASIDE',
  'BLOCKQUOTE',
  'DD',
  'DIV',
  'DL',
  'DT',
  'FIGCAPTION',
  'FIGURE',
  'FOOTER',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'HEADER',
  'HR',
  'LI',
  'MAIN',
  'NAV',
  'OL',
  'P',
  'PRE',
  'SECTION',
  'TABLE',
  'TBODY',
  'TD',
  'TFOOT',
  'TH',
  'THEAD',
  'TR',
  'UL',
]);

const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE']);

export function mapEditable(root: Element): TextMap {
  const spans: TextSpan[] = [];
  let text = '';
  let needBreak = false;

  const emit = (node: Text) => {
    if (node.data.length === 0) return;
    if (needBreak && text.length > 0 && !text.endsWith('\n')) text += '\n';
    needBreak = false;
    const start = text.length;
    text += node.data;
    spans.push({ node, start, end: text.length });
  };

  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      emit(node as Text);
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as Element;
    if (SKIP.has(el.tagName)) return;
    if (el.tagName === 'BR') {
      text += '\n';
      needBreak = false;
      return;
    }
    if (BLOCK.has(el.tagName) && text.length > 0) needBreak = true;
    for (const child of node.childNodes) walk(child);
    if (BLOCK.has(el.tagName)) needBreak = true;
  };

  for (const child of root.childNodes) walk(child);
  return { text, spans };
}

export function pointAt(
  map: TextMap,
  offset: number,
  edge: 'start' | 'end' = 'start',
): { node: Text; offset: number } | null {
  for (let i = 0; i < map.spans.length; i++) {
    const s = map.spans[i];
    if (offset < s.start) return null;
    if (offset < s.end) return { node: s.node, offset: offset - s.start };
    if (offset === s.end) {
      // En el límite entre dos nodos: el inicio de un rango prefiere el siguiente,
      // el final exclusivo prefiere el actual.
      if (edge === 'start') {
        const next = map.spans[i + 1];
        if (next && next.start === offset) continue;
      }
      return { node: s.node, offset: s.node.data.length };
    }
  }
  return null;
}

export function pointsForRange(
  map: TextMap,
  start: number,
  end: number,
): { start: { node: Text; offset: number }; end: { node: Text; offset: number } } | null {
  const a = pointAt(map, start, 'start');
  const b = pointAt(map, end, 'end');
  if (!a || !b) return null;
  return { start: a, end: b };
}

export function caretOffset(map: TextMap, sel: CaretSel, root: Node): number {
  const node = sel.focusNode;
  if (!node || (node !== root && !root.contains(node))) return map.text.length;

  if (node.nodeType === Node.TEXT_NODE) {
    const s = map.spans.find((sp) => sp.node === node);
    if (!s) return map.text.length;
    return s.start + clamp(sel.focusOffset, 0, s.node.data.length);
  }

  if (node.nodeType === Node.ELEMENT_NODE) {
    const el = node as Element;
    const child = el.childNodes[sel.focusOffset];
    if (child) {
      const start = firstOffsetCovering(map, child);
      if (start != null) return start;
    }
    const prev = el.childNodes[sel.focusOffset - 1];
    if (prev) {
      const end = lastOffsetCovering(map, prev);
      if (end != null) return end;
    }
    const around = firstOffsetCovering(map, el) ?? lastOffsetCovering(map, el);
    if (around != null && !el.childNodes.length) return around;
  }

  return map.text.length;
}

function firstOffsetCovering(map: TextMap, node: Node): number | null {
  if (node.nodeType === Node.TEXT_NODE) {
    const s = map.spans.find((sp) => sp.node === node);
    return s ? s.start : null;
  }
  for (const child of node.childNodes) {
    const found = firstOffsetCovering(map, child);
    if (found != null) return found;
  }
  return null;
}

function lastOffsetCovering(map: TextMap, node: Node): number | null {
  if (node.nodeType === Node.TEXT_NODE) {
    const s = map.spans.find((sp) => sp.node === node);
    return s ? s.end : null;
  }
  for (let i = node.childNodes.length - 1; i >= 0; i--) {
    const found = lastOffsetCovering(map, node.childNodes[i]!);
    if (found != null) return found;
  }
  return null;
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}
