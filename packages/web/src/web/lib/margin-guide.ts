import { useSyncExternalStore } from "react";

/**
 * Broadcast "title safe": 90% of the picture, so 5% in from every edge. Words
 * kept inside it survive the overscan of most TVs and projectors. "Action
 * safe" is 93% (3.5%).
 */
export const TITLE_SAFE = 5;

/** One-click margins, as a percentage of the edge each sits on. */
export const MARGIN_PRESETS = [
  { label: "Edge to edge", value: 2 },
  { label: "Action safe", value: 3.5 },
  { label: "Title safe", value: 5 },
  { label: "Comfortable", value: 8 },
] as const;

/*
 * The margin guide is a setting-up aid, not part of the screen. It is drawn on
 * the Settings previews only while a margin is being moved (and for a moment
 * after), and the operator can switch it off. This module-level store lets the
 * margin controls say "something is being adjusted" without the previews
 * having to be their parents.
 */
const SHOW_FOR_MS = 2500;
let activeUntil = 0;
let hidden = false;
let timer: ReturnType<typeof setTimeout> | null = null;
let snapshot = { active: false, hidden: false };
const listeners = new Set<() => void>();

function publish() {
  const active = Date.now() < activeUntil;
  if (snapshot.active === active && snapshot.hidden === hidden) return;
  snapshot = { active, hidden };
  listeners.forEach((l) => l());
}

/** Call whenever a margin control is touched. */
export function pulseMarginGuide() {
  activeUntil = Date.now() + SHOW_FOR_MS;
  if (timer) clearTimeout(timer);
  timer = setTimeout(publish, SHOW_FOR_MS + 20);
  publish();
}

export function setMarginGuideHidden(next: boolean) {
  hidden = next;
  publish();
}

export function useMarginGuide() {
  const s = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => snapshot,
    () => snapshot,
  );
  return { visible: s.active && !s.hidden, hidden: s.hidden };
}
