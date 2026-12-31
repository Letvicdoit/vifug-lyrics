import { afterEach, beforeEach, expect, test } from "bun:test";
import { startCastSender, type CastSender, type Signal } from "./cast";

/** The phone's end of a connection, as far as these tests need it. */
class FakePc {
  static all: FakePc[] = [];
  connectionState = "new";
  closed = false;
  sent: { track: { kind: string; id: string }; replaceTrack: (t: { kind: string; id: string }) => Promise<void> }[] = [];
  onconnectionstatechange: (() => void) | null = null;
  constructor() {
    FakePc.all.push(this);
  }
  addTrack(track: { kind: string; id: string }) {
    const s = { track, replaceTrack: async (t: { kind: string; id: string }) => void (s.track = t) };
    this.sent.push(s);
  }
  getSenders() {
    return this.sent;
  }
  async createOffer() {
    return { type: "offer", sdp: "" };
  }
  async setLocalDescription() {}
  connect() {
    this.connectionState = "connected";
    this.onconnectionstatechange?.();
  }
  close() {
    this.closed = true;
  }
}
const mic = (id: string) => {
  const t = { kind: "audio", id, stopped: false, stop: () => void (t.stopped = true) };
  return { track: t, stream: { getTracks: () => [t] } as unknown as MediaStream };
};

const g = globalThis as Record<string, unknown>;
const saved = g.RTCPeerConnection;
let hello = { late: 0, closed: false };
let sender: CastSender | null = null;
const signal: Signal = {
  async put() {},
  async get() {
    return null;
  },
  async list() {
    return { now: 100_000, entries: [{ key: "hello:a", at: 100_000 - hello.late, payload: { closed: hello.closed } }] };
  },
};
beforeEach(() => {
  FakePc.all = [];
  hello = { late: 0, closed: false };
  g.RTCPeerConnection = FakePc;
});
afterEach(() => {
  sender?.stop();
  g.RTCPeerConnection = saved;
});

test("a working connection is kept when the computer's check-in is late", async () => {
  sender = startCastSender("room", mic("one").stream, undefined, signal);
  await Bun.sleep(1100);
  FakePc.all[0]!.connect();
  hello.late = 30_000;
  await Bun.sleep(1100);
  expect(FakePc.all[0]!.closed).toBe(false);
  expect(sender.viewers()).toBe(1);
  // It said it was closing: that ends it.
  hello.closed = true;
  await Bun.sleep(1100);
  expect(FakePc.all[0]!.closed).toBe(true);
});

test("a computer that was never reached and went quiet is given up on", async () => {
  sender = startCastSender("room", mic("one").stream, undefined, signal);
  await Bun.sleep(1100);
  hello.late = 30_000;
  await Bun.sleep(700);
  expect(FakePc.all[0]!.closed).toBe(true);
});

test("a reopened microphone carries on over the same connection", async () => {
  const one = mic("one");
  sender = startCastSender("room", one.stream, undefined, signal);
  await Bun.sleep(1100);
  FakePc.all[0]!.connect();
  await sender.replace(mic("two").stream);
  expect(FakePc.all).toHaveLength(1);
  expect(FakePc.all[0]!.sent[0]!.track.id).toBe("two");
  expect(one.track.stopped).toBe(true);
});
