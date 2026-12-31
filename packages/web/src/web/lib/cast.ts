/**
 * Phone camera and screen cast, peer to peer.
 *
 * A phone (or another computer) opens the /cast page and sends its camera or
 * screen; every Vifug screen that wants the picture - the operator's preview,
 * the projector, the stream page - connects to it separately, so each one gets
 * the video itself rather than a copy relayed through the operator's window.
 * The video travels over WebRTC straight between the devices (same Wi-Fi, no
 * server in the middle). Only the handshake goes through the API; see
 * api/lib/cast-store.ts for why every message there has a single writer.
 *
 * The roles:
 *   viewer  - a Vifug screen. Announces itself ("hello:<id>"), is offered the
 *             picture, answers.
 *   sender  - the phone. Watches for viewers, makes one connection per viewer.
 */

export const CAST_PREFIX = "cast:";
export const isCastSource = (id: string) => id.startsWith(CAST_PREFIX);
export const castRoomOf = (id: string) => id.slice(CAST_PREFIX.length);

/** A random, unguessable room code (the only thing protecting a feed). */
export function newRoomCode(): string {
  const a = new Uint8Array(8);
  crypto.getRandomValues(a);
  return [...a].map((n) => (n % 36).toString(36)).join("");
}

const rid = () => {
  const a = new Uint8Array(6);
  crypto.getRandomValues(a);
  return [...a].map((n) => (n % 36).toString(36)).join("");
};

/**
 * Where the handshake lives. A phone camera needs a secure (https) page, which
 * a desktop app on the local network is not, so pairing is hosted: the phone
 * opens the https page and both ends use the same hosted API. The video still
 * flows directly between the devices.
 */
export const HOSTED_ORIGIN = "https://app.vifug.com";
export function castOrigin(): string {
  if (typeof window === "undefined") return HOSTED_ORIGIN;
  // A church running its own Vifug server can point pairing at it.
  try {
    const own = window.localStorage.getItem("vifug:cast-origin");
    if (own) return own.replace(/\/$/, "");
  } catch {
    /* storage blocked: use the default */
  }
  const { protocol, hostname, origin } = window.location;
  const secureHost = protocol === "https:" && hostname !== "localhost" && hostname !== "127.0.0.1";
  return secureHost ? origin : HOSTED_ORIGIN;
}
/** The link a phone opens (or scans) to send its picture to `room`. */
export const castPageUrl = (room: string) => `${castOrigin()}/#/cast?room=${room}`;

const RTC: RTCConfiguration = {
  iceServers: [{ urls: "stun:stun.l.google.com:19302" }, { urls: "stun:stun1.l.google.com:19302" }],
};

type Msg = { t: "offer" | "answer"; sdp: string } | { t: "ice"; c: RTCIceCandidateInit };

/** The signalling transport, injectable so the handshake can be tested without a network. */
export type Signal = {
  put(room: string, key: string, payload: unknown): Promise<void>;
  get(room: string, key: string): Promise<{ payload: unknown; at: number; now: number } | null>;
  list(room: string, prefix: string): Promise<{ entries: { key: string; at: number; payload: unknown }[]; now: number } | null>;
};

/**
 * Whether the pairing service answered the last time it was asked: true, false,
 * or null before anything was asked. When it cannot be reached a phone can
 * never connect, and the screens say so rather than waiting in silence.
 */
let relayOk: boolean | null = null;
let relayFails = 0;
const noteRelay = (ok: boolean) => {
  relayFails = ok ? 0 : relayFails + 1;
  // One dropped poll on a busy network is not an outage.
  if (ok) relayOk = true;
  else if (relayFails >= 3) relayOk = false;
};
export const castRelayReachable = (): boolean | null => relayOk;

