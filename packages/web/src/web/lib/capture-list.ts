import { useSyncExternalStore } from "react";
import type { LiveCapture } from "./live-bus";

/**
 * "My captures": every camera, capture card, screen, window or link the
 * operator has added, kept so a service with three cameras and a lyrics
 * laptop is three or four clicks, not a trip through the picker each time.
 *
 * Each entry keeps the whole set-up last used with it (layout, sound, name
 * bar, chroma key), so cueing it brings back exactly what was on air before.
 * Kept on this device: a camera id means nothing on another computer.
 */

export type CaptureItem = {
  id: string;
  capture: NonNullable<LiveCapture>;
  /** A small JPEG of what the source showed when it was added. */
  thumb?: string | null;
};

const KEY = "vifug:captures";
const listeners = new Set<() => void>();
let cache: CaptureItem[] | null = null;

function read(): CaptureItem[] {
  if (cache) return cache;
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    cache = Array.isArray(v) ? v.filter((i) => i && typeof i.id === "string" && i.capture?.sourceId) : [];
  } catch {
    cache = [];
  }
  return cache;
}

function write(next: CaptureItem[]) {
  cache = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Full or private: try again without pictures before giving up on keeping it.
    try {
      localStorage.setItem(KEY, JSON.stringify(next.map((i) => ({ ...i, thumb: null }))));
    } catch {
      /* kept until the page closes */
    }
  }
  listeners.forEach((l) => l());
}

// Another window (the Media Library, a second operator window) changed the list.
if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key !== KEY) return;
    cache = null;
    listeners.forEach((l) => l());
  });
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export const captureList = {
  all: read,
  /** Adds a source, or refreshes it if it is already in the list. Returns its id. */
  add(capture: NonNullable<LiveCapture>, thumb?: string | null): string {
    const list = read();
    const existing = list.find((i) => i.capture.sourceId === capture.sourceId);
    if (existing) {
      write(list.map((i) => (i.id === existing.id ? { ...i, capture, thumb: thumb ?? i.thumb } : i)));
      return existing.id;
    }
    const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    write([...list, { id, capture, thumb: thumb ?? null }]);
    return id;
  },
  remove(id: string): CaptureItem | undefined {
    const list = read();
    const gone = list.find((i) => i.id === id);
    write(list.filter((i) => i.id !== id));
    return gone;
  },
  /** Puts a removed item back where it was. */
  restore(item: CaptureItem, index: number) {
    const list = read().filter((i) => i.id !== item.id);
    list.splice(Math.min(index, list.length), 0, item);
    write(list);
  },
  setThumb(id: string, thumb: string) {
    write(read().map((i) => (i.id === id ? { ...i, thumb } : i)));
  },
  rename(id: string, name: string) {
    const n = name.trim();
    if (!n) return;
    write(read().map((i) => (i.id === id ? { ...i, capture: { ...i.capture, name: n } } : i)));
  },
  /** Remember the latest set-up for whichever entry shows this source. */
  remember(capture: NonNullable<LiveCapture>) {
    const list = read();
    if (!list.some((i) => i.capture.sourceId === capture.sourceId)) return;
    write(list.map((i) => (i.capture.sourceId === capture.sourceId ? { ...i, capture } : i)));
  },
  move(id: string, by: -1 | 1) {
    const list = [...read()];
    const at = list.findIndex((i) => i.id === id);
    const to = at + by;
    if (at < 0 || to < 0 || to >= list.length) return;
    [list[at], list[to]] = [list[to]!, list[at]!];
    write(list);
  },
};

export function useCaptureList(): CaptureItem[] {
  return useSyncExternalStore(subscribe, read, () => []);
}

/** A YouTube video's own still, for a link that has one. */
export function youtubeThumb(url: string): string | null {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\.|^m\./, "");
    let id = "";
    if (host === "youtu.be") id = u.pathname.split("/")[1] ?? "";
    else if (host.endsWith("youtube.com") || host === "youtube-nocookie.com") {
      const parts = u.pathname.split("/").filter(Boolean);
      id = u.pathname === "/watch" ? u.searchParams.get("v") ?? "" : ["live", "embed", "shorts", "v"].includes(parts[0] ?? "") ? parts[1] ?? "" : "";
    }
    return /^[\w-]{11}$/.test(id) ? `https://i.ytimg.com/vi/${id}/mqdefault.jpg` : null;
  } catch {
    return null;
  }
}
