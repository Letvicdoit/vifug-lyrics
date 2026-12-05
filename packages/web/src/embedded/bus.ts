/**
 * How a screen that is not the server reaches the one that is.
 *
 * The API runs inside the operator's page. A projector or stage display on the
 * same tablet is another page - a browser tab while testing, a second web view
 * on the external display in the app - and it asks for the same `/api/...`
 * resources the operator does. Those requests travel here as small messages
 * and the answers come back the same way, so every page behaves as if there
 * were a server on the network, and no page knows the difference.
 */

import { nativePlugin } from "../web/lib/tablet-shell";

export type Msg =
  | { t: "req"; id: string; method: string; path: string; headers: [string, string][]; body?: string }
  | { t: "abort"; id: string }
  | { t: "head"; id: string; status: number; statusText: string; headers: [string, string][] }
  | { t: "chunk"; id: string; data: string }
  | { t: "end"; id: string }
  | { t: "err"; id: string; message: string }
  /** A heads-up with no answer expected, e.g. "new media was stored". */
  | { t: "note"; topic: string };

export interface Transport {
  /** May return a promise that settles once the message has been taken, so a long answer can pace itself. */
  send(msg: Msg): void | Promise<void>;
  onMessage(fn: (msg: Msg) => void): void;
}

export function toB64(bytes: Uint8Array): string {
  let s = "";
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) s += String.fromCharCode(...bytes.subarray(i, i + step));
  return btoa(s);
}

export function fromB64(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

type NativeHost = {
  /** Present inside the external display's web view. */
  __vifugNative?: { post(message: string): void };
  __vifugBus?: (message: string) => void;
  Capacitor?: {
    isNativePlatform?: () => boolean;
    registerPlugin?: (name: string) => {
      send(o: { message: string }): Promise<void>;
      addListener(ev: "message", fn: (e: { message: string }) => void): Promise<unknown>;
    };
  };
};

/** Between pages of one browser. */
export function broadcastTransport(): Transport | null {
  if (typeof BroadcastChannel === "undefined") return null;
  const ch = new BroadcastChannel("vifug-embedded-bus");
  return {
    send: (m) => ch.postMessage(m),
    onMessage: (fn) => {
      ch.onmessage = (e) => fn(e.data as Msg);
    },
  };
}

/** Inside the external display's web view: up to the main page and back. */
export function nativeFollowerTransport(): Transport | null {
  const w = window as unknown as NativeHost;
  if (!w.__vifugNative) return null;
  const listeners: ((m: Msg) => void)[] = [];
  w.__vifugBus = (s: string) => {
    try {
      const m = JSON.parse(s) as Msg;
      for (const fn of listeners) fn(m);
    } catch {
      /* a malformed frame is dropped */
    }
  };
  return {
    send: (m) => w.__vifugNative!.post(JSON.stringify(m)),
    onMessage: (fn) => listeners.push(fn),
  };
}

/** In the main page of the app: to and from the external display's web view. */
export function nativeLeaderTransport(): Transport | null {
  const plugin = nativePlugin<{
    send(o: { message: string }): Promise<void>;
    addListener(ev: "message", fn: (e: { message: string }) => void): Promise<unknown>;
  }>("VifugDisplay");
  if (!plugin) return null;
  return {
    send: (m) => plugin.send({ message: JSON.stringify(m) }).catch(() => {}),
    onMessage: (fn) => {
      void plugin
        .addListener("message", (e) => {
          try {
            fn(JSON.parse(e.message) as Msg);
          } catch {
            /* dropped */
          }
        })
        .catch(() => {});
    },
  };
}

/** Any transport this page can use to ask the server, tried in order. */
export function followerTransports(): Transport[] {
  const native = nativeFollowerTransport();
  if (native) return [native];
  const b = broadcastTransport();
  return b ? [b] : [];
}

export function leaderTransports(): Transport[] {
  return [broadcastTransport(), nativeLeaderTransport()].filter((t): t is Transport => !!t);
}
