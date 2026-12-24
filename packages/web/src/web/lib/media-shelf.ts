/**
 * Flyers and backgrounds, kept apart in the Media tab.
 *
 * A flyer is something to show on its own: "Welcome to church", the offering,
 * an event poster - a picture with words on it. A background is what goes
 * behind lyrics and scripture: plain pictures and moving clips. What the
 * operator chose wins; otherwise the words read off the picture decide.
 */
import type { MediaItem, MediaShelf } from "../hooks/use-media";

/** Real words read off a picture: three or more of three letters or more. */
export function hasWords(ocr: string): boolean {
  const words = ocr.toLowerCase().match(/\p{L}{3,}/gu) ?? [];
  // OCR on a busy photo finds "words" like "lll" or "eee": a word needs a vowel and two kinds of letter.
  return words.filter((w) => /[aeiouy]/.test(w) && new Set(w).size >= 2).length >= 3;
}

export function shelfOf(m: Pick<MediaItem, "type" | "role">, ocr: string): MediaShelf {
  if (m.role === "flyer" || m.role === "background") return m.role;
  if (m.type === "video") return "background";
  return hasWords(ocr) ? "flyer" : "background";
}

/** Newest first: the file added last is the one looked for. */
export function newestFirst<T extends { createdAt: string }>(items: T[]): T[] {
  const at = (x: T) => (x.createdAt ?? "").replace(" ", "T");
  return [...items].sort((a, b) => at(b).localeCompare(at(a)));
}
