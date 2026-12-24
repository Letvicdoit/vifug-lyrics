/**
 * Voice commands for the app itself: "go to the Bible tab", "look for Amazing
 * Grace", "open the welcome slide".
 *
 * A preacher says "go to the Bible" or "look for the Lord" all the time, so a
 * tab change needs the word tab/page/section/screen after the name. A search
 * is only acted on when something in the library really matches it (the caller
 * checks), so a stray "look for" does nothing.
 */

export type AppTab = "lyrics" | "bible" | "presentation" | "media" | "visuals" | "plans" | "history";

export type AppCommand =
  | { kind: "tab"; tab: AppTab }
  /** live: said as "display ..." / "put ... on the screen" - straight to the screen, not only Preview. */
  | { kind: "find"; query: string; hint: AppTab | null; live?: boolean };

/*
 * Tab names, with the ways a speech engine commonly mishears them. A heard
 * word also counts when it is one letter off a name (two for long names), so
 * "midia", "lyric" or "presentations" still land.
 */
const TAB_NAMES: [AppTab, string[]][] = [
  ["lyrics", ["lyrics", "lyric", "lyrical", "songs", "song", "hymns", "hymn"]],
  ["bible", ["bible", "bibles", "scripture", "scriptures", "bibel"]],
  ["presentation", ["presentation", "presentations", "slides", "slideshow", "slideshows", "present station", "presentational"]],
  ["media", ["media", "medium", "mediums", "midia", "medea", "meteor", "meadow", "images", "image", "pictures", "picture", "videos"]],
  ["visuals", ["visuals", "visual", "vj", "video mixer", "mixer"]],
  ["plans", ["plans", "plan", "service plan", "order of service"]],
  ["history", ["history"]],
];

const NOUNS = new Set(["tab", "tabs", "page", "section", "screen", "panel", "tap", "type"]);
const GO_WORDS = new Set(["go", "goto", "switch", "take", "open", "show", "move", "change", "to", "me", "the", "my", "our", "please", "now", "okay", "ok", "vifug"]);

const stop = new Set(["the", "a", "an", "my", "our", "please", "for", "me", "that", "this", "called", "named", "titled"]);
const trailing = new Set(["slide", "slides", "song", "songs", "hymn", "verse", "scripture", "image", "picture", "file", "video", "presentation", "deck", "flyer", "please", "now", "live"]);

const clean = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}\s':]/gu, " ").replace(/\s+/g, " ").trim();

/** Letters that differ between two words (edit distance), stopping early past `max`. */
function editDistance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let low = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (cur[j]! < low) low = cur[j]!;
    }
    if (low > max) return max + 1;
    prev = cur;
  }
  return prev[b.length]!;
}

const near = (heard: string, name: string) => {
  if (heard === name) return true;
  if (name.length < 5 || heard.length < 4) return false;
  return editDistance(heard, name, name.length >= 9 ? 2 : 1) <= (name.length >= 9 ? 2 : 1);
};

/** The tab named by the words starting at token i, and how many words it took. */
function tabAt(tokens: string[], i: number): { tab: AppTab; len: number } | null {
  for (const [tab, names] of TAB_NAMES) {
    for (const name of names) {
      const parts = name.split(" ");
      if (parts.every((p, k) => tokens[i + k] !== undefined && near(tokens[i + k]!, p))) return { tab, len: parts.length };
    }
  }
  return null;
}

function tidyQuery(raw: string): { query: string; hint: AppTab | null } {
  let words = raw.split(" ").filter(Boolean);
  const cut = words.findIndex((w, i) => i > 0 && (w === "then" || w === "and" && words[i + 1] === "then"));
  if (cut > 0) words = words.slice(0, cut);
  let hint: AppTab | null = null;
  while (words.length && stop.has(words[0]!)) words.shift();
  while (words.length && (trailing.has(words[words.length - 1]!) || stop.has(words[words.length - 1]!))) {
    const w = words.pop()!;
    if (w === "slide" || w === "slides" || w === "presentation" || w === "deck") hint = "presentation";
    else if (w === "song" || w === "songs" || w === "hymn") hint = "lyrics";
    else if (w === "verse" || w === "scripture") hint = "bible";
    else if (w === "image" || w === "picture" || w === "video" || w === "flyer" || w === "file") hint = hint ?? "media";
  }
  return { query: words.slice(0, 8).join(" "), hint };
}

