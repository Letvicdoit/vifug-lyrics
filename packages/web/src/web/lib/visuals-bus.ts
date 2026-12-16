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

const CHANNEL = "vifug-visuals";
const KEY = "vifug:visuals";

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
}

export function publishBeat(bpm: number, anchor: number) {
  ensure();
  const msg: Msg = { type: "beat", bpm, anchor };
  apply(msg);
  save();
  chan?.postMessage(msg);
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
  const savedKey = saved ? JSON.stringify(saved) : "";
  const fromSettings = useMemo(() => (savedKey ? parseDeck(savedKey) : null), [savedKey]);
  return deck ?? fromSettings;
}
