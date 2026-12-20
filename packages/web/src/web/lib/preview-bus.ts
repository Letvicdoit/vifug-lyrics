import { useEffect, useState } from "react";
import { DEFAULT_THEME, IDLE_STATE, type LiveState } from "./live-bus";

/*
 * The cued (Preview) slide, shared with other windows on this computer.
 *
 * Preview used to exist only inside the operator window, which was fine while
 * nothing else needed it. The multiview does: like OBS's, it shows what is
 * cued next beside what is on air, and it can be a window of its own on
 * another monitor. Same-machine only (BroadcastChannel plus a localStorage
 * copy for a window that opens late); a multiview opened on another device
 * still shows every live output, but not Preview, which says so.
 */
const CHANNEL = "vifug-preview";
const KEY = "vifug:preview-state";

let channel: BroadcastChannel | null = null;
function bc(): BroadcastChannel | null {
  if (typeof BroadcastChannel === "undefined") return null;
  channel ??= new BroadcastChannel(CHANNEL);
  return channel;
}

type Frame = { state: LiveState; at: number };

export function publishPreview(state: LiveState) {
  const frame: Frame = { state, at: Date.now() };
  try {
    localStorage.setItem(KEY, JSON.stringify(frame));
  } catch {
    /* private mode or full storage: the channel still delivers */
  }
  bc()?.postMessage(frame);
}

function read(): Frame | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Frame) : null;
  } catch {
    return null;
  }
}

function normalise(s: Partial<LiveState> | undefined): LiveState {
  return { ...IDLE_STATE, ...s, theme: { ...DEFAULT_THEME, ...s?.theme } } as LiveState;
}

/** The cued slide, and whether any operator window on this computer has sent one. */
export function usePreviewState(): { state: LiveState; available: boolean } {
  const [frame, setFrame] = useState<Frame | null>(read);
  useEffect(() => {
    const ch = bc();
    const onMsg = (e: MessageEvent<Frame>) => setFrame(e.data);
    ch?.addEventListener("message", onMsg);
    // The storage event covers a browser where BroadcastChannel is missing.
    const onStorage = (e: StorageEvent) => {
      if (e.key === KEY) setFrame(read());
    };
    window.addEventListener("storage", onStorage);
    return () => {
      ch?.removeEventListener("message", onMsg);
      window.removeEventListener("storage", onStorage);
    };
  }, []);
  return { state: normalise(frame?.state), available: !!frame };
}

/*
 * "Take": send what is cued in Preview to Program, from a multiview window.
 *
 * The operator window owns the stage, so the multiview cannot publish to the
 * main screen itself - it asks, and the operator window does exactly what its
 * own GO LIVE does. Same computer only, like the preview picture itself.
 */
const CMD_CHANNEL = "vifug-preview-cmd";
let cmdChannel: BroadcastChannel | null = null;

export function requestTake() {
  if (typeof BroadcastChannel === "undefined") return;
  cmdChannel ??= new BroadcastChannel(CMD_CHANNEL);
  cmdChannel.postMessage({ type: "take", at: Date.now() });
}

/** The operator window listens here; returns the unsubscribe. */
export function subscribeTake(cb: () => void): () => void {
  if (typeof BroadcastChannel === "undefined") return () => {};
  // Its own channel object: a channel never hears its own messages, so one
  // shared with requestTake() would miss a Take sent from this same window.
  const ch = new BroadcastChannel(CMD_CHANNEL);
  let last = 0;
  ch.onmessage = (e: MessageEvent<{ type?: string }>) => {
    if (e.data?.type !== "take") return;
    const now = Date.now();
    // A double click must not take twice - the second would advance the show.
    if (now - last < 600) return;
    last = now;
    cb();
  };
  return () => ch.close();
}

/**
 * Which side the keyboard drives. Choosing Preview or Program in a multiview
 * makes the same choice in the operator window: arrow keys then move that
 * side ("Next slide goes live" in Settings is the saved form of it).
 */
export function requestSide(side: "preview" | "live") {
  if (typeof BroadcastChannel === "undefined") return;
  cmdChannel ??= new BroadcastChannel(CMD_CHANNEL);
  cmdChannel.postMessage({ type: "side", side, at: Date.now() });
}

export function subscribeSide(cb: (side: "preview" | "live") => void): () => void {
  if (typeof BroadcastChannel === "undefined") return () => {};
  const ch = new BroadcastChannel(CMD_CHANNEL);
  ch.onmessage = (e: MessageEvent<{ type?: string; side?: string }>) => {
    if (e.data?.type === "side" && (e.data.side === "preview" || e.data.side === "live")) cb(e.data.side);
  };
  return () => ch.close();
}
