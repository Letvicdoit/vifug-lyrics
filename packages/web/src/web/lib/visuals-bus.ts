/**
 * Carries the visuals mix from the operator to every screen on this computer.
 *
 * Its own channel rather than part of the live slide state: the visuals change
 * at a different pace (a clip fired, a slider dragged, a beat heard) and have
 * nothing to do with which slide is up. A localStorage copy lets a projector
 * window that opens late start with what is already playing.
 *
 * Beats travel as small messages of their own, so a beat heard through the
 * microphone does not resend the whole deck twice a second.
 */
import { useEffect, useMemo, useState } from "react";
import { parseDeck, type VisualDeck } from "./visuals";
import { LIVE_ORIGIN } from "./live-bus";
import { subscribeSnapshot } from "./realtime";
import { serverChannel, stateEndpoint } from "./screens";

const CHANNEL = "vifug-visuals";
const KEY = "vifug:visuals";
/**
 * The deck also travels through the server, on a channel of its own beside
 * the screens' channels, so a phone or tablet used as a screen gets it too.
 * The id is one no screen can be given (screen ids come from names, and this
 * one is reserved in screenIdFrom).
 */
export const VISUALS_CHANNEL_ID = "vfx-mix";

/* ---- one clock for every device ------------------------------------------ */

/*
 * Beats are counted from a moment in time, so every device has to agree on
 * what time it is. Each one measures how far its clock is from the server's
 * and counts in server time; windows on one computer share a clock anyway.
 */
let skew = 0;
let skewMeasured = false;
async function measureSkew() {
  if (skewMeasured || typeof fetch === "undefined") return;
  skewMeasured = true;
  const sentAt = Date.now();
  try {
    const r = await fetch("/api/time", { cache: "no-store" });
    if (!r.ok) return;
    const { now } = (await r.json()) as { now: number };
    skew = now + (Date.now() - sentAt) / 2 - Date.now();
  } catch {
    /* offline: the local clock is the best there is */
  }
}

/** Server-corrected Date.now(), the clock the beat is counted on. */
export function visualsNow(): number {
  if (!skewMeasured) void measureSkew();
  return Date.now() + skew;
}

/* ---- to the server --------------------------------------------------------- */

let rev = 0;
let postTimer: ReturnType<typeof setTimeout> | null = null;
let lastPost = 0;
/** At most ten a second: a slider being dragged sends its last value, not every one. */
function postToServer() {
  if (typeof fetch === "undefined" || postTimer) return;
  const wait = Math.max(0, 100 - (Date.now() - lastPost));
  postTimer = setTimeout(() => {
    postTimer = null;
    lastPost = Date.now();
    if (!current) return;
    rev += 1;
    void fetch(stateEndpoint(VISUALS_CHANNEL_ID), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...current, rev, origin: LIVE_ORIGIN }),
    }).catch(() => {});
  }, wait);
}

type Msg = { type: "deck"; deck: VisualDeck } | { type: "beat"; bpm: number; anchor: number };
type Listener = (deck: VisualDeck) => void;

let chan: BroadcastChannel | null = null;
const listeners = new Set<Listener>();
let current: VisualDeck | null = null;

function read(): VisualDeck | null {
  if (current) return current;
  try {
    current = parseDeck(localStorage.getItem(KEY));
  } catch {
    current = null;
  }
  return current;
}

function apply(msg: Msg) {
  if (msg.type === "deck") current = msg.deck;
  else {
    const base = read();
    if (!base) return;
    current = { ...base, bpm: msg.bpm, beatAnchor: msg.anchor };
  }
  listeners.forEach((l) => l(current!));
}

function ensure() {
  if (chan || typeof window === "undefined" || !("BroadcastChannel" in window)) return;
  chan = new BroadcastChannel(CHANNEL);
  chan.onmessage = (e) => apply(e.data as Msg);
}

function save() {
  try {
    if (current) localStorage.setItem(KEY, JSON.stringify(current));
  } catch { /* storage full or blocked: the channel still carries it */ }
}

export function publishDeck(deck: VisualDeck) {
  ensure();
  const msg: Msg = { type: "deck", deck };
  apply(msg);
  save();
  chan?.postMessage(msg);
  postToServer();
}

export function publishBeat(bpm: number, anchor: number) {
  ensure();
  const msg: Msg = { type: "beat", bpm, anchor };
  apply(msg);
  save();
  chan?.postMessage(msg);
  postToServer();
}

export function visualsSnapshot(): VisualDeck | null {
  return read();
}

export function subscribeVisuals(l: Listener): () => void {
  ensure();
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

/**
 * The mix as a screen should draw it: what the operator last sent, or, before
 * anything has been sent from this computer, the deck saved in settings.
 */
export function useVisualsDeck(saved?: unknown): VisualDeck | null {
  const [deck, setDeck] = useState<VisualDeck | null>(() => visualsSnapshot());
  useEffect(() => subscribeVisuals(setDeck), []);
  // From the server: what a screen on another device gets. Frames this
  // browser sent come back too and are skipped - the local channel had them first.
  useEffect(() => {
    let lastSrev = 0;
    return subscribeSnapshot(serverChannel(VISUALS_CHANNEL_ID), (raw) => {
      if (raw.origin === LIVE_ORIGIN) return;
      const srev = typeof raw.srev === "number" ? raw.srev : 0;
      if (srev && srev <= lastSrev) return;
      lastSrev = Math.max(lastSrev, srev);
      const d = parseDeck(raw);
      if (d) {
        current = d;
        setDeck(d);
      }
    });
  }, []);
  const savedKey = saved ? JSON.stringify(saved) : "";
  const fromSettings = useMemo(() => (savedKey ? parseDeck(savedKey) : null), [savedKey]);
  return deck ?? fromSettings;
}
