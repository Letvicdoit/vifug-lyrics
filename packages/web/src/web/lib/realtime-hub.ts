/**
 * Live channels over as few connections as possible.
 *
 * Every live feed a page listens to (its screen, the visuals mix, the stage
 * display, the remote's commands) arrives on one /api/events stream instead
 * of a connection each. In the desktop app, and in any browser that has
 * SharedWorker, all the windows of Vifug share that one stream through
 * realtime-worker.ts.
 *
 * Why: a browser allows six connections to one address across all its
 * windows. Three feeds in the operator window and three in the projector
 * (which opens when a second screen is plugged in) used all six, and from then
 * on nothing else loaded: songs stayed on "Loading song...".
 */
import { isTabletShell } from "./tablet-shell";

type Listener = (d: unknown) => void;

const listeners = new Map<string, Set<Listener>>();
/** The latest state of each state channel, handed to a listener that joins late. */
const last = new Map<string, unknown>();

function deliver(ch: string, d: unknown) {
  if (ch !== "remote") last.set(ch, d);
  for (const fn of [...(listeners.get(ch) ?? [])]) {
    try {
      fn(d);
    } catch {
      /* one listener's mistake must not stop the others */
    }
  }
}

type Backend = { changed(): void };
let backend: Backend | null = null;

function channels(): string[] {
  return [...listeners.keys()].sort();
}

/** One /api/events stream for this window. */
function directBackend(): Backend {
  let es: EventSource | null = null;
  let openFor = "";
  let timer: ReturnType<typeof setTimeout> | null = null;
  const connect = () => {
    timer = null;
    const chs = channels();
    const key = chs.join(",");
    // Still open for every channel wanted (perhaps a few more): keep it, rather
    // than drop the connection, and a remote press with it, for nothing.
    if (es && chs.length && chs.every((c) => openFor.split(",").includes(c))) return;
    es?.close();
    es = null;
    openFor = key;
    for (const ch of [...last.keys()]) if (!chs.includes(ch)) last.delete(ch);
    if (!chs.length) return;
    const src = new EventSource(`/api/events?${chs.map((c) => `ch=${encodeURIComponent(c)}`).join("&")}`);
    es = src;
    src.addEventListener("m", (e) => {
      try {
        const msg = JSON.parse((e as MessageEvent).data) as { ch: string; d: unknown };
        deliver(msg.ch, msg.d);
      } catch {
        /* ignore malformed frame */
      }
    });
    src.onerror = () => {
      if (es !== src) return;
      src.close();
      es = null;
      openFor = "";
      schedule(1500);
    };
  };
  const schedule = (ms = 30) => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(connect, ms);
  };
  return { changed: () => schedule() };
}

/** The stream shared by every window, through realtime-worker.ts. */
function sharedBackend(): Backend | null {
  let worker: SharedWorker;
  try {
    worker = new SharedWorker(new URL("./realtime-worker.ts", import.meta.url), { type: "module", name: "vifug-realtime" });
  } catch {
    return null;
  }
  const port = worker.port;
  let ready = false;
  let fellBack = false;
  const fallBack = () => {
    if (fellBack) return;
    fellBack = true;
    try {
      port.close();
    } catch {
      /* already gone */
    }
    // The shared stream did not start: this window opens its own instead.
    backend = directBackend();
    backend.changed();
  };
  port.onmessage = (m: MessageEvent<{ t: string; ch?: string; d?: unknown }>) => {
    if (m.data.t === "ready") ready = true;
    else if (m.data.t === "m" && m.data.ch && !fellBack) deliver(m.data.ch, m.data.d);
  };
  worker.onerror = fallBack;
  port.start();
  setTimeout(() => {
    if (!ready) fallBack();
  }, 3000);
  const ping = setInterval(() => {
    if (fellBack) clearInterval(ping);
    else port.postMessage({ t: "ping" });
  }, 10_000);
  addEventListener("pagehide", () => port.postMessage({ t: "bye" }));
  return {
    changed: () => {
      if (!fellBack) port.postMessage({ t: "sub", chs: channels() });
    },
  };
}

function ensureBackend(): Backend {
  if (backend) return backend;
  // The tablet app answers /api itself, inside the page (embedded/early.ts): a
  // worker would have no server to reach, so it keeps the in-page stream.
  const shared = typeof SharedWorker === "function" && !isTabletShell() ? sharedBackend() : null;
  backend = shared ?? directBackend();
  return backend;
}

/**
 * Listen to one live channel: "live", "live:<screen>", "stage" or "remote".
 * State channels call back with their current state straight away.
 */
export function hubSubscribe(ch: string, fn: Listener): () => void {
  let set = listeners.get(ch);
  const added = !set;
  if (!set) {
    set = new Set();
    listeners.set(ch, set);
  }
  set.add(fn);
  const b = ensureBackend();
  if (added) b.changed();
  // Still streaming (for this window or, shared, for another): its state now.
  if (last.has(ch)) {
    const d = last.get(ch);
    queueMicrotask(() => {
      if (set!.has(fn)) fn(d);
    });
  }
  let done = false;
  return () => {
    if (done) return;
    done = true;
    set!.delete(fn);
    if (!set!.size && listeners.get(ch) === set) {
      listeners.delete(ch);
      ensureBackend().changed();
    }
  };
}
