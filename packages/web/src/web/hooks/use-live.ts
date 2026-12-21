import { useEffect, useRef, useState } from "react";
import { DEFAULT_THEME, IDLE_STATE, LIVE_ORIGIN, liveBus, type LiveState } from "../lib/live-bus";
import { subscribeSnapshot } from "../lib/realtime";
import { MAIN_SCREEN, serverChannel } from "../lib/screens";

/**
 * Subscribe to the live output state (used by the projector window, the
 * operator's own media-capture status, and the media library).
 *
 * BroadcastChannel + localStorage (via liveBus) is the primary, instant path
 * between windows in the same app. But it is same-process only - and even
 * within one process, a projector window that opens fresh gets nothing until
 * the NEXT publish if its startup snapshot read raced the very first one, or
 * if BroadcastChannel simply didn't deliver for some reason (background
 * changes silently "not appearing on the projector" is exactly what this
 * looks like from the operator's chair, and there is no in-app signal that a
 * broadcast was dropped). The server-side SSE feed - the same one /stream
 * and /remote already depend on for out-of-process sync - is a second,
 * independent path: every publish already reaches it via publishLive()'s
 * POST to /api/live/state, so subscribing here costs nothing and means a
 * missed broadcast self-heals within one round trip instead of staying wrong
 * until the next unrelated change happens to publish again.
 */
/** Fields that number or label a frame rather than say what is on screen. */
const FRAME_FIELDS = new Set(["rev", "srev", "origin"]);
/** What a frame shows, written the same way whichever path it came by. */
function contentKey(s: LiveState): string {
  const whole = { ...IDLE_STATE, ...s, theme: { ...DEFAULT_THEME, ...(s.theme ?? {}) } };
  return JSON.stringify(whole, (k, v) => {
    if (FRAME_FIELDS.has(k)) return undefined;
    // Keys in one order, so a frame and its echo from the server compare equal.
    if (v && typeof v === "object" && !Array.isArray(v)) {
      return Object.fromEntries(Object.keys(v).sort().map((key) => [key, (v as Record<string, unknown>)[key]]));
    }
    return v;
  });
}

/**
 * The state to keep: the one already held when the new frame shows exactly
 * the same thing.
 *
 * Every publish hands out a fresh object, and so does every echo of it from
 * the server. Handing React an object it has not seen re-renders everything
 * that reads the live state, even when nothing on screen changed - and any
 * effect that publishes in answer to that render then goes round again. On
 * the tablet app, where the server runs in the same page and its echo comes
 * straight back, that went round until React gave up ("Vifug could not draw
 * this screen", React error #185). Keeping the old object when the content is
 * the same ends such a loop after one turn instead of none.
 */
export function keepIfSame(prev: LiveState, next: LiveState): LiveState {
  if (prev === next) return prev;
  return contentKey(prev) === contentKey(next) ? prev : next;
}

export function useLiveState(screenId: string = MAIN_SCREEN): LiveState {
  const [state, setState] = useState<LiveState>(() => liveBus(screenId).snapshot());
  /*
   * Two counters, and only one of them ranks anything.
   *
   * `rev` is counted by the browser that published the frame, so it orders
   * that browser's frames and nothing else. With two publishers - a laptop
   * and a phone, or one laptop whose stored count differs from the other's -
   * the numbers interleave and go backwards, and anything that dropped an
   * "older" frame stuck on whichever publisher had counted highest. That is
   * a service frozen on its first slide, with nothing else able to reach the
   * screen afterwards, Bible included.
   *
   * `srev` is stamped by the server as each frame passes through, so it
   * ranks every publisher against every other and only ever goes up. Server
   * frames are ordered by it.
   *
   * The echo of our OWN publication is the one case the server's order is
   * not enough for: the local bus delivered it instantly, so by the time it
   * comes back a newer local frame may already be on screen. That one is
   * recognised by its origin and compared on `rev`, which between two frames
   * from the same publisher is exactly what rev is good for.
   */
  const lastSrev = useRef(0);
  const localRev = useRef(0);

  useEffect(() => {
    const bus = liveBus(screenId);
    lastSrev.current = 0;
    localRev.current = 0;
    setState(bus.snapshot());
    return bus.subscribe((s) => {
      localRev.current = Math.max(localRev.current, s.rev ?? 0);
      setState((prev) => keepIfSame(prev, s));
    });
  }, [screenId]);

  useEffect(
    () =>
      subscribeSnapshot(serverChannel(screenId), (raw) => {
        const next = raw as Partial<LiveState>;
        const srev = typeof next.srev === "number" ? next.srev : 0;
        // Out of order or already seen. A server too old to stamp sends no
        // srev at all, and then every frame has srev 0 and none is skipped -
        // which is the right way round: applying in arrival order is what
        // the stream overlay has always done.
        if (srev && srev <= lastSrev.current) return;
        if (
          next.origin === LIVE_ORIGIN &&
          typeof next.rev === "number" &&
          next.rev < localRev.current
        ) {
          return;
        }
        lastSrev.current = Math.max(lastSrev.current, srev);
        /*
         * Replace, never merge.
         *
         * A frame from the server is a whole published state, so merging it
         * over what is already on screen can only do harm: any field the new
         * frame does not mention keeps the old slide's value. That is how a
         * scripture verse ended up drawn with the words of the deck slide
         * before it - the verse carried no formatting runs, the merge kept
         * the deck's, and runs carry their own text. The caption came from
         * the verse and the words from the presentation.
         *
         * Only surfaces fed by the server were affected; the local bus hands
         * over a whole state and always has. Starting from the idle state
         * gives every field a definite value, which is what the OBS overlay
         * has always done.
         */
        const full = { ...IDLE_STATE, ...next, theme: { ...DEFAULT_THEME, ...(next.theme ?? {}) } } as LiveState;
        setState((prev) => keepIfSame(prev, full));
      }),
    [screenId],
  );

  return state;
}