/**
 * Every app command in a sentence, in order. The id is the words up to the end
 * of the command, so a sentence heard again as it grows is acted on once.
 *
 * A tab is named with tab/page/section/screen after it ("media tab", "go to
 * the Bible page"), so "go to the Bible and read" is never one. A finished
 * sentence that is nothing but a tab's name ("media", "open presentations")
 * counts too - but only finished: a sermon sentence starts with "Bible..."
 * often enough.
 */
export function parseAppCommands(sentence: string, opts: { final?: boolean } = {}): { id: string; command: AppCommand }[] {
  const final = opts.final ?? true;
  const text = clean(sentence);
  const found: { at: number; end: number; command: AppCommand }[] = [];

  // Word positions, so a command can be placed in the sentence.
  const tokens: string[] = [];
  const starts: number[] = [];
  for (const m of text.matchAll(/\S+/g)) { tokens.push(m[0]); starts.push(m.index!); }
  const endOf = (i: number) => starts[i]! + tokens[i]!.length;

  for (let i = 0; i < tokens.length; i++) {
    const hit = tabAt(tokens, i);
    if (!hit) continue;
    const j = i + hit.len;
    if (!NOUNS.has(tokens[j] ?? "")) continue;
    let from = i;
    while (from > 0 && GO_WORDS.has(tokens[from - 1]!)) from--;
    found.push({ at: starts[from]!, end: endOf(j), command: { kind: "tab", tab: hit.tab } });
    i = j;
  }

  if (final && !found.length && tokens.length && tokens.length <= 5) {
    const rest = tokens.map((t, i) => ({ t, i })).filter(({ t }) => !GO_WORDS.has(t) && !NOUNS.has(t));
    const hit = rest.length ? tabAt(rest.map((r) => r.t), 0) : null;
    if (hit && hit.len === rest.length) found.push({ at: 0, end: text.length, command: { kind: "tab", tab: hit.tab } });
  }

  const find = /\b(look for|look up|search for|find|pull up|bring up|open up|open|display|project|put up|show me|show|go live with|put)\s+((?:[\p{L}\p{N}']+ ?){1,12})/gu;
  let m: RegExpExecArray | null;
  while ((m = find.exec(text))) {
    const start = m.index;
    // "open the bible tab" is a tab command, not a search for "bible tab".
    if (found.some((f) => f.at <= start + 1 && f.end >= start + 4)) continue;
    const verb = m[1]!;
    let raw = m[2]!.trim();
    // "put the welcome slide on the screen", "display it on the projector now"
    const onScreen = /\b(?:on|onto|up on|to) (?:the )?(?:screen|screens|projector|tv|wall|stream)\b.*$/;
    const saidScreen = onScreen.test(raw);
    raw = raw.replace(onScreen, "").replace(/\b(?:up|live|now)$/, "").trim();
    if (verb === "put" && !saidScreen) continue; // "put" alone is too common to be a command
    if (new RegExp(`\\b(?:${[...NOUNS].join("|")})$`).test(raw)) continue;
    const { query, hint } = tidyQuery(raw);
    if (query.length < 2) continue;
    const live = saidScreen || verb === "display" || verb === "project" || verb === "put up" || verb === "go live with";
    found.push({ at: start, end: start + m[0].trimEnd().length, command: { kind: "find", query, hint, ...(live ? { live } : {}) } });
  }

  found.sort((a, b) => a.at - b.at);
  return found.map((f) => ({ id: text.slice(Math.max(0, f.end - 60), f.end), command: f.command }));
}

/** Lowercase words of a title, for matching a spoken name against a library. */
const words = (s: string) => clean(s).split(" ").filter((w) => w.length > 1 || /\d/.test(w));

/**
 * The best item whose name matches what was said: every spoken word must be in
 * the name, or (for longer names) the spoken words must cover most of the name.
 * Ties are no match - better to do nothing than open the wrong thing.
 */
export function bestByName<T>(items: T[], nameOf: (t: T) => string, query: string): T | null {
  const q = words(query).filter((w) => !stop.has(w));
  if (!q.length) return null;
  let best: { t: T; score: number } | null = null;
  let tie = false;
  for (const t of items) {
    const n = words(nameOf(t));
    if (!n.length) continue;
    const hit = q.filter((w) => n.includes(w) || n.some((x) => x.length > 3 && w.length > 3 && (x.startsWith(w) || w.startsWith(x)))).length;
    if (hit < q.length) continue;
    const score = hit / Math.max(n.length, q.length) + (n.join(" ") === q.join(" ") ? 1 : 0);
    if (!best || score > best.score + 1e-9) { best = { t, score }; tie = false; }
    else if (Math.abs(score - best.score) <= 1e-9) tie = true;
  }
  return best && !tie ? best.t : null;
}
