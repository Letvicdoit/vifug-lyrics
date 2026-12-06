/**
 * Several verses on one slide, and two versions side by side.
 * Pure helpers so the wording of captions and lines is testable.
 */

/** [1,2,3,5] -> "1-3,5". Sorted, de-duplicated. */
export function verseSpan(nums: number[]): string {
  const n = [...new Set(nums)].sort((a, b) => a - b);
  const out: string[] = [];
  for (let i = 0; i < n.length; ) {
    let j = i;
    while (j + 1 < n.length && n[j + 1] === n[j]! + 1) j++;
    out.push(j > i ? `${n[i]}-${n[j]}` : `${n[i]}`);
    i = j + 1;
  }
  return out.join(",");
}

/** The verses from a to b inclusive, clamped to 1..max. */
export function verseRange(a: number, b: number, max: number): number[] {
  const lo = Math.max(1, Math.min(a, b));
  const hi = Math.min(max, Math.max(a, b));
  return Array.from({ length: Math.max(0, hi - lo + 1) }, (_, i) => lo + i);
}

/**
 * The lines for a set of verses of one version: one line per verse, each
 * starting with its number when there is more than one, so people can tell
 * where one verse ends and the next begins.
 */
export function passageLines(nums: number[], texts: string[]): string[] {
  const sorted = [...new Set(nums)].sort((a, b) => a - b);
  const lines = sorted.map((n) => ({ n, t: (texts[n - 1] ?? "").trim() })).filter((l) => l.t);
  return sorted.length > 1 ? lines.map((l) => `${l.n} ${l.t}`) : lines.map((l) => l.t);
}
