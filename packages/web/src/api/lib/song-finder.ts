/**
 * Which song is being sung, from the words a microphone heard.
 *
 * Auto-follow already keeps up with a song once it is on the screen. This is
 * the step before: the worship leader starts "Amazing grace, how sweet the
 * sound" with nothing up, and the app finds the song - in the library first,
 * and failing that in the open lyrics database, where the operator is asked
 * before anything is imported.
 *
 * The evidence is a run of words heard in the same order as a song has them.
 * Single shared words prove nothing ("Lord", "Jesus", "hallelujah" are in half
 * the library), and neither does a run made only of little words ("and I will
 * be"), so a run counts only when it is long enough and carries real words.
 * A song is chosen only when it is clearly ahead of the next best: two songs
 * that share a line wait until the singing gets to a line only one has.
 */

const STOP = new Set(
  (
    "a an and are as at be but by do for from he her him his i if in into is it its me my no not of oh on or our " +
    "she so that the thee their them then there they thou thy to up us was we were what when who will with ye you your " +
    "o yeah ooh la na da hey"
  ).split(" "),
);

/** Lowercase words, apostrophes dropped ("name's" -> "names"), digits kept. */
export function songTokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(Boolean)
    // Hymnals write "O" where singers (and speech recognisers) say "oh".
    .map((w) => (w === "oh" ? "o" : w));
}

export type Run = {
  /** Words matched in order. */
  length: number;
  /** Of those, words that are not little words. */
  content: number;
  /** Index in the song's words where the run ends (exclusive). */
  songEnd: number;
  /** Index in the heard words where the run ends (exclusive). */
  heardEnd: number;
};

/**
 * The longest stretch of `heard` that appears word for word in `song`.
 * Dynamic programming over the two word lists; both are short enough (a few
 * dozen heard words, a few hundred song words) to do for every song.
 */
export function longestRun(heard: string[], song: string[], common?: Set<string>): Run {
  let best: Run = { length: 0, content: 0, songEnd: 0, heardEnd: 0 };
  if (!heard.length || !song.length) return best;
  let prev = new Array<number>(song.length + 1).fill(0);
  let prevC = new Array<number>(song.length + 1).fill(0);
  for (let i = 1; i <= heard.length; i++) {
    const cur = new Array<number>(song.length + 1).fill(0);
    const curC = new Array<number>(song.length + 1).fill(0);
    const w = heard[i - 1]!;
    const isContent = STOP.has(w) || common?.has(w) ? 0 : 1;
    for (let j = 1; j <= song.length; j++) {
      if (song[j - 1] === w) {
        cur[j] = prev[j - 1]! + 1;
        curC[j] = prevC[j - 1]! + isContent;
        if (curC[j]! > best.content || (curC[j] === best.content && cur[j]! > best.length)) {
          best = { length: cur[j]!, content: curC[j]!, songEnd: j, heardEnd: i };
        }
      }
    }
    prev = cur;
    prevC = curC;
  }
  return best;
}

/** Enough for a match: four real words in order, in a run of at least five. */
export const MIN_RUN = 5;
export const MIN_CONTENT = 4;

export const isStrong = (r: Run) => r.length >= MIN_RUN && r.content >= MIN_CONTENT;

export type LibrarySong = { id: string; title: string; text: string };
export type IndexedSong = { id: string; title: string; words: string[]; lines: { start: number; text: string }[] };

/** Words of a song, with where each line starts, for finding the line a run ended on. */
export function indexSong(s: LibrarySong): IndexedSong {
  const words: string[] = [];
  const lines: { start: number; text: string }[] = [];
  for (const raw of s.text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || /^\[.*\]$/.test(line)) continue;
    const t = songTokens(line);
    if (!t.length) continue;
    lines.push({ start: words.length, text: line });
    words.push(...t);
  }
  return { id: s.id, title: s.title, words, lines };
}

export type Found = { id: string; title: string; line: string; run: number };

/**
 * Words in so many of the library's songs that hearing them says nothing
 * about which one is sung: "life", "faithful", "love", "lord" in a worship
 * library. Counted as little words. A small library has none.
 */
export function commonWords(songs: IndexedSong[]): Set<string> {
  const df = new Map<string, number>();
  for (const s of songs) for (const w of new Set(s.words)) df.set(w, (df.get(w) ?? 0) + 1);
  const limit = Math.max(4, songs.length * 0.25);
  return new Set([...df].filter(([, n]) => n > limit).map(([w]) => w));
}

/**
 * The library song being sung, or null.
 *
 * Clearly ahead means its run carries at least two more real words than any
 * other song's. `line` is the line the singing has reached, so the screen can
 * start there rather than at the top.
 */
export function identifySong(heardText: string, songs: IndexedSong[], common: Set<string> = commonWords(songs)): Found | null {
  const heard = songTokens(heardText).slice(-40);
  if (heard.length < MIN_RUN) return null;
  let best: { s: IndexedSong; r: Run } | null = null;
  let second = 0;
  for (const s of songs) {
    const r = longestRun(heard, s.words, common);
    if (!best || r.content > best.r.content || (r.content === best.r.content && r.length > best.r.length)) {
      if (best && best.s.title.toLowerCase() !== s.title.toLowerCase()) second = Math.max(second, best.r.content);
      best = { s, r };
    } else if (best.s.title.toLowerCase() !== s.title.toLowerCase()) {
      second = Math.max(second, r.content);
    }
  }
  if (!best || !isStrong(best.r) || best.r.content - second < 2) return null;
  const at = best.r.songEnd - 1;
  let line = best.s.lines[0]?.text ?? "";
  for (const l of best.s.lines) if (l.start <= at) line = l.text;
  return { id: best.s.id, title: best.s.title, line, run: best.r.length };
}

