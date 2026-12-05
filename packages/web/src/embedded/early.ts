/**
 * Tablet build only: the server lives in the page.
 *
 * Imported first by main.tsx. It replaces `fetch` and `EventSource` for
 * same-origin `/api/...` calls, so the rest of the app - which only ever asks
 * a server for things - runs unchanged with no server on the network.
 *
 * One page is the server (the "leader": the first to take a Web Lock, or the
 * only page in the app's main web view). Any other page - a projector or
 * stage display - forwards its `/api` calls to it over the bus.
 */
import { Buffer } from "buffer";
import { canOpenExternally, openExternalUrl, startNetworkServer } from "../web/lib/tablet-shell";
import {
  type Msg,
  type Transport,
  fromB64,
  toB64,
  followerTransports,
  leaderTransports,
} from "./bus";

type Handler = (req: Request) => Promise<Response>;

const g = globalThis as unknown as Record<string, unknown> & {
  process?: { env: Record<string, string | undefined>; cwd: () => string };
};

if (!g.Buffer) g.Buffer = Buffer;
if (!g.process) g.process = { env: {}, cwd: () => "/" };
// What the API reads to decide where it is running (see api/lib/runtime.ts).
g.process!.env.CHANNEL_STORE = "memory";
g.process!.env.DATABASE_URL = "embedded";

/**
 * A device on the network that opened this tablet's address (a TV, a phone) is
 * served this same page by the tablet's network server, which forwards /api to
 * the tablet's own page. Such a page must talk to that server like any website
 * does, not start a second library of its own.
 */
const lanClient =
  location.protocol === "http:" &&
  !/^(localhost|127\.|\[::1\])/.test(location.hostname) &&
  !(window as unknown as { __vifugNative?: unknown }).__vifugNative;

const nativeFetch = window.fetch.bind(window);
const NativeEventSource = window.EventSource;

let handler: Handler | null = null;
let ready: Promise<Handler>;
export let role: "leader" | "follower" | "pending" = "pending";

async function takeLeadership(): Promise<boolean> {
  const w = window as unknown as { __vifugNative?: unknown };
  // The external display's web view never owns the library.
  if (w.__vifugNative) return false;
  if (!navigator.locks) return true;
  return new Promise<boolean>((resolve) => {
    void navigator.locks.request("vifug-leader", { ifAvailable: true }, (lock) => {
      if (!lock) {
        resolve(false);
        return undefined;
      }
      resolve(true);
      // Held until this page goes away.
      return new Promise<void>(() => {});
    });
  });
}

/** Run the API here and answer the pages that ask over the bus. */
async function startLeader(): Promise<Handler> {
  const app = (await import("./leader")).default;
  const { SESSION_MEDIA_PREFIX, sessionMediaResponse } = await import("./session-media-route");
  const serve: Handler = (req) => {
    const path = new URL(req.url).pathname;
    if (path.startsWith(SESSION_MEDIA_PREFIX)) {
      return sessionMediaResponse(req, decodeURIComponent(path.slice(SESSION_MEDIA_PREFIX.length)));
    }
    return Promise.resolve(app.fetch(req));
  };

  const transports = leaderTransports();
  // Open this tablet to the network so a TV or phone can follow the live screen.
  void startNetworkServer();
  window.addEventListener("vifug:media-stored", () => {
    for (const t of transports) t.send({ t: "note", topic: "media" });
  });
  for (const transport of transports) {
    const active = new Map<string, AbortController>();
    transport.onMessage((m: Msg) => {
      if (m.t === "note") return;
      if (m.t === "abort") {
        active.get(m.id)?.abort();
        active.delete(m.id);
        return;
      }
      if (m.t !== "req") return;
      void answer(transport, m, active, serve);
    });
  }
  return serve;
}

/** Largest piece of an answer sent in one message. */
const CHUNK = 96 * 1024;

