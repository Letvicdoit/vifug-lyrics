/**
 * Live output bus - one channel, render once output many.
 * Operator writes the live output state; the projector window subscribes.
 * Uses BroadcastChannel (works across Electron windows & browser tabs) plus a
 * localStorage snapshot so a late-opening projector immediately syncs.
 */

import type { TextRun } from "./rich-text";
import { parseLyricMotion, type LyricMotion } from "./lyric-motion";
import { parseVLook, type VLook } from "./vlyrics";
import { MAIN_SCREEN, busChannel, snapshotKey } from "./screens";

export type LiveBackground = {
  type: "image" | "video" | "color";
  url: string; // presigned/external url, or hex color when type === "color"
  fit: "cover" | "contain" | "fill";
  loop: boolean;
  /** Video only: true = plays silently. Default true if omitted. */
  muted?: boolean;
  /** LUT-style look preset id (see lib/color-filters.ts), or a raw CSS filter string. */
  colorFilter?: string | null;
} | null;

/** A box on the slide, in percent of its width and height. */
export type TextFrame = { x: number; y: number; w: number; h: number };

/**
 * Something placed on the slide besides the words: a picture, a video or a
 * live camera, each in a box of its own (percent of the slide, like the text
 * box). Saved on the theme, so a logo in the corner or the speaker's camera
 * beside the lyrics is part of the look rather than something set up by hand
 * each service.
 */
export type ThemeLayer = {
  id: string;
  kind: "image" | "video" | "camera";
  x: number;
  y: number;
  w: number;
  h: number;
  /** image/video: the media library item's address. camera: the capture source id. */
  src: string;
  /** What to call it in the designer's list. */
  name: string;
  fit: "cover" | "contain";
  /** Corner rounding, 0-50 percent of the shorter side. */
  radius?: number;
  /** Drawn over the words instead of behind them. */
  front?: boolean;
  /** How it arrives or keeps moving; absent = it is simply there. */
  motion?: LayerMotion;
};

export type LayerMotion = "fade" | "slide-left" | "slide-right" | "slide-up" | "slide-down" | "zoom" | "float" | "pulse";

/** How the words arrive when the slide changes. "fade" is the long-standing default. */
export const TEXT_MOTIONS: { id: string; label: string }[] = [
  { id: "fade", label: "Fade in (default)" },
  { id: "none", label: "None (cut)" },
  { id: "fade-in", label: "Soft fade in" },
  { id: "wipe", label: "Wipe from the left" },
  { id: "wipe-down", label: "Wipe down" },
  { id: "rise-blur", label: "Rise and focus" },
  { id: "slide-up", label: "Rise from below" },
  { id: "slide-down", label: "Drop from above" },
  { id: "slide-left", label: "Slide in from the right" },
  { id: "slide-right", label: "Slide in from the left" },
  { id: "zoom", label: "Zoom in" },
  { id: "blur", label: "Focus in" },
];

export const LAYER_MOTIONS: { id: LayerMotion | ""; label: string }[] = [
  { id: "", label: "No motion" },
  { id: "fade", label: "Fade in" },
  { id: "slide-right", label: "Slide in from the left" },
  { id: "slide-left", label: "Slide in from the right" },
  { id: "slide-up", label: "Rise from below" },
  { id: "slide-down", label: "Drop from above" },
  { id: "zoom", label: "Zoom in" },
  { id: "float", label: "Float (keeps moving)" },
  { id: "pulse", label: "Pulse (keeps moving)" },
];

/** Keyframes for the words' entrance, for the Web Animations API. */
export function textMotionKeyframes(id: string): Keyframe[] | null {
  switch (id) {
    // "fade" is the stored default of every theme, so it has to be a visible
    // transition: it used to be listed but animated nothing, which meant a
    // verse or a lyric simply cut onto the screen.
    case "fade": return [{ opacity: 0 }, { opacity: 1 }];
    case "fade-in": return [{ opacity: 0 }, { opacity: 1 }];
    case "wipe": return [{ clipPath: "inset(0 100% 0 0)", opacity: 0.4 }, { clipPath: "inset(0 0 0 0)", opacity: 1 }];
    case "wipe-down": return [{ clipPath: "inset(0 0 100% 0)", opacity: 0.4 }, { clipPath: "inset(0 0 0 0)", opacity: 1 }];
    case "rise-blur": return [{ opacity: 0, transform: "translateY(10%)", filter: "blur(10px)" }, { opacity: 1, transform: "none", filter: "blur(0)" }];
    // Older themes stored plain "slide" from a menu that never animated it.
    case "slide":
    case "slide-up": return [{ opacity: 0, transform: "translateY(18%)" }, { opacity: 1, transform: "none" }];
    case "slide-down": return [{ opacity: 0, transform: "translateY(-18%)" }, { opacity: 1, transform: "none" }];
    case "slide-left": return [{ opacity: 0, transform: "translateX(10%)" }, { opacity: 1, transform: "none" }];
    case "slide-right": return [{ opacity: 0, transform: "translateX(-10%)" }, { opacity: 1, transform: "none" }];
    case "zoom": return [{ opacity: 0, transform: "scale(0.82)" }, { opacity: 1, transform: "none" }];
    case "blur": return [{ opacity: 0, filter: "blur(14px)" }, { opacity: 1, filter: "blur(0)" }];
    default: return null;
  }
}

