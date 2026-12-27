import { parseSongSearch } from "./lyrics-vet";
import { lyricsSearchUrl, pickOnline, titleHeardTimes, titleQueries } from "./song-finder";

/**
 * Find a sung song that is not in the library, online.
 *
 * 1. LRCLIB, by phrases of what was sung (its search reads titles, not lyrics).
 * 2. With a Musixmatch key: Musixmatch searches by the sung words. On a
 *    licence that includes full lyrics, its lyrics are used; on the free plan
 *    it gives only part of each song (marked "NOT for Commercial use"), which
 *    is never offered - the song's name is used to fetch the words from LRCLIB.
 * 3. With a Genius token: Genius names songs by their words (names only).
 *
 * Whatever names a song, its lyrics are only offered when they contain the
 * words that were sung (pickOnline). A song named without free lyrics is
 * offered as "identified" - name only, with a web search - when its preview
 * matched the singing, or its name was sung twice, as a chorus repeats.
 */

export type Found = { title: string; artist: string; text: string; line: string; source: string };
export type Identified = { title: string; artist: string; search: string; by: "Genius" | "Musixmatch" };
export type OnlineResult = { found: Found | null; identified?: Identified; tried: string[]; offline?: boolean };
type Named = { title: string; artist: string; by: "Genius" | "Musixmatch"; trackId?: number; preview?: string; full?: string };

const UA = { "user-agent": "Vifug (https://vifug.com)" };
const MXM = "https://api.musixmatch.com/ws/1.1";

/** The free plan's 30% preview carries this notice; full lyrics do not. */
export function isMusixmatchPreview(body: string): boolean {
  return /NOT for Commercial use/i.test(body) || /\.\.\.\s*$/.test(body.trim());
}

/** Musixmatch's lyrics without its tracking notice and id line. */
export function cleanMusixmatchLyrics(body: string): string {
  return body
    .replace(/\*{3,}[^*]*\*{3,}/g, "")
    .replace(/^\(\d{6,}\)\s*$/gm, "")
    .trim();
}

export function parseMusixmatchSearch(json: unknown): { title: string; artist: string; trackId: number }[] {
  const list = (json as { message?: { body?: { track_list?: { track?: { track_id?: number; track_name?: string; artist_name?: string; has_lyrics?: number } }[] } } })
    ?.message?.body?.track_list;
  if (!Array.isArray(list)) return [];
  return list
    .map((t) => t.track)
    .filter((t): t is { track_id: number; track_name: string; artist_name?: string; has_lyrics?: number } => !!t?.track_id && !!t.track_name)
    .map((t) => ({ title: t.track_name, artist: t.artist_name ?? "", trackId: t.track_id }));
}

function toFound(h: { title: string; artist: string; text: string; line: string }, source: string, artist?: string): Found {
  return { title: h.title, artist: h.artist || artist || "", text: h.text, line: h.line, source };
}

function stripTitle(t: string): string {
  return t.replace(/\(.*?\)|\[.*?\]/g, "").replace(/\s+-\s+.*$/, "").trim();
}

