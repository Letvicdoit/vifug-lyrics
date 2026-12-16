/**
 * Following a presentation by voice.
 *
 * Two things a presenter does that songs do not: tell the operator where to go
 * ("next slide", "go back one slide", "slide five"), and say the words that are
 * written on a slide, in any order of slides - a question from the floor sends
 * them back, a skipped slide jumps them forward.
 *
 * Pure functions so both are testable without a microphone.
 */

export type SlideCommand =
  | { kind: "next" }
  | { kind: "prev" }
  | { kind: "goto"; slide: number }
  | { kind: "first" }
  | { kind: "last" };

const NUMBER_WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17,
  eighteen: 18, nineteen: 19, twenty: 20,
};

const NUM = "(\\d{1,3}|" + Object.keys(NUMBER_WORDS).join("|") + ")";

const PATTERNS: { re: RegExp; make: (m: RegExpExecArray) => SlideCommand }[] = [
  { re: /\b(?:next|following) slide\b/g, make: () => ({ kind: "next" }) },
  { re: /\bnext one please\b|\bnext please\b|\bnext page\b/g, make: () => ({ kind: "next" }) },
  { re: /\b(?:previous|prior) slide\b|\bback (?:one |a )?slide\b|\bgo back (?:one |a )?slide\b|\bone slide back\b|\bprevious one\b/g, make: () => ({ kind: "prev" }) },
  { re: /\bfirst slide\b|\bback to the (?:start|beginning)\b|\bgo to the beginning\b/g, make: () => ({ kind: "first" }) },
  { re: /\b(?:final|very last|last) slide\b|\bgo to the end\b/g, make: () => ({ kind: "last" }) },
  { re: new RegExp(`\\b(?:go to |jump to |show |turn to |let'?s go to |back to )?slide (?:number )?${NUM}\\b`, "g"), make: (m) => ({ kind: "goto", slide: toNumber(m[1]!) }) },
];

function toNumber(s: string): number {
  return /^\d+$/.test(s) ? parseInt(s, 10) : NUMBER_WORDS[s] ?? 0;
}

const clean = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}\s']/gu, " ").replace(/\s+/g, " ").trim();

/**
 * Every spoken slide command in a sentence, in order, each with a stable id: the
 * words up to and including the command. The same command heard again as an
 * interim sentence firms up (more words after it) keeps the same id, so it is
 * acted on once.
 */
export function parseSlideCommands(sentence: string): { id: string; command: SlideCommand }[] {
  const text = clean(sentence);
  const found: { end: number; command: SlideCommand }[] = [];
  for (const { re, make } of PATTERNS) {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) found.push({ end: m.index + m[0].length, command: make(m) });
  }
  found.sort((a, b) => a.end - b.end);
  // A "slide five" inside "go to slide five" is one command, not two.
  const out: { id: string; command: SlideCommand }[] = [];
  let lastEnd = -1;
  for (const f of found) {
    if (f.end === lastEnd) continue;
    lastEnd = f.end;
    out.push({ id: text.slice(Math.max(0, f.end - 60), f.end), command: f.command });
  }
  return out;
}

/** The slide index a command points at, or -1 if there is nowhere to go. */
export function commandTarget(c: SlideCommand, current: number, count: number): number {
  if (count <= 0) return -1;
  const at = (i: number) => (i >= 0 && i < count && i !== current ? i : -1);
  switch (c.kind) {
    case "next": return at(Math.min(current + 1, count - 1));
    case "prev": return at(Math.max(current - 1, 0));
    case "first": return at(0);
    case "last": return at(count - 1);
    case "goto": return c.slide >= 1 ? at(c.slide - 1) : -1;
  }
}

export function tokens(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);
}

/** Longest run of consecutive words shared, in order, by two word lists. */
export function longestRun(a: string[], b: string[]): number {
  let best = 0;
  let prev = new Array<number>(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i++) {
    const cur = new Array<number>(b.length + 1).fill(0);
    for (let j = 1; j <= b.length; j++) {
      if (a[i - 1] === b[j - 1]) {
        cur[j] = prev[j - 1]! + 1;
        if (cur[j]! > best) best = cur[j]!;
      }
    }
    prev = cur;
  }
  return best;
}

/**
 * The slide, anywhere in the deck, whose words the presenter is saying.
 *
 * A run of consecutive words from the slide has to be heard, long enough to
 * mean it (4 to 6 words, depending on how much the slide has), and it has to be
 * heard of ONE slide more than any other, so a phrase repeated across slides
 * ("the Lord is good") decides nothing. Slides with fewer than four words
 * cannot be found this way. Never the slide already on screen. A slide's
 * speaker notes count too, so a presenter reading from notes is followed.
 */
export function findSpokenSlide(
  spoken: string[],
  slides: { sourceLines: string[]; notes?: string[] }[],
  current: number,
): number {
  if (spoken.length < 4) return -1;
  const tail = spoken.slice(-24);
  let best = -1;
  let bestRun = 0;
  let second = 0;
  slides.forEach((s, i) => {
    // The slide's words and its speaker notes are matched apart, so a run
    // cannot be pieced together across the join between them.
    let run = 0;
    for (const part of [s.sourceLines, s.notes ?? []]) {
      const t = tokens(part.join(" "));
      if (t.length < 4) continue;
      const need = Math.max(4, Math.min(6, Math.ceil(t.length * 0.6)));
      const r = longestRun(tail, t);
      if (r >= need && r > run) run = r;
    }
    if (!run) return;
    if (run > bestRun) {
      second = bestRun;
      bestRun = run;
      best = i;
    } else if (run > second) second = run;
  });
  if (best < 0 || best === current || bestRun <= second) return -1;
  return best;
}
