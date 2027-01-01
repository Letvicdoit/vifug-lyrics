/**
 * How the live picture is laid out upright (9:16), for Instagram and TikTok.
 *
 * The room's screen is wide; a phone held upright is not. Rather than the wide
 * picture shrunk into a stripe, the upright picture is drawn for its shape:
 * the camera fills the frame (or the box the operator dragged it to), and
 * lyrics, a verse, a presentation slide or a lower third sit where there is
 * room for them, at a size worked out for the narrow screen.
 */
import type { LiveState, LiveTheme, TextFrame } from "./live-bus";

export type Box = TextFrame;
export const FULL_BOX: Box = { x: 0, y: 0, w: 100, h: 100 };
/** Side by side in the room: upright, the camera above and the words below. */
export const STACKED_CAMERA_BOX: Box = { x: 0, y: 0, w: 100, h: 56 };

/** A box kept inside the frame and no smaller than a tenth of it each way. */
export function clampBox(b: Box): Box {
  const w = Math.min(100, Math.max(10, b.w));
  const h = Math.min(100, Math.max(10, b.h));
  return {
    x: Math.min(100 - w, Math.max(0, b.x)),
    y: Math.min(100 - h, Math.max(0, b.y)),
    w,
    h,
  };
}

export function isFull(b: Box): boolean {
  return b.x <= 0.5 && b.y <= 0.5 && b.w >= 99.5 && b.h >= 99.5;
}

/**
 * Where the words go, given the camera's box (null = no camera). Below the
 * camera when it leaves room there, above it when the room is above, and
 * otherwise over the bottom of the picture like a lower third.
 * `over` says whether the words lie on the camera (and need an outline or bar).
 */
export function wordsBox(camera: Box | null, at: "auto" | "top" | "bottom" = "auto"): { box: Box; over: boolean } {
  if (at !== "auto") {
    // Pinned: a band at the top or the bottom, over the camera if the camera reaches it.
    const box: Box = at === "top" ? { x: 5, y: 4, w: 90, h: 30 } : { x: 5, y: 64, w: 90, h: 32 };
    const over = !!camera && camera.y < box.y + box.h && camera.y + camera.h > box.y && camera.x < box.x + box.w && camera.x + camera.w > box.x;
    return { box, over };
  }
  if (!camera) return { box: { x: 6, y: 10, w: 88, h: 80 }, over: false };
  const below = 100 - (camera.y + camera.h);
  const above = camera.y;
  if (below >= 24 && below >= above) return { box: { x: 5, y: camera.y + camera.h + 2, w: 90, h: below - 5 }, over: false };
  if (above >= 24) return { box: { x: 5, y: 3, w: 90, h: above - 5 }, over: false };
  return { box: { x: 5, y: 62, w: 90, h: 32 }, over: true };
}

/**
 * The live theme, re-dressed for the upright frame: the words auto-fitted in
 * `box` (a size picked for a wide screen would overflow a narrow one), and,
 * over a camera, no background and an outline or bar so they read over it.
 */
export function portraitTheme(t: LiveTheme, box: Box, opts: { over: boolean; bar?: boolean; kind?: LiveState["kind"] }): LiveTheme {
  const base: LiveTheme = {
    ...t,
    fontSize: null,
    displayMode: "fullscreen",
    textFrame: box,
    safeMargin: 3,
    safeMarginEdges: null,
    verticalPos: opts.over ? "bottom" : "center",
    layers: [],
    vlyrics: null,
    captureLooks: null,
  };
  if (opts.over) {
    return {
      ...base,
      background: null,
      overlayScrim: 0,
      ...(opts.bar
        ? { textBar: { color: "rgba(0,0,0,0.6)", radius: 20 } }
        : { textBar: null, textOutline: { color: "#000000", width: 6 } }),
    };
  }
  // A presentation's own slide picture is shown whole, not cropped to the narrow frame.
  const bg = t.background;
  const background = bg && bg.type !== "color" && opts.kind === "presentation" ? { ...bg, fit: "contain" as const } : bg;
  return { ...base, background };
}
