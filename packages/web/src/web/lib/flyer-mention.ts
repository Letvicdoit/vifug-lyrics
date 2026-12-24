/**
 * A flyer mentioned in passing: "next week is our Night of Glory" finds the
 * picture that says NIGHT OF GLORY, with no command said.
 *
 * Words said are lined up with the words on each picture (read off it by OCR)
 * and its file name. A picture counts when a run of words said, in order,
 * is on it too, and is not on any other picture. Small words are left out on
 * both sides, so "night of glory" and "night glory" are the same run.
 *
 * Everyday church words ("welcome", "church", "service", "Sunday") would put
 * a flyer up in every sermon, so a run made only of those needs either three
 * of them or the speaker naming a flyer, poster or picture ("the welcome to
 * church flyer").
 */
import { sameWord } from "./lyric-follow";

const SMALL = new Set([
  "to", "the", "a", "an", "of", "and", "in", "on", "at", "for", "our", "my", "your", "is", "with", "be", "will",
  "are", "we", "you", "it", "this", "that", "by", "from", "as", "or", "all", "so", "us", "me", "do", "am", "was",
]);
const COMMON = new Set([
  "welcome", "church", "service", "sunday", "god", "jesus", "lord", "christ", "worship", "praise", "prayer", "pray",
  "time", "join", "come", "week", "today", "day", "night", "morning", "evening", "great", "good", "new", "holy",
  "spirit", "love", "life", "word", "family", "people", "everyone", "please", "thank", "thanks", "bless", "blessed",
  "next", "every", "one", "two", "first", "last", "year", "home", "here", "there", "now", "pm", "am",
]);
/** Words that say a picture is meant. */
export const PICTURE_WORDS = new Set(["flyer", "flyers", "flier", "fliers", "poster", "posters", "picture", "image", "photo", "banner", "graphic", "slide"]);

export function words(s: string): string[] {
  return s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter((w) => w.length > 1);
}
const keep = (ws: string[]) => ws.filter((w) => !SMALL.has(w) && !PICTURE_WORDS.has(w));

/** Longest run of `said` that is also, in order, somewhere in `text`. */
function longestShared(said: string[], text: string[]): string[] {
  let best: string[] = [];
  for (let i = 0; i < said.length; i++) {
    for (let j = 0; j < text.length; j++) {
      let k = 0;
      while (i + k < said.length && j + k < text.length && sameWord(said[i + k]!, text[j + k]!)) k++;
      if (k > best.length) best = said.slice(i, i + k);
    }
  }
  return best;
}

function strong(run: string[], namedPicture: boolean): boolean {
  if (run.length < 2) return false;
  const rare = run.filter((w) => !COMMON.has(w) && !/^\d+$/.test(w));
  if (rare.length >= 1) return true;
  return namedPicture || run.length >= 3;
}

/**
 * The picture a sentence talks about, or null. `items` carry each picture's
 * words: OCR text and file name.
 */
export function findMentioned<T>(sentence: string, items: { t: T; text: string }[]): { t: T; run: string[] } | null {
  const all = words(sentence);
  const said = keep(all);
  if (said.length < 2) return null;
  const namedPicture = all.some((w) => PICTURE_WORDS.has(w));
  let best: { t: T; run: string[] } | null = null;
  let second = 0;
  for (const { t, text } of items) {
    const run = longestShared(said, keep(words(text)));
    if (!strong(run, namedPicture)) continue;
    if (!best || run.length > best.run.length) {
      if (best) second = Math.max(second, best.run.length);
      best = { t, run };
    } else second = Math.max(second, run.length);
  }
  return best && best.run.length > second ? best : null;
}

/** Still being talked about: a word of the run, other than everyday words, said again. */
export function stillMentioned(sentence: string, run: string[]): boolean {
  const said = keep(words(sentence));
  const rare = run.filter((w) => !COMMON.has(w));
  const look = rare.length ? rare : run;
  return said.some((w) => look.some((r) => sameWord(w, r)));
}

/**
 * When to put the screen back. A flyer stays at least `min` ms, and goes once
 * nothing about it has been said for `quiet` ms.
 */
export const FLYER_MIN_MS = 12_000;
export const FLYER_QUIET_MS = 20_000;
export function timeToReturn(now: number, shownAt: number, lastMention: number): boolean {
  return now - shownAt >= FLYER_MIN_MS && now - lastMention >= FLYER_QUIET_MS;
}
