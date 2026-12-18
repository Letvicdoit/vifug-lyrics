import { normaliseBookText, bookNameForAlias } from "../lib/book-names";
import { useQuery } from "@tanstack/react-query";
import { getUserBook, isUserVersion, listUserVersions } from "../lib/user-bibles";
import { buildCorpus, type VerseCorpus } from "../lib/quoted-verse";
import { matchSpans, searchCorpus, type SearchKind } from "../lib/bible-search";

/**
 * Offline Bible data layer.
 *
 * Text ships as static JSON under /bible (public dir), lazy-loaded per book so
 * the app stays offline-first and fast. Nothing hits the network beyond the
 * app's own origin.
 *
 *   /bible/manifest.json          -> versions + canon (book codes, chapter counts)
 *   /bible/<version>/<CODE>.json  -> { c: { "1": ["v1", "v2", ...] } }
 */

export type CanonBook = { code: string; name: string; testament: "OT" | "NT" };
export type BibleVersion = {
  id: string;
  label: string;
  /** Short form shown in pickers and beside a reference. See versionAbbr(). */
  abbr?: string;
  language: string;
  lang: string;
  books: string[];
  chapterCounts: Record<string, number>;
  /**
   * The books' names in this version's own language, by code ("JHN" ->
   * "Jean"), so a French verse is captioned "Jean 3:16". Missing means the
   * English canon names.
   */
  bookNames?: Record<string, string>;
};
export type BibleManifest = { canon: CanonBook[]; versions: BibleVersion[] };

/**
 * Casing for abbreviations that are not simply the id upper-cased.
 * NIrV keeps its lowercase "r" - "NIRV" is wrong, not merely ugly.
 */
const ABBR_CASE: Record<string, string> = { nirv: "NIrV" };

/**
 * The short form of a version's name: "MSG", not "The Message (MSG)".
 *
 * Labels grew inconsistent as versions were added - some are already bare
 * abbreviations ("KJV"), some pair a name with one ("Berean (BSB)"), some are
 * a language ("Asante Twi"). None of those belong beside a reference on a
 * projected slide, where the operator wants "John 3:16 (MSG)" and nothing
 * longer. Every version id happens to already BE its abbreviation, so that is
 * the fallback; an explicit `abbr` in the manifest wins when present.
 */
export function versionAbbr(v: { id: string; abbr?: string }): string {
  return v.abbr ?? ABBR_CASE[v.id] ?? v.id.toUpperCase();
}

export type BookData = { c: Record<string, string[]> };

const bookCache = new Map<string, Promise<BookData>>();

/** The searchable form of each version, built the first time it is searched. */
const corpusCache = new Map<string, Promise<VerseCorpus>>();

/** Forget a version's cached books, e.g. after it was deleted. */
export function forgetVersionCache(versionId: string) {
  for (const k of [...bookCache.keys()]) if (k.startsWith(`${versionId}/`)) bookCache.delete(k);
  corpusCache.delete(versionId);
}

export function loadBook(versionId: string, code: string): Promise<BookData> {
  const key = `${versionId}/${code}`;
  let p = bookCache.get(key);
  if (!p) {
    p = isUserVersion(versionId)
      ? getUserBook(versionId, code).then((b) => {
          if (!b) throw new Error(`bible book ${key} not found`);
          return b;
        })
      : fetch(`/bible/${versionId}/${code}.json`).then((r) => {
          if (!r.ok) throw new Error(`bible book ${key} ${r.status}`);
          return r.json() as Promise<BookData>;
        });
    bookCache.set(key, p);
  }
  return p;
}

export function useBibleManifest() {
  return useQuery({
    queryKey: ["bible", "manifest"],
    staleTime: Infinity,
    queryFn: async () => {
      const r = await fetch("/bible/manifest.json");
      if (!r.ok) throw new Error("bible manifest missing");
      const manifest = (await r.json()) as BibleManifest;
      // Versions the user added on this device sit beside the built-in ones.
      const mine = await listUserVersions();
      return mine.length ? { ...manifest, versions: [...manifest.versions, ...mine] } : manifest;
    },
  });
}

/** Load a single chapter (array of verse strings, index 0 = verse 1). */
export function useChapter(versionId: string | null, code: string | null, chapter: number | null) {
  return useQuery({
    queryKey: ["bible", "chapter", versionId, code, chapter],
    enabled: !!versionId && !!code && !!chapter,
    staleTime: Infinity,
    queryFn: async () => {
      const book = await loadBook(versionId!, code!);
      return book.c[String(chapter)] ?? [];
    },
  });
}

/**
 * A book's name by code: in the given version's language when it has its own
 * book names, otherwise the English canon name.
 */
export function bookName(manifest: BibleManifest | undefined, code: string, versionId?: string | null): string {
  if (versionId) {
    const local = manifest?.versions.find((v) => v.id === versionId)?.bookNames?.[code];
    if (local) return local;
  }
  return manifest?.canon.find((b) => b.code === code)?.name ?? code;
}

/** Strip accents and case, so "genese" finds "Genèse" and "1. mose" finds "1. Mose". */
const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ");

/* ---------------- Reference parsing ---------------- */

export type ParsedRef = { code: string; chapter: number; verse: number; endVerse: number | null };

