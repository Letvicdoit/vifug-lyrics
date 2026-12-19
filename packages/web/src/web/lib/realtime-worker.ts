/// <reference lib="webworker" />
/**
 * The one live connection that every Vifug window on this computer shares.
 *
 * A browser keeps at most six connections open to one address, counted across
 * all its windows. Each window opening its own feeds used them up as soon as a
 * projector was plugged in, and then nothing else could load (see the comment
 * on GET /api/events). This SharedWorker holds a single /api/events stream for
 * the channels any window wants, and passes each message to the windows that
 * asked for its channel. See realtime-hub.ts for the window side.
 */
export {};

declare const self: SharedWorkerGlobalScope;

type FromPage = { t: "sub"; chs: string[] } | { t: "ping" } | { t: "bye" };

type Peer = { port: MessagePort; chs: Set<string>; seen: number };

const peers = new Set<Peer>();
/** The latest state of each state channel, for a window that joins later. */
const last = new Map<string, unknown>();
let es: EventSource | null = null;
let openFor = "";
let reopen: ReturnType<typeof setTimeout> | null = null;

function union(): string[] {
  const all = new Set<string>();
  for (const p of peers) for (const ch of p.chs) all.add(ch);
  return [...all].sort();
}

function connect() {
  reopen = null;
  const chs = union();
  const key = chs.join(",");
  // Still open for every channel wanted (perhaps a few more): keep it, rather
  // than drop the connection, and a remote press with it, for nothing.
  if (es && chs.length && chs.every((c) => openFor.split(",").includes(c))) return;
  es?.close();
  es = null;
  openFor = key;
  // Drop what no window listens to any more, so it is not replayed stale later.
  for (const ch of [...last.keys()]) if (!chs.includes(ch)) last.delete(ch);
  if (!chs.length) return;
  const src = new EventSource(`/api/events?${chs.map((c) => `ch=${encodeURIComponent(c)}`).join("&")}`);
  es = src;
  src.addEventListener("m", (e) => {
    let msg: { ch: string; d: unknown };
    try {
      msg = JSON.parse((e as MessageEvent).data);
    } catch {
      return;
    }
    if (msg.ch !== "remote") last.set(msg.ch, msg.d);
    for (const p of peers) if (p.chs.has(msg.ch)) p.port.postMessage({ t: "m", ch: msg.ch, d: msg.d });
  });
  src.onerror = () => {
    if (es !== src) return;
    src.close();
    es = null;
    openFor = "";
    schedule(1500);
  };
}

function schedule(ms = 30) {
  if (reopen) clearTimeout(reopen);
  reopen = setTimeout(connect, ms);
}

// A window that closed without saying so (a crash, a killed renderer) stops
// pinging; its channels are let go after a while.
setInterval(() => {
  const now = Date.now();
  let gone = false;
  for (const p of peers) {
    if (now - p.seen > 30_000) {
      peers.delete(p);
      gone = true;
    }
  }
  if (gone) schedule();
}, 10_000);

self.onconnect = (ev: MessageEvent) => {
  const port = ev.ports[0];
  const peer: Peer = { port, chs: new Set(), seen: Date.now() };
  peers.add(peer);
  port.onmessage = (m: MessageEvent<FromPage>) => {
    peer.seen = Date.now();
    const msg = m.data;
    if (msg.t === "sub") {
      const added = msg.chs.filter((ch) => !peer.chs.has(ch));
      peer.chs = new Set(msg.chs);
      // A channel already open for another window: hand over its state now.
      for (const ch of added) if (last.has(ch)) port.postMessage({ t: "m", ch, d: last.get(ch) });
      schedule();
    } else if (msg.t === "bye") {
      peers.delete(peer);
      schedule();
    }
  };
  port.start();
  port.postMessage({ t: "ready" });
};