export function parseLayers(raw: unknown): ThemeLayer[] {
  if (!raw) return [];
  try {
    const v = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!Array.isArray(v)) return [];
    return v.filter(
      (l): l is ThemeLayer =>
        !!l && typeof l === "object" && typeof l.src === "string" && ["image", "video", "camera"].includes(l.kind) &&
        [l.x, l.y, l.w, l.h].every((n) => typeof n === "number" && Number.isFinite(n)),
    );
  } catch {
    return [];
  }
}

export function parseTextFrame(raw: unknown): TextFrame | null {
  try {
    const o = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!o || typeof o !== "object") return null;
    const { x, y, w, h } = o as Record<string, unknown>;
    if ([x, y, w, h].some((n) => typeof n !== "number" || !Number.isFinite(n))) return null;
    const W = Math.min(100, Math.max(10, w as number));
    const H = Math.min(100, Math.max(8, h as number));
    return { x: Math.min(100 - W, Math.max(0, x as number)), y: Math.min(100 - H, Math.max(0, y as number)), w: W, h: H };
  } catch {
    return null;
  }
}

export type LiveTheme = {
  bgColor: string;
  textColor: string;
  textAlign: "left" | "center" | "right" | "justify";
  fontWeight: number;
  fontSize: number | null; // null = auto-fit
  /**
   * Deliberate trim on the final type size, multiplied in after auto-fit.
   * 1 (or absent) leaves it alone; 0.9 is 10% smaller than the size that would
   * fill the box. Separate from fontSize because it applies to the auto-fit
   * result too, which is the case that has no number to edit.
   */
  fontScale?: number;
  fontFamily: string | null; // CSS font stack; null = default lyric font
  safeMargin: number; // %
  /**
   * Per-edge override of safeMargin, for a screen cropped on one side only.
   * Absent = all four edges use safeMargin.
   */
  safeMarginEdges?: { top: number; right: number; bottom: number; left: number } | null;
  /**
   * Where the words sit, as a box in percent of the screen. Absent = the whole
   * screen inside the margin. The screen's own margin still applies on top, so
   * a cropped projector never loses words even if a theme places them at an edge.
   */
  textFrame?: TextFrame | null;
  /** Pictures, videos and cameras placed on the slide. */
  layers?: ThemeLayer[];
  /**
   * A backdrop bar behind the words (a lower third's bar, or subtitles over a
   * camera). opacity 0-100, missing = solid; a see-through bar keeps the
   * picture behind it visible while the words stay readable.
   */
  textBar?: { color: string; radius: number; opacity?: number } | null;
  overlayScrim: number; // 0-100
  displayMode: "fullscreen" | "lower_third" | "lower_third_bg";
  verticalPos: "top" | "center" | "bottom";
  transition: string;
  transitionMs: number;
  textOutline: { color: string; width: number } | null;
  /** Drop shadow behind the text for readability over busy backgrounds. */
  textShadow?: { color: string; blur: number; x: number; y: number } | null;
  background: LiveBackground;
  /** Show the caption (scripture reference / section label) on the output. */
  showCaption?: boolean;
  /**
   * How the words sit over a camera (Lower third) and beside one (Side by
   * side), designed in the theme designer. A capture uses these unless it has
   * a look of its own (LiveCapture.ownLook).
   */
  captureLooks?: CaptureLooks | null;
  /** Words arriving one by one, and key words drawn bigger. null = off. */
  lyricMotion?: LyricMotion | null;
  /** "upper" = the words in capitals, whatever case they were typed in. */
  textCase?: "upper" | null;
  /** VLyrics look: lyrics played a few words at a time. null = the whole slide as usual. */
  vlyrics?: VLook | null;
  /**
   * Draw the words and nothing behind them: no background colour, picture or
   * video, and no VLyrics backdrop. Set by a screen that shows the words over
   * Visuals (see lib/visuals.ts), never saved on a theme.
   */
  wordsOnly?: boolean;
  /** Caption color; null = accent default. */
  captionColor?: string | null;
  /** Caption (scripture reference) size as a percentage of the verse text; null = 55. */
  captionSize?: number | null;
  /** Space between the caption and the verse, as a percentage of the verse text's size; null = the usual. */
  captionGap?: number | null;
  /** Color of the secondary/translation line; null = textColor at reduced opacity. */
  translationColor?: string | null;
  /**
   * Playback volume (0-100) for an unmuted background video, applied on every
   * output (projector, stream, operator preview) - the Stream / OBS panel's
   * "reduce volume" control. undefined/omitted = 100 (full volume, i.e. the
   * file's own level). Muted videos ignore this; there is nothing to turn down.
   */
  mediaVolume?: number;
};

