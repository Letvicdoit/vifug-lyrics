import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { LiveState, LiveTheme } from "../lib/live-bus";
import { runStyle } from "../lib/rich-text";
import { levelTap, peakLevel, publishMediaLevel } from "../lib/audio-taps";
import { useAudioOutputMuted, useRoutedAudio } from "../hooks/use-audio-output";
import { colorFilterCss } from "../lib/color-filters";
import { useMediaUrl } from "../hooks/use-media-url";
import { ThemeLayers } from "./theme-layers";
import { textMotionKeyframes, barBackground, captionRatio, captionGapRatio } from "../lib/live-bus";
import { LYRIC_MOTION_CSS, keyWordIndex, wordAnimation, wordStep } from "../lib/lyric-motion";
import { VLyricsStage } from "./vlyrics-stage";

/**
 * The ONE render engine. Produces the lyric slide from live state + theme.
 * Reused by the projector window and the operator preview (scaled down).
 */

// Measure the widest line in em units (width at 100px font / 100) using the
// real font, so fullscreen auto-fit can fill the width precisely instead of
// guessing an average glyph width.
let _measureCanvas: HTMLCanvasElement | null = null;
function longestLineEm(lines: string[], font: string): number {
  if (typeof document === "undefined" || lines.length === 0) return 0;
  _measureCanvas ??= document.createElement("canvas");
  const ctx = _measureCanvas.getContext("2d");
  if (!ctx) return Math.max(...lines.map((l) => l.length)) * 0.56;
  ctx.font = font;
  let max = 0;
  for (const l of lines) max = Math.max(max, ctx.measureText(l).width);
  return max / 100;
}

/**
 * Per-word widths for a line, in em (width at 100px / 100).
 *
 * Word widths rather than a whole-line width, because a line's rendered
 * height depends on where it actually WRAPS, and wrapping happens at word
 * boundaries. Dividing a total width by the available width assumes words
 * can be split anywhere and so always under-counts lines.
 */
function wordWidthsEm(line: string, font: string): { words: number[]; space: number } {
  if (typeof document === "undefined") return { words: [], space: 0.25 };
  _measureCanvas ??= document.createElement("canvas");
  const ctx = _measureCanvas.getContext("2d");
  if (!ctx) {
    const parts = line.split(/\s+/).filter(Boolean);
    return { words: parts.map((w) => w.length * 0.56), space: 0.28 };
  }
  ctx.font = font;
  const parts = line.split(/\s+/).filter(Boolean);
  return {
    words: parts.map((w) => ctx.measureText(w).width / 100),
    space: ctx.measureText(" ").width / 100,
  };
}

/** Greedy word wrap - how many rendered lines this text needs at `maxEm` wide. */
function wrappedLineCount(m: { words: number[]; space: number }, maxEm: number): number {
  if (!m.words.length) return 1;
  if (maxEm <= 0) return m.words.length;
  let lines = 1;
  let used = 0;
  for (const w of m.words) {
    if (used === 0) {
      used = w;
      // A single word wider than the box overflows its line no matter what;
      // count the extra rows it will spill onto so height isn't understated.
      if (w > maxEm) {
        lines += Math.ceil(w / maxEm) - 1;
        used = 0;
      }
      continue;
    }
    if (used + m.space + w <= maxEm) used += m.space + w;
    else {
      lines += 1;
      used = w > maxEm ? 0 : w;
      if (w > maxEm) lines += Math.ceil(w / maxEm) - 1;
    }
  }
  return lines;
}

// Combined text effects: the outline glow and the optional drop shadow are both
// CSS text-shadows, layered into one comma-separated value.
/**
 * The safe margin actually used, as a percentage of each edge.
 *
 * One function because the two places that need it must agree: the auto-fit
 * pass sizes the type against the space inside the margin, and the layout
 * applies it as padding. They used to clamp at different floors - 2 and 4 -
 * so a margin below 4 had text measured against more room than it was given,
 * and it overflowed by exactly the difference.
 */
function clampMargin(safeMargin: number | null | undefined): number {
  return Math.max(2, safeMargin ?? 8);
}

/**
 * The four margins, in percent, as the operator set them.
 *
 * Per-edge values exist for the screen that is cropped on one side only - a
 * projector overshooting the top of a wall, a TV with overscan down one edge -
 * where a single number can only be raised on all four, wasting the three
 * edges that were fine. With none set, all four are the single margin, which
 * is what every theme carries.
 */
export function marginEdges(t: LiveTheme): { top: number; right: number; bottom: number; left: number } {
  const all = clampMargin(t.safeMargin);
  const e = t.safeMarginEdges;
  const screen = e
    ? { top: clampMargin(e.top), right: clampMargin(e.right), bottom: clampMargin(e.bottom), left: clampMargin(e.left) }
    : { top: all, right: all, bottom: all, left: all };
  // A theme's text box is the same idea as a margin - how far in from each
  // edge the words stay - so it is applied as one. The screen's own margin is
  // kept as a floor: a projector that crops the top of the wall must not lose
  // words just because a theme put its box at the top.
  const f = t.textFrame;
  if (!f) return screen;
  return {
    top: Math.max(screen.top, f.y),
    left: Math.max(screen.left, f.x),
    right: Math.max(screen.right, 100 - f.x - f.w),
    bottom: Math.max(screen.bottom, 100 - f.y - f.h),
  };
}

/**
 * The width a theme's pixel values are written for.
 *
 * A typed font size, an outline width and a shadow offset are all pixels on a
 * Full HD screen - the size the theme designer shows and the size most
 * projector PCs run at. Every surface scales them by its own width against
 * this, so the operator's small Preview and a 1280x720 projector draw the
 * same picture as a 1920x1080 one, only smaller or larger.
 */
