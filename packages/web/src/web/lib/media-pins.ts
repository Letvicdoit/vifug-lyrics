import { useSyncExternalStore } from "react";

/**
 * Pictures and videos the operator has pinned in the media library. Pinned
 * items sit at the top of the grid, in the order they were pinned, so the
 * ones used every Sunday (the welcome slide, the offering picture) are not
 * lost under everything added since.
 *
 * Kept on this computer: a pin is how one operator likes the list laid out.
 */
const KEY = "vifug:media-pinned";
const listeners = new Set<() => void>();
let cache: string[] | null = null;

function read(): string[] {
  if (cache) return cache;
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    cache = Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    cache = [];
  }
  return cache;
}

function write(ids: string[]) {
  cache = ids;
  try {
    localStorage.setItem(KEY, JSON.stringify(ids));
  } catch {
    /* private window: the pin lasts until the page closes */
  }
  listeners.forEach((l) => l());
}

export const mediaPins = {
  list: read,
  isPinned: (id: string) => read().includes(id),
  toggle(id: string) {
    const ids = read();
    write(ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);
  },
};

/** Pinned first, in the order they were pinned; the rest keep their order. */
export function pinnedFirst<T extends { id: string }>(items: T[], pins: string[]): T[] {
  if (!pins.length) return items;
  const rank = new Map(pins.map((id, i) => [id, i]));
  const pinned = items.filter((m) => rank.has(m.id)).sort((a, b) => rank.get(a.id)! - rank.get(b.id)!);
  return [...pinned, ...items.filter((m) => !rank.has(m.id))];
}

export function useMediaPins(): string[] {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      const onStorage = (e: StorageEvent) => {
        if (e.key === KEY) {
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
