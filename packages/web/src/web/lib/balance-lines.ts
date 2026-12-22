/**
 * Breaking text into a set number of even lines.
 *
 * Used where words must sit on an exact number of rows: a lyric slide set to
 * two lines, or a verse in a lower third set to three. A browser's own wrap
 * fills each row as far as it can and leaves a short ragged last row; these
 * break at the word boundaries that make the rows as equal as possible, which
 * is what reads well and lets the text be drawn as large as the space allows.
 */

/** Split `text` into exactly `n` rows (fewer if it has fewer words), as even as possible. */
export function balanceLines(text: string, n: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const rows = Math.max(1, Math.min(n, words.length));
  if (rows === 1) return [words.join(" ")];
  // Minimise the longest row (in characters, spaces included) by dynamic
  // programming over break positions: exact, and cheap for verse lengths.
  const len = (a: number, b: number) => words.slice(a, b).join(" ").length;
  const W = words.length;
  const INF = Number.POSITIVE_INFINITY;
  // best[k][i]: smallest possible longest row when words[0..i) fill k rows.
  const best: number[][] = Array.from({ length: rows + 1 }, () => new Array(W + 1).fill(INF));
  const cut: number[][] = Array.from({ length: rows + 1 }, () => new Array(W + 1).fill(0));
  best[0]![0] = 0;
  for (let k = 1; k <= rows; k++) {
    for (let i = k; i <= W; i++) {
      for (let j = k - 1; j < i; j++) {
        const prev = best[k - 1]![j]!;
        if (prev === INF) continue;
        const v = Math.max(prev, len(j, i));
        // Ties go to the later break, so a longer row sits on top - the
        // shape a reader expects, like a pyramid turned over.
        if (v < best[k]![i]! || (v === best[k]![i]! && j > cut[k]![i]!)) {
          best[k]![i] = v;
          cut[k]![i] = j;
        }
      }
    }
  }
  const out: string[] = [];
  let i = W;
  for (let k = rows; k >= 1; k--) {
    const j = cut[k]![i]!;
    out.unshift(words.slice(j, i).join(" "));
    i = j;
  }
  return out;
}

/** How many rows a verse needs in a lower third: about 48 characters a row, at most `max`. */
export function rowsFor(text: string, max: number, perRow = 48): number {
  return Math.max(1, Math.min(max, Math.ceil(text.trim().length / perRow)));
}

/**
 * Lyric lines with any line too long to stay on one row split in two (or
 * more), evenly. `maxChars` is about what fits across a screen at a
 * readable size. Lines already short enough are left exactly as written.
 */
export function splitLongLines(lines: string[], maxChars = 42): { text: string; from: number }[] {
  const out: { text: string; from: number }[] = [];
  lines.forEach((line, from) => {
    const t = line.trim();
    if (t.length <= maxChars) {
      out.push({ text: line, from });
      return;
    }
    for (const part of balanceLines(t, Math.ceil(t.length / maxChars))) out.push({ text: part, from });
  });
  return out;
}
