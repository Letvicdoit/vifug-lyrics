/*
 * Ready-made broadcast templates, drawn by the app itself (no picture files):
 *
 *  - Band templates dress the lower third: a shaped panel (rounded, slanted,
 *    faded or outlined) with a small tag such as "BIBLE READING" on its edge.
 *  - Frame templates are a side-by-side style: a coloured backdrop, the
 *    camera in a small rounded box or circle, and the words in a large
 *    bordered box beside it.
 *
 * Every number is a percent of the box it sits in, so a template looks the
 * same on the projector, the stream and the operator's thumbnail.
 */

export type BandTemplate = {
  id: string;
  label: string;
  /** The panel's paint: a colour or a CSS gradient. */
  fill: string;
  /** The words' colour on it. */
  text: string;
  /** The reference's colour on it. */
  ref: string;
  /** The tag's colours. */
  tagBg: string;
  tagFg: string;
  /** Corner rounding, in percent of the band's height. */
  radius: number;
  /** Slanted ends, in degrees. */
  skew?: number;
  /** A line round the panel. */
  border?: string;
  /** Corner brackets instead of a full outline. */
  brackets?: string;
  /** A bar of colour along the bottom (or set slightly below and behind). */
  underline?: { color: string; behind?: boolean };
  /** A small block of colour in the bottom-left corner. */
  corner?: string;
  /** Fades out to the right, over the video. */
  fade?: boolean;
  /** A soft second panel offset behind it. */
  shadow?: string;
  /** What the tag says on a verse until another is typed (default "Bible reading"). */
  tagWord?: string;
  /** The tag sits square on the panel's top-left corner, its letters spaced wide. */
  tagFlush?: boolean;
};

export const BAND_TEMPLATES: BandTemplate[] = [
  { id: "band-blue", label: "Blue", fill: "#3f74c4", text: "#ffffff", ref: "#ffffff", tagBg: "#f0a43a", tagFg: "#1a1206", radius: 14 },
  { id: "band-sand", label: "Sand", fill: "#c8a46c", text: "#ffffff", ref: "#fff7e6", tagBg: "#4a3a22", tagFg: "#f6e7c8", radius: 14 },
  { id: "band-slate", label: "Slate", fill: "#4a4b4f", text: "#ffffff", ref: "#e6e6e6", tagBg: "#d9d9d9", tagFg: "#222222", radius: 14 },
  { id: "band-paper", label: "Paper", fill: "#ececec", text: "#1b1b1f", ref: "#3b3b44", tagBg: "#121214", tagFg: "#ffffff", radius: 14, border: "#b9b9bd" },
  { id: "band-coral", label: "Coral", fill: "#ee7474", text: "#ffffff", ref: "#fff1ec", tagBg: "#ffffff", tagFg: "#b83a3a", radius: 12, corner: "#f2b33d" },
  { id: "band-mint", label: "Mint", fill: "linear-gradient(90deg, #22b2a6 0%, #a6df86 100%)", text: "#ffffff", ref: "#f2fff2", tagBg: "#0e5a54", tagFg: "#ffffff", radius: 14 },
  { id: "band-candy", label: "Candy", fill: "linear-gradient(90deg, #f06b98 0%, #a473ef 100%)", text: "#ffffff", ref: "#fff0fb", tagBg: "#ffffff", tagFg: "#8b3fb8", radius: 16 },
  { id: "band-navy", label: "Navy fade", fill: "linear-gradient(90deg, #0d1f5c 0%, #102a78 55%, rgba(16,42,120,0) 100%)", text: "#ffffff", ref: "#f2c94c", tagBg: "#f2c94c", tagFg: "#0d1f5c", radius: 0, underline: { color: "#e2b740" }, fade: true },
  { id: "band-crimson", label: "Crimson", fill: "#94103d", text: "#ffffff", ref: "#ffd6e2", tagBg: "#ffffff", tagFg: "#94103d", radius: 0, skew: -12, shadow: "rgba(255,255,255,0.35)" },
  { id: "band-bracket", label: "Brackets", fill: "rgba(255,255,255,0.94)", text: "#14213d", ref: "#1f5fbf", tagBg: "#1f5fbf", tagFg: "#ffffff", radius: 0, brackets: "#1f5fbf", skew: -8 },
  { id: "band-teal", label: "Teal", fill: "#14a0ad", text: "#ffffff", ref: "#e6fbff", tagBg: "#0b4f56", tagFg: "#ffffff", radius: 0, skew: -14 },
  { id: "band-scripture", label: "Scripture red", fill: "#d91a21", text: "#ffffff", ref: "#ffffff", tagBg: "#ffffff", tagFg: "#141414", radius: 0, tagWord: "Scripture", tagFlush: true },
  { id: "band-gold", label: "Charcoal gold", fill: "#3a3b3e", text: "#ffffff", ref: "#f2c14e", tagBg: "#f2c14e", tagFg: "#2a2a2a", radius: 10, underline: { color: "#e7b33a", behind: true } },
];

export const bandTemplateOf = (id: string | null | undefined): BandTemplate | null =>
  (id && BAND_TEMPLATES.find((t) => t.id === id)) || null;

/**
 * The tag on a band: the one typed, or for a verse the template's own word
 * ("Bible reading" unless it has one) until one is typed. Empty hides it.
 */