/**
 * How live video and the slide share the output.
 *  - "full"    video only, slide hidden
 *  - "overlay" slide composited over full-bleed video (lower thirds live here)
 *  - "pip"     video and slide side by side, neither covering the other
 */
export type CaptureLayout = "full" | "overlay" | "pip";

export type PipBox = { x: number; y: number; w: number; h: number };

/** Which verses a Bible slide shows, and in which translation. */
export type BibleRef = { versionId: string; code: string; chapter: number; verses: number[] };

/** The parts of a capture that say how the words sit with the video. */
export type CaptureLooks = {
  overlay?: Pick<
    NonNullable<LiveCapture>,
    "overlayMode" | "overlayHeightPct" | "overlayMaxHeightPct" | "overlayWidthPct" | "overlayBgEnabled" | "overlayBgColor" | "overlayBgImage" | "overlayBgVideo" | "overlayBgTheme" | "overlayTextVerticalPos" | "overlayTextAlign" | "overlayBandPos" | "overlayBibleVersion" | "overlayRefPos" | "overlayRefAlign" | "overlayBandStyle" | "overlayBandLabel" | "brandLogo" | "brandLogoBox" | "brandLogo2" | "brandLogo2Box" | "brandTag" | "brandTagColor" | "brandTagBox"
  >;
  pip?: Pick<
    NonNullable<LiveCapture>,
    "pipVideoSide" | "pipVideoWidth" | "pipClean" | "pipBroadcast" | "pipAccent" | "pipTopText" | "pipBottomText" | "pipRefAlign" | "pipRefPos" | "pipBgColor" | "pipBgImage" | "pipVideoBox" | "pipTextBox" | "pipCorner" | "pipCornerSize" | "pipCornerShape" | "pipFrame" | "pipCornerBox" | "pipTemplate" | "brandLogo" | "brandLogoBox" | "brandLogo2" | "brandLogo2Box" | "brandTag" | "brandTagColor" | "brandTagBox"
  >;
};

export function parseCaptureLooks(raw: unknown): CaptureLooks | null {
  try {
    const v = typeof raw === "string" ? JSON.parse(raw) : raw;
    return v && typeof v === "object" ? (v as CaptureLooks) : null;
  } catch {
    return null;
  }
}

/** The capture as it should be drawn: the theme's look, unless the capture has its own. */
export function withThemeLook<C extends LiveCapture | null | undefined>(capture: C, theme: LiveTheme | null | undefined): C {
  if (!capture || capture.ownLook) return capture;
  const k = capture.layout === "overlay" ? "overlay" : capture.layout === "pip" ? "pip" : null;
  const look = k ? theme?.captureLooks?.[k] ?? capture.themeLooks?.[k] : null;
  return look ? ({ ...capture, ...look } as C) : capture;
}

/**
 * Live video mirrored to the output - a screen, a window, or a camera/capture
 * card. Only the source id travels on the bus: a MediaStream can't cross
 * windows, so the projector opens its own capture of the same source.
 */
/** How the captured video is cut to fit the frame it sits in. */
export type CaptureShape = {
  /** Frame shape. "source" keeps the capture's own proportions. */
  aspect?: "source" | "16:9" | "4:3" | "1:1" | "9:16" | "21:9" | "custom";
  /** Width / height for aspect "custom". */
  ratio?: number;
  /** "cover" fills the shape and crops the edges; "contain" shows everything with bars. */
  fit?: "cover" | "contain";
  /** 1 - 3 */
  zoom?: number;
  /** -50 - 50, percent of the frame the picture is slid sideways / up-down. */
  panX?: number;
  panY?: number;
  /** 0 - 50, corner rounding as percent of the shorter side (50 = ellipse/circle). */
  radius?: number;
};

