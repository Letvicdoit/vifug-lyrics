/**
 * Finding a picture by what it says. Filenames first (cheap, always there),
 * then the words read off the image itself by OCR, kept in this browser so
 * each image is read once. Reading happens in the background, one image at a
 * time. The reader and its English data are bundled with the app, so no
 * internet is needed.
 */

import { isSessionMedia, sessionMediaUrl } from "./session-media";

// v2: only words the reader is sure of are kept. v1 kept everything, and a
// busy photo read as a page of made-up words, which looked like a flyer.
const KEY = "vifug.mediaText.v2";
/** A picture held in this browser has a marker for an address; this is one that loads. */
const loadable = (url: string): string | null => (isSessionMedia(url) ? sessionMediaUrl(url) : url);

type Cache = Record<string, string>;

function load(): Cache {
  try { return JSON.parse(localStorage.getItem(KEY) ?? "{}") as Cache; } catch { return {}; }
}
function save(c: Cache) {
  try { localStorage.setItem(KEY, JSON.stringify(c)); } catch { /* full or blocked: just re-read next time */ }
}

const VKEY = "vifug.mediaVision.v1";
function loadVision(): Cache {
  try { return JSON.parse(localStorage.getItem(VKEY) ?? "{}") as Cache; } catch { return {}; }
}

/** Only the words read off the picture (no description): what a mention in passing is matched on. */
export const ocrTextOf = (id: string): string => load()[id] ?? "";

/** Words read off the picture plus, when switched on, a description of what it shows. */
export const mediaTextOf = (id: string): string => `${load()[id] ?? ""} ${loadVision()[id] ?? ""}`.trim();

/** "/uploads/Welcome_to-Church.png" -> "welcome to church" */
export function fileWords(uriOrName: string): string {
  const base = decodeURIComponent(uriOrName.split(/[\\/]/).pop() ?? "").replace(/\.[a-z0-9]{2,5}$/i, "");
  return base.replace(/[_\-.]+/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase().trim();
}

/** Small words a speaker adds that a picture's text or description may not have. */
const FILLER = new Set(["to", "the", "a", "an", "of", "and", "in", "on", "at", "for", "our", "my", "your", "is", "with", "flyer", "flier", "poster", "picture", "image", "photo", "banner", "graphic"]);

/** A spoken word found in the text: as it is, as a near spelling (OCR slips), or with a plural/-ing ending. */
function hasWord(textWords: string[], w: string): boolean {
  const stem = (x: string) => x.replace(/(ings?|es|s)$/, "");
  return textWords.some((t) => {
    if (t === w || t.includes(w) && w.length >= 4) return true;
    if (w.length >= 4 && stem(t) === stem(w)) return true;
    if (w.length >= 5 && Math.abs(t.length - w.length) <= 1) {
      let diff = 0;
      for (let i = 0, j = 0; i < t.length && j < w.length; ) {
        if (t[i] === w[j]) { i++; j++; continue; }
        if (++diff > 1) return false;
        if (t.length > w.length) i++; else if (w.length > t.length) j++; else { i++; j++; }
      }
      return true;
    }
    return false;
  });
}

/**
 * Every spoken word that matters is in the text (small words like "to" left
 * out, near spellings allowed); the unique best (most words in the fewest)
 * wins, a tie is no match.
 */
export function bestByText<T>(items: { t: T; text: string }[], query: string): T | null {
  const all = query.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter((w) => w.length > 1);
  const q = all.filter((w) => !FILLER.has(w)).length ? all.filter((w) => !FILLER.has(w)) : all;
  if (!q.length) return null;
  let best: { t: T; score: number } | null = null;
  let tie = false;
  for (const { t, text } of items) {
    const lower = text.toLowerCase();
    const tw = lower.replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean);
    if (!q.every((w) => hasWord(tw, w))) continue;
    const score = q.length / Math.max(8, lower.split(/\s+/).length);
    if (!best || score > best.score + 1e-9) { best = { t, score }; tie = false; }
    else if (Math.abs(score - best.score) <= 1e-9) tie = true;
  }
  return best && !tie ? best.t : null;
}

let running = false;
/** Asked for while a reading pass was busy: read straight after it. */
let queued: { images: { id: string; url: string }[]; opts: { max?: number; onDone?: (id: string) => void } } | null = null;
const readListeners = new Set<() => void>();
/** Called whenever a picture has been read, wherever the reading was asked for. */
export function onMediaRead(fn: () => void): () => void {
  readListeners.add(fn);
  return () => readListeners.delete(fn);
}

