import type { LiveBackground, LiveTheme } from "./live-bus";
import type { ThemeOverride } from "../hooks/use-settings";
import type { MediaItem } from "../hooks/use-media";
import { resolveFit } from "./media-fit";

/*
 * Working out the look a slide goes out with: shared by the operator screen and
 * the VLyrics app, so a song looks the same whichever one sends it.
 */

/**
 * Lyrics are drawn a little under the size that would fill the screen.
 *
 * Auto-fit finds the largest type that fits, which for two short lines of a
 * chorus is enormous - it fills the screen because there is nothing else to
 * fill it with, not because the words want to be that big. Backing off leaves
 * the line breathing room and stops the size lurching between a short line and
 * a long one. Only lyrics: scripture and slides are already fighting for room.
 */
const LYRIC_FONT_SCALE = 0.9;

function scaleFont(theme: LiveTheme, factor: number): LiveTheme {
  return { ...theme, fontScale: (theme.fontScale ?? 1) * factor };
}

export function trimLyricFont(theme: LiveTheme): LiveTheme {
  return scaleFont(theme, LYRIC_FONT_SCALE);
}

/**
 * Layer operator overrides (from Settings) over a base theme.
 * undefined = inherit; fontSize null = explicit auto-fit.
 */
/**
 * A library row as a live background.
 *
 * One function because four places needed the same six fields and the same
 * narrowing: MediaItem can be audio, which has no picture and cannot be a
 * backdrop, so it resolves to "no background" rather than being forced into a
 * shape it does not fit.
 */
export function mediaToBackground(
  m: MediaItem | undefined,
  role: "background" | "slide" = "background",
): LiveBackground {
  if (!m) return null;
  if (m.type !== "image" && m.type !== "video" && m.type !== "color") return null;
  return {
    type: m.type,
    url: m.url,
    fit: resolveFit(m.fit, role),
    loop: !!m.loop,
    muted: m.muted !== 0,
    colorFilter: m.colorFilter,
  };
}

export function mergeOverride(base: LiveTheme, o: ThemeOverride | null | undefined): LiveTheme {
  if (!o) return base;
  return {
    ...base,
    bgColor: o.bgColor ?? base.bgColor,
    textColor: o.textColor ?? base.textColor,
    textAlign: o.textAlign ?? base.textAlign,
    fontWeight: o.fontWeight ?? base.fontWeight,
    fontSize: o.fontSize === undefined ? base.fontSize : o.fontSize,
    fontFamily: o.fontFamily ?? base.fontFamily,
    displayMode: o.displayMode ?? base.displayMode,
    verticalPos: o.verticalPos ?? base.verticalPos,
    captionColor: o.referenceColor ?? base.captionColor ?? null,
    captionSize: o.referenceSize ?? base.captionSize ?? null,
    textBar: o.textBar === undefined ? base.textBar : o.textBar,
    translationColor: o.translationColor ?? base.translationColor ?? null,
    textShadow: o.textShadow === undefined ? base.textShadow : o.textShadow,
    safeMargin: o.safeMargin ?? base.safeMargin,
    safeMarginEdges: o.safeMarginEdges === undefined ? base.safeMarginEdges : o.safeMarginEdges,
  };
}