/**
 * Parse a free-text reference like "John 3:16", "john 3 16", "1 John 2:3-5",
 * "Gen 1", "ps 23.1", "john 3v16". Chapter and verse may be separated by a
 * colon, period, space, or "v"/"vs". Matches against the canon's English
 * names + common short forms.
 */
export function parseReference(input: string, manifest: BibleManifest): ParsedRef | null {
  const q = input.trim();
  const m = q.match(/^(\d?\.?\s*[\p{L}. ]+?)\s*(\d+)(?:\s*(?:[:.]|vs?\.?|\s)\s*(\d+)(?:\s*[-–]\s*(\d+))?)?\s*$/iu);
  if (!m) return null;
  // "II Kings" and "first john" become "2 kings" and "1 john" before matching.
  const rawBook = normaliseBookText(m[1].replace(/\.$/, ""));
  const chapter = parseInt(m[2], 10);
  const verse = m[3] ? parseInt(m[3], 10) : 1;
  const endVerse = m[4] ? parseInt(m[4], 10) : null;

  const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ");
  // exact, then startsWith, then loose contains (min 3 chars)
  // A standard abbreviation that is not the start of the name ("1kgs", "jn").
  const aliased = bookNameForAlias(rawBook);
  let hit =
    manifest.canon.find((b) => norm(b.name) === rawBook) ||
    (aliased ? manifest.canon.find((b) => norm(b.name) === aliased.toLowerCase()) : undefined) ||
    manifest.canon.find((b) => norm(b.name).startsWith(rawBook)) ||
    manifest.canon.find((b) => norm(b.name).replace(/\s+/g, "").startsWith(rawBook.replace(/\s+/g, ""))) ||
    (rawBook.length >= 3 ? manifest.canon.find((b) => norm(b.name).includes(rawBook)) : undefined) ||
    manifest.canon.find((b) => b.code.toLowerCase() === rawBook.replace(/\s+/g, "")) ||
    localBook(manifest, rawBook);
  if (!hit) return null;
  return { code: hit.code, chapter, verse, endVerse };
}

/**
 * A book typed in another language ("Jean", "Juan 3:16", "1. Mose 1"), from
 * the book names of the versions that have their own: whole name first, then
 * the start of a name (3 letters at least, so "jea" is enough).
 */
function localBook(manifest: BibleManifest, rawBook: string): CanonBook | undefined {
  const typed = fold(rawBook).replace(/\.$/, "");
  const squash = (s: string) => s.replace(/[\s.]+/g, "");
  const all: [string, string][] = [];
  for (const v of manifest.versions) for (const [code, name] of Object.entries(v.bookNames ?? {})) all.push([code, fold(name)]);
  const pick = (code?: string) => (code ? manifest.canon.find((b) => b.code === code) : undefined);
  return (
    pick(all.find(([, n]) => n === typed || squash(n) === squash(typed))?.[0]) ||
    (squash(typed).length >= 3 ? pick(all.find(([, n]) => squash(n).startsWith(squash(typed)))?.[0]) : undefined)
  );
}

export type SearchHit = {
  code: string;
  name: string;
  chapter: number;
  verse: number;
  text: string;
  /** How this verse matched: the exact words, close wording, or all the words in any order. */
  kind?: SearchKind;
  /** Where the matching words are in `text`, as character ranges. */
  spans?: [number, number][];
  /** The sentence carries on into the next verse. */
  continues?: boolean;
};

function corpusFor(version: BibleVersion, manifest: BibleManifest): Promise<VerseCorpus> {
  let p = corpusCache.get(version.id);
  if (!p) {
    p = (async () => {
      const rows: { code: string; name: string; chapter: number; verse: number; text: string }[] = [];
      const books = await Promise.all(version.books.map((code) => loadBook(version.id, code).then((d) => ({ code, d }))));
      for (const { code, d } of books) {
        const name = bookName(manifest, code, version.id);
        for (const [ch, verses] of Object.entries(d.c)) {
          for (let i = 0; i < verses.length; i++) {
            const text = verses[i];
            if (text) rows.push({ code, name, chapter: Number(ch), verse: i + 1, text });
          }
        }
      }
      return buildCorpus(version.id, rows);
    })();
    // A failed load must not be remembered, or search would stay broken until a reload.
    p.catch(() => corpusCache.delete(version.id));
    corpusCache.set(version.id, p);
  }
  return p;
}

/**
 * Search a version for a word, a phrase or a whole sentence. Exact wording
 * comes first, then close wording, then verses that have all the words; see
 * lib/bible-search.ts.
 */
export async function searchVersion(
  version: BibleVersion,
  manifest: BibleManifest,
  query: string,
  limit = 60,
): Promise<SearchHit[]> {
  if (query.trim().length < 2) return [];
  const corpus = await corpusFor(version, manifest);
  const ranked = searchCorpus(corpus, query, limit);
  return Promise.all(
    ranked.map(async (r): Promise<SearchHit> => {
      const code = corpus.code[r.index]!;
      const chapter = corpus.chapter[r.index]!;
      const verse = corpus.verse[r.index]!;
      const text = (await loadBook(version.id, code)).c[String(chapter)]?.[verse - 1] ?? "";
      return {
        code,
        name: corpus.name[r.index]!,
        chapter,
        verse,
        text,
        kind: r.kind,
        spans: matchSpans(text, query, r.kind),
        ...(r.continues ? { continues: true } : {}),
      };
    }),
  );
}