/**
 * Short phrases to look a song up by name in the online database, which
 * searches titles and artists, not lyrics.
 *
 * A song's title is nearly always words from it: the first line ("Amazing
 * grace"), or the line the chorus keeps coming back to ("Way maker", "How
 * great thou art"). So: phrases heard more than once first, then the opening
 * words of what was heard. Two to four words, never starting or ending on a
 * little word, and never one already tried.
 */
export function titleQueries(heardText: string, tried: Iterable<string> = [], max = 4): string[] {
  const words = songTokens(heardText).slice(-40);
  const done = new Set(tried);
  const ok = (g: string[]) => !STOP.has(g[0]!) && !STOP.has(g[g.length - 1]!) && g.some((w) => w.length > 2);
  const count = new Map<string, number>();
  const order: string[] = [];
  for (let n = 4; n >= 2; n--) {
    for (let i = 0; i + n <= words.length; i++) {
      const g = words.slice(i, i + n);
      if (!ok(g)) continue;
      const k = g.join(" ");
      if (!count.has(k)) order.push(k);
      count.set(k, (count.get(k) ?? 0) + 1);
    }
  }
  const repeated = order.filter((k) => count.get(k)! > 1).sort((a, b) => count.get(b)! - count.get(a)!);
  // The opening: first two and three words that make a phrase.
  const opening: string[] = [];
  for (let i = 0; i < Math.min(words.length, 8) && opening.length < 2; i++) {
    for (const n of [2, 3]) {
      const g = words.slice(i, i + n);
      if (g.length === n && ok(g)) opening.push(g.join(" "));
    }
  }
  const out: string[] = [];
  for (const k of [...repeated, ...opening, ...order]) {
    if (out.length >= max) break;
    if (!done.has(k) && !out.includes(k)) out.push(k);
  }
  return out;
}

export type OnlineHit = { title: string; artist: string; text: string };

/** The online result whose lyrics really contain what was sung, best first; null when none do. */
export function pickOnline<T extends OnlineHit>(heardText: string, hits: T[]): (T & { run: number; line: string }) | null {
  const heard = songTokens(heardText).slice(-40);
  let best: (T & { run: number; line: string; content: number }) | null = null;
  for (const h of hits) {
    const idx = indexSong({ id: "", title: h.title, text: h.text });
    const r = longestRun(heard, idx.words);
    if (!isStrong(r)) continue;
    if (best && r.content <= best.content) continue;
    let line = idx.lines[0]?.text ?? "";
    for (const l of idx.lines) if (l.start <= r.songEnd - 1) line = l.text;
    best = { ...h, run: r.length, line, content: r.content };
  }
  if (!best) return null;
  const { content: _c, ...rest } = best;
  return rest as T & { run: number; line: string };
}

/**
 * What was heard, less the stretches that belong to the song already up.
 * The end of one song and the start of the next arrive in the same few
 * seconds of words; looking the new one up online by "now I see come thou"
 * finds nothing. Three words in a row from the song up are enough to drop:
 * it is known to be the song being sung, so no stronger proof is needed.
 */
export function withoutSong(heardText: string, song: IndexedSong | undefined): string {
  let heard = songTokens(heardText);
  if (!song) return heard.join(" ");
  for (let k = 0; k < 6; k++) {
    // Runs are found with every word counting, little ones included.
    const r = longestRun(heard, song.words);
    if (r.length < 3) break;
    heard = [...heard.slice(0, r.heardEnd - r.length), ...heard.slice(r.heardEnd)];
  }
  return heard.join(" ");
}

/**
 * A song name from a search by the sung words (Genius), checked against what
 * was sung. Genius matches loosely - "Daddy Igwe" for a song that says
 * "Igwe" - and a name is only believed when its words were sung in a row.
 * Returns how many times the name was heard; 0 when it was not.
 */
export function titleHeardTimes(title: string, heardText: string): number {
  const clean = title
    .replace(/\(.*?\)|\[.*?\]/g, " ")
    .replace(/\b(feat|ft|featuring|live|official|video|audio|lyrics?)\b.*$/i, " ");
  const t = songTokens(clean);
  if (!t.length || !t.some((w) => !STOP.has(w) && w.length >= 3)) return 0;
  const heard = songTokens(heardText);
  let n = 0;
  for (let i = 0; i + t.length <= heard.length; i++) {
    if (t.every((w, k) => heard[i + k] === w)) n++;
  }
  return n;
}

/** A web search for a song's lyrics, for the operator to open: their browser, their choice of page. */
export function lyricsSearchUrl(title: string, artist: string): string {
  return `https://www.google.com/search?q=${encodeURIComponent(`"${title}" ${artist} lyrics`)}`;
}