export type NameplateStyle = "classic" | "broadcast" | "social" | "pill" | "minimal" | "brush";

export type LiveCapture = {
  sourceId: string;
  name: string;
  /** "camera" covers webcams AND HDMI capture cards, which appear as video inputs. */
  kind: "screen" | "window" | "camera";
  layout: CaptureLayout;
  /** pip only: which side the video sits on. */
  pipVideoSide?: "left" | "right";
  /** pip with a camera: the camera fills its side and follows the person. Absent = on. */
  track?: boolean;
  /** Cut / resize the video to a shape, any layout. */
  shape?: CaptureShape | null;
  /** pip only: fraction of the width given to the video (0.2–0.8). */
  pipVideoWidth?: number;
  /** pip only: broadcast look - framed video, branded bars, scripture card. */
  pipBroadcast?: boolean;
  /**
   * pip only: clean card look (the Pewbeam style) - dark card, verse on the
   * text side left-aligned with the reference pinned bottom-left, the video
   * inset beside it with rounded corners, and an optional footer line
   * (pipBottomText). Ignored when pipBroadcast is on.
   */
  pipClean?: boolean;
  /** pip clean: where the Scripture reference sits. Defaults: left, bottom. */
  pipRefAlign?: "left" | "center" | "right";
  pipRefPos?: "top" | "bottom";
  /** pip broadcast: text on the top bar (e.g. church or service name). */
  pipTopText?: string;
  /** pip broadcast: text on the bottom bar (e.g. website, social handle). */
  pipBottomText?: string;
  /** pip broadcast: colour of the bars and video frame. */
  pipAccent?: string;
  /** pip split / clean: colour behind the words. Absent = the theme's (split) or near-black (clean). */
  pipBgColor?: string;
  /** pip: a picture (media library url) behind the words, or the whole frame when placed by hand. */
  pipBgImage?: string | null;
  /**
   * pip: the video and the words placed by hand, {x,y,w,h} in percent of the
   * frame. Either set = free placement over the background, instead of the
   * style's own arrangement.
   */
  pipVideoBox?: PipBox | null;
  pipTextBox?: PipBox | null;
  /**
   * pip "Corner" style: the words keep the full screen (the theme's own
   * background and text box) and the video sits in this corner, cut to
   * pipCornerShape. The words' box shrinks so the video never covers them.
   * Set = the Corner style, ahead of every other pip style.
   */
  pipCorner?: "tl" | "tr" | "bl" | "br" | null;
  /** Corner: the video's width as a fraction of the frame (0.15-0.5). */
  pipCornerSize?: number;
  /** Corner: the video's shape. Absent = wide (16:9). */
  pipCornerShape?: "wide" | "square" | "circle" | "tall";
  /** Corner: the video dragged to a place of its own (x, y used; size from pipCornerSize). Absent = in pipCorner. */
  pipCornerBox?: PipBox | null;
  /** Corner: a coloured ring round the video. Absent = none. */
  pipFrame?: string | null;
  /**
   * pip "Slide cards" style: the video beside the slide drawn as a card in the
   * theme's own look (its background and layers), as on the main screen, over
   * pipBgImage / pipBgColor. With pipSecondVersion a second card is stacked
   * under it: a Bible verse in that translation, or a song's translation.
   */
  pipCards?: boolean;
  /**
   * pip "Frames" style: a ready-made frame (lib/capture-templates.ts) - a
   * coloured backdrop, the camera in a small box or circle and the words in
   * a large bordered box. Set = the Frames style, ahead of the others but Corner.
   */
  pipTemplate?: string | null;
  /**
   * Slide cards: the second card. A Bible version id shows the verse in that
   * translation (a song shows its own translation lines); absent = one card.
   */
  pipSecondVersion?: string | null;
  /** Side by side and lower third: a logo (media library picture) shown on top, in brandLogoBox. */
  brandLogo?: string | null;
  brandLogoBox?: PipBox | null;
  /** Side by side and lower third: a second logo, e.g. the event's beside the church's, in brandLogo2Box. */
  brandLogo2?: string | null;
  brandLogo2Box?: PipBox | null;
  /** Side by side and lower third: a short label on top (e.g. "LIVE", the service name), in brandTagBox. */
  brandTag?: string | null;
  /** The tag's colour. Absent = red. */
  brandTagColor?: string | null;
  brandTagBox?: PipBox | null;
  /**
   * This capture keeps its own lower-third / side-by-side look instead of the
   * one the theme on screen designs. Set when its look is changed by hand.
   */
  ownLook?: boolean;
  /**
   * The main (lyrics) theme's design, carried along so a camera on its own,
   * with no song or verse on screen to bring a theme, still wears it.
   */
  themeLooks?: CaptureLooks | null;
  /**
   * overlay only: whether the slide fills the whole frame or sits in a
   * sized band at the bottom - the classic broadcast lower third.
   * undefined = "fullscreen" (today's default behaviour).
   */
  overlayMode?: "fullscreen" | "lower_third";
  /** overlay + lower_third: the band dragged to a place of its own, top-left corner in %. Absent = centred at the bottom. */
  overlayBandPos?: { x: number; y: number } | null;
  /** overlay + lower_third: band height, % of frame height (10-100). */
  overlayHeightPct?: number;
  /**
   * overlay + lower_third: the highest the band may grow for a long verse or
   * a slide of points, % of frame height. Keeps the band below the speaker's
   * face: past it the words get smaller instead. Absent = 40.
   */
  overlayMaxHeightPct?: number;
  /** overlay + lower_third: band width, % of frame width (20-100). */
  overlayWidthPct?: number;
  /**
   * overlay + lower_third: whether the band has a backdrop at all. undefined =
   * true (a solid colour/image bar, today's default). false = no bar - the
   * words float directly over the video, backed by a heavy black shadow/
   * outline instead so they stay legible without covering the shot.
   */
  overlayBgEnabled?: boolean;
  /** overlay + lower_third: band backdrop color, used when no image is set. */
  overlayBgColor?: string;
  /** overlay + lower_third: band backdrop image (a media library url) instead of a flat color. */
  overlayBgImage?: string | null;
  /** overlay + lower_third: overlayBgImage is a moving background (a video), played muted on a loop. */
  overlayBgVideo?: boolean;
  /**
   * overlay + lower_third: the band wears the background of the theme on
   * screen (its colour, picture or moving background) instead of its own.
   */
  overlayBgTheme?: boolean;
  /** overlay + lower_third: where the text sits within the band. undefined = bottom/center. */
  overlayTextVerticalPos?: "top" | "center" | "bottom";
  overlayTextAlign?: "left" | "center" | "right";
  /**
   * overlay + lower_third: the Bible translation a verse is shown in on the
   * band, by version id, e.g. English on the stream while the room reads it in
   * Yoruba. null/absent = the translation the verse went out in.
   */
  overlayBibleVersion?: string | null;
  /**
   * overlay + lower_third: where a verse's reference sits on the band. "top" =
   * above the verse, "bottom" = below it, "hide" = left off. null/absent = as
   * the theme puts it.
   */
  overlayRefPos?: "top" | "bottom" | "hide" | null;
  /** overlay + lower_third: the reference's alignment when overlayRefPos places it. */
  overlayRefAlign?: "left" | "center" | "right";
  /**
   * overlay + lower_third: a ready-made band (lib/capture-templates.ts) - a
   * shaped panel with a tag on its edge - drawn instead of the flat colour.
   * A picture or the theme's background set for the band still wins.
   */
  overlayBandStyle?: string | null;
  /** overlay + lower_third with a band template: the tag's text. Absent = "Bible reading" on a verse; empty hides it. */
  overlayBandLabel?: string | null;
  /** Preacher/speaker nameplate shown over the capture, any layout. null/absent = hidden. */
  nameplate?: {
    name: string;
    title?: string;
    /** Look of the lower third. Absent = "classic". */
    style?: NameplateStyle;
    /** Accent colour for the style (bar / pill). */
    accent?: string;
    /** Social handle or second line for the "social" style; the repeated tag on the "brush" style's stripe. */
    handle?: string;
    /** Small logo or avatar image for the "pill" style. */
    logo?: string;
    /**
     * A lower third designed in the theme designer (a "Speaker name" theme),
     * carried whole so every screen can draw it. Set = it replaces `style`.
     */
    theme?: LiveTheme | null;
    /** Which theme `theme` came from, so the picker can show it selected. */
    themeId?: string | null;
  } | null;
  /**
   * Where this capture's sound comes from.
   *  - "none"    silent (the default, and the only sane one for a screen or
   *              window nobody meant to broadcast the audio of)
   *  - "capture" the source's own audio - a screen/window's system sound, or
   *              a capture card's embedded audio
   *  - "mic"     the room microphone instead, for a camera pointed at someone
   *              speaking into a PA the camera itself can't hear properly
   * undefined = "none".
   */
  audioSource?: "none" | "capture" | "mic";
  /** LUT-style look preset id (see lib/color-filters.ts), or a raw CSS filter string. */
  colorFilter?: string | null;
  /**
   * A real uploaded 3D LUT (.cube), by id - see lib/lut.ts. Takes over from
   * `colorFilter` when set: a genuine color-grading table rather than a CSS
   * approximation, applied by the same canvas pass as chroma key.
   */
  lutId?: string | null;
  /**
   * Chroma key (green-screen) removal on the capture feed. Pixels within
   * `similarity` of `color` become transparent, so whatever the layout puts
   * behind the capture (a slide background, the lower-third band's own
   * backdrop) shows through instead of the studio backdrop.
   */
  chromaKey?: {
    enabled: boolean;
    /** Key color to remove, as a hex string (e.g. "#00b140" - broadcast green). */
    color: string;
    /** 0-1: how close a pixel must be to `color` to be keyed out. */
    similarity: number;
    /** 0-1: width of the soft edge between kept and removed, to avoid a hard cutout line. */
    smoothness: number;
  } | null;
} | null;