async function answer(
  transport: Transport,
  m: Extract<Msg, { t: "req" }>,
  active: Map<string, AbortController>,
  serve: Handler,
) {
  const ctl = new AbortController();
  active.set(m.id, ctl);
  try {
    const hasBody = m.body !== undefined && m.method !== "GET" && m.method !== "HEAD";
    const req = new Request(new URL(m.path, location.origin), {
      method: m.method,
      headers: m.headers,
      body: hasBody ? (fromB64(m.body!) as BodyInit) : undefined,
      signal: ctl.signal,
    });
    const res = await serve(req);
    await transport.send({
      t: "head",
      id: m.id,
      status: res.status,
      statusText: res.statusText,
      headers: [...res.headers.entries()],
    });
    if (res.body) {
      const reader = res.body.getReader();
      ctl.signal.addEventListener("abort", () => void reader.cancel().catch(() => {}));
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        // Small frames: one huge message can stall the page and the bridge to the app.
        for (let at = 0; at < value.length; at += CHUNK) {
          // Waited on, so a long video is sent at the pace the network takes it
          // instead of piling up inside the app.
          await transport.send({ t: "chunk", id: m.id, data: toB64(value.subarray(at, at + CHUNK)) });
          if (ctl.signal.aborted) return;
        }
      }
    }
    await transport.send({ t: "end", id: m.id });
  } catch (err) {
    if (!ctl.signal.aborted) transport.send({ t: "err", id: m.id, message: String((err as Error)?.message ?? err) });
  } finally {
    active.delete(m.id);
  }
}

/** Ask the leader over the bus. */
function startFollower(): Handler {
  const transports = followerTransports();
  const pending = new Map<
    string,
    {
      head: (r: { status: number; statusText: string; headers: [string, string][] }) => void;
      chunk: (b: Uint8Array) => void;
      end: () => void;
      fail: (e: Error) => void;
    }
  >();
  for (const t of transports) {
    t.onMessage((m: Msg) => {
      if (m.t === "note") {
        if (m.topic === "media") window.dispatchEvent(new Event("vifug:media-arrived"));
        return;
      }
      if (m.t === "req" || m.t === "abort") return;
      const p = pending.get(m.id);
      if (!p) return;
      if (m.t === "head") p.head(m);
      else if (m.t === "chunk") p.chunk(fromB64(m.data));
      else if (m.t === "end") {
        pending.delete(m.id);
        p.end();
      } else if (m.t === "err") {
        pending.delete(m.id);
        p.fail(new Error(m.message));
      }
    });
  }

  return async (req) => {
    const id = crypto.randomUUID();
    const url = new URL(req.url);
    const body = req.method === "GET" || req.method === "HEAD" ? undefined : new Uint8Array(await req.arrayBuffer());
    const msg: Msg = {
      t: "req",
      id,
      method: req.method,
      path: url.pathname + url.search,
      headers: [...req.headers.entries()],
      body: body ? toB64(body) : undefined,
    };
    return new Promise<Response>((resolve, reject) => {
      let streamCtl: ReadableStreamDefaultController<Uint8Array> | null = null;
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new TypeError("The Vifug on this tablet did not answer. Is the main screen open?"));
      }, 8000);
      const stream = new ReadableStream<Uint8Array>({
        start(c) {
          streamCtl = c;
        },
        cancel() {
          pending.delete(id);
          for (const t of transports) t.send({ t: "abort", id });
        },
      });
      pending.set(id, {
        head: (h) => {
          clearTimeout(timer);
          const nullBody = h.status === 204 || h.status === 205 || h.status === 304;
          resolve(
            new Response(nullBody ? null : stream, {
              status: h.status,
              statusText: h.statusText,
              headers: h.headers,
            }),
          );
        },
        chunk: (b) => streamCtl?.enqueue(b),
        end: () => streamCtl?.close(),
        fail: (e) => {
          clearTimeout(timer);
          try {
            streamCtl?.error(e);
          } catch {
            /* already closed */
          }
          reject(e);
        },
      });
      req.signal?.addEventListener("abort", () => {
        pending.delete(id);
        clearTimeout(timer);
        for (const t of transports) t.send({ t: "abort", id });
        reject(new DOMException("Aborted", "AbortError"));
      });
      for (const t of transports) t.send(msg);
    });
  };
}

