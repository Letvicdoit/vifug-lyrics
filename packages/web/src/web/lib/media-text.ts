/**
 * Finding a picture by what it says. Filenames first (cheap, always there),
 * then the words read off the image itself by OCR, kept in this browser so
 * each image is read once. Reading happens in the background, one image at a
 * time. The reader and its English data are bundled with the app, so no
 * internet is needed.
 */

const KEY = "vifug.mediaText.v1";

type Cache = Record<string, string>;

function load(): Cache {
  try { return JSON.parse(localStorage.getItem(KEY) ?? "{}") as Cache; } catch { return {}; }
}
function save(c: Cache) {
  try { localStorage.setItem(KEY, JSON.stringify(c)); } catch { /* full or blocked: just re-read next time */ }
}

export const mediaTextOf = (id: string): string => load()[id] ?? "";

/** "/uploads/Welcome_to-Church.png" -> "welcome to church" */
export function fileWords(uriOrName: string): string {
  const base = decodeURIComponent(uriOrName.split(/[\\/]/).pop() ?? "").replace(/\.[a-z0-9]{2,5}$/i, "");
  return base.replace(/[_\-.]+/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase().trim();
}

/** Every spoken word is in the text; the unique best (most words in the fewest) wins, a tie is no match. */
export function bestByText<T>(items: { t: T; text: string }[], query: string): T | null {
  const q = query.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter((w) => w.length > 1);
  if (!q.length) return null;
  let best: { t: T; score: number } | null = null;
  let tie = false;
  for (const { t, text } of items) {
    const lower = text.toLowerCase();
    if (!q.every((w) => lower.includes(w))) continue;
    const score = q.length / Math.max(8, lower.split(/\s+/).length);
    if (!best || score > best.score + 1e-9) { best = { t, score }; tie = false; }
    else if (Math.abs(score - best.score) <= 1e-9) tie = true;
  }
  return best && !tie ? best.t : null;
}

let running = false;

/** Read the images that have not been read yet. Safe to call repeatedly. */
export async function indexImages(
  images: { id: string; url: string }[],
  opts: { max?: number; onDone?: (id: string) => void } = {},
): Promise<void> {
  if (running) return;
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
          const { data } = await worker.recognize(img.url);
          cache[img.id] = data.text.replace(/\s+/g, " ").trim().slice(0, 2000);
        } catch {
          cache[img.id] = "";
        }
        save(cache);
        opts.onDone?.(img.id);
      }
    } finally {
      await worker.terminate();
    }
  } catch {
    // No network for the language data, or no worker support: filenames still work.
  } finally {
    running = false;
  }
}
