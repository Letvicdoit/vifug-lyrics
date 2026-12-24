/**
 * Lyric animation: words that arrive one after another, and key words drawn
 * bigger than the rest, as a lyric video does.
 *
 * It sits on top of the theme's ordinary entrance (LiveTheme.transition),
 * which moves the whole block; this moves the words inside it. Stored on the
 * theme as JSON in `themes.lyric_motion`.
 */

export type LyricMotionStyle = "none" | "word" | "pop" | "rise" | "type";

export type LyricMotion = {
  /** How each word arrives. "none" = all at once. */
  style: LyricMotionStyle;
  /** Make the key word of each line bigger. */
  emphasis: boolean;
  /** How much bigger the key word is, 1.1 to 1.8. */
  size: number;
  /** Colour of the key word; null = the same as the other words. */
  color: string | null;
  /** Time between one word and the next, in ms. */
  stepMs: number;
};

export const DEFAULT_LYRIC_MOTION: LyricMotion = { style: "word", emphasis: true, size: 1.35, color: null, stepMs: 110 };

export const LYRIC_MOTION_STYLES: { id: LyricMotionStyle; label: string }[] = [
  { id: "none", label: "All at once" },
  { id: "word", label: "Word by word" },
  { id: "pop", label: "Pop in" },
  { id: "rise", label: "Rise and focus" },
  { id: "type", label: "Typewriter" },
];

export function parseLyricMotion(raw: unknown): LyricMotion | null {
  try {
    const v = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!v || typeof v !== "object") return null;
    const o = v as Partial<LyricMotion>;
    const style = LYRIC_MOTION_STYLES.some((s) => s.id === o.style) ? (o.style as LyricMotionStyle) : "none";
    const emphasis = !!o.emphasis;
    if (style === "none" && !emphasis) return null;
    return {
      style,
      emphasis,
      size: Math.min(1.8, Math.max(1.1, Number(o.size) || DEFAULT_LYRIC_MOTION.size)),
      color: typeof o.color === "string" && o.color ? o.color : null,
      stepMs: Math.min(400, Math.max(30, Number(o.stepMs) || DEFAULT_LYRIC_MOTION.stepMs)),
    };
  } catch {
    return null;
  }
}

/** Short words that never carry a line, in the languages the app is mostly sung in. */
export const STOP = new Set(
  (
    "a an the and or but nor so yet of to in on at by for with from into onto upon over under as is am are was were be been being " +
    "i me my mine you your yours he him his she her hers it its we us our ours they them their theirs this that these those " +
    "will shall can could would should may might must do does did have has had not no yes oh o let all there here when then " +
    "who what which whom whose how why where than too very just only also ever even every some any more most such own same " +
    "el la los las un una y o de del en con por para que es mi tu su le les et du des au aux je tu il nous vous ils est"
  ).split(" "),
);

export const clean = (w: string) => w.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");

/**
 * Which word of a line is drawn bigger, as an index into the line's words
 * (split on whitespace), or -1 for none.
 *
 * The longest word that is not a filler word, the later one on a tie. Long
 * content words ("Hallelujah", "everlasting", "grace") are the ones a lyric
 * video would make big. A one-word line is left alone: it is already the
 * only thing on its line.
 */
export function keyWordIndex(line: string): number {
  const words = line.split(/\s+/).filter(Boolean);
  if (words.length < 2) return -1;
  let best = -1;
  let bestLen = 0;
  words.forEach((w, i) => {
    const c = clean(w);
    if (c.length < 3 || STOP.has(c)) return;
    if (c.length >= bestLen) {
      best = i;
      bestLen = c.length;
    }
  });
  return best;
}

/**
 * Time between words, shortened on a long slide so the last word is never
 * more than about two and a half seconds behind the first.
 */
export function wordStep(m: LyricMotion, totalWords: number): number {
  if (totalWords <= 1) return m.stepMs;
  return Math.max(20, Math.min(m.stepMs, 2500 / (totalWords - 1)));
}

/** CSS keyframes for each style; injected once by the renderer. */
export const LYRIC_MOTION_CSS = `
@keyframes vlm-word { from { opacity: 0; transform: translateY(0.25em); } to { opacity: 1; transform: none; } }
@keyframes vlm-pop { 0% { opacity: 0; transform: scale(0.3); } 65% { opacity: 1; transform: scale(1.14); } 100% { opacity: 1; transform: none; } }
@keyframes vlm-rise { from { opacity: 0; transform: translateY(0.7em); filter: blur(6px); } to { opacity: 1; transform: none; filter: blur(0); } }
@keyframes vlm-type { from { opacity: 0; } to { opacity: 1; } }
/* No prefers-reduced-motion rule: the words move because the operator chose lyric animation for the audience screen, not because of the operator computer's own setting. */
`;

/** The CSS animation for one word, by its place among the slide's words. */
export function wordAnimation(m: LyricMotion, index: number, step: number): string | undefined {
  if (m.style === "none") return undefined;
  const dur = m.style === "type" ? 1 : m.style === "pop" ? 420 : 480;
  const ease = m.style === "type" ? "steps(1, end)" : "cubic-bezier(0.2, 0.7, 0.2, 1)";
  return `vlm-${m.style} ${dur}ms ${ease} ${Math.round(index * step)}ms both`;
}
