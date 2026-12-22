/// <reference lib="webworker" />
/**
 * Whisper, off the main thread.
 *
 * Transcription is seconds of solid arithmetic per window. On the main thread
 * that is the operator screen locking up every few seconds - the clock
 * stopping, buttons not pressing - for the whole service. So it lives here,
 * and the only thing crossing back is text.
 */

import { pipeline, env, AutoModelForCTC, Tensor } from "@huggingface/transformers";
import { loadAttempts, isCtcModel, OMNILINGUAL_REVISION, type LocalSttEvent } from "../lib/local-stt";

// The model comes from the Hugging Face CDN the first time and from the
// browser's cache every time after. Local files are not looked for: there is
// no server path to serve them from in the packaged app.
env.allowLocalModels = false;

/*
 * How many CPU threads the WASM backend may use.
 *
 * Set explicitly because WASM is the ordinary path, not the fallback it was
 * meant to be: multi-threading needs SharedArrayBuffer, which the browser
 * only hands out to a cross-origin-isolated page, and Vifug is not one (the
 * COOP/COEP headers that would make it one break background images, video
 * and the stream overlay, which is a far worse trade). Asking for threads
 * that cannot exist is how this backend throws on startup, so it is told
 * the truth up front.
 */
try {
  const isolated = typeof self !== "undefined" && (self as { crossOriginIsolated?: boolean }).crossOriginIsolated;
  const cores = (navigator as { hardwareConcurrency?: number }).hardwareConcurrency ?? 4;
  env.backends.onnx.wasm!.numThreads = isolated ? Math.max(1, Math.min(4, cores - 1)) : 1;
} catch {
  /* an older runtime without that setting still runs single-threaded */
}

const RATE = 16000;
/** How much audio each pass sees. Whisper is trained on 30s and degrades on very short clips. */
const WINDOW = RATE * 6;
/** How much of the previous window is kept, so a word split across a boundary survives. */
const OVERLAP = RATE * 1;
/** Transcribe once this much NEW audio has arrived. The latency floor, in effect. */
const HOP = RATE * 1.5;

type Recogniser = (
  audio: Float32Array,
  opts: Record<string, unknown>,
) => Promise<{ text: string } | { text: string }[]>;

let recogniser: Recogniser | null = null;
let language: string | null = null;
let buffer = new Float32Array(0);
let sinceLast = 0;
let busy = false;
let closed = false;

function say(e: LocalSttEvent) {
  (self as unknown as DedicatedWorkerGlobalScope).postMessage(e);
}

function append(pcm: Float32Array) {
  const merged = new Float32Array(buffer.length + pcm.length);
  merged.set(buffer, 0);
  merged.set(pcm, buffer.length);
  // Slide the window: anything older than WINDOW is dropped off the front.
  buffer = merged.length > WINDOW ? merged.slice(merged.length - WINDOW) : merged;
}

/** Whisper's hallucinations on silence, which it emits with total confidence. */
const JUNK = /^[\s.,!?-]*$|thank you for watching|subscribe|^\[.*\]$|^\(.*\)$/i;