/** The words the reader is sure of (confidence 75+), in reading order. */
type OcrBlock = { paragraphs: { lines: { words: { text: string; confidence: number }[] }[] }[] };
export function sureWords(blocks: OcrBlock[] | null | undefined, fallback: string): string {
  if (!blocks) return fallback;
  const out: string[] = [];
  for (const b of blocks) for (const p of b.paragraphs) for (const l of p.lines) for (const w of l.words) {
    if (w.confidence >= 75 && /[\p{L}\p{N}]{2,}/u.test(w.text)) out.push(w.text);
  }
  return out.join(" ");
}

/** Read the images that have not been read yet. Safe to call repeatedly. */
export async function indexImages(
  images: { id: string; url: string }[],
  opts: { max?: number; onDone?: (id: string) => void } = {},
): Promise<void> {
  if (running) {
    queued = { images: [...(queued?.images ?? []), ...images], opts };
    return;
  }
  const cache = load();
  const todo = images.filter((i) => cache[i.id] === undefined).slice(0, opts.max ?? 40);
  if (!todo.length) return;
  running = true;
  try {
    const { createWorker } = await import("tesseract.js");
    // Everything the reader needs ships with the app (public/ocr), so it works offline.
    const worker = await createWorker("eng", 1, {
      workerPath: "/ocr/worker.min.js",
      corePath: "/ocr",
      langPath: "/ocr",
      workerBlobURL: false,
    });
    try {
      for (const img of todo) {
        try {
          // Loaded here rather than by the reader: a picture held in this
          // browser has an address only this page can open.
          const src = loadable(img.url);
          if (!src) continue; // its bytes are not in this window yet: read it next time
          const blob = await (await fetch(src)).blob();
          const { data } = await worker.recognize(blob, {}, { text: true, blocks: true });
          cache[img.id] = sureWords(data.blocks as OcrBlock[] | null, data.text).replace(/\s+/g, " ").trim().slice(0, 2000);
        } catch {
          cache[img.id] = "";
        }
        save(cache);
        opts.onDone?.(img.id);
        for (const fn of readListeners) fn();
      }
    } finally {
      await worker.terminate();
    }
  } catch {
    // No network for the language data, or no worker support: filenames still work.
  } finally {
    running = false;
    const next = queued;
    queued = null;
    if (next) void indexImages(next.images, next.opts);
  }
}

/** A small JPEG copy of a picture, as base64: what is sent for description. */
async function smallJpeg(url: string): Promise<string> {
  const img = new Image();
  img.crossOrigin = "anonymous";
  await new Promise<void>((ok, bad) => { img.onload = () => ok(); img.onerror = () => bad(new Error("load")); img.src = loadable(url) ?? url; });
  const scale = Math.min(1, 768 / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(img.naturalWidth * scale));
  c.height = Math.max(1, Math.round(img.naturalHeight * scale));
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.75).split(",")[1] ?? "";
}

let describing = false;

/**
 * Ask the vision AI what each new picture shows, one at a time, and keep the
 * answer here. Stops at the first refusal (no key, bad key, switched off) so a
 * wrong key is not retried for every picture.
 */
export async function describeImages(
  images: { id: string; url: string }[],
  opts: { max?: number; onDone?: (id: string) => void } = {},
): Promise<"ok" | "off" | "no_key" | "bad_key" | "error"> {
  if (describing) return "ok";
  const cache = loadVision();
  const todo = images.filter((i) => cache[i.id] === undefined).slice(0, opts.max ?? 30);
  if (!todo.length) return "ok";
  describing = true;
  try {
    for (const img of todo) {
      let image: string;
      try { image = await smallJpeg(img.url); } catch { cache[img.id] = ""; continue; }
      const res = await fetch("/api/media/describe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ image }),
      });
      if (!res.ok) {
        const err = ((await res.json().catch(() => ({}))) as { error?: string }).error;
        return err === "off" || err === "no_key" || err === "bad_key" ? err : "error";
      }
      cache[img.id] = ((await res.json()) as { description?: string }).description?.slice(0, 400) ?? "";
      try { localStorage.setItem(VKEY, JSON.stringify(cache)); } catch { /* re-describe next time */ }
      opts.onDone?.(img.id);
    }
    return "ok";
  } catch {
    return "error";
  } finally {
    describing = false;
  }
}
