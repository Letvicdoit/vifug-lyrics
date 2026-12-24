/**
 * Following a song by where the singer is in it, word by word.
 *
 * The words heard are lined up, in order, against each slide's words. That
 * gives not just "which slide" but "how far into it", which is what lets the
 * screen move on a beat early - as the last words of a slide are sung, the
 * next one is already up - and lets it jump anywhere in the song the moment
 * the singer does (straight to the chorus, back to verse one), not only to
 * the next slide or two.
 */

/** A heard word and a written word are the same: equal, a plural/-ing away, or one letter off in a longer word. */
export function sameWord(heard: string, written: string): boolean {
  if (heard === written) return true;
  const stem = (x: string) => x.replace(/(ing|es|s|'s)$/, "");
  if (heard.length >= 4 && written.length >= 4 && stem(heard) === stem(written)) return true;
  if (heard.length < 5 || written.length < 5 || Math.abs(heard.length - written.length) > 1) return false;
  let diff = 0;
  for (let i = 0, j = 0; i < heard.length && j < written.length; ) {
    if (heard[i] === written[j]) { i++; j++; continue; }
    if (++diff > 1) return false;
    if (heard.length > written.length) i++;
    else if (written.length > heard.length) j++;
    else { i++; j++; }
  }
  return true;
}

/**
 * The longest run of the latest words heard that matches the slide's words in
 * order, ending at (or one word before) the newest word heard. One word the
 * recogniser added or dropped inside the run is forgiven.
 *
 * Returns the run's length and where in the slide it ends (index of its last word).
 */
export function runAtEnd(tail: string[], words: string[]): { len: number; end: number; start: number } {
  let best = { len: 0, end: -1, start: -1 };
  if (!tail.length || !words.length) return best;
  // For each ending position in the slide, walk the heard words backwards.
  for (const lastHeard of [tail.length - 1, tail.length - 2]) {
    if (lastHeard < 0) continue;
    for (let j = words.length - 1; j >= 0; j--) {
      if (!sameWord(tail[lastHeard]!, words[j]!)) continue;
      let i = lastHeard;
      let k = j;
      let len = 0;
      let slack = 1;
      while (i >= 0 && k >= 0) {
        if (sameWord(tail[i]!, words[k]!)) { len++; i--; k--; continue; }
        if (slack <= 0) break;
        slack--;
        // A word heard that is not in the song, or a sung word not heard.
        if (i > 0 && sameWord(tail[i - 1]!, words[k]!)) i--;
        else if (k > 0 && sameWord(tail[i]!, words[k - 1]!)) k--;
        else break;
      }
      if (len > best.len) best = { len, end: j, start: k + 1 };
    }
  }
  return best;
}

export type LyricMove = { to: number; why: "ahead" | "next" | "jump" };

/**
 * Where the screen should be, given the words heard so far.
 *
 * - ahead: the singer is on the last words of the slide on screen, so the
 *   next one goes up now and is there as they reach it.
 * - next: the first words of a coming slide were sung (the singer skipped
 *   ahead, or "ahead" did not catch it).
 * - jump: four or more words in a row from anywhere else in the song - the
 *   chorus out of order, verse one again. A slide whose words repeat (a
 *   chorus sung after every verse) goes to its next appearance.
 *
 * It never goes back to a slide it has just left: as the screen moves on a
 * beat early the singer is still finishing the old one, and that must not
 * pull it back.
 */
export function decideLyricMove(opts: {
  slides: string[][];
  current: number;
  heard: string[];
  /** How many slides ahead "next" looks. */
  lookahead: number;
  /** Words before the end of a slide at which "ahead" moves on (0 = off). */
  aheadWords: number;
  /** ms since the screen last moved, by this or by hand. */
  sinceMove: number;
  /** The slide it moved away from last, which it will not go straight back to. */
  cameFrom: number;
}): LyricMove | null {
  const { slides, current, heard, lookahead, aheadWords, sinceMove, cameFrom } = opts;
  if (sinceMove < 700 || !heard.length) return null;
  const tail = heard.slice(-12);
  const text = (i: number) => (slides[i] ?? []).join(" ");
  const cur = slides[current] ?? [];

  // 1. Ahead: on the last words of the slide on screen.
  if (aheadWords > 0 && current >= 0 && current + 1 < slides.length && cur.length >= 5) {
    const r = runAtEnd(tail, cur);
    // Three words in a row, ending within the last few words of the slide.
    // A slide that sings the same words twice ("how great is our God ... how
    // great is our God") must not move on at the first time: the run has to
    // be longer than anything the start of the slide matches.
    const early = runAtEnd(tail, cur.slice(0, Math.max(0, cur.length - 1 - aheadWords)));
    if (r.len >= 3 && cur.length - 1 - r.end <= aheadWords && r.len > early.len) return { to: current + 1, why: "ahead" };
  }

  // 2. Next: the opening words of a coming slide.
  for (let i = current + 1; i <= Math.min(current + lookahead, slides.length - 1); i++) {
    const s = slides[i]!;
    const r = runAtEnd(tail, s);
    if (r.start !== 0 || r.len < 2) continue;
    // Two words are enough when the slide on screen does not also have them
    // side by side (then it could be the singer still on it).
    const pair = s.slice(0, 2);
    const inCurrent = cur.some((c, k) => sameWord(pair[0]!, c) && cur[k + 1] !== undefined && sameWord(pair[1]!, cur[k + 1]!));
    if (r.len >= (inCurrent ? 4 : 2) && i !== cameFrom) return { to: i, why: "next" };
  }

  // 3. Jump: a run of four or more anywhere else.
  const here = current >= 0 ? runAtEnd(tail, cur).len : 0;
  let best: { i: number; len: number } | null = null;
  let second = 0;
  const seen = new Map<string, number>();
  // Coming slides first, so a repeated chorus lands on its next appearance.
  const order = [...slides.keys()].filter((i) => i > current).concat([...slides.keys()].filter((i) => i < current));
  for (const i of order) {
    const key = text(i);
    if (seen.has(key)) continue; // same words as one already looked at, nearer ahead
    const r = runAtEnd(tail, slides[i]!).len;
    seen.set(key, r);
    if (!best || r > best.len) { if (best) second = Math.max(second, best.len); best = { i, len: r }; }
    else second = Math.max(second, r);
  }
  if (best && best.len >= 4 && best.len > here + 1 && best.len > second && best.i !== current && text(best.i) !== text(current)) {
    if (best.i === cameFrom && sinceMove < 6000) return null;
    return { to: best.i, why: "jump" };
  }
  return null;
}