export const httpSignal: Signal = {
  async put(room, key, payload) {
    await fetch(`${castOrigin()}/api/cast/${room}/${key}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }).then((r) => noteRelay(r.ok), () => noteRelay(false));
  },
  async get(room, key) {
    try {
      const r = await fetch(`${castOrigin()}/api/cast/${room}/${key}`);
      noteRelay(r.ok);
      return r.ok ? await r.json() : null;
    } catch {
      noteRelay(false);
      return null;
    }
  },
  async list(room, prefix) {
    try {
      const r = await fetch(`${castOrigin()}/api/cast/${room}/list/${prefix}`);
      noteRelay(r.ok);
      return r.ok ? await r.json() : null;
    } catch {
      noteRelay(false);
      return null;
    }
  },
};

/**
 * How long a connection may sit unfinished, or dropped, before the viewer
 * starts over under a new identity.
 */
const CONNECT_TIMEOUT_MS = 15000;
const LOST_TIMEOUT_MS = 6000;
/** How often to look for the other end's messages: often while connecting, seldom once connected or waiting. */
const HANDSHAKE_POLL_MS = 300;
/** How long a connected phone may deliver no sound packets. A quiet room still sends them; a dead link does not. */
const SILENT_LINK_MS = 6000;

/** Sound packets received so far, or null when the connection carries no sound. */
async function audioPackets(pc: RTCPeerConnection): Promise<number | null> {
  let n: number | null = null;
  (await pc.getStats()).forEach((s: { type?: string; kind?: string; packetsReceived?: number }) => {
    if (s.type === "inbound-rtp" && s.kind === "audio") n = (n ?? 0) + (s.packetsReceived ?? 0);
  });
  return n;
}

/** The offer a sender's message list opens with: it tells one run of the phone's page from the next. */
export const offerOf = (msgs: Msg[]): string => {
  const first = msgs[0];
  return first?.t === "offer" ? first.sdp : "";
};

/**
 * Run an async poll on a timer, one at a time. A slow pairing service would
 * otherwise have two polls in flight, both applying the same offer.
 */
function pollEvery(ms: number, poll: () => Promise<void>, hurry: () => boolean = () => false): ReturnType<typeof setInterval> {
  let busy = false;
  let last = Date.now();
  return setInterval(() => {
    // 20 ms of slack: a timer may fire a hair early.
    if (busy || (!hurry() && Date.now() - last < ms - 20)) return;
    busy = true;
    last = Date.now();
    void poll()
      .catch(() => {})
      .finally(() => {
        busy = false;
      });
  }, ms / Math.ceil(ms / HANDSHAKE_POLL_MS));
}

/** Apply any messages in `msgs` beyond the first `seen`, returning the new count. */
async function applyMsgs(pc: RTCPeerConnection, msgs: Msg[], seen: number, onAnswerNeeded?: () => Promise<void>): Promise<number> {
  for (let i = seen; i < msgs.length; i++) {
    const m = msgs[i]!;
    try {
      if (m.t === "offer") {
        await pc.setRemoteDescription({ type: "offer", sdp: m.sdp });
        await onAnswerNeeded?.();
      } else if (m.t === "answer") {
        await pc.setRemoteDescription({ type: "answer", sdp: m.sdp });
      } else if (m.t === "ice") {
        await pc.addIceCandidate(m.c);
      }
    } catch {
      /* a stale or duplicate message must not stop the rest */
    }
  }
  return msgs.length;
}

/* ------------------------------------------------------------------ */
/* Viewer: a Vifug screen showing the phone's picture                  */
/* ------------------------------------------------------------------ */

export type CastViewerStatus = "waiting" | "connecting" | "live" | "lost";

const closers = new WeakMap<MediaStream, () => void>();
/** Stop receiving a stream returned by openCastStream. */
export function closeCastStream(stream: MediaStream | null | undefined) {
  if (stream) closers.get(stream)?.();
}

/**
 * Start receiving the picture for `room`. The stream is returned at once and
 * fills with video when the phone connects, so a screen can be showing it
 * before the phone has even opened the page.
 */
export function openCastStream(
  room: string,
  onStatus?: (s: CastViewerStatus) => void,
  signal: Signal = httpSignal,
): MediaStream {
  const stream = new MediaStream();
  let vid = rid();
  let pc: RTCPeerConnection | null = null;
  let closed = false;
  let seenFromSender = 0;
  let out: Msg[] = [];
  let lostSince = 0;
  let connectingSince = 0;
  let packets = -1;
  let packetsAt = 0;
  // The offer the current connection was built from.
  let offer = "";
  const timers: ReturnType<typeof setInterval>[] = [];

  const setStatus = (s: CastViewerStatus) => onStatus?.(s);

  function reset() {
    // Say the old identity is gone, so the phone drops its end of it at once.
    void signal.put(room, `hello:${vid}`, { closed: true });
    pc?.close();
    pc = null;
    lostSince = 0;
    connectingSince = 0;
    packets = -1;
    offer = "";
    seenFromSender = 0;
    out = [];
    vid = rid(); // a fresh identity so the sender builds a fresh connection
    for (const t of stream.getTracks()) stream.removeTrack(t);
  }

  function ensurePc(): RTCPeerConnection {
    if (pc) return pc;
    const p = new RTCPeerConnection(RTC);
    p.ontrack = (e) => {
      for (const t of e.streams[0]?.getTracks() ?? [e.track]) if (!stream.getTracks().includes(t)) stream.addTrack(t);
    };
    p.onicecandidate = (e) => {
      if (!e.candidate) return;
      out.push({ t: "ice", c: e.candidate.toJSON() });
      void signal.put(room, `v:${vid}`, { msgs: out });
    };
    connectingSince = Date.now();
    p.onconnectionstatechange = () => {
      if (p !== pc) return; // a connection already given up on
      if (p.connectionState === "connected") {
        lostSince = 0;
        connectingSince = 0;
        setStatus("live");
      } else if (p.connectionState === "connecting") setStatus("connecting");
      else if (p.connectionState === "failed" || p.connectionState === "disconnected") {
        lostSince ||= Date.now();
        setStatus("lost");
      }
    };
    pc = p;
    return p;
  }

  setStatus("waiting");
  const hello = () => void signal.put(room, `hello:${vid}`, { closed: false });
  const startOver = () => {
    reset();
    setStatus("waiting");
    hello();
  };
  hello();
  timers.push(setInterval(hello, 2500));
  timers.push(
    pollEvery(700, async () => {
      if (closed) return;
      // Dropped for good (the phone went away), or never got through: start over.
      const now = Date.now();
      if (pc && ((lostSince && now - lostSince > LOST_TIMEOUT_MS) || (connectingSince && now - connectingSince > CONNECT_TIMEOUT_MS))) {
        startOver();
        return;
      }
      // Still "connected", but the sound stopped arriving: the track says live and every meter reads silence.
      if (pc?.connectionState === "connected") {
        const link = pc;
        const got = await audioPackets(link).catch(() => null);
        if (closed || link !== pc) return;
        if (got !== null) {
          if (got !== packets) {
            packets = got;
            packetsAt = Date.now();
          } else if (Date.now() - packetsAt > SILENT_LINK_MS) {
            startOver();
            return;
          }
        }
      }
      const asked = vid;
      const r = await signal.get(room, `p:${asked}`);
      if (closed || asked !== vid) return; // started over while this was on its way
      const msgs = ((r?.payload as { msgs?: Msg[] } | null)?.msgs ?? []) as Msg[];
      /*
       * A different offer under the same identity: the phone's page was
       * reloaded, or its button pressed again. Its message list starts from
       * the beginning, so counting messages would take the new ones for old
       * ones and stay on the dead connection, whose track still says "live":
       * connected on screen, and silence. A new identity gets a clean
       * connection, with no old answer left lying around for the phone to find.
       */
      const sent = offerOf(msgs);
      if (offer && sent && sent !== offer) {
        startOver();
        return;
      }
      if (!msgs.length || msgs.length <= seenFromSender) return;
      offer ||= sent;
      const p = ensurePc();
      if (p.connectionState !== "connected") setStatus("connecting");
      seenFromSender = await applyMsgs(p, msgs, seenFromSender, async () => {
        const answer = await p.createAnswer();
        answer.sdp = hiFiOpus(answer.sdp ?? "");
        await p.setLocalDescription(answer);
        out.push({ t: "answer", sdp: answer.sdp ?? "" });
        await signal.put(room, `v:${vid}`, { msgs: out });
      });
    }, () => pc !== null && pc.connectionState !== "connected"),
  );

  closers.set(stream, () => {
    closed = true;
    timers.forEach(clearInterval);
    void signal.put(room, `hello:${vid}`, { closed: true });
    pc?.close();
    pc = null;
    stream.getTracks().forEach((t) => t.stop());
  });
  return stream;
}

/**
 * The phone's sound at music quality. Left alone, WebRTC sends Opus tuned for
 * a call: about 32 kbps, mono. This asks for 128 kbps stereo, with error
 * correction, on the Opus line of a session description.
 */
export function hiFiOpus(sdp: string): string {
  const pt = /a=rtpmap:(\d+) opus\/48000/i.exec(sdp)?.[1];
  if (!pt) return sdp;
  const want = "stereo=1;sprop-stereo=1;maxaveragebitrate=128000;useinbandfec=1";
  const line = new RegExp(`a=fmtp:${pt} ([^\r\n]*)`);
  if (line.test(sdp)) {
    return sdp.replace(line, (_m, params: string) => {
      const kept = params.split(";").filter((p) => p && !/^(stereo|sprop-stereo|maxaveragebitrate|useinbandfec)=/.test(p.trim()));
      return `a=fmtp:${pt} ${[...kept, want].join(";")}`;
    });
  }
  return sdp.replace(new RegExp(`(a=rtpmap:${pt} opus/48000[^\r\n]*)(\r?\n)`, "i"), `$1$2a=fmtp:${pt} ${want}$2`);
}

/* ------------------------------------------------------------------ */
/* Sender: the phone                                                   */
/* ------------------------------------------------------------------ */

export type CastSender = {
  viewers: () => number;
  /** Send this instead, on the connections already made. The old tracks are stopped. */
  replace: (stream: MediaStream) => Promise<void>;
  stop: () => void;
};

/**
 * Send `stream` to every screen that asks for it in `room`. Returns a handle;
 * `onViewers` is told how many screens are currently connected.
 */
export function startCastSender(
  room: string,
  stream: MediaStream,
  onViewers?: (n: number) => void,
  signal: Signal = httpSignal,
): CastSender {
  type Peer = { pc: RTCPeerConnection; out: Msg[]; seen: number; connected: boolean };
  const peers = new Map<string, Peer>();
  let stopped = false;

  const count = () => [...peers.values()].filter((p) => p.connected).length;
  const report = () => onViewers?.(count());

  async function connectViewer(id: string) {
    const pc = new RTCPeerConnection(RTC);
    const peer: Peer = { pc, out: [], seen: 0, connected: false };
    peers.set(id, peer);
    stream.getTracks().forEach((t) => pc.addTrack(t, stream));
    pc.onicecandidate = (e) => {
      if (!e.candidate) return;
      peer.out.push({ t: "ice", c: e.candidate.toJSON() });
      void signal.put(room, `p:${id}`, { msgs: peer.out });
    };
    pc.onconnectionstatechange = () => {
      peer.connected = pc.connectionState === "connected";
      if (pc.connectionState === "failed" || pc.connectionState === "closed") {
        pc.close();
        peers.delete(id);
      }
      report();
    };
    const offer = await pc.createOffer();
    offer.sdp = hiFiOpus(offer.sdp ?? "");
    await pc.setLocalDescription(offer);
    peer.out.push({ t: "offer", sdp: offer.sdp ?? "" });
    await signal.put(room, `p:${id}`, { msgs: peer.out });
  }

  const present = () => void signal.put(room, "sender", { live: true });
  present();
  const timers = [setInterval(present, 4000)];

  timers.push(
    pollEvery(900, async () => {
      if (stopped) return;
      const list = await signal.list(room, "hello");
      if (!list) return;
      const fresh = new Map<string, boolean>();
      for (const e of list.entries) {
        const id = e.key.slice("hello:".length);
        const closed = (e.payload as { closed?: boolean } | null)?.closed === true;
        const alive = !closed && list.now - e.at < 9000;
        fresh.set(id, alive);
        if (alive && !peers.has(id)) void connectViewer(id);
        /*
         * A screen that has not checked in is only given up on when it said it
         * was closing, or was never reached. The check-in goes over the
         * internet and the sound does not: one slow moment there used to hang
         * up a connection that was working perfectly. A screen that is really
         * gone is noticed by the connection itself.
         */
        if (!alive && peers.has(id) && (closed || !peers.get(id)!.connected)) {
          peers.get(id)!.pc.close();
          peers.delete(id);
          report();
        }
      }
      // Answers and addresses from each viewer.
      for (const [id, peer] of peers) {
        const r = await signal.get(room, `v:${id}`);
        const msgs = ((r?.payload as { msgs?: Msg[] } | null)?.msgs ?? []) as Msg[];
        if (msgs.length > peer.seen) peer.seen = await applyMsgs(peer.pc, msgs, peer.seen);
      }
    }, () => [...peers.values()].some((p) => !p.connected)),
  );

  return {
    viewers: count,
    async replace(next) {
      const old = stream;
      stream = next;
      for (const { pc } of peers.values()) {
        for (const s of pc.getSenders()) {
          const t = next.getTracks().find((n) => n.kind === s.track?.kind);
          if (t) await s.replaceTrack(t).catch(() => {});
        }
      }
      old.getTracks().forEach((t) => t.stop());
    },
    stop() {
      stopped = true;
      timers.forEach(clearInterval);
      for (const p of peers.values()) p.pc.close();
      peers.clear();
      void signal.put(room, "sender", { live: false });
      stream.getTracks().forEach((t) => t.stop());
    },
  };
}

/** Is a sender present in `room` right now? For the "phone connected" light. */
export async function senderPresent(room: string, signal: Signal = httpSignal): Promise<boolean> {
  const r = await signal.get(room, "sender");
  if (!r) return false;
  return (r.payload as { live?: boolean } | null)?.live === true && r.now - r.at < 12000;
}
