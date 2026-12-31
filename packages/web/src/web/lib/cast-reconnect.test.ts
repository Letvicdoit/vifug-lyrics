import { afterEach, beforeEach, expect, test } from "bun:test";
import { closeCastStream, offerOf, openCastStream, type Signal } from "./cast";

/** Just enough of a connection to follow which one the viewer is on. */
class FakePc {
  static all: FakePc[] = [];
  connectionState = "new";
  closed = false;
  packets = 1;
  offers: string[] = [];
  ontrack: unknown = null;
  onicecandidate: unknown = null;
  onconnectionstatechange: (() => void) | null = null;
  constructor() {
    FakePc.all.push(this);
  }
  async setRemoteDescription(d: { sdp: string }) {
    this.offers.push(d.sdp);
  }
  async setLocalDescription() {}
  async createAnswer() {
    return { type: "answer", sdp: "answer" };
  }
  async addIceCandidate() {}
  async getStats() {
    return new Map([["a", { type: "inbound-rtp", kind: "audio", packetsReceived: this.packets }]]);
  }
  connect() {
    this.connectionState = "connected";
    this.onconnectionstatechange?.();
  }
  close() {
    this.closed = true;
  }
}
class FakeStream {
  getTracks() {
    return [];
  }
}

/** A pairing service in memory; `slow` is how long every answer takes. */
function relay(slow = 0) {
  const rows = new Map<string, unknown>();
  const signal: Signal = {
    async put(_room, key, payload) {
      rows.set(key, payload);
    },
    async get(_room, key) {
      const payload = rows.get(key);
      if (slow) await Bun.sleep(slow);
      return payload ? { payload, at: Date.now(), now: Date.now() } : null;
    },
    async list() {
      return null;
    },
  };
  const live = () =>
    [...rows].filter(([k, v]) => k.startsWith("hello:") && !(v as { closed: boolean }).closed).map(([k]) => k.slice(6));
  return { rows, signal, live };
}

const g = globalThis as Record<string, unknown>;
const saved = { pc: g.RTCPeerConnection, ms: g.MediaStream };
let stream: MediaStream | null = null;
beforeEach(() => {
  FakePc.all = [];
  g.RTCPeerConnection = FakePc;
  g.MediaStream = FakeStream;
});
afterEach(() => {
  closeCastStream(stream);
  g.RTCPeerConnection = saved.pc;
  g.MediaStream = saved.ms;
});

const ice = { t: "ice", c: {} };

test("only a list that opens with an offer names one", () => {
  expect(offerOf([{ t: "offer", sdp: "one" }])).toBe("one");
  expect(offerOf([])).toBe("");
});

test("a restarted phone page gets a fresh connection, not the dead one", async () => {
  const r = relay();
  stream = openCastStream("room", undefined, r.signal);
  const first = r.live()[0]!;
  r.rows.set(`p:${first}`, { msgs: [{ t: "offer", sdp: "one" }, ice, ice, ice] });
  await Bun.sleep(900);
  FakePc.all[0]!.connect();
  // The page starts again: a shorter list, under the same identity.
  r.rows.set(`p:${first}`, { msgs: [{ t: "offer", sdp: "two" }] });
  await Bun.sleep(900);
  expect(FakePc.all[0]!.closed).toBe(true);
  expect(r.live()).toHaveLength(1);
  expect(r.live()[0]).not.toBe(first);
});

test("a connected phone that stops delivering sound is reconnected", async () => {
  const r = relay();
  stream = openCastStream("room", undefined, r.signal);
  const first = r.live()[0]!;
  r.rows.set(`p:${first}`, { msgs: [{ t: "offer", sdp: "one" }] });
  await Bun.sleep(900);
  FakePc.all[0]!.connect();
  // A quiet room still sends packets, and is left alone.
  const talk = setInterval(() => FakePc.all[0]!.packets++, 100);
  await Bun.sleep(7500);
  expect(r.live()).toEqual([first]);
  clearInterval(talk);
  await Bun.sleep(7700);
  expect(FakePc.all[0]!.closed).toBe(true);
  expect(r.live()[0]).not.toBe(first);
}, 20000);

test("a slow pairing service does not apply the same offer twice", async () => {
  const r = relay(1800);
  stream = openCastStream("room", undefined, r.signal);
  r.rows.set(`p:${r.live()[0]}`, { msgs: [{ t: "offer", sdp: "one" }] });
  await Bun.sleep(4500);
  expect(FakePc.all[0]!.offers).toEqual(["one"]);
});