export type LiveState = {
  status: "idle" | "live" | "blank" | "clear";
  /** When set, the output shows this live capture instead of the slide. */
  capture?: LiveCapture;
  sourceLines: string[];
  /**
   * Per-line formatted runs for sourceLines, when the slide carries any
   * colouring or emphasis. Optional and strictly parallel to sourceLines,
   * which stays the plain text: the auto-fit measurement works off the plain
   * strings, and any consumer that predates this - an older projector window,
   * a browser source mid-service - keeps rendering correctly without it.
   */
  sourceRuns?: TextRun[][];
  translationLines: string[];
  sectionLabel: string;
  songTitle: string;
  slideId: string | null;
  slideIndex: number;
  slideCount: number;
  /** What kind of content this is (lyric, bible, presentation, media): screens pick a look by it. */
  kind?: "lyric" | "bible" | "presentation" | "media";
  /** A verse's place in the Bible, so a screen can show it in another translation. */
  bibleRef?: BibleRef | null;
  /** A presentation slide whose first line is its heading - a lower third shows it as one. */
  hasHeading?: boolean;
  theme: LiveTheme;
  rev: number; // monotonic revision, per publishing browser
  /**
   * Which browser published this, so a surface can recognise the server's
   * echo of its OWN frame. `rev` only ranks frames from one publisher, so
   * without knowing the publisher there is no safe way to compare at all.
   */
  origin?: string;
  /**
   * The server's own ordering, stamped on the way through (api/lib/live-store).
   * Absent on a frame that came straight over the local bus.
   */
  srev?: number;
  /**
   * VLyrics: which piece of the slide is on (see lib/vlyrics.ts). Absent =
   * VLyrics is off; screens whose theme has no VLyrics look ignore it.
   */
  vlPiece?: number | null;
};