export function bandTagText(label: string | null | undefined, isBible: boolean, word = "Bible reading"): string {
  if (label === undefined) return isBible ? word : "";
  return (label ?? "").trim();
}

export type Box = { x: number; y: number; w: number; h: number };

export type FrameTemplate = {
  id: string;
  label: string;
  /** The backdrop: colours and glows. */
  bg: string;
  /** The camera's box, and whether it is round. */
  cam: Box;
  circle?: boolean;
  /** The words' box. */
  text: Box;
  /** The outline of both boxes. */
  border: string;
  /** A thin line from the camera to the words' box. */
  link?: boolean;
};

const CAM_L: Box = { x: 2.5, y: 31, w: 15.5, h: 37 };
const CAM_TL: Box = { x: 2.5, y: 12, w: 15.5, h: 37 };
const TEXT_R: Box = { x: 21, y: 9, w: 76, h: 82 };
/** Round in a 16:9 frame: its height in percent is 16/9 of its width. */
const CIRCLE_L: Box = { x: 2.5, y: 34, w: 18, h: 32 };
const TEXT_RC: Box = { x: 23, y: 9, w: 74, h: 82 };

export const FRAME_TEMPLATES: FrameTemplate[] = [
  {
    id: "frame-night",
    label: "Night",
    bg: "radial-gradient(60% 80% at 85% 15%, rgba(214,40,90,0.55), transparent 70%), radial-gradient(50% 60% at 10% 90%, rgba(90,40,160,0.5), transparent 70%), #120f24",
    cam: CAM_L,
    text: TEXT_R,
    border: "#d9ccff",
    link: true,
  },
  {
    id: "frame-gold",
    label: "Gold",
    bg: "radial-gradient(70% 90% at 30% 10%, #f0dc8a, transparent 70%), linear-gradient(160deg, #cdb35c 0%, #6b5a2a 60%, #2b2414 100%)",
    cam: CAM_TL,
    text: TEXT_R,
    border: "#ffffff",
  },
  {
    id: "frame-ember",
    label: "Ember",
    bg: "radial-gradient(55% 75% at 50% 55%, #e0201c, rgba(120,8,8,0.9) 60%, #120202 100%)",
    cam: CAM_TL,
    text: TEXT_R,
    border: "#ffffff",
  },
  {
    id: "frame-violet",
    label: "Violet",
    bg: "radial-gradient(50% 70% at 90% 10%, rgba(240,80,160,0.85), transparent 70%), linear-gradient(135deg, #1a0a55 0%, #3a1590 60%, #22105e 100%)",
    cam: CAM_TL,
    text: TEXT_R,
    border: "#ffffff",
  },
  {
    id: "frame-sunset",
    label: "Sunset",
    bg: "linear-gradient(135deg, #167272 0%, #3f8f7a 40%, #d6832c 100%)",
    cam: CAM_TL,
    text: TEXT_R,
    border: "#ffffff",
  },
  {
    id: "frame-forest",
    label: "Forest",
    bg: "radial-gradient(60% 80% at 80% 20%, #63c86f, transparent 70%), linear-gradient(135deg, #0c5a31 0%, #138a45 100%)",
    cam: CAM_TL,
    text: TEXT_R,
    border: "#ffffff",
  },
  {
    id: "frame-sky",
    label: "Sky",
    bg: "linear-gradient(135deg, #f7c843 0%, #f5a83a 30%, #3f8fe0 70%, #2a5fb8 100%)",
    cam: { x: 82, y: 12, w: 15.5, h: 37 },
    text: { x: 3, y: 9, w: 76, h: 82 },
    border: "#ffffff",
  },
  {
    id: "frame-pine",
    label: "Pine circle",
    bg: "radial-gradient(60% 80% at 75% 25%, #1c6b46, transparent 70%), #0a3322",
    cam: CIRCLE_L,
    circle: true,
    text: TEXT_RC,
    border: "#ead25a",
  },
  {
    id: "frame-berry",
    label: "Berry circle",
    bg: "radial-gradient(60% 80% at 80% 20%, #a1185f, transparent 70%), linear-gradient(135deg, #3d0a2c 0%, #5c1240 100%)",
    cam: CIRCLE_L,
    circle: true,
    text: TEXT_RC,
    border: "#ead25a",
  },
  {
    id: "frame-onyx",
    label: "Onyx circle",
    bg: "radial-gradient(60% 80% at 80% 20%, #2d2d33, transparent 70%), #0c0c0e",
    cam: CIRCLE_L,
    circle: true,
    text: TEXT_RC,
    border: "#ead25a",
  },
];

export const frameTemplateOf = (id: string | null | undefined): FrameTemplate | null =>
  (id && FRAME_TEMPLATES.find((t) => t.id === id)) || null;

const mirror = (b: Box): Box => ({ ...b, x: 100 - b.x - b.w });

/**
 * Where a frame template puts the camera and the words. The operator's side
 * wins: a template made with the camera on the left is mirrored when the
 * camera is asked for on the right, and the other way round.
 */
export function frameBoxes(t: FrameTemplate, side?: "left" | "right" | null): { cam: Box; text: Box } {
  const camLeft = t.cam.x + t.cam.w / 2 < 50;
  const flip = side ? (side === "left") !== camLeft : false;
  return flip ? { cam: mirror(t.cam), text: mirror(t.text) } : { cam: t.cam, text: t.text };
}
