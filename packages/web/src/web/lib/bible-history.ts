import { useSyncExternalStore } from "react";

/**
 * Every passage used on the Bible page: previewed or sent to the screen.
 *
 * Kept on this computer, newest first. The same passage used again moves to
 * the top rather than appearing twice, and remembers whether it ever went
 * live, so the list doubles as a record of what the congregation saw.
 */
export type BibleHistoryEntry = {
  /** "JHN-3-16" or "JHN-3-16_17_18": what makes two uses the same passage. */
  key: string;
  versionId: string;
  /** Short version name, as it showed: "KJV". */
  version: string;
  code: string;
  chapter: number;
  verses: number[];
  /** "John 3:16" or "John 3:16-18". */
  caption: string;
  /** First words of the text, so a passage can be recognised at a glance. */
  snippet: string;
  /** Sent to the screen at least once, not only previewed. */
  live: boolean;
  at: number;
};

const KEY = "vifug:bible-history";
const MAX = 150;
const listeners = new Set<() => void>();
let cache: BibleHistoryEntry[] | null = null;

function read(): BibleHistoryEntry[] {
  if (cache) return cache;
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    cache = Array.isArray(v) ? (v as BibleHistoryEntry[]) : [];
  } catch {
    cache = [];
  }
  return cache;
}

function write(list: BibleHistoryEntry[]) {
  cache = list;
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    /* private window: kept until the page closes */
  }
  listeners.forEach((l) => l());
}

export const passageKey = (code: string, chapter: number, verses: number[]) =>
  `${code}-${chapter}-${verses.join("_")}`;

/** The list with `use` added at the top. Pure, for the store and for tests. */
export function addUse(
  list: BibleHistoryEntry[],
  use: Omit<BibleHistoryEntry, "key" | "at"> & { at?: number },
): BibleHistoryEntry[] {
  const key = passageKey(use.code, use.chapter, use.verses);
  const before = list.find((e) => e.key === key && e.versionId === use.versionId);
  const entry: BibleHistoryEntry = { ...use, key, live: use.live || !!before?.live, at: use.at ?? Date.now() };
  return [entry, ...list.filter((e) => !(e.key === key && e.versionId === use.versionId))].slice(0, MAX);
}

export const bibleHistory = {
  list: read,
  record(use: Omit<BibleHistoryEntry, "key" | "at">) {
    const list = read();
    const top = list[0];
    // Clicking through the same verse again and again is one use, not many.
    if (top && top.key === passageKey(use.code, use.chapter, use.verses) && top.versionId === use.versionId && (top.live || !use.live)) return;
    write(addUse(list, use));
  },
  remove(e: BibleHistoryEntry) {
    write(read().filter((x) => !(x.key === e.key && x.versionId === e.versionId)));
  },
  clear() {
    write([]);
  },
};

export function useBibleHistory(): BibleHistoryEntry[] {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      const onStorage = (ev: StorageEvent) => {
        if (ev.key === KEY) {
          cache = null;
          cb();
        }
      };
      window.addEventListener("storage", onStorage);
      return () => {
        listeners.delete(cb);
        window.removeEventListener("storage", onStorage);
      };
    },
    read,
    () => [],
  );
}

/** "Today 10:42", "Yesterday 18:05", "12 Dec 09:30". */
export function whenLabel(at: number, now = Date.now()): string {
  const d = new Date(at);
  const time = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const day = (t: number) => new Date(t).toDateString();
  if (day(at) === day(now)) return `Today ${time}`;
  if (day(at) === day(now - 86400000)) return `Yesterday ${time}`;
  return `${d.toLocaleDateString([], { day: "numeric", month: "short" })} ${time}`;
}