export const DEFAULT_THEME: LiveTheme = {
  bgColor: "#0a0a0c",
  textColor: "#ffffff",
  textAlign: "center",
  fontWeight: 600,
  fontSize: null,
  fontFamily: null,
  safeMargin: 8,
  overlayScrim: 0,
  displayMode: "fullscreen",
  verticalPos: "center",
  transition: "fade",
  transitionMs: 300,
  textOutline: { color: "rgba(0,0,0,0.6)", width: 2 },
  textShadow: null,
  background: null,
  showCaption: false,
  captionColor: null,
  translationColor: null,
  mediaVolume: 100,
};

/**
 * A row of the `themes` table -> the shape the renderer draws.
 *
 * Lives here rather than in the operator page because the theme editor needs
 * the same mapping to preview a theme it has not applied yet: preview and live
 * output must agree, and two copies of this would drift.
 *
 * `background` is not resolved from the row - the caller layers that on, since
 * it can come from the theme, the song, or the operator's own pick.
 */
export function themeToLive(t: Record<string, unknown> | undefined): LiveTheme {
  if (!t) return DEFAULT_THEME;
  return {
    bgColor: (t.bgColor as string) ?? DEFAULT_THEME.bgColor,
    textColor: (t.textColor as string) ?? DEFAULT_THEME.textColor,
    textAlign: (t.textAlign as LiveTheme["textAlign"]) ?? "center",
    fontWeight: (t.fontWeight as number) ?? 600,
    fontSize: (t.fontSize as number) ?? null,
    fontFamily: (t.fontFamily as string) ?? null,
    textFrame: parseTextFrame(t.textFrame),
    layers: parseLayers(t.layers),
    textBar: (() => {
      try {
        const v = typeof t.textBar === "string" ? JSON.parse(t.textBar) : t.textBar;
        if (!v || typeof v.color !== "string") return null;
        const opacity = Number(v.opacity);
        return { color: v.color, radius: Number(v.radius) || 0, ...(Number.isFinite(opacity) && v.opacity != null ? { opacity: Math.max(0, Math.min(100, opacity)) } : {}) };
      } catch {
        return null;
      }
    })(),
    safeMargin: (t.safeMargin as number) ?? 8,
    overlayScrim: (t.overlayScrim as number) ?? 0,
    displayMode: (t.displayMode as LiveTheme["displayMode"]) ?? "fullscreen",
    verticalPos: (t.verticalPos as LiveTheme["verticalPos"]) ?? "center",
    transition: (t.transition as string) ?? "fade",
    transitionMs: (t.transitionMs as number) ?? 300,
    textOutline: (t.textOutline
      ? typeof t.textOutline === "string"
        ? JSON.parse(t.textOutline as string)
        : t.textOutline
      : DEFAULT_THEME.textOutline) as LiveTheme["textOutline"],
    textShadow: (t.textShadow
      ? typeof t.textShadow === "string"
        ? JSON.parse(t.textShadow as string)
        : t.textShadow
      : DEFAULT_THEME.textShadow) as LiveTheme["textShadow"],
    background: DEFAULT_THEME.background,
    captureLooks: parseCaptureLooks(t.captureLooks),
    lyricMotion: parseLyricMotion(t.lyricMotion),
    textCase: t.textCase === "upper" ? "upper" : null,
    vlyrics: parseVLook(t.vlyrics),
  };
}