export const DESIGN_WIDTH = 1920;

function outlineStyle(t: LiveTheme, k = 1): React.CSSProperties {
  const parts: string[] = [];
  const px = (n: number) => `${+(n * k).toFixed(2)}px`;
  if (t.textOutline && t.textOutline.width) {
    const w = t.textOutline.width;
    const c = t.textOutline.color;
    parts.push(`0 0 ${px(w)} ${c}`, `${px(w)} ${px(w)} ${px(w)} ${c}`, `${px(-w)} ${px(-w)} ${px(w)} ${c}`);
  }
  if (t.textShadow) {
    const { x, y, blur, color } = t.textShadow;
    parts.push(`${px(x)} ${px(y)} ${px(blur)} ${color}`);
  }
  return parts.length ? { textShadow: parts.join(", ") } : {};
}

export function SlideRender({
  state,
  scale = false,
  transparent = false,
  textPosition,
  playAudio = false,
  keepBox = false,
  band,
}: {
  state: LiveState;
  scale?: boolean;
  /** Stream / browser-source mode: no solid backdrop, media still shows. */
  transparent?: boolean;
  /**
   * Where the text sits in its box, overriding the theme's own
   * verticalPos/textAlign - for a render that lives in its OWN sized box (the
   * capture lower-third band) rather than the theme's fullscreen/lower-third
   * convention, so placement is a property of that box, not of the theme.
   */
  textPosition?: { vertical: "top" | "center" | "bottom"; horizontal: "left" | "center" | "right" };
  /**
   * Let this instance's background video actually be heard.
   *
   * The same slide is rendered several times over at once - the operator's
   * preview and live thumbnails, a full-screen output, the projector window -
   * and each one holds its own <video>. Unmuting all of them plays the clip
   * three times a few frames apart, which in a room is an echo, so exactly one
   * surface is given the sound and the caller decides which (see
   * pages/index.tsx and components/live-output.tsx).
   */
  playAudio?: boolean;
  /**
   * Never let the words out of the box the theme draws. The theme designer
   * shows that box as a dashed frame; giving a crowded slide the tighter
   * margins there put the words visibly outside the frame being designed.
   */
  keepBox?: boolean;
  /**
   * Drawn inside a lower-third band that takes this share (0-1) of the
   * screen's height. Readable and too-big are screen sizes, not band sizes:
   * judged against the band, a verse on one long line counted as readable at
   * a twentieth of a short band, which is tiny on the screen.
   */
  band?: { share: number };
}) {
  const t = state.theme;
  const isLowerThird = t.displayMode !== "fullscreen";
  const media = state.status === "blank" || t.wordsOnly ? null : t.background;
  // A background held in this browser arrives as a marker rather than a URL;
  // this resolves it against the bytes, wherever this surface got them.
  const mediaUrl = useMediaUrl(media?.type === "color" ? null : media?.url);
  const showMediaColor = media?.type === "color";
  const bg =
    t.wordsOnly
      ? "transparent"
      : state.status === "blank"
      ? "#000000"
      : transparent || isLowerThird
        ? "transparent"
        : showMediaColor
          ? media!.url
          : media && (media.type === "image" || media.type === "video")
            ? "transparent"
            : t.bgColor;

  const showText = state.status === "live" && state.sourceLines.length > 0;
  // VLyrics: a song slide played a few words at a time, on a screen whose
  // theme has a VLyrics look, while the operator has it switched on.
  const vl =
    showText && !!t.vlyrics && state.vlPiece != null && (state.kind === undefined || state.kind === "lyric");

  /**
   * The output box in real pixels, so the font size below can be solved
   * against it rather than guessed. Declared before the sizing code that
   * reads it, and only ever updated when the surface itself resizes - never
   * in response to the font size - so it cannot feed back on itself.
   *
   * This is the box INCLUDING the margins, because the margins are now one of
   * the things being solved for: the sizing code works out how much of them a
   * crowded slide has to give back, so it cannot start from a measurement
   * that already has them subtracted.
   */
  const boxRef = useRef<HTMLDivElement>(null);
  const [outerPx, setOuterPx] = useState<{ w: number; h: number } | null>(null);

  // Auto-fit font sizing based on line count/length when fontSize is null.
  const lineCount = state.sourceLines.length + (state.translationLines.length ? state.translationLines.length : 0);
  const longest = Math.max(1, ...state.sourceLines.map((l) => l.length), ...state.translationLines.map((l) => l.length));

  /*
   * Leading, closing up as the slide fills.
   *
   * 1.22 is comfortable for the two or three lines a slide usually carries.
   * On a long passage the gaps between lines add up to a whole line of
   * height, and height is exactly what a crowded slide is short of, so the
   * leading tightens to 1.08 - still clear of the descenders, and worth
   * roughly a 10% larger font on a ten-line slide.
   */
  const blockLines = Math.max(1, state.sourceLines.length + state.translationLines.length);
  const lineHeight = blockLines <= 4 ? 1.22 : Math.max(1.08, 1.22 - (blockLines - 4) * 0.025);
  const trLineHeight = Math.min(1.2, lineHeight);

  /*
   * The margins are a maximum, not a reservation.
   *
   * A safe margin exists so nothing lands in the strip a projector or TV
   * crops off, and on a slide with room to spare the breathing space looks
   * better too. But holding all of it on a slide packed with text buys tidy
   * edges at the price of words too small to read from the back of the room,
   * which is the wrong way round - so a crowded slide gives margin back.
   *
   * Half of each edge, not all of it: an operator who raised the margin to
   * 12% did that for a screen that really does crop, and dropping them to the
   * bare 2% floor would put the text in the strip they were avoiding. Half
   * keeps their setting meaning something and still returns a third of the
   * space on a theme left at the default 8%.
   */
  const fullEdges = marginEdges(t);
  /*
   * The tighter margins a crowded slide may borrow. Only the screen's margin
   * is halved: a text box the theme draws is a design decision, so the words
   * never leave it (and in the designer, which shows the box, nothing is
   * borrowed at all).
   */
  const frame = t.textFrame;
  const tightEdges = keepBox
    ? fullEdges
    : {
        top: Math.max(2, fullEdges.top / 2, frame ? frame.y : 0),
        right: Math.max(2, fullEdges.right / 2, frame ? 100 - frame.x - frame.w : 0),
        bottom: Math.max(2, fullEdges.bottom / 2, frame ? 100 - frame.y - frame.h : 0),
        left: Math.max(2, fullEdges.left / 2, frame ? frame.x : 0),
      };

  /*
   * The room inside a set of margins, in pixels.
   *
   * The vertical pair is measured against the box's HEIGHT. CSS percentage
   * padding resolves against width on all four sides, top and bottom
   * included, so on a 16:9 screen an 8% margin was reserving 14% of the
   * height above the text and 14% below - 28% of the screen, nearly a third,
   * spent on two strips nobody asked for. Pixels here, and pixels on the
   * padding further down, make 8% mean 8% of the edge it sits on.
   */
  type Edges = { top: number; right: number; bottom: number; left: number };
  const roomInside = (e: Edges) =>
    outerPx
      ? {
          w: outerPx.w * (1 - (e.left + e.right) / 100),
          h: outerPx.h * (1 - (e.top + e.bottom) / 100),
        }
      : null;

  const fontSpec = `${t.fontWeight || 600} 100px ${t.fontFamily || '"Archivo", system-ui, sans-serif'}`;
  // A theme in all capitals is measured in capitals: they are wider.
  const cased = (l: string) => (t.textCase === "upper" ? l.toUpperCase() : l);
  // The scripture reference / section caption adds roughly half a line.
  const captionLines = t.showCaption && state.sectionLabel ? 0.15 + captionRatio(t) : 0;
  // Lyric animation can draw one word per line bigger, and heavier; measure it
  // that way, or the line it is on wraps where the slide did not.
  const KEY_WEIGHT_WIDEN = 1.12;
  const lm = t.lyricMotion ?? null;
  const keyWords = state.sourceLines.map((l) => (lm?.emphasis && !state.sourceRuns?.length ? keyWordIndex(l) : -1));
  const srcM = state.sourceLines.map((l, i) => {
    const m = wordWidthsEm(cased(l), fontSpec);
    const k = keyWords[i];
    return k >= 0 && k < m.words.length && lm ? { ...m, words: m.words.map((w, j) => (j === k ? w * lm.size * KEY_WEIGHT_WIDEN : w)) } : m;
  });
  const trM = state.translationLines.map((l) => wordWidthsEm(cased(l), fontSpec));
  /** Height the text block would render at, for a font size and a box width. */
  const heightAt = (f: number, boxW: number) => {
    const maxEm = boxW / f;
    let h = 0;
    if (captionLines) h += f * captionRatio(t) * 1.2 + f * (captionGapRatio(t) ?? 0.45); // caption + its margin
    srcM.forEach((m, i) => {
      h += wrappedLineCount(m, maxEm) * lineHeight * f;
      // A bigger key word makes its row taller than the line height allows.
      if (lm && keyWords[i] >= 0) h += Math.max(0, lm.size - lineHeight) * f;
    });
    if (trM.length) {
      h += f * 0.5;                                         // marginTop on the block
      const trMax = maxEm / 0.7;                             // translation renders at 0.7em
      for (const m of trM) h += wrappedLineCount(m, trMax) * trLineHeight * 0.7 * f;
    }
    return h;
  };

  /*
   * Height is monotonic in font size, so the largest size that fits a box can
   * be found exactly by bisection: simulate the real greedy word wrap at a
   * candidate size, add up the rendered rows, and compare against the box. No
   * layout feedback is involved, so unlike growing-to-fill it cannot
   * oscillate on the discrete jumps where a line re-wraps.
   *
   * The 2% back off absorbs the small disagreements between canvas metrics
   * and real DOM layout (letter-spacing, kerning) without a visible loss.
   */
  const largestThatFits = (box: { w: number; h: number }) => {
    let lo = 4;
    let hi = Math.max(8, box.h);        // a single short line can be box-height tall
    for (let i = 0; i < 22; i++) {
      const mid = (lo + hi) / 2;
      if (heightAt(mid, box.w) <= box.h) lo = mid;
      else hi = mid;
    }
    return lo * 0.98;
  };

  /*
   * The largest size at which every line stays on ONE row - the slide drawn
   * with the line breaks it was written with.
   *
   * largestThatFits is free to re-wrap a line to buy a bigger font, and on a
   * two-line lyric it nearly always does: "Amazing grace! how sweet the
   * sound! / That saved a wretch like me:" came out as four ragged rows on
   * the screen while the slide list showed the two lines the song has. Worse,
   * where a row breaks depends on fractions of a pixel, so the small Preview
   * and the projector could break the same line at different words.
   *
   * Unwrapped, the width of the longest line decides the size outright, and
   * that is a ratio of the box - the same on every surface - so Preview, the
   * Live monitor and the projector show the same two lines in the same
   * proportions.
   */
  const lineEm = (m: { words: number[]; space: number }) =>
    m.words.reduce((a, w) => a + w, 0) + m.space * Math.max(0, m.words.length - 1);
  const widestEm = Math.max(
    0,
    ...srcM.map(lineEm),
    ...trM.map((m) => lineEm(m) * 0.7),
  );
  const largestUnwrapped = (box: { w: number; h: number }) => {
    if (widestEm <= 0) return largestThatFits(box);
    const byWidth = box.w / widestEm;
    // Below byWidth no line wraps, so height is a straight line in the size;
    // if the width-limited size is too tall, the height limit is lower still
    // and largestThatFits finds it (with no wraps, by the same token).
    return heightAt(byWidth * 0.999, box.w) <= box.h ? byWidth * 0.98 : largestThatFits(box);
  };
  /*
   * Keep the written lines unless that makes the words too small to read: a
   * Bible verse arrives as one long paragraph-line, which unwrapped would be
   * a thin strip of tiny type. A sixteenth of the screen's height is about
   * 68px on a 1080p screen - comfortably readable from the back of a room -
   * and every ordinary lyric line clears it.
   */
  /*
   * Lyrics and presentation slides keep the lines they were written with: a
   * slide set to one line stays one line and a two-line slide stays two,
   * filling the width as big as that allows. Only a line so long it would be
   * unreadable on one row (a paragraph on a slide, about a twenty-second of the
   * screen's height) is let wrap. Bible verses arrive as one long line, so they
   * keep the readability rule below.
   */
  const keepLines = state.kind === "lyric" || state.kind === "presentation";
  const bestFit = (box: { w: number; h: number }) => {
    const unwrapped = largestUnwrapped(box);
    if (keepLines && !band) {
      if (!outerPx || unwrapped < outerPx.h / 22) return outerPx ? largestThatFits(box) : unwrapped;
      /*
       * A slide line that is a whole sentence - "The element called favour
       * is what empower daniel elevation." - kept to one row came out as a
       * thin strip of small type across the middle of the screen, too small
       * to read from the back yet above the cut-off above. A presentation
       * slide is read, not sung, so its line may wrap like a verse when that
       * brings the words up clearly bigger; a short heading or point that
       * already reads big on one row stays as written.
       */
      if (state.kind === "presentation" && unwrapped < outerPx.h / 12) {
        return Math.max(unwrapped, Math.min(largestThatFits(box), outerPx.h / 8));
      }
      return unwrapped;
    }
    if (band && outerPx && band.share > 0) {
      /*
       * In a lower third, measured against the screen: a short verse comes up
       * big (up to a tenth of the screen's height, past which it stops
       * reading as a caption), a long one fills the band's width over more
       * rows at a medium size rather than one thin line of small type.
       */
      const screenH = outerPx.h / band.share;
      const size = unwrapped >= screenH / 14 ? unwrapped : largestThatFits(box);
      return Math.min(size, screenH / 10);
    }
    /*
     * Scripture fills the room. Kept on one line whenever that was readable,
     * a short verse ("Do all things without murmurings and disputings:") came
     * out as one thin strip across the middle of the screen with most of it
     * empty. It now wraps onto more lines to come up as big as fits, up to a
     * seventh of the screen's height, past which a two-word verse would stop
     * looking like a verse and start looking like a poster.
     */
    if (!outerPx) return unwrapped;
    return Math.max(Math.min(largestThatFits(box), outerPx.h / 7), Math.min(unwrapped, outerPx.h / 7));
  };

  // Use container-query units (cqw/cqh) when rendered as a scaled preview so
  // the font sizes relative to the small box, not the whole viewport. The full
  // projector uses viewport units (vw/vh).
  let fontSize: string;
  // Which margins this slide ends up drawn with - reassigned below when the
  // text is too crowded to afford all of them.
  let margins: Edges = fullEdges;
  const fullRoom = roomInside(fullEdges);
  const measured = fullRoom && fullRoom.w > 20 && fullRoom.h > 20 ? fullRoom : null;

  // Pixels per design pixel on this surface (see DESIGN_WIDTH).
  const designK = outerPx && outerPx.w > 0 ? outerPx.w / DESIGN_WIDTH : null;
  if (t.fontSize) {
    /*
     * A typed size is pixels on a Full HD screen, scaled to this one.
     *
     * The Preview used to draw it as fontSize x 0.28cqw - more than five
     * times the size the projector drew it at (plain pixels), so Preview
     * showed big words the fit guard had squeezed into the box while the
     * screen showed small ones, and a 1280x720 projector got relatively
     * bigger type than a 1920x1080 one. One rule for every surface makes the
     * Preview a true picture of the screen.
     */
    let px = t.fontSize * (designK ?? 1);
    /*
     * Never smaller than readable on a full screen. A typed size is easy to
     * set without meaning to (moving the designer's size slider sets one),
     * and a size chosen on a two-line chorus is tiny for a verse or a slide:
     * a whole verse came out as one thin strip a congregation could not read.
     * So a full-screen slide is at least a tenth of the screen's height, or
     * as big as fits when that is less; a typed size above that stays put.
     * Lower thirds keep their own sizing.
     */
    if (!isLowerThird && measured && outerPx) {
      const floor = Math.min(bestFit(measured), outerPx.h / 10);
      if (px < floor) px = floor;
      // A typed size too big for a lyric or slide line breaks it in two; keep
      // the written lines instead, using the slimmer margins if that helps.
      if (keepLines) {
        const tight = roomInside(tightEdges) ?? measured;
        px = Math.min(px, Math.max(bestFit(measured), bestFit(tight)));
      }
    }
    fontSize = designK
      ? `${px.toFixed(2)}px`
      : `${(t.fontSize / (DESIGN_WIDTH / 100)).toFixed(3)}${scale ? "cqw" : "vw"}`;
    /*
     * A size the operator typed is a decision, so the margin yields to it
     * before the fit guard starts shrinking it back down. Without this the
     * guard would quietly undo their choice while two strips of empty screen
     * sat either side of the words.
     */
    if (!isLowerThird && measured && heightAt(px, measured.w) > measured.h) {
      margins = tightEdges;
    }
  } else if (!isLowerThird) {
    if (measured) {
      const atFull = bestFit(measured);
      /*
       * Readability floor, below which the margins are worth less than the
       * words: type under an eighth of the screen's height - about seven
       * lines deep - is where a slide starts being hard to read from the back
       * of a room. Above it the slide has room to spare and keeps its
       * margins; below it, it takes the bigger of the two sizes.
       *
       * Binary rather than a smooth trade so the decision depends only on the
       * measurements, never on the previous frame - there is no state here to
       * oscillate between.
       */
      if (atFull < measured.h / 8) {
        const tightRoom = roomInside(tightEdges)!;
        const atTight = bestFit(tightRoom);
        if (atTight > atFull) margins = tightEdges;
        fontSize = `${Math.max(atFull, atTight).toFixed(2)}px`;
      } else {
        fontSize = `${atFull.toFixed(2)}px`;
      }
    } else {
      // First render, before the box has been measured: keep the old estimate
      // so there is never a frame with no text.
      // Width is what wrapping is solved against, so the horizontal pair is
      // what the type has to fit between - a taller top margin does not
      // narrow a line.
      const usable = 100 - fullEdges.left - fullEdges.right;
      // Total text width in em; translation renders at 0.7em, so scale it down.
      const emTotal = Math.max(
        1.5, // floor so a 1-2 char slide doesn't explode
        state.sourceLines.reduce((s, l) => s + longestLineEm([cased(l)], fontSpec), 0) +
          state.translationLines.reduce((s, l) => s + longestLineEm([cased(l)], fontSpec) * 0.7, 0),
      );
      let best = { fillW: 0, fillH: 0, score: 0 };
      for (let n = blockLines; n <= blockLines + 8; n++) {
        const fillW = (usable * 0.92 * n) / emTotal;
        const fillH = usable / (1.3 * (n + captionLines));
        const score = Math.min(fillW * 1.78, fillH);
        if (score > best.score) best = { fillW, fillH, score };
      }
      fontSize = scale
        ? `clamp(0.6rem, min(${best.fillW.toFixed(2)}cqw, ${best.fillH.toFixed(2)}cqh), 90cqh)`
        : `clamp(1.4rem, min(${best.fillW.toFixed(2)}vw, ${best.fillH.toFixed(2)}vh), 55vh)`;
    }
  } else if (measured && outerPx && !band) {
    /*
     * A lower third sized to its room, not by a fixed rule of thumb.
     *
     * The old rule worked from the number of characters alone, so a short
     * verse came out as one thin line of small type across the middle of the
     * screen. Now the words fill the room they have: set to the middle, that
     * is the whole screen, which is what "in the middle" means to whoever
     * picked it; at the top or bottom it is a band a third of the screen tall,
     * and type no bigger than a tenth of the screen, so it still reads as a
     * caption and leaves the camera or the room in view. All of its margin
     * stays: the safe area around a broadcast graphic is not ours to spend.
     */
    const middle = t.verticalPos === "center";
    const room = middle ? measured : { w: measured.w, h: Math.min(measured.h, outerPx.h / 3) };
    const fit = bestFit(room);
    fontSize = `${(middle ? fit : Math.min(fit, outerPx.h / 10)).toFixed(2)}px`;
  } else {
    // Lower thirds keep the conservative broadcast sizing, and all of their
    // margin: a band is sized by the operator in the first place, and the
    // safe area around a broadcast graphic is not theirs to spend.
    const autoVw = Math.max(2.4, Math.min(7.5, 46 / Math.max(longest, 10)));
    const autoByLines = Math.max(2.4, 8 - lineCount * 0.5);
    const unit = scale ? "cqw" : "vw";
    fontSize = `clamp(${scale ? "0.6rem" : "1.4rem"}, ${Math.min(autoVw, autoByLines)}${unit}, ${scale ? "9cqw" : "6rem"})`;
  }

  // Fullscreen centers vertically; lower thirds sit where verticalPos says
  // (bottom is the classic broadcast position). An explicit textPosition
  // (the capture lower-third band) always wins over both.
  const justify = textPosition
    ? textPosition.vertical === "top"
      ? "flex-start"
      : textPosition.vertical === "bottom"
        ? "flex-end"
        : "center"
    : !isLowerThird
      ? // Fullscreen words sit in the middle unless the theme says top or
        // bottom. The theme designer offered Top / Middle / Bottom for every
        // layout, but fullscreen ignored it and always centred.
        t.verticalPos === "top"
        ? "flex-start"
        : t.verticalPos === "bottom"
          ? "flex-end"
          : "center"
      : t.verticalPos === "top"
        ? "flex-start"
        : t.verticalPos === "center"
          ? "center"
          : "flex-end";

  const align = textPosition?.horizontal ?? t.textAlign;
  /*
   * Justified text has to span the box or there is nothing to justify
   * against: shrink-wrapped to its content, every line would already be
   * flush at both ends and the setting would do nothing. The other three
   * place the block itself, which is what makes a short line sit where the
   * operator asked rather than in a full-width box that only looks centered.
   */
  const alignItems =
    align === "justify" ? "stretch" : align === "left" ? "flex-start" : align === "right" ? "flex-end" : "center";

  // --- Fit guard ---
  // A user-set font size can be arbitrarily large; the text wraps within the
  // side margins but would run off the top/bottom. After layout, measure the
  // text block against the space inside the margins and scale the font down
  // just enough to fit. Auto-fit sizes are computed to fit, but the guard
  // covers them too (odd aspect ratios, long captions).
  const textRef = useRef<HTMLDivElement>(null);
  // Volume is a DOM property, not an HTML attribute React can pass as a prop
  // to <video> - it has to be set imperatively. Doing it via an effect rather
  // than remounting the element also means the Stream / OBS panel's slider
  // adjusts a video already playing without restarting it or losing its
  // position, since the same DOM node (same src) is reused across renders.
  const videoRef = useRef<HTMLVideoElement>(null);
  const mediaVolume = t.mediaVolume ?? 100;
  useEffect(() => {
    if (videoRef.current) videoRef.current.volume = Math.min(1, Math.max(0, mediaVolume / 100));
  }, [mediaVolume]);
  // Whether this copy of the slide is the one making the noise. A video the
  // operator has silenced stays silent everywhere, and so does everything
  // while the master output mute is on.
  const outputMuted = useAudioOutputMuted();
  const audible = playAudio && !outputMuted && media?.type === "video" && media.muted === false;
  // Play it out of the operator's chosen speakers rather than whatever the OS
  // calls "default" - re-applied on every source change, since the route is
  // attached to the element and a fresh src can drop it.
  useRoutedAudio(videoRef, mediaUrl, audible);
  /*
   * Autoplay with sound is refused until the page has been interacted with,
   * and a refused play() leaves the video PAUSED - a black rectangle where the
   * background should be. A projector window nobody has clicked in is exactly
   * that case, so: try it with sound, and if the browser says no, fall back to
   * a muted play (the picture is what matters most) and take the sound back at
   * the first click, key or tap in that window.
   */
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  useEffect(() => {
    const el = videoRef.current;
    if (!el || !mediaUrl || media?.type !== "video") return;
    if (!audible) {
      setAutoplayBlocked(false);
      return;
    }
    let cancelled = false;
    el.muted = false;
    void el.play().catch((err: unknown) => {
      if (cancelled || !videoRef.current) return;
      // Only an autoplay refusal is worth muting for. A file that will not
      // load or decode fails the same way, and silencing the video would be
      // treating a broken source as a policy problem - it stays unmuted so
      // that fixing the file is all it takes.
      const blocked = err instanceof DOMException && err.name === "NotAllowedError";
      if (!blocked) return;
      videoRef.current.muted = true;
      setAutoplayBlocked(true);
      void videoRef.current.play().catch(() => {
        // Nothing left to try - the operator sees a paused frame, not a crash.
      });
    });
    return () => {
      cancelled = true;
    };
  }, [audible, mediaUrl, media?.type]);
  useEffect(() => {
    if (!autoplayBlocked) return;
    const unblock = () => {
      const el = videoRef.current;
      if (el) {
        el.muted = false;
        void el.play().catch(() => undefined);
      }
      setAutoplayBlocked(false);
    };
    const opts = { once: true } as const;
    window.addEventListener("pointerdown", unblock, opts);
    window.addEventListener("keydown", unblock, opts);
    return () => {
      window.removeEventListener("pointerdown", unblock);
      window.removeEventListener("keydown", unblock);
    };
  }, [autoplayBlocked]);
  /*
   * The Audio Mixer's Media meter, measured here and announced.
   *
   * Whichever copy of the slide is audible does the measuring, because it is
   * the only one with anything to measure - every other copy is muted, and a
   * muted element gives an analyser silence. That is why the meter used to
   * sit flat through every video: the sound was coming out of the projector
   * window and the mixer was tapping the operator's muted copy.
   *
   * Being the operator's own Live column is deliberately NOT a condition.
   * That is exactly the copy which does NOT have the sound once a projector
   * window is open, and keying off it was the whole bug.
   */
  useEffect(() => {
    const el = videoRef.current;
    if (!audible || !el) return;
    // Every 80ms rather than every frame: a level meter reads the same to
    // the eye at 12 a second, and this crosses to another window. The tap is
    // asked each time because the sound only exists once the clip has
    // loaded, and changes when the clip does.
    const buf = new Uint8Array(256);
    const timer = setInterval(() => {
      const analyser = levelTap(el);
      if (!analyser) return publishMediaLevel(el.paused ? null : 0);
      publishMediaLevel(peakLevel(analyser, buf));
    }, 80);
    return () => {
      clearInterval(timer);
      publishMediaLevel(null);
    };
  }, [audible]);
  const [shrink, setShrink] = useState(1);
  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const read = () => {
      // clientWidth/Height are the padding box, so they do not move when the
      // padding below changes - which is what keeps this from feeding back on
      // itself once the margins became something the sizing code decides.
      const w = box.clientWidth;
      const h = box.clientHeight;
      setOuterPx((p) =>
        p && Math.abs(p.w - w) < 1 && Math.abs(p.h - h) < 1 ? p : { w, h },
      );
    };
    read();
    const ro = new ResizeObserver(read);
    ro.observe(box);
    return () => ro.disconnect();
  }, []);
  const contentKey = [
    state.slideId, state.sourceLines.join("\n"), state.translationLines.join("\n"),
    state.sectionLabel, t.fontSize, t.fontFamily, t.fontWeight, t.safeMargin,
    JSON.stringify(t.safeMarginEdges ?? null),
    JSON.stringify(t.textFrame ?? null),
    t.displayMode, t.showCaption, JSON.stringify(t.lyricMotion ?? null),
    // A typed size follows the surface's width (DESIGN_WIDTH), so a resized
    // window is new type and has to be measured again from full size.
    outerPx ? `${Math.round(outerPx.w)}x${Math.round(outerPx.h)}` : "",
  ].join("|");
  useLayoutEffect(() => {
    setShrink(1); // content or type changed - re-measure from full size
  }, [contentKey]);
  useLayoutEffect(() => {
    const box = boxRef.current;
    const txt = textRef.current;
    if (!box || !txt || !showText) return;
    const fit = () => {
      const cs = getComputedStyle(box);
      const availH = box.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
      const availW = box.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      if (availH <= 0) return;
      const needH = txt.scrollHeight;
      /*
       * Shrink only, and never by more than 15% per pass.
       *
       * The full availH/needH ratio assumes height scales linearly with font
       * size, and it does not: a smaller font also re-wraps onto fewer lines,
       * so height collapses faster than the ratio predicts and one "exact"
       * step overshoots. Capping the step converges in a few passes and lands
       * just inside the box.
       *
       * This deliberately does not grow to fill leftover space. Wrapping is
       * discrete - a verse might sit on two lines at one size and need three
       * at the next step up - so for a lot of content there is simply no size
       * that fills the box, and a grow pass oscillates between too-small and
       * overflowing forever. Under-fill is handled by the prediction above,
       * not here.
       */
      /*
       * Both axes, not just height.
       *
       * This only ever measured height, so anything too WIDE to wrap - a long
       * unbroken word, a URL, a reference and translation on one line - ran
       * past the safe margin and off the edge of the screen instead of being
       * scaled to fit inside it. Taking the tighter of the two ratios keeps
       * the text inside the margin on all four sides.
       */
      const needW = txt.scrollWidth;
      const overH = needH > availH + 1;
      const overW = availW > 0 && needW > availW + 1;
      if (overH || overW) {
        const ratio = Math.min(overH ? availH / needH : 1, overW ? availW / needW : 1);
        const step = Math.max(ratio, 0.85);
        setShrink((s) => Math.max(0.05, s * step * 0.99));
      }
    };
    fit();
    // Re-fit from scratch when the output surface changes size (window moved
    // to another display, preview pane resized, …).
    const ro = new ResizeObserver(() => setShrink(1));
    ro.observe(box);
    return () => ro.disconnect();
  }, [shrink, contentKey, showText]);
  /*
   * Everything that resizes the type meets here, at the one point that
   * produces the size actually drawn.
   *
   * `shrink` is the fit guard clawing back an overflow; `fontScale` is a
   * deliberate trim carried by the theme (see LiveTheme.fontScale). Folding
   * them into a single multiplier keeps the auto-fit above free to compute the
   * size that fills the box, which is what the measurement is good at, without
   * having to know about either.
   */
  const sizeFactor = (t.fontScale ?? 1) * (shrink < 1 ? shrink : 1);
  const fittedSize =
    Math.abs(sizeFactor - 1) < 0.0005 ? fontSize : `calc(${fontSize} * ${sizeFactor.toFixed(4)})`;

  /*
   * "John 3:16 (KJV)" - which translation is on screen, next to the
   * reference.
   *
   * Composed here rather than baked into the slide's caption on purpose: the
   * caption is also what gets written to live history and handed back to the
   * reference parser when a passage is recalled, and a trailing "(KJV)" would
   * have to be stripped again at every one of those points. songTitle carries
   * the version label for a scripture slide, so the two are joined only at
   * the moment of drawing. It is skipped when the label is already inside the
   * reference, which search hits can be.
   */
  const captionText =
    state.songTitle && !state.sectionLabel.includes(state.songTitle)
      ? `${state.sectionLabel} (${state.songTitle})`
      : state.sectionLabel;

  // The words' entrance, replayed whenever the slide's text changes. Done with
  // the Web Animations API on the existing node rather than by remounting it,
  // so the measuring that sizes the type is left undisturbed.
  const slideKey = `${state.slideId ?? ""}|${state.sourceLines.join("\n")}`;
  useEffect(() => {
    const el = textRef.current;
    const frames = textMotionKeyframes(t.transition);
    if (!el || !frames || state.status !== "live") return;
    // Vifug TV loads the page with ?instant=1: a change shows at once, no fade.
    if (/[?&]instant=1\b/.test(window.location.hash)) return;
    const anim = el.animate(frames, { duration: Math.max(80, t.transitionMs || 300), easing: "cubic-bezier(0.2, 0.7, 0.2, 1)" });
    return () => anim.cancel();
  }, [slideKey, t.transition, t.transitionMs, state.status]);

  return (
    <div translate="no"
      ref={boxRef}
      className="slide-fade"
      style={{
        position: scale ? "relative" : "fixed",
        inset: 0,
        width: "100%",
        height: "100%",
        background: bg,
        display: "flex",
        flexDirection: "column",
        justifyContent: justify,
        alignItems,
        /*
         * Pixels, worked out from the measured box, so a margin means the
         * same fraction of the edge it sits on: percentage padding resolves
         * against width on all four sides, which turned an 8% margin into
         * 14% of the height at the top and another 14% at the bottom.
         *
         * Percentages still cover the first frame, before the box has been
         * measured - wrong by the old amount for one frame, rather than no
         * margin at all.
         */
        padding: outerPx
          ? `${((outerPx.h * margins.top) / 100).toFixed(1)}px ${((outerPx.w * margins.right) / 100).toFixed(1)}px ${((outerPx.h * margins.bottom) / 100).toFixed(1)}px ${((outerPx.w * margins.left) / 100).toFixed(1)}px`
          : `${margins.top}% ${margins.right}% ${margins.bottom}% ${margins.left}%`,
        color: t.textColor,
        fontFamily: t.fontFamily || "var(--font-lyric)",
        fontWeight: t.fontWeight,
        textTransform: t.textCase === "upper" ? "uppercase" : undefined,
        textAlign: align,
        // @ts-expect-error css var
        "--tr-ms": `${t.transitionMs}ms`,
        overflow: "hidden",
        boxSizing: "border-box",
        ...(scale ? { containerType: "size" } : {}),
      }}
    >
      {/* background media (image/video) - sits behind lyrics + scrim */}
      {media && media.type === "image" && mediaUrl && (
        <img
          src={mediaUrl}
          alt=""
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: media.fit === "fill" ? "fill" : media.fit === "contain" ? "contain" : "cover",
            filter: colorFilterCss(media.colorFilter),
            pointerEvents: "none",
          }}
        />
      )}
      {media && media.type === "video" && mediaUrl && (
        <video
          ref={videoRef}
          src={mediaUrl}
          autoPlay
          muted={!audible || autoplayBlocked}
          playsInline
          loop={media.loop}
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: media.fit === "fill" ? "fill" : media.fit === "contain" ? "contain" : "cover",
            filter: colorFilterCss(media.colorFilter),
            pointerEvents: "none",
          }}
        />
      )}

      {/* scrim */}
      {t.overlayScrim > 0 && state.status !== "blank" && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            background: `rgba(0,0,0,${t.overlayScrim / 100})`,
            pointerEvents: "none",
          }}
        />
      )}

      {/* The theme's own pictures, videos and cameras, behind the words. */}
      {state.status !== "blank" && <ThemeLayers layers={t.layers} front={false} />}

      {showText && !vl && (
        <div
          ref={textRef}
          style={{
            position: "relative",
            width: "100%",
            maxWidth: "100%",
            // lower_third_bg draws a backdrop bar behind the text band
            ...(t.displayMode === "lower_third_bg"
              ? { background: t.bgColor, padding: "0.5em 0.8em", borderRadius: "0.15em" }
              : {}),
            // A bar of the theme's own, whatever the display mode: the backdrop
            // of a lower third designed in the theme designer.
            ...(t.textBar
              ? { background: barBackground(t.textBar), padding: "0.35em 0.7em", borderRadius: `${t.textBar.radius / 100}em`, boxSizing: "border-box" as const }
              : {}),
          }}
        >
          {/* Scripture reference ABOVE the verse \u2014 the classic projection layout */}
          {t.showCaption && state.sectionLabel && (
            <div
              style={{
                // The space the operator set under the reference, in verse
                // sizes; otherwise the usual gap below the reference.
                marginBottom: captionGapRatio(t) != null ? `calc(${fittedSize} * ${captionGapRatio(t)})` : "0.45em",
                fontSize: `calc(${fittedSize} * ${captionRatio(t)})`,
                fontWeight: 700,
                letterSpacing: "0.02em",
                color: t.captionColor || "#f4c025",
                ...outlineStyle(t, designK ?? 1),
              }}
            >
              {captionText}
            </div>
          )}
          <div
            style={{
              fontSize: fittedSize,
              lineHeight,
              ...outlineStyle(t, designK ?? 1),
              whiteSpace: "pre-wrap",
              wordBreak: "break-word",
            }}
          >
            {lm && state.status === "live" && !state.sourceRuns?.length && (() => {
              /*
               * Lyric animation: each word its own span, so it can arrive on
               * its own and the key word can be bigger. Keyed by the slide, so
               * a new slide remounts the words and plays them again. A slide
               * with its own formatting is drawn as written instead.
               */
              const instant = typeof window !== "undefined" && /[?&]instant=1\b/.test(window.location.hash);
              const total = state.sourceLines.reduce((n, l) => n + l.split(/\s+/).filter(Boolean).length, 0);
              const step = wordStep(lm, total);
              let n = 0;
              return (
                <>
                  <style>{LYRIC_MOTION_CSS}</style>
                  {state.sourceLines.map((line, i) => {
                    const words = line.split(/\s+/).filter(Boolean);
                    if (!words.length) return <div key={`${slideKey}|${i}`}>{"\u00A0"}</div>;
                    return (
                      <div key={`${slideKey}|${i}`}>
                        {words.map((w, j) => {
                          const big = keyWords[i] === j;
                          const anim = instant ? undefined : wordAnimation(lm, n++, step);
                          return (
                            <span key={j}>
                              {j > 0 && " "}
                              <span
                                className="vlm-w"
                                style={{
                                  display: "inline-block",
                                  animation: anim,
                                  ...(big ? { fontSize: `${lm.size}em`, fontWeight: 800, lineHeight: 1, color: lm.color ?? undefined } : {}),
                                }}
                              >
                                {w}
                              </span>
                            </span>
                          );
                        })}
                      </div>
                    );
                  })}
                </>
              );
            })()}
            {!(lm && state.status === "live" && !state.sourceRuns?.length) && state.sourceLines.map((line, i) => {
              // Formatted runs when the slide has any, plain text otherwise.
              // Runs are matched to lines by index, and a line without them
              // still renders - a mismatch degrades to plain rather than
              // dropping words off the screen mid-service.
              const runs = state.sourceRuns?.[i];
              if (!runs || runs.length === 0) return <div key={i}>{line || "\u00A0"}</div>;
              return (
                <div key={i}>
                  {runs.map((run, j) => (
                    <span key={j} style={runStyle(run)}>
                      {run.text}
                    </span>
                  ))}
                </div>
              );
            })}
          </div>
          {state.translationLines.length > 0 && (
            <div
              style={{
                marginTop: "0.5em",
                fontSize: `calc(${fittedSize} * 0.7)`,
                color: t.translationColor || undefined,
                opacity: t.translationColor ? 1 : 0.78,
                lineHeight: trLineHeight,
                ...outlineStyle(t, designK ?? 1),
                whiteSpace: "pre-wrap",
                wordBreak: "break-word",
              }}
            >
              {state.translationLines.map((line, i) => (
                <div key={i}>{line || "\u00A0"}</div>
              ))}
            </div>
          )}
        </div>
      )}
      {vl && <VLyricsStage state={state} look={t.vlyrics!} />}
      {/* ...and the ones the theme puts over the words (a logo, a frame). */}
      {state.status !== "blank" && <ThemeLayers layers={t.layers} front />}
    </div>
  );
}