export async function identifyOnline(opts: {
  heard: string;
  tried?: string[];
  geniusToken?: string | null;
  musixmatchKey?: string | null;
  fetch?: typeof fetch;
}): Promise<OnlineResult> {
  const f = opts.fetch ?? fetch;
  const heard = opts.heard;
  const queries = titleQueries(heard, opts.tried ?? [], 3);
  const json = async (url: string, init?: RequestInit) => {
    const res = await f(url, { ...init, signal: AbortSignal.timeout(8000) });
    return res.ok ? ((await res.json()) as unknown) : null;
  };

  // 1. LRCLIB by sung phrases.
  for (const q of queries) {
    let d: unknown;
    try {
      d = await json(`https://lrclib.net/api/search?q=${encodeURIComponent(q)}`, { headers: UA });
    } catch {
      return { found: null, tried: queries, offline: true };
    }
    if (!d) continue;
    const hit = pickOnline(heard, parseSongSearch(d, 12));
    if (hit) return { found: toFound(hit, "LRCLIB (lrclib.net)"), tried: queries };
  }

  const words = heard.split(" ").slice(-16).join(" ");
  const named: Named[] = [];

  // 2. Musixmatch by the sung words.
  const key = opts.musixmatchKey?.trim();
  if (key) {
    try {
      const d = await json(
        `${MXM}/track.search?q_lyrics=${encodeURIComponent(words)}&f_has_lyrics=1&s_track_rating=desc&page_size=5&apikey=${encodeURIComponent(key)}`,
      );
      for (const t of parseMusixmatchSearch(d).slice(0, 3)) {
        const l = (await json(`${MXM}/track.lyrics.get?track_id=${t.trackId}&apikey=${encodeURIComponent(key)}`).catch(() => null)) as {
          message?: { body?: { lyrics?: { lyrics_body?: string } } };
        } | null;
        const body = l?.message?.body?.lyrics?.lyrics_body ?? "";
        const n: Named = { ...t, by: "Musixmatch" };
        if (body && isMusixmatchPreview(body)) n.preview = cleanMusixmatchLyrics(body.replace(/\.\.\.\s*$/, ""));
        else if (body) n.full = cleanMusixmatchLyrics(body);
        named.push(n);
      }
    } catch {
      /* Musixmatch unreachable or the key refused: try Genius */
    }
  }

  // 3. Genius: names only, and only names that were sung. A long run of sung
  // words often finds nothing on Genius, so the phrases sung more than once
  // (usually the title) are searched too, until one names a song.
  const token = opts.geniusToken?.trim();
  if (token) {
    for (const q of [words, ...queries.slice(0, 2)]) {
      let d: { response?: { hits?: { type?: string; result?: { title?: string; primary_artist?: { name?: string } } }[] } } | null;
      try {
        d = (await json(`https://api.genius.com/search?q=${encodeURIComponent(q)}`, {
          headers: { authorization: `Bearer ${token}` },
        })) as typeof d;
      } catch {
        break; /* Genius unreachable */
      }
      let any = false;
      for (const h of (d?.response?.hits ?? []).slice(0, 5)) {
        if (h.type !== "song" || !h.result?.title) continue;
        if (titleHeardTimes(h.result.title, heard) === 0) continue;
        const artist = h.result.primary_artist?.name ?? "";
        if (named.some((n) => n.title === h.result!.title && n.artist === artist)) continue;
        named.push({ title: h.result.title, artist, by: "Genius" });
        any = true;
      }
      if (any) break;
    }
  }

  for (const n of named) {
    // Full lyrics from a licensed Musixmatch key.
    if (n.full) {
      const hit = pickOnline(heard, [{ title: n.title, artist: n.artist, text: n.full }]);
      if (hit) return { found: toFound(hit, "Musixmatch", n.artist), tried: queries };
    }
    // The free words for that name, from LRCLIB.
    try {
      const d = await json(
        `https://lrclib.net/api/search?track_name=${encodeURIComponent(stripTitle(n.title))}&artist_name=${encodeURIComponent(n.artist)}`,
        { headers: UA },
      );
      const hit = d ? pickOnline(heard, parseSongSearch(d, 12)) : null;
      if (hit) return { found: toFound(hit, `LRCLIB (lrclib.net), named by ${n.by}`, n.artist), tried: queries };
    } catch {
      /* try the next name */
    }
  }

  // Named, but no lyrics to import: sure when the preview has the sung words,
  // or the name came round twice. A preacher saying "Abba Father" once is not
  // a song starting.
  const sure = named.find(
    (n) => (n.preview && pickOnline(heard, [{ title: n.title, artist: n.artist, text: n.preview }])) || titleHeardTimes(n.title, heard) >= 2,
  );
  if (sure) return { found: null, identified: { title: sure.title, artist: sure.artist, search: lyricsSearchUrl(sure.title, sure.artist), by: sure.by }, tried: queries };
  return { found: null, tried: queries };
}