async function load(model: string, lang: string | null, host?: string | null) {
  language = lang;
  /*
   * Serve the models from somewhere else, when asked.
   *
   * Plenty of church networks block huggingface.co outright, and plenty of
   * people would rather the download came off their own server or a USB
   * copy on the hall PC than off the internet at all. The layout a host has
   * to mirror is the plain one: <host>/<model id>/... exactly as Hugging
   * Face serves it.
   */
  if (host) {
    env.remoteHost = host.replace(/\/+$/, "") + "/";
    env.remotePathTemplate = "{model}/";
  }
  /*
   * WASM unless WebGPU is PROVEN to work, and a fallback either way.
   *
   * The obvious check - does navigator.gpu exist - is wrong, and shipped
   * broken: Electron 30 is Chromium 124, where navigator.gpu exists but
   * GPUAdapter.info does not (that landed in Chromium 131). ONNX Runtime's
   * WebGPU backend reads adapter.info.subgroupMinSize while setting up, so
   * on every copy of the desktop app it died with "Cannot read properties
   * of undefined (reading 'subgroupMinSize')" after downloading the whole
   * model. Present is not the same as usable.
   *
   * So the adapter is asked for, and only taken seriously if it carries the
   * information the backend is going to read. And because that test can
   * only ever cover the failures already known about, a WebGPU attempt that
   * throws for any other reason falls back to WASM rather than becoming an
   * error the operator cannot act on.
   */
  const attempts = loadAttempts(await requestAdapter());

  const progress_callback = (p: unknown) => {
    const q = p as { status?: string; file?: string; loaded?: number; total?: number };
    if (q?.status === "progress" && q.total) {
      say({ type: "progress", loaded: q.loaded ?? 0, total: q.total, file: q.file ?? "" });
    }
  };

  let lastError = "";
  if (isCtcModel(model)) {
    try {
      recogniser = await loadCtc(model, !!host, progress_callback);
      say({ type: "ready", device: "wasm" });
      return;
    } catch (e) {
      lastError = e instanceof Error ? e.message : "";
    }
  }
  for (const attempt of isCtcModel(model) ? [] : attempts) {
    try {
      const built = await pipeline("automatic-speech-recognition", model, {
        ...attempt,
        progress_callback,
      });
      recogniser = built as unknown as Recogniser;
      say({ type: "ready", device: attempt.device });
      return;
    } catch (e) {
      lastError = e instanceof Error ? e.message : "";
      // The model files are cached by now, so the retry costs no download.
    }
  }

  /*
   * The download is the part that usually fails, and "Failed to fetch"
   * tells an operator nothing they can act on. It is almost always the
   * connection: the model comes down the first time, and a hall with no
   * internet - or a firewall that blocks huggingface.co - is exactly the
   * setup that chose the local engine in the first place.
   */
  const offline = /failed to fetch|networkerror|load failed|ERR_/i.test(lastError);
  say({
    type: "error",
    message: offline
      ? "Could not download the model. The first run needs to reach the model host (huggingface.co by default); after that it works offline."
      : lastError
        ? `Could not load the local model: ${lastError}`
        : "Could not load the local model.",
  });
}

/**
 * Omnilingual: a CTC model, not Whisper.
 *
 * It gives a letter (or a blank) for every 20 ms of sound, and the text is
 * those letters with repeats and blanks taken out - "greedy CTC". There is
 * no sentence-writing step to run, which is why it keeps up on a laptop CPU
 * despite its size. transformers.js has no pipeline for it without a
 * tokenizer.json, which this export does not ship, so the decoding is here;
 * it is the same twenty lines every CTC decoder is.
 *
 * WASM and int8 only. The fp32 file is 1.3 GB, and WebGPU's int8 support is
 * patchy enough that a GPU attempt would mostly be a slower way to fail.
 */
