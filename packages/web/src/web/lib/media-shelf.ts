/**
 * Flyers, videos and backgrounds, kept apart in the Media tab.
 *
 * A flyer is something to show on its own: "Welcome to church", the offering,
 * an event poster - a picture with words on it. A background is what goes
 * behind lyrics and scripture. A video goes under Videos. What the operator
 * chose wins; otherwise the words read off a picture decide.
 */
import type { MediaItem, MediaShelf } from "../hooks/use-media";

/** Real words read off a picture: three or more of three letters or more. */
export function hasWords(ocr: string): boolean {
  const words = ocr.toLowerCase().match(/\p{L}{3,}/gu) ?? [];
  // OCR on a busy photo finds "words" like "lll" or "eee": a word needs a vowel and two kinds of letter.
  return words.filter((w) => /[aeiouy]/.test(w) && new Set(w).size >= 2).length >= 3;
}

/**
 * `categories` is the ids of the categories the operator made: a picture left
 * in one that has since been deleted goes back to Flyers, Videos or Backgrounds.
 */
export function shelfOf(m: Pick<MediaItem, "type" | "role">, ocr: string, categories: readonly string[] = []): MediaShelf {
  if (m.role === "flyer" || m.role === "background") return m.role;
  if (m.role?.startsWith("c:") && categories.includes(m.role.slice(2))) return m.role as MediaShelf;
  if (m.type === "video") return "video";
  return hasWords(ocr) ? "flyer" : "background";
}

/** A short id for a new category, from its name ("Sermon series" -> "sermon-series-k3f"). */
export function categoryId(name: string): string {
  const slug = name.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30);
  return `${slug || "category"}-${Math.random().toString(36).slice(2, 5)}`;
}

/** Newest first: the file added last is the one looked for. */
export function newestFirst<T extends { createdAt: string }>(items: T[]): T[] {
  const at = (x: T) => (x.createdAt ?? "").replace(" ", "T");
  return [...items].sort((a, b) => at(b).localeCompare(at(a)));
}
