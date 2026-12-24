import type { LiveBackground, LiveTheme } from "./live-bus";
import type { ThemeOverride } from "../hooks/use-settings";
import type { MediaItem } from "../hooks/use-media";
import { resolveFit } from "./media-fit";

/*
 * Working out the look a slide goes out with: shared by the operator screen and
 * the VLyrics app, so a song looks the same whichever one sends it.
 */

/**
 * Lyrics are drawn at the full size that fills the screen.
 *
 * They used to be backed off to 90% for breathing room, but a congregation at
 * the back of a hall reads the biggest words the line allows, and the screen's
 * margins already give the line room. Kept as a hook so a trim can return.
 */
const LYRIC_FONT_SCALE = 1;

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
    captionGap: o.referenceGap ?? base.captionGap ?? null,
    textBar: o.textBar === undefined ? base.textBar : o.textBar,
    translationColor: o.translationColor ?? base.translationColor ?? null,
    textShadow: o.textShadow === undefined ? base.textShadow : o.textShadow,
    safeMargin: o.safeMargin ?? base.safeMargin,
    safeMarginEdges: o.safeMarginEdges === undefined ? base.safeMarginEdges : o.safeMarginEdges,
  };
}