async function loadCtc(
  model: string,
  customHost: boolean,
  progress_callback: (p: unknown) => void,
): Promise<Recogniser> {
  const revision = customHost ? "main" : OMNILINGUAL_REVISION;
  const ctc = await AutoModelForCTC.from_pretrained(model, {
    dtype: "q8",
    device: "wasm",
    revision,
    progress_callback,
  });
  const vocab = await fetchVocab(model, revision);
  const letters: string[] = [];
  for (const [tok, id] of Object.entries(vocab)) letters[id] = tok;
  const blank = vocab["<pad>"] ?? 0;
  const space = vocab["|"];
  const skip = new Set([blank, vocab["<s>"], vocab["</s>"], vocab["<unk>"]].filter((x) => x !== undefined));

  return async (audio: Float32Array) => {
    // The model was trained on normalised input (zero mean, unit variance).
    let mean = 0;
    for (const x of audio) mean += x;
    mean /= audio.length || 1;
    let v = 0;
    for (const x of audio) v += (x - mean) ** 2;
    const sd = Math.sqrt(v / (audio.length || 1) + 1e-7);
    const input = new Float32Array(audio.length);
    for (let i = 0; i < audio.length; i++) input[i] = (audio[i]! - mean) / sd;

    const out = await ctc({ input_values: new Tensor("float32", input, [1, input.length]) });
    const logits = out.logits as { dims: number[]; data: Float32Array };
    const [, frames, width] = logits.dims as [number, number, number];
    const d = logits.data;
    let text = "";
    let prev = -1;
    for (let t = 0; t < frames; t++) {
      let best = 0;
      let bestV = -Infinity;
      const row = t * width;
      for (let j = 0; j < width; j++) {
        const x = d[row + j]!;
        if (x > bestV) {
          bestV = x;
          best = j;
        }
      }
      if (best !== prev && !skip.has(best)) text += best === space ? " " : letters[best] ?? "";
      prev = best;
    }
    return { text: text.replace(/\s+/g, " ").trim() };
  };
}

/**
 * The letter table, kept in the browser's cache like the model itself, so a
 * hall with no internet on Sunday still has it after the first download.
 */
async function fetchVocab(model: string, revision: string): Promise<Record<string, number>> {
  const base = env.remoteHost.replace(/\/+$/, "") + "/" +
    env.remotePathTemplate.replace("{model}", model).replace("{revision}", encodeURIComponent(revision));
  const url = base.replace(/\/?$/, "/") + "vocab.json";
  let cache: Cache | null = null;
  try {
    cache = await caches.open("vifug-model-extras");
    const hit = await cache.match(url);
    if (hit) return (await hit.json()) as Record<string, number>;
  } catch {
    cache = null;
  }
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to fetch the model's letter table (${res.status}).`);
  if (cache) await cache.put(url, res.clone()).catch(() => {});
  return (await res.json()) as Record<string, number>;
}

/** The WebGPU adapter, or null when there is not one to be had. */
async function requestAdapter() {
  try {
    const gpu = (navigator as { gpu?: { requestAdapter(): Promise<unknown> } }).gpu;
    if (!gpu) return null;
    return (await gpu.requestAdapter()) as { info?: { subgroupMinSize?: number } } | null;
  } catch {
    return null;
  }
}

async function run() {
  if (busy || closed || !recogniser || buffer.length < RATE) return;
  busy = true;
  const audio = buffer;
  try {
    const out = await recogniser(audio, {
      // Greedy, no timestamps: both of the expensive options buy accuracy
      // this does not need and latency it cannot afford.
      chunk_length_s: 30,
      return_timestamps: false,
      ...(language && language !== "multi" ? { language } : {}),
      task: "transcribe",
    });
    const text = (Array.isArray(out) ? out[0]?.text : out?.text) ?? "";
    const clean = text.trim();
    if (clean && !JUNK.test(clean)) say({ type: "text", text: clean });
  } catch (e) {
    say({ type: "error", message: e instanceof Error ? e.message : "Transcription failed." });
  } finally {
    // Keep a tail so the next pass has the run-up to whatever was mid-word.
    buffer = buffer.subarray(Math.max(0, buffer.length - OVERLAP)).slice();
    busy = false;
  }
}

self.onmessage = (ev: MessageEvent) => {
  const msg = ev.data as
    | { type: "load"; model: string; language: string | null; host?: string | null }
    | { type: "audio"; pcm: Float32Array }
    | { type: "close" };

  if (msg.type === "load") {
    void load(msg.model, msg.language, msg.host);
    return;
  }
  if (msg.type === "close") {
    closed = true;
    recogniser = null;
    buffer = new Float32Array(0);
    return;
  }
  if (msg.type === "audio") {
    append(msg.pcm);
    sinceLast += msg.pcm.length;
    if (sinceLast >= HOP) {
      sinceLast = 0;
      void run();
    }
  }
};