ready = lanClient
  ? Promise.resolve((() => Promise.reject(new Error("unused"))) as Handler)
  : (async () => {
  const lead = await takeLeadership();
  role = lead ? "leader" : "follower";
  handler = lead ? await startLeader() : startFollower();
  return handler;
})();

function isApi(input: RequestInfo | URL): URL | null {
  const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  let u: URL;
  try {
    u = new URL(raw, location.href);
  } catch {
    return null;
  }
  return u.origin === location.origin && u.pathname.startsWith("/api/") ? u : null;
}

if (!lanClient) window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = isApi(input);
  if (!url) return nativeFetch(input, init);
  const h = handler ?? (await ready);
  const req = input instanceof Request && !init ? input : new Request(url, init ?? (input instanceof Request ? input : undefined));
  return h(req);
};

/**
 * EventSource for `/api/...` streams, read through the same fetch. Anything
 * else (there is nothing else today) goes to the browser's own.
 */
class ApiEventSource extends EventTarget {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSED = 2;
  readonly CONNECTING = 0;
  readonly OPEN = 1;
  readonly CLOSED = 2;
  readyState = 0;
  url: string;
  withCredentials = false;
  onopen: ((e: Event) => void) | null = null;
  onmessage: ((e: MessageEvent) => void) | null = null;
  onerror: ((e: Event) => void) | null = null;
  private ctl = new AbortController();

  constructor(url: string | URL) {
    super();
    this.url = String(url);
    void this.run();
  }

  private emit(ev: Event) {
    this.dispatchEvent(ev);
    const direct = (this as unknown as Record<string, ((e: Event) => void) | null>)[`on${ev.type}`];
    direct?.call(this, ev);
  }

  private async run() {
    try {
      const res = await window.fetch(this.url, { headers: { Accept: "text/event-stream" }, signal: this.ctl.signal });
      if (!res.ok || !res.body) throw new Error(String(res.status));
      this.readyState = 1;
      this.emit(new Event("open"));
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buf = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += value;
        let i: number;
        while ((i = buf.search(/\r?\n\r?\n/)) !== -1) {
          const block = buf.slice(0, i);
          buf = buf.slice(i).replace(/^\r?\n\r?\n/, "");
          let event = "message";
          const data: string[] = [];
          for (const line of block.split(/\r?\n/)) {
            if (line.startsWith(":")) continue;
            const c = line.indexOf(":");
            const field = c === -1 ? line : line.slice(0, c);
            const v = c === -1 ? "" : line.slice(c + 1).replace(/^ /, "");
            if (field === "event") event = v;
            else if (field === "data") data.push(v);
          }
          if (data.length) this.emit(new MessageEvent(event, { data: data.join("\n") }));
        }
      }
      throw new Error("closed");
    } catch {
      if (this.readyState !== 2) {
        this.readyState = 2;
        this.emit(new Event("error"));
      }
    }
  }

  close() {
    this.readyState = 2;
    this.ctl.abort();
  }
}

if (!lanClient) (window as unknown as { EventSource: unknown }).EventSource = function (url: string | URL, init?: EventSourceInit) {
  const u = String(url);
  if (u.startsWith("/api/")) return new ApiEventSource(u);
  return new NativeEventSource(url, init);
} as unknown as typeof EventSource;

/** Resolves once the server (or the way to it) is up. */
export const embeddedReady = (): Promise<unknown> => ready;

/**
 * A link to another address opens in the system browser, not inside the app.
 *
 * The app's web view is allowed to navigate anywhere (so the start page can open
 * a Vifug on a computer), which means a plain link such as the Wi-Fi address
 * of the live screen would replace Vifug itself with that page - on the tablet
 * that reads as the app going blank. Only where the app can open the system
 * browser; elsewhere links behave as usual.
 */
if (!lanClient) {
  document.addEventListener(
    "click",
    (e) => {
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || e.defaultPrevented) return;
      let u: URL;
      try {
        u = new URL(a.href);
      } catch {
        return;
      }
      if (!/^https?:$/.test(u.protocol) || u.origin === location.origin) return;
      if (!canOpenExternally()) return;
      e.preventDefault();
      openExternalUrl(u.href);
    },
    true,
  );
}
