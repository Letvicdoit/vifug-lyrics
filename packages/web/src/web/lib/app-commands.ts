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
  | { kind: "find"; query: string; hint: AppTab | null };

const TAB_WORDS: [AppTab, string][] = [
  ["lyrics", "lyrics?|songs?|hymns?"],
  ["bible", "bible|scriptures?"],
  ["presentation", "presentations?|slides?|slideshows?"],
  ["media", "media|images?|pictures?|videos?"],
  ["visuals", "visuals?|vj|video mixer|mixer"],
  ["plans", "plans?|service plan|order of service"],
  ["history", "history"],
];

const NOUN = "(?:tab|page|section|screen|panel)";
const GO = "(?:go to|goto|switch to|take me to|open|show me|show|move to|change to)";

const stop = new Set(["the", "a", "an", "my", "our", "please", "for", "me", "that", "this", "called", "named", "titled"]);
const trailing = new Set(["slide", "slides", "song", "songs", "hymn", "verse", "scripture", "image", "picture", "file", "video", "presentation", "deck", "flyer", "please"]);

const clean = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}\s':]/gu, " ").replace(/\s+/g, " ").trim();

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
 */
export function parseAppCommands(sentence: string): { id: string; command: AppCommand }[] {
  const text = clean(sentence);
  const found: { at: number; end: number; command: AppCommand }[] = [];

  for (const [tab, words] of TAB_WORDS) {
    const re = new RegExp(`\\b${GO} (?:to )?(?:the |my |our )?(?:${words}) ${NOUN}\\b`, "g");
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) found.push({ at: m.index, end: m.index + m[0].length, command: { kind: "tab", tab } });
  }

  const find = /\b(?:look for|look up|search for|find|pull up|bring up|open up|open)\s+((?:[\p{L}\p{N}']+ ?){1,10})/gu;
  let m: RegExpExecArray | null;
  while ((m = find.exec(text))) {
    const start = m.index;
    // "open the bible tab" is a tab command, not a search for "bible tab".
    if (found.some((f) => f.at <= start && f.end >= start + 4)) continue;
    const raw = m[1]!.trim();
    if (new RegExp(`\\b${NOUN}$`).test(raw)) continue;
    const { query, hint } = tidyQuery(raw);
    if (query.length < 2) continue;
    found.push({ at: start, end: start + m[0].trimEnd().length, command: { kind: "find", query, hint } });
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