export const IDLE_STATE: LiveState = {
  status: "idle",
  capture: null,
  sourceLines: [],
  translationLines: [],
  sectionLabel: "",
  songTitle: "",
  slideId: null,
  slideIndex: 0,
  slideCount: 0,
  theme: DEFAULT_THEME,
  rev: 0,
};


/**
 * This page, as a publisher.
 *
 * New on every load, and deliberately not stored: its only job is to let a
 * surface tell the server's echo of its own frame from somebody else's, and a
 * reloaded page has no claim on what the old one published.
 */
export const LIVE_ORIGIN: string =
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `o${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;

type Listener = (s: LiveState) => void;

class LiveBus {
  private chan: BroadcastChannel | null = null;
  private listeners = new Set<Listener>();
  private rev = 0;
  private readonly channel: string;
  private readonly key: string;

  /** Which output screen this bus carries. Public so a holder can tell. */
  constructor(readonly screenId: string) {
    this.channel = busChannel(screenId);
    this.key = snapshotKey(screenId);
    /*
     * Carry on counting from where this browser left off.
     *
     * Starting at 0 on every page load meant a reload rewound the sequence,
     * and anything comparing revisions - a second window, a screen on another
     * device reading the server's copy - then saw a whole service arrive as
     * older than what it already had. Nobody notices in the window that
     * publishes, because it applies its own frames without comparing; it is
     * the other screens that stop moving.
     */
    this.rev = this.snapshot().rev ?? 0;
    if (typeof window !== "undefined" && "BroadcastChannel" in window) {
      this.chan = new BroadcastChannel(this.channel);
      this.chan.onmessage = (e) => {
        const s = e.data as LiveState;
        this.rev = Math.max(this.rev, s.rev);
        this.listeners.forEach((l) => l(s));
      };
    }
    // Cross-window fallback via storage events (also helps browser tabs).
    if (typeof window !== "undefined") {
      window.addEventListener("storage", (e) => {
        if (e.key === this.key && e.newValue) {
          try {
            const s = JSON.parse(e.newValue) as LiveState;
            this.rev = Math.max(this.rev, s.rev);
            this.listeners.forEach((l) => l(s));
          } catch { /* ignore */ }
        }
      });
    }
  }

  /**
   * Publish a new live state.
   *
   * A live capture is orthogonal to the slide: setCapture() deliberately
   * leaves the cued words alone, and the reverse has to hold too or sending a
   * slide live would knock the camera off the screen. stageToState() builds
   * slide state and says nothing about capture, so an absent `capture` KEY
   * means "unchanged" and inherits the current one. Passing it explicitly -
   * including `capture: null`, which setCapture(null) does to stop a capture -
   * still wins.
   */
  /*
   * Two guards against a screen that re-sends in answer to its own sending.
   * Every publish sets React state in this window (the listeners below), so
   * a component that publishes from an effect whenever the live state
   * changes, and never settles, renders and publishes without end - on the
   * tablet that stopped the operator screen with "Vifug could not draw this
   * screen" (React #185).
   * - The same picture again within a second tells nobody: nothing changed.
   * - Past 30 sends in half a second the window's own listeners hear the
   *   latest one a moment later instead of at once, which breaks the cycle
   *   and still leaves the right picture on screen.
   */
  private last: { key: string; at: number; full: LiveState } | null = null;
  private burst = { start: 0, count: 0, timer: null as ReturnType<typeof setTimeout> | null, pending: null as LiveState | null };

  publish(state: Omit<LiveState, "rev">) {
    const capture = "capture" in state ? state.capture : this.snapshot().capture;
    const now = Date.now();
    const key = JSON.stringify({ ...state, capture });
    if (this.last && this.last.key === key && now - this.last.at < 1000) return this.last.full;
    this.rev += 1;
    const full: LiveState = { ...state, capture, rev: this.rev, origin: LIVE_ORIGIN };
    this.last = { key, at: now, full };
    try {
      localStorage.setItem(this.key, JSON.stringify(full));
    } catch { /* ignore */ }
    this.chan?.postMessage(full);
    // Notify listeners in THIS window too - BroadcastChannel and storage events
    // never fire in the originating window, so the operator's own live preview
    // would otherwise never update.
    const b = this.burst;
    if (now - b.start > 500) {
      b.start = now;
      b.count = 0;
    }
    b.count += 1;
    if (b.count > 30) {
      b.pending = full;
      b.timer ??= setTimeout(() => {
        b.timer = null;
        const latest = b.pending;
        b.pending = null;
        if (latest) this.listeners.forEach((l) => l(latest));
      }, 250);
      return full;
    }
    this.listeners.forEach((l) => l(full));
    return full;
  }

  /**
   * Turn a live capture on/off without disturbing what's cued. The slide state
   * is left intact so ending the capture returns to exactly what was showing.
   */
  setCapture(capture: LiveCapture) {
    const { rev: _rev, ...rest } = this.snapshot();
    return this.publish({ ...rest, capture });
  }

  snapshot(): LiveState {
    try {
      const raw = localStorage.getItem(this.key);
      if (raw) return JSON.parse(raw) as LiveState;
    } catch { /* ignore */ }
    return IDLE_STATE;
  }

  subscribe(l: Listener) {
    this.listeners.add(l);
    // Braces, not a bare expression: Set.delete returns a boolean, and a
    // cleanup that returns anything is not a valid React effect teardown.
    return () => {
      this.listeners.delete(l);
    };
  }
}

/**
 * One bus per screen, created on demand and kept for the page's lifetime.
 *
 * Cached rather than constructed per call because each one opens a
 * BroadcastChannel and installs a storage listener; handing out a fresh
 * instance would leak both on every render.
 */
const _buses = new Map<string, LiveBus>();
export function liveBus(screenId: string = MAIN_SCREEN): LiveBus {
  let bus = _buses.get(screenId);
  if (!bus) {
    bus = new LiveBus(screenId);
    _buses.set(screenId, bus);
  }
  return bus;
}

/**
 * The CSS background of a text bar: its colour with the bar's transparency.
 * A colour that is not #rgb/#rrggbb (an rgba() from a built-in look) is used
 * as it is when no opacity is set.
 */
export function barBackground(bar: { color: string; opacity?: number }): string {
  if (bar.opacity == null || bar.opacity >= 100) return bar.color;
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(bar.color)?.[1];
  const a = Math.max(0, bar.opacity) / 100;
  if (!hex) return `color-mix(in srgb, ${bar.color} ${Math.round(a * 100)}%, transparent)`;
  const full = hex.length === 3 ? hex.split("").map((c) => c + c).join("") : hex;
  const n = parseInt(full, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

/**
 * Space under the scripture reference, as a fraction of the verse's font
 * size, or null for the usual gap (0.45 of the reference's own size).
 */
export function captionGapRatio(t: { captionGap?: number | null }): number | null {
  const v = t.captionGap;
  return v != null && Number.isFinite(v) ? Math.max(0, Math.min(2, v / 100)) : null;
}

/** The scripture reference's size relative to the verse (0.55 unless set). */
export function captionRatio(t: { captionSize?: number | null }): number {
  const v = t.captionSize;
  return v != null && Number.isFinite(v) ? Math.max(0.2, Math.min(1.5, v / 100)) : 0.55;
}
