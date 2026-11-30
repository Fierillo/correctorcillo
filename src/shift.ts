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
  // Un ¿ o ¡ faltante abarca desde at (dónde va) hasta su cierre: si la edición cae ahí, se descarta.
  return ranges.flatMap((r) => {
    if (r.end < p) return [r];
    if ((r.at ?? r.start) > editEnd) {
      const moved = { ...r, start: r.start + delta, end: r.end + delta };
      return [r.at === undefined ? moved : { ...moved, at: r.at + delta }];
    }
    return [];
  });
}
