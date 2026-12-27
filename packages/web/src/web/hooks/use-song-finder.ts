import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Find the song being sung, like a song-recognition app, from the words
 * auto-follow hears.
 *
 * In the library: the song goes on the screen by itself, at the line the
 * singing has reached, and auto-follow keeps up from there. Not in the
 * library: the open lyrics database is searched, and the operator is asked
 * whether to import it - nothing is saved without a yes.
 *
 * Careful by design, because a wrong song on the screen in the middle of
 * worship is worse than a late one:
 * - the server only names a song when a run of real words matches it and no
 *   other song comes close (api/lib/song-finder.ts);
 * - the same song has to come back twice in a row before the screen changes,
 *   unless the run is long enough to leave no doubt;
 * - words the song already up accounts for are dropped, so the next song is
 *   found by its own words, and after a change nothing else changes for a while;
 * - the online search runs only when nothing in the library matches, at most
 *   every twelve seconds, and never asks twice about the same song.
 */

export type FoundSong = { id: string; title: string; line: string; run: number };
export type OnlineSong = {
  title: string;
  artist: string;
  /** Empty when the song was only named (by Genius) and no free lyrics were found. */
  text: string;
  line: string;
  source: string;
  /** For a named song without lyrics: a web search for its words, opened in the operator's browser. */
  search?: string;
};

const LIB_EVERY_MS = 2500;
const ONLINE_EVERY_MS = 12_000;
const HOLD_AFTER_CHANGE_MS = 20_000;
/** A run this long is a song by itself; shorter ones must be heard twice. */
const SURE_RUN = 9;

export function useSongFinder(opts: {
  enabled: boolean;
  /** Search online when the library has nothing. */
  online: boolean;
  /** The song on the screen now, if one is. */
  liveSongId: string | null;
  onFound: (song: FoundSong) => void;
}) {
  const { enabled, online } = opts;
  const words = useRef<string[]>([]);
  const lastLib = useRef(0);
  const lastOnline = useRef(0);
  const lastChange = useRef(0);
  const pending = useRef(false);
  const candidate = useRef<string | null>(null);
  const tried = useRef<string[]>([]);
  const offered = useRef(new Set<string>());
  const liveRef = useRef(opts.liveSongId);
  liveRef.current = opts.liveSongId;
  const foundRef = useRef(opts.onFound);
  foundRef.current = opts.onFound;
  const [offer, setOffer] = useState<OnlineSong | null>(null);
  const offerRef = useRef(offer);
  offerRef.current = offer;
  const [lastHeardSong, setLastHeardSong] = useState<string | null>(null);

  useEffect(() => {
    if (enabled) return;
    words.current = [];
    candidate.current = null;
    tried.current = [];
    setOffer(null);
  }, [enabled]);

  const lookOnline = useCallback(async (heard: string) => {
    lastOnline.current = Date.now();
    try {
      const res = await fetch("/api/songs/identify-online", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ heard, tried: tried.current, liveSongId: liveRef.current }),
      });
      const d = (await res.json()) as {
        found: OnlineSong | null;
        identified?: { title: string; artist: string; search: string; by?: string };
        tried?: string[];
      };
      tried.current = [...tried.current, ...(d.tried ?? [])].slice(-40);
      const song: OnlineSong | null =
        d.found ??
        (d.identified
          ? { title: d.identified.title, artist: d.identified.artist, text: "", line: "", source: d.identified.by ?? "Genius", search: d.identified.search }
          : null);
      if (!song) return;
      const key = `${song.title}|${song.artist}`.toLowerCase();
      if (offered.current.has(key) || offerRef.current) return;
      offered.current.add(key);
      setOffer(song);
    } catch {
      /* offline: the library still works */
    }
  }, []);

  /** Every finished line auto-follow hears. */
  const feed = useCallback(
    (text: string) => {
      if (!enabled) return;
      const t = text.toLowerCase().split(/\s+/).filter(Boolean);
      if (!t.length) return;
      words.current = [...words.current, ...t].slice(-40);
      const now = Date.now();
      if (pending.current || now - lastLib.current < LIB_EVERY_MS || words.current.length < 5) return;
      lastLib.current = now;
      pending.current = true;
      const heard = words.current.join(" ");
      void (async () => {
        try {
          const res = await fetch("/api/songs/identify", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ heard }),
          });
          const { found } = (await res.json()) as { found: FoundSong | null };
          if (!found) {
            candidate.current = null;
            if (
              online &&
              !offerRef.current &&
              words.current.length >= 8 &&
              Date.now() - lastOnline.current > ONLINE_EVERY_MS &&
              Date.now() - lastChange.current > HOLD_AFTER_CHANGE_MS
            ) {
              await lookOnline(heard);
            }
            return;
          }
          setLastHeardSong(found.title);
          // Already up: auto-follow has it from here. Its words are spent, so
          // the next song is looked for (here and online) by its own words
          // alone, not by the end of this one.
          if (found.id === liveRef.current) {
            candidate.current = null;
            words.current = [];
            return;
          }
          if (Date.now() - lastChange.current < HOLD_AFTER_CHANGE_MS) return;
          const sure = found.run >= SURE_RUN || candidate.current === found.id;
          candidate.current = found.id;
          if (!sure) return;
          candidate.current = null;
          lastChange.current = Date.now();
          words.current = [];
          tried.current = [];
          foundRef.current(found);
        } catch {
          /* the next line tries again */
        } finally {
          pending.current = false;
        }
      })();
    },
    [enabled, online, lookOnline],
  );

  const dismiss = useCallback(() => setOffer(null), []);
  /** Called once an offered song is imported and up, so the finder does not change it straight away. */
  const accepted = useCallback(() => {
    setOffer(null);
    lastChange.current = Date.now();
    words.current = [];
    tried.current = [];
  }, []);

  return { feed, offer, dismiss, accepted, lastHeardSong };
}
