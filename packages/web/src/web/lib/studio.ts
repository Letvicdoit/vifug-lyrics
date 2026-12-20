/**
 * Vifug Studio: designing themes, lyric looks and styled songs, in a window of
 * its own (#/studio) so the operator screen keeps to running the service.
 *
 * Studio and Vifug share one library (the same local server), so anything
 * saved in one is in the other. This file keeps the two windows in step: a
 * window that changes the library says so on a BroadcastChannel and the other
 * refreshes those lists at once instead of on its next focus.
 */
import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { getDesktopAPI } from "./desktop";
import { isTabletShell } from "./tablet-shell";

const CHANNEL = "vifug-studio";
/** The lists a design change can touch. */
const KEYS = ["settings", "themes", "songs", "song", "media"];

let channel: BroadcastChannel | null = null;
function bus(): BroadcastChannel | null {
  if (typeof BroadcastChannel === "undefined") return null;
  channel ??= new BroadcastChannel(CHANNEL);
  return channel;
}

/** Open Studio: its own window in the desktop app, a new tab in a browser, in place in the tablet and phone app. */
export function openStudio() {
  if (isTabletShell()) {
    location.hash = "/studio";
    return;
  }
  const desktop = getDesktopAPI();
  if (desktop?.openStudio) {
    void desktop.openStudio();
    return;
  }
  const url = `${location.origin}${location.pathname}#/studio`;
  window.open(url, "vifug-studio");
}

/**
 * Keep this window's lists in step with the other windows: tell them when a
 * change here succeeds, and refresh when they report one.
 */
export function useStudioSync() {
  const qc = useQueryClient();
  useEffect(() => {
    const b = bus();
    if (!b) return;
    const onMessage = (e: MessageEvent) => {
      if (e.data?.type !== "changed") return;
      for (const k of KEYS) void qc.invalidateQueries({ queryKey: [k] });
    };
    b.addEventListener("message", onMessage);
    const unsub = qc.getMutationCache().subscribe((ev) => {
      if (ev.type === "updated" && ev.action.type === "success") b.postMessage({ type: "changed" });
    });
    return () => {
      b.removeEventListener("message", onMessage);
      unsub();
    };
  }, [qc]);
}

/** Say the library changed, for changes made outside a react-query mutation (file import). */
export function announceChange() {
  bus()?.postMessage({ type: "changed" });
}
