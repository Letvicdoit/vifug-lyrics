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
