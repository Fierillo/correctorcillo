import type { Range } from './check';

// Corre los errores ya marcados según una edición: los que quedan antes o
// después del tramo editado se mantienen (corridos); los que lo tocan se descartan.
export function shiftRanges(prev: string, next: string, ranges: readonly Range[]): Range[] {
  const max = Math.min(prev.length, next.length);
  let p = 0;
  while (p < max && prev[p] === next[p]) p++;
  let s = 0;
  while (s < max - p && prev[prev.length - 1 - s] === next[next.length - 1 - s]) s++;
  const editEnd = prev.length - s;
  const delta = next.length - prev.length;
  return ranges.flatMap((r) => {
    if (r.end < p) return [r];
    if (r.start > editEnd) return [{ ...r, start: r.start + delta, end: r.end + delta }];
    return [];
  });
}
