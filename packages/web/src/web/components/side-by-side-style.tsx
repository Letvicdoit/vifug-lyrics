import type { ReactNode } from "react";
import { useRef, useState } from "react";
import { ImageIcon, Loader2, Upload } from "lucide-react";
import type { CaptureShape, LiveCapture, PipBox, TextFrame } from "../lib/live-bus";
import { useMedia, useUploadMedia } from "../hooks/use-media";
import { useMediaUrl } from "../hooks/use-media-url";
import { useBibleManifest, versionAbbr } from "../hooks/use-bible";
import { OverlaySlider } from "./overlay-controls";
import { FRAME_TEMPLATES, frameBoxes, frameTemplateOf } from "../lib/capture-templates";

/*
 * How "Side by side" looks: which style, which side the video sits on, how
 * much of the width it takes, the colours and the bar text. The same controls
 * show in the capture picker (before cueing) and in the Capture tab's
 * settings (while it is cued or live), and PipMock draws a small, faithful
 * picture of the result for the picker's preview.
 */

export type PipLook = Pick<
  NonNullable<LiveCapture>,
  | "pipVideoSide"
  | "pipVideoWidth"
  | "pipClean"
  | "pipBroadcast"
  | "pipAccent"
  | "pipTopText"
  | "pipBottomText"
  | "pipRefAlign"
  | "pipRefPos"
  | "pipBgColor"
  | "pipBgImage"
  | "pipVideoBox"
  | "pipTextBox"
  | "pipCorner"
  | "pipCornerSize"
  | "pipCornerShape"
  | "pipFrame"
  | "pipCornerBox"
  | "pipCards"
  | "pipTemplate"
  | "pipSecondVersion"
  | "brandLogo"
  | "brandLogoBox"
  | "brandLogo2"
  | "brandLogo2Box"
  | "brandTag"
  | "brandTagColor"
  | "brandTagBox"
>;

export type PipStyle = "split" | "clean" | "broadcast" | "corner" | "cards" | "frames";

export const pipStyleOf = (l: PipLook): PipStyle =>
  l.pipCorner ? "corner" : frameTemplateOf(l.pipTemplate) ? "frames" : l.pipCards ? "cards" : l.pipBroadcast ? "broadcast" : l.pipClean ? "clean" : "split";
/** What a style button sets: that style on, every other off. */
export const pipStylePatch = (id: PipStyle, l: PipLook): Partial<PipLook> => ({
  pipBroadcast: id === "broadcast",
  pipClean: id === "clean",
  pipCards: id === "cards",
  pipCorner: id === "corner" ? (l.pipCorner ?? "br") : null,
  pipTemplate: id === "frames" ? (frameTemplateOf(l.pipTemplate)?.id ?? FRAME_TEMPLATES[0]!.id) : null,
});
/** The defaults capture-stage.tsx uses, so the controls show what is on screen. */
export const pipSideOf = (l: PipLook) => l.pipVideoSide ?? (pipStyleOf(l) === "clean" ? "right" : "left");
export const pipWidthOf = (l: PipLook) => Math.min(0.8, Math.max(0.2, l.pipVideoWidth ?? (pipStyleOf(l) === "clean" ? 0.4 : 0.5)));

/** Placed by hand: the video and the words where the operator dragged them. */
export const pipIsFree = (l: PipLook) => !l.pipCorner && !!(l.pipVideoBox || l.pipTextBox);

/* ---- Logo and tag: on top of any side-by-side style ---- */

export type ExtraCorner = "tl" | "tr" | "bl" | "br";
const LOGO_W = 10;
const LOGO_H = 14;
const TAG_W = 20;
const TAG_H = 7;
/** A box in a corner, a small margin in from the edges. */
export function extraBoxAt(which: "logo" | "logo2" | "tag", c: ExtraCorner): PipBox {
  const w = which === "tag" ? TAG_W : LOGO_W;
  const h = which === "tag" ? TAG_H : LOGO_H;
  return { x: c.endsWith("r") ? 97 - w : 3, y: c.startsWith("b") ? 96 - h : 4, w, h };
}
export const logoBoxOf = (l: BrandLook): PipBox => l.brandLogoBox ?? extraBoxAt("logo", "tr");
export const logo2BoxOf = (l: BrandLook): PipBox => l.brandLogo2Box ?? extraBoxAt("logo2", "tl");
export const tagBoxOf = (l: BrandLook): PipBox => l.brandTagBox ?? extraBoxAt("tag", "tl");
/** The corner a box sits nearest, to light up the matching button. */
const cornerOfBox = (b: PipBox): ExtraCorner => `${b.y + b.h / 2 < 50 ? "t" : "b"}${b.x + b.w / 2 < 50 ? "l" : "r"}` as ExtraCorner;

/* ---- Corner: the words full screen, the video in a corner, clear of them ---- */

export type CornerShape = NonNullable<PipLook["pipCornerShape"]>;
export const CORNER_SHAPES: { id: CornerShape; label: string; ratio: number }[] = [
  { id: "wide", label: "Wide", ratio: 16 / 9 },
  { id: "square", label: "Square", ratio: 1 },
  { id: "circle", label: "Circle", ratio: 1 },
  { id: "tall", label: "Tall", ratio: 3 / 4 },
];
export const CORNERS = [
  { id: "tl", label: "Top left" },
  { id: "tr", label: "Top right" },
  { id: "bl", label: "Bottom left" },
  { id: "br", label: "Bottom right" },
] as const;
export const cornerSizeOf = (l: PipLook) => Math.min(0.5, Math.max(0.15, l.pipCornerSize ?? 0.3));
export const cornerShapeOf = (l: PipLook): CornerShape => l.pipCornerShape ?? "wide";

/** The capture's shape for the corner: the chosen outline, keeping its own zoom and pan. */
export function cornerVideoShape(l: PipLook, own?: CaptureShape | null): CaptureShape {
  const s = cornerShapeOf(l);
  const aspect = s === "wide" ? "16:9" : s === "tall" ? "custom" : "1:1";
  return { ...own, aspect, ratio: s === "tall" ? 3 / 4 : undefined, fit: "cover", radius: s === "circle" ? 50 : 6 };
}

/** Nearest corner to a point given in percent of the frame. */
export function nearestCorner(cx: number, cy: number): NonNullable<PipLook["pipCorner"]> {
  return `${cy < 50 ? "t" : "b"}${cx < 50 ? "l" : "r"}` as NonNullable<PipLook["pipCorner"]>;
}

/**
 * Where the video goes, and the box the words get so the video never covers
 * them: the theme's own text box, cut back either beside the video or above
 * (below) it, whichever leaves the words more room. Percent of a 16:9 frame.
 */
export function cornerLayout(l: PipLook, frame?: TextFrame | null): { video: PipBox; text: TextFrame } {
  const corner = l.pipCorner ?? "br";
  const ratio = CORNER_SHAPES.find((c) => c.id === cornerShapeOf(l))!.ratio;
  const m = 3;
  const gap = 2;
  let w = cornerSizeOf(l) * 100;
  let h = (w * (16 / 9)) / ratio;
  if (h > 60) {
    h = 60;
    w = (h * ratio * 9) / 16;
  }
  const right = corner.endsWith("r");
  const bottom = corner.startsWith("b");
  // Dragged somewhere of its own, or tucked into the chosen corner.
  const own = l.pipCornerBox;
  const video = own
    ? { x: Math.min(100 - w, Math.max(0, own.x)), y: Math.min(100 - h, Math.max(0, own.y)), w, h }
    : { x: right ? 100 - m - w : m, y: bottom ? 100 - m - h : m, w, h };
  const f = frame ?? { x: 8, y: 8, w: 84, h: 84 };
  const overlaps = video.x < f.x + f.w && video.x + w > f.x && video.y < f.y + f.h && video.y + h > f.y;
  if (!overlaps) return { video, text: f };
  // The four clear strips of the text box round the video: left, right,
  // above, below. The words take the roomiest, favouring above and below a
  // little because long lines read better than a tall narrow column.
  const fr = f.x + f.w;
  const fb = f.y + f.h;
  const options = [
    { box: { x: f.x, y: f.y, w: video.x - gap - f.x, h: f.h }, bias: 1 },
    { box: { x: video.x + w + gap, y: f.y, w: fr - (video.x + w + gap), h: f.h }, bias: 1 },
    { box: { x: f.x, y: f.y, w: f.w, h: video.y - gap - f.y }, bias: 1 / 0.85 },
    { box: { x: f.x, y: video.y + h + gap, w: f.w, h: fb - (video.y + h + gap) }, bias: 1 / 0.85 },
  ].filter((o) => o.box.w >= 10 && o.box.h >= 10);
  if (!options.length) return { video, text: f };
  options.sort((a, b) => b.box.w * b.box.h * b.bias - a.box.w * a.box.h * a.bias);
  return { video, text: options[0]!.box };
}
/** Where the two boxes are: the ones dragged, else where the style's side and width put them. */
export function pipBoxesOf(l: PipLook): { video: PipBox; text: PipBox } {
  const w = pipWidthOf(l) * 100;
  const left = pipSideOf(l) === "left";
  // Slide cards leave a band along the top for the logos, as a broadcast frame does.
  const top = pipStyleOf(l) === "cards" ? 20 : 12;
  const tall = pipStyleOf(l) === "cards" ? 72 : 76;
  const video = l.pipVideoBox ?? { x: left ? 3 : 97 - w, y: top, w: w - 3, h: tall };
  const text = l.pipTextBox ?? { x: left ? w + 3 : 3, y: top, w: 94 - w, h: tall };
  return { video, text };
}

/**
 * Slide cards: where each card goes in the words' box. A card is a 16:9 slide,
 * so in a 16:9 frame its height in percent equals its width; the cards stack
 * with a small gap, as large as the box allows, centred in it.
 */
export function cardBoxes(box: PipBox, count: number, gap = 2): PipBox[] {
  const n = Math.max(1, count);
  const size = Math.max(0, Math.min(box.w, (box.h - gap * (n - 1)) / n));
  const total = size * n + gap * (n - 1);
  const top = box.y + (box.h - total) / 2;
  const left = box.x + (box.w - size) / 2;
  return Array.from({ length: n }, (_, i) => ({ x: left, y: top + i * (size + gap), w: size, h: size }));
}

const STYLES: { id: PipStyle; label: string; hint: string }[] = [
  { id: "corner", label: "Corner", hint: "The words keep the full screen and the video sits in a corner, in any shape, without covering them" },
  { id: "split", label: "Split", hint: "Video and words share the screen, edge to edge" },
  { id: "clean", label: "Clean card", hint: "Words on a card, video inset beside them, Bible reference under the verse" },
  { id: "broadcast", label: "Broadcast", hint: "Framed video with coloured bars and your text at top and bottom" },
  { id: "frames", label: "Frames", hint: "Ready-made frames: a coloured backdrop, the camera in a small box or circle, the words in a large bordered box" },
  { id: "cards", label: "Slide cards", hint: "The video beside the slide as the main screen shows it, or two slides stacked: the verse in two translations" },
];

const ACCENTS = ["#1d4ed8", "#b91c1c", "#047857", "#7c3aed", "#c2410c", "#0f172a"];
const BACKGROUNDS = ["#0b0b0d", "#111827", "#1e1b4b", "#14532d", "#3f1d1d", "#ffffff"];

const pill = (on: boolean) =>
  `flex-1 min-h-8 rounded-md border px-2 text-[12px] transition-colors ${
    on
      ? "border-[var(--v-accent)] bg-[var(--v-accent-soft)] text-[var(--v-accent)]"
      : "border-[var(--v-border)] hover:bg-[var(--v-surface-3)]"
  }`;
const input =
  "w-full rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-2 py-1.5 text-xs outline-none focus:border-[var(--v-accent)]";
const heading = "text-[12px] font-medium text-[var(--v-text-faint)]";

/** A titled part of a settings panel, set off from the part above by a rule. */
export function Rule({ title }: { title: string }) {
  return <p className="border-t border-[var(--v-border)] pt-3 text-[11px] font-semibold uppercase tracking-wide text-[var(--v-text-faint)]">{title}</p>;
}

export function SideBySideStyle({ look, onChange }: { look: PipLook; onChange: (patch: Partial<PipLook>) => void }) {
  const style = pipStyleOf(look);
  const side = pipSideOf(look);
  const width = Math.round(pipWidthOf(look) * 100);

  return (
    <div className="space-y-3">
      <fieldset>
        <legend className={`${heading} mb-1.5`}>Style</legend>
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
          {STYLES.map((s) => (
            <button
              key={s.id}
              type="button"
              aria-pressed={style === s.id}
              title={s.hint}
              onClick={() => onChange(pipStylePatch(s.id, look))}
              className={`rounded-md border p-1.5 text-left text-[12px] transition-colors ${
                style === s.id
                  ? "border-[var(--v-accent)] bg-[var(--v-accent-soft)] text-[var(--v-accent)]"
                  : "border-[var(--v-border)] hover:bg-[var(--v-surface-3)]"
              }`}
            >
              <span className="relative block aspect-video overflow-hidden rounded-sm border border-white/10" aria-hidden="true">
                <PipMock look={{ ...look, ...pipStylePatch(s.id, look) }} tiny />
              </span>
              <span className="mt-1 block font-medium">{s.label}</span>
            </button>
          ))}
        </div>
        <p className="mt-1 text-[11px] text-[var(--v-text-faint)]">{STYLES.find((s) => s.id === style)?.hint}.</p>
      </fieldset>

      {style === "frames" && (
        <fieldset>
          <legend className={`${heading} mb-1.5`}>Frame</legend>
          <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5">
            {FRAME_TEMPLATES.map((t) => (
              <button
                key={t.id}
                type="button"
                aria-pressed={look.pipTemplate === t.id}
                title={t.label}
                onClick={() => onChange({ pipTemplate: t.id })}
                className={`rounded-md border p-1 text-left text-[11px] transition-colors ${
                  look.pipTemplate === t.id ? "border-[var(--v-accent)] bg-[var(--v-accent-soft)] text-[var(--v-accent)]" : "border-[var(--v-border)] hover:bg-[var(--v-surface-3)]"
                }`}
              >
                <span className="relative block aspect-video overflow-hidden rounded-sm" aria-hidden="true">
                  <PipMock look={{ ...look, pipTemplate: t.id }} tiny />
                </span>
                <span className="mt-0.5 block truncate">{t.label}</span>
              </button>
            ))}
          </div>
        </fieldset>
      )}

      <Rule title="Video" />
      {style === "corner" && <CornerControls look={look} onChange={onChange} />}

      {style !== "corner" && (
      <>
      <fieldset>
        <legend className={`${heading} mb-1.5`}>Video on the</legend>
        <div className="flex gap-1.5">
          {(["left", "right"] as const).map((s) => (
            <button key={s} type="button" aria-pressed={side === s} onClick={() => onChange({ pipVideoSide: s })} className={pill(side === s)}>
              {s === "left" ? "Left" : "Right"}
            </button>
          ))}
        </div>
      </fieldset>

      {style !== "frames" && <OverlaySlider label="Video width" min={20} max={80} value={width} onChange={(v) => onChange({ pipVideoWidth: v / 100 })} />}
      </>
      )}

      <Rule title="Background" />
      {style !== "corner" && style !== "broadcast" && style !== "frames" && (
        <Swatches
          label={style === "split" ? "Behind the words" : style === "cards" ? "Background colour" : "Card colour"}
          value={look.pipBgColor ?? null}
          colours={BACKGROUNDS}
          fallback={style === "split" ? "Theme" : "#0b0b0d"}
          onChange={(c) => onChange({ pipBgColor: c ?? undefined })}
        />
      )}

      <BackgroundPicture value={look.pipBgImage ?? null} onChange={(url) => onChange({ pipBgImage: url })} />

      <Rule title="Logo and tag" />
      <LogoAndTag look={look} onChange={onChange} />

      {style !== "corner" && style !== "frames" && <Rule title="Words" />}
      {style !== "corner" && style !== "frames" && (
      <div>
        <p className={heading}>Placement</p>
        {pipIsFree(look) ? (
          <div className="mt-1 flex flex-wrap items-center gap-2 text-[12px] text-[var(--v-text-faint)]">
            <span className="min-w-0 flex-1">The video and the words are where you dragged them.</span>
            <button
              type="button"
              onClick={() => onChange({ pipVideoBox: null, pipTextBox: null })}
              className="min-h-8 rounded-md border border-[var(--v-border)] px-2.5 text-[12px] text-[var(--v-text)] hover:bg-[var(--v-surface-3)]"
            >
              Put them back
            </button>
          </div>
        ) : (
          <p className="mt-1 text-[12px] text-[var(--v-text-faint)]">
            Set by the style, side and width. To place them anywhere, drag the video or the words in Vifug Studio&rsquo;s preview.
          </p>
        )}
      </div>
      )}

      {style === "clean" && (
        <>
          <fieldset>
            <legend className={`${heading} mb-1.5`}>Bible reference</legend>
            <div className="flex gap-1.5">
              {(["left", "center", "right"] as const).map((a) => (
                <button key={a} type="button" aria-pressed={(look.pipRefAlign ?? "left") === a} onClick={() => onChange({ pipRefAlign: a })} className={pill((look.pipRefAlign ?? "left") === a)}>
                  {a === "left" ? "Left" : a === "center" ? "Centre" : "Right"}
                </button>
              ))}
            </div>
            <div className="mt-1.5 flex gap-1.5">
              {(["top", "bottom"] as const).map((v) => (
                <button key={v} type="button" aria-pressed={(look.pipRefPos ?? "bottom") === v} onClick={() => onChange({ pipRefPos: v })} className={pill((look.pipRefPos ?? "bottom") === v)}>
                  {v === "top" ? "Above the verse" : "Below the verse"}
                </button>
              ))}
            </div>
          </fieldset>
          <label className="block">
            <span className={heading}>Footer line</span>
            <input type="text" aria-label="Footer line" placeholder="e.g. yourchurch.org" value={look.pipBottomText ?? ""} onChange={(e) => onChange({ pipBottomText: e.target.value })} className={`${input} mt-1`} />
          </label>
        </>
      )}

      {style === "broadcast" && (
        <>
          <label className="block">
            <span className={heading}>Top bar text</span>
            <input type="text" aria-label="Top bar text" placeholder="e.g. Sunday Service" value={look.pipTopText ?? ""} onChange={(e) => onChange({ pipTopText: e.target.value })} className={`${input} mt-1`} />
          </label>
          <label className="block">
            <span className={heading}>Bottom bar text</span>
            <input type="text" aria-label="Bottom bar text" placeholder="e.g. www.yourchurch.org" value={look.pipBottomText ?? ""} onChange={(e) => onChange({ pipBottomText: e.target.value })} className={`${input} mt-1`} />
          </label>
          <Swatches label="Bar and frame colour" value={look.pipAccent ?? "#1d4ed8"} colours={ACCENTS} onChange={(c) => onChange({ pipAccent: c ?? "#1d4ed8" })} />
        </>
      )}

      {style === "cards" && <SecondCard look={look} onChange={onChange} />}
    </div>
  );
}

/** Slide cards: whether a second card is stacked under the first, and in which translation. */
function SecondCard({ look, onChange }: { look: PipLook; onChange: (patch: Partial<PipLook>) => void }) {
  const versions = useBibleManifest().data?.versions ?? [];
  const byLanguage = new Map<string, typeof versions>();
  for (const v of versions) byLanguage.set(v.language, [...(byLanguage.get(v.language) ?? []), v]);
  return (
    <label className="block">
      <span className={heading}>Second card</span>
      <select
        aria-label="Second card"
        value={look.pipSecondVersion ?? ""}
        onChange={(e) => onChange({ pipSecondVersion: e.target.value || null })}
        className={`${input} mt-1`}
      >
        <option value="">None: one card</option>
        {[...byLanguage].map(([language, list]) => (
          <optgroup key={language} label={language}>
            {list.map((v) => (
              <option key={v.id} value={v.id}>
                {v.label === versionAbbr(v) ? v.label : `${v.label} (${versionAbbr(v)})`}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
      <span className="mt-1 block text-[11px] text-[var(--v-text-faint)]">
        A Bible verse shows on the second card in this translation, under the one on screen. A song with a translation shows the translation there. Each card wears the theme&rsquo;s own background and pictures.
      </span>
    </label>
  );
}

/** Corner: which corner, how big, what shape, and a ring round it. */
function CornerControls({ look, onChange }: { look: PipLook; onChange: (patch: Partial<PipLook>) => void }) {
  const corner = look.pipCorner ?? "br";
  const shape = cornerShapeOf(look);
  return (
    <>
      <fieldset>
        <legend className={`${heading} mb-1.5`}>Video in the</legend>
        <div className="grid grid-cols-2 gap-1.5">
          {CORNERS.map((c) => (
            <button key={c.id} type="button" aria-pressed={corner === c.id} onClick={() => onChange({ pipCorner: c.id, pipCornerBox: null })} className={pill(corner === c.id && !look.pipCornerBox)}>
              {c.label}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className={`${heading} mb-1.5`}>Shape</legend>
        <div className="grid grid-cols-4 gap-1.5">
          {CORNER_SHAPES.map((c) => (
            <button
              key={c.id}
              type="button"
              aria-pressed={shape === c.id}
              onClick={() => onChange({ pipCornerShape: c.id })}
              className={`flex min-h-14 flex-col items-center justify-center gap-1 rounded-md border px-1 text-[11px] transition-colors ${
                shape === c.id ? "border-[var(--v-accent)] bg-[var(--v-accent-soft)] text-[var(--v-accent)]" : "border-[var(--v-border)] hover:bg-[var(--v-surface-3)]"
              }`}
            >
              <span
                aria-hidden="true"
                className="block border-2 border-current"
                style={{ height: 18, width: 18 * c.ratio, borderRadius: c.id === "circle" ? "50%" : 3 }}
              />
              {c.label}
            </button>
          ))}
        </div>
      </fieldset>
      <OverlaySlider label="Video size" min={15} max={50} value={Math.round(cornerSizeOf(look) * 100)} onChange={(v) => onChange({ pipCornerSize: v / 100 })} />
      <Swatches label="Ring round the video" value={look.pipFrame ?? null} colours={["#ffffff", ...ACCENTS.slice(0, 5)]} fallback="None" onChange={(c) => onChange({ pipFrame: c })} />
      <p className="text-[11px] text-[var(--v-text-faint)]">
        The words keep the theme&rsquo;s full screen look and move clear of the video. In Vifug Studio you can also drag the video anywhere; the words move round it.
      </p>
    </>
  );
}

/** A logo and a short tag on top of the picture, each put in a corner (or dragged in the designer). */
export type BrandLook = Pick<NonNullable<LiveCapture>, "brandLogo" | "brandLogoBox" | "brandLogo2" | "brandLogo2Box" | "brandTag" | "brandTagColor" | "brandTagBox">;

/** The lower third's say over a Bible verse: which translation it shows, and where the reference goes. */
export type BandBibleLook = Pick<NonNullable<LiveCapture>, "overlayBibleVersion" | "overlayRefPos" | "overlayRefAlign">;

export function BandBible({ look, onChange, bare }: { look: BandBibleLook; onChange: (patch: Partial<BandBibleLook>) => void; bare?: boolean }) {
  const versions = useBibleManifest().data?.versions ?? [];
  const byLanguage = new Map<string, typeof versions>();
  for (const v of versions) byLanguage.set(v.language, [...(byLanguage.get(v.language) ?? []), v]);
  const pos = look.overlayRefPos ?? null;
  return (
    <fieldset className="space-y-2">
      <legend className={bare ? "sr-only" : `${heading} mb-1.5`}>Bible verses on the lower third</legend>
      <label className="block">
        <span className={heading}>Translation</span>
        <select
          aria-label="Bible translation on the lower third"
          value={look.overlayBibleVersion ?? ""}
          onChange={(e) => onChange({ overlayBibleVersion: e.target.value || null })}
          className={`${input} mt-1`}
        >
          <option value="">The one on screen</option>
          {[...byLanguage].map(([language, list]) => (
            <optgroup key={language} label={language}>
              {list.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label === versionAbbr(v) ? v.label : `${v.label} (${versionAbbr(v)})`}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </label>
      <div>
        <span className={heading}>Reference</span>
        <div className="mt-1 grid grid-cols-2 gap-1.5">
          {([
            [null, "As the theme has it"],
            ["top", "Above the verse"],
            ["bottom", "Below the verse"],
            ["hide", "Hide it"],
          ] as const).map(([v, label]) => (
            <button key={String(v)} type="button" aria-pressed={pos === v} onClick={() => onChange({ overlayRefPos: v })} className={pill(pos === v)}>
              {label}
            </button>
          ))}
        </div>
        {pos !== "hide" && (
          <div className="mt-1.5 flex gap-1.5" role="group" aria-label="Reference alignment">
            {(["left", "center", "right"] as const).map((a) => (
              // Picking an alignment places the reference above the verse if
              // the theme was placing it, so the choice takes effect.
              <button key={a} type="button" aria-pressed={(pos === "top" || pos === "bottom") && (look.overlayRefAlign ?? "center") === a} onClick={() => onChange({ overlayRefAlign: a, ...(pos === "top" || pos === "bottom" ? {} : { overlayRefPos: "top" as const }) })} className={pill((pos === "top" || pos === "bottom") && (look.overlayRefAlign ?? "center") === a)}>
                {a === "left" ? "Left" : a === "center" ? "Centre" : "Right"}
              </button>
            ))}
          </div>
        )}
      </div>
      <p className="text-[11px] text-[var(--v-text-faint)]">
        A verse shows here in this translation, whichever one the screen shows it in. Songs are not changed.
      </p>
    </fieldset>
  );
}

export function LogoAndTag({ look, onChange }: { look: BrandLook; onChange: (patch: Partial<BrandLook>) => void }) {
  const images = (useMedia().data ?? []).filter((m) => m.type === "image").slice(0, 24);
  const ring = (on: boolean) => (on ? "ring-2 ring-[var(--v-accent)] ring-offset-2 ring-offset-[var(--v-surface-2)]" : "");
  const place = (which: "logo" | "logo2" | "tag", box: PipBox) => (
    <div className="mt-1.5 grid grid-cols-4 gap-1" role="group" aria-label={which === "logo" ? "Where the logo sits" : which === "logo2" ? "Where the second logo sits" : "Where the tag sits"}>
      {CORNERS.map((c) => {
        const on = cornerOfBox(box) === c.id;
        return (
          <button
            key={c.id}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(which === "logo" ? { brandLogoBox: extraBoxAt("logo", c.id) } : which === "logo2" ? { brandLogo2Box: extraBoxAt("logo2", c.id) } : { brandTagBox: extraBoxAt("tag", c.id) })}
            className={`${pill(on)} min-h-7 px-1 text-[11px]`}
          >
            {c.label}
          </button>
        );
      })}
    </div>
  );
  return (
    <div className="space-y-3">
      <fieldset>
        <legend className={`${heading} mb-1.5`}>Logo</legend>
        <div className="flex flex-wrap gap-2">
          <button type="button" aria-pressed={!look.brandLogo} onClick={() => onChange({ brandLogo: null })} className={`h-10 rounded-md border border-[var(--v-border)] px-2.5 text-[11px] ${ring(!look.brandLogo)}`}>
            None
          </button>
          {images.map((m) => (
            <button
              key={m.id}
              type="button"
              aria-pressed={look.brandLogo === m.url}
              aria-label={`Logo ${m.name ?? ""}`.trim()}
              onClick={() => onChange({ brandLogo: m.url })}
              className={`h-10 w-10 overflow-hidden rounded-md border border-white/20 bg-black ${ring(look.brandLogo === m.url)}`}
            >
              <img src={m.url} alt="" className="h-full w-full object-contain" loading="lazy" />
            </button>
          ))}
          <UploadPicture label="Upload a logo" onUploaded={(url) => onChange({ brandLogo: url })} />
        </div>
        {!images.length && <p className="mt-1 text-[11px] text-[var(--v-text-faint)]">Upload your logo from this device. A PNG with a clear background looks best.</p>}
        {look.brandLogo && place("logo", logoBoxOf(look))}
      </fieldset>
      {look.brandLogo && (
        <fieldset>
          <legend className={`${heading} mb-1.5`}>Second logo</legend>
          <div className="flex flex-wrap gap-2">
            <button type="button" aria-pressed={!look.brandLogo2} onClick={() => onChange({ brandLogo2: null })} className={`h-10 rounded-md border border-[var(--v-border)] px-2.5 text-[11px] ${ring(!look.brandLogo2)}`}>
              None
            </button>
            {images.map((m) => (
              <button
                key={m.id}
                type="button"
                aria-pressed={look.brandLogo2 === m.url}
                aria-label={`Second logo ${m.name ?? ""}`.trim()}
                onClick={() => onChange({ brandLogo2: m.url })}
                className={`h-10 w-10 overflow-hidden rounded-md border border-white/20 bg-black ${ring(look.brandLogo2 === m.url)}`}
              >
                <img src={m.url} alt="" className="h-full w-full object-contain" loading="lazy" />
              </button>
            ))}
            <UploadPicture label="Upload a second logo" onUploaded={(url) => onChange({ brandLogo2: url })} />
          </div>
          <p className="mt-1 text-[11px] text-[var(--v-text-faint)]">For example the event&rsquo;s logo beside the church&rsquo;s.</p>
          {look.brandLogo2 && place("logo2", logo2BoxOf(look))}
        </fieldset>
      )}
      <label className="block">
        <span className={heading}>Tag</span>
        <input
          type="text"
          aria-label="Tag text"
          maxLength={40}
          placeholder="e.g. LIVE or Sunday Service"
          value={look.brandTag ?? ""}
          onChange={(e) => onChange({ brandTag: e.target.value || null })}
          className={`${input} mt-1`}
        />
      </label>
      {look.brandTag && (
        <>
          {place("tag", tagBoxOf(look))}
          <Swatches label="Tag colour" value={look.brandTagColor ?? "#d92d20"} colours={["#d92d20", ...ACCENTS.slice(0, 4), "#ffffff"]} onChange={(c) => onChange({ brandTagColor: c ?? "#d92d20" })} />
        </>
      )}
      <p className="text-[11px] text-[var(--v-text-faint)]">In Vifug Studio, drag the logos or the tag anywhere, and pull an edge or corner to resize.</p>
    </div>
  );
}

/**
 * A picture from this device, straight into the media library and chosen at
 * once, so a logo does not need a trip to the Media tab first.
 */
function UploadPicture({ label, onUploaded, video }: { label: string; onUploaded: (url: string, kind: "image" | "video") => void; /** Videos too, not only pictures. */ video?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  const upload = useUploadMedia();
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <>
      <button
        type="button"
        onClick={() => ref.current?.click()}
        disabled={upload.isPending}
        aria-label={label}
        title={label}
        className="inline-flex h-10 items-center gap-1.5 rounded-md border border-dashed border-[var(--v-border)] px-2.5 text-[11px] text-[var(--v-text)] hover:bg-[var(--v-surface-3)] disabled:opacity-60"
      >
        {upload.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Upload className="h-3.5 w-3.5" aria-hidden="true" />}
        {upload.isPending ? "Uploading" : "Upload"}
      </button>
      <input
        ref={ref}
        type="file"
        accept={video ? "image/*,video/*" : "image/*"}
        hidden
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          setProblem(null);
          try {
            const item = await upload.mutateAsync(file);
            onUploaded(item.url, item.type === "video" ? "video" : "image");
          } catch (err) {
            setProblem(err instanceof Error ? err.message : "The picture could not be uploaded.");
          }
        }}
      />
      {problem && <p role="alert" className="basis-full text-[11px] text-red-400">{problem}</p>}
    </>
  );
}

/**
 * A background from the app's media library behind the words (or the whole
 * frame when placed by hand). With `moving`, the app's moving backgrounds
 * and colours are offered too, and a video can be uploaded - the lower
 * third's band plays any of them.
 */
export function BackgroundPicture({
  value,
  onChange,
  moving,
}: {
  value: string | null;
  onChange: (url: string | null, kind?: "image" | "video" | "color") => void;
  moving?: boolean;
}) {
  const [showAll, setShowAll] = useState(false);
  const all = (useMedia().data ?? []).filter((m) => m.type === "image" || (moving && (m.type === "video" || m.type === "color")));
  const images = showAll ? all : all.slice(0, 24);
  const ring = (on: boolean) => (on ? "ring-2 ring-[var(--v-accent)] ring-offset-2 ring-offset-[var(--v-surface-2)]" : "");
  return (
    <fieldset>
      <legend className={`${heading} mb-1.5`}>{moving ? "Background" : "Background picture"}</legend>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          aria-pressed={!value}
          onClick={() => onChange(null)}
          className={`h-10 rounded-md border border-[var(--v-border)] px-2.5 text-[11px] ${ring(!value)}`}
        >
          None
        </button>
        {images.map((m) => (
          <button
            key={m.id}
            type="button"
            aria-pressed={value === m.url}
            aria-label={`Background ${m.name ?? ""}`.trim()}
            title={m.name ?? undefined}
            onClick={() => onChange(m.url, m.type as "image" | "video" | "color")}
            className={`relative h-10 w-16 overflow-hidden rounded-md border border-white/20 bg-black ${ring(value === m.url)}`}
            style={m.type === "color" ? { background: m.url } : undefined}
          >
            {m.type === "image" && <img src={m.url} alt="" className="h-full w-full object-cover" loading="lazy" />}
            {m.type === "video" && (
              <>
                <video src={`${m.url}#t=1`} muted preload="metadata" playsInline className="h-full w-full object-cover" />
                <span className="absolute bottom-0.5 right-0.5 rounded bg-black/70 px-1 text-[9px] leading-tight text-white">Moving</span>
              </>
            )}
          </button>
        ))}
        {all.length > 24 && (
          <button
            type="button"
            onClick={() => setShowAll((v) => !v)}
            className="h-10 rounded-md border border-[var(--v-border)] px-2.5 text-[11px] hover:bg-[var(--v-surface-3)]"
          >
            {showAll ? "Show fewer" : `Show all ${all.length}`}
          </button>
        )}
        <UploadPicture label={moving ? "Upload a picture or video" : "Upload a picture"} onUploaded={onChange} video={moving} />
      </div>
      {!images.length && (
        <p className="mt-1 flex items-center gap-1.5 text-[11px] text-[var(--v-text-faint)]">
          <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" /> {moving ? "Upload a picture or video from this device, or add some in Media." : "Upload a picture from this device, or add some in Media, Images."}
        </p>
      )}
    </fieldset>
  );
}

/** A few ready colours plus "any colour", and optionally "none" (the default). */
function Swatches({
  label,
  value,
  colours,
  fallback,
  onChange,
}: {
  label: string;
  value: string | null;
  colours: string[];
  /** Given: a first swatch meaning "no colour of my own", labelled with it. */
  fallback?: string;
  onChange: (c: string | null) => void;
}) {
  const ring = (on: boolean) => (on ? "ring-2 ring-[var(--v-accent)] ring-offset-2 ring-offset-[var(--v-surface-2)]" : "");
  return (
    <fieldset>
      <legend className={`${heading} mb-1.5`}>{label}</legend>
      <div className="flex flex-wrap items-center gap-2">
        {fallback && (
          <button
            type="button"
            aria-pressed={!value}
            onClick={() => onChange(null)}
            className={`h-8 rounded-md border border-[var(--v-border)] px-2 text-[11px] ${ring(!value)}`}
            title="Use the default"
          >
            {fallback.startsWith("#") ? "Default" : fallback}
          </button>
        )}
        {colours.map((c) => (
          <button
            key={c}
            type="button"
            aria-pressed={value?.toLowerCase() === c}
            aria-label={`Colour ${c}`}
            title={c}
            onClick={() => onChange(c)}
            className={`h-8 w-8 rounded-md border border-white/20 ${ring(value?.toLowerCase() === c)}`}
            style={{ background: c }}
          />
        ))}
        <label className="relative grid h-8 w-8 cursor-pointer place-items-center rounded-md border border-dashed border-[var(--v-border)] text-[11px] text-[var(--v-text-faint)]" title="Any colour">
          +
          <input
            type="color"
            aria-label={`${label}: any colour`}
            value={value ?? "#0b0b0d"}
            onChange={(e) => onChange(e.target.value)}
            className="absolute inset-0 cursor-pointer opacity-0"
          />
        </label>
      </div>
    </fieldset>
  );
}

const SAMPLE = "For God so loved the world, that he gave his only begotten Son";
const SAMPLE_REF = "John 3:16";

/**
 * A stand-in for the side-by-side output: the real layout rules (style, side,
 * width, colours, bars) with sample words. `video` is the live source, or a
 * gradient when none is chosen yet. Sized by its container (cqw units).
 */
export function PipMock(props: { look: PipLook; video?: ReactNode; tiny?: boolean }) {
  const { look, tiny } = props;
  const logo = useMediaUrl(look.brandLogo);
  const logo2 = useMediaUrl(look.brandLogo2);
  if (tiny || (!look.brandLogo && !look.brandLogo2 && !look.brandTag)) return <PipMockBody {...props} />;
  const at = (b: PipBox) => ({ left: `${b.x}%`, top: `${b.y}%`, width: `${b.w}%`, height: `${b.h}%` });
  const tagBg = look.brandTagColor || "#d92d20";
  const tb = tagBoxOf(look);
  return (
    <>
      <PipMockBody {...props} />
      <div className="pointer-events-none absolute inset-0" style={{ containerType: "size" }}>
        {look.brandLogo && logo && <img src={logo} alt="" className="absolute object-contain" style={at(logoBoxOf(look))} />}
        {look.brandLogo2 && logo2 && <img src={logo2} alt="" className="absolute object-contain" style={at(logo2BoxOf(look))} />}
        {look.brandTag && (
          <span
            className="absolute flex items-center justify-center overflow-hidden whitespace-nowrap rounded font-extrabold uppercase"
            style={{ ...at(tb), background: tagBg, color: isLight(tagBg) ? "#111" : "#fff", fontSize: `${tb.h * 0.5}cqh` }}
          >
            {look.brandTag}
          </span>
        )}
      </div>
    </>
  );
}

function PipMockBody({ look, video, tiny }: { look: PipLook; video?: ReactNode; tiny?: boolean }) {
  const style = pipStyleOf(look);
  const bgUrl = useMediaUrl(look.pipBgImage);
  const backdrop = bgUrl ? <span className="absolute inset-0 bg-cover bg-center" style={{ backgroundImage: `url(${bgUrl})` }} /> : null;
  const videoFirst = pipSideOf(look) === "left";
  const vw = `${pipWidthOf(look) * 100}%`;
  const tw = `${(1 - pipWidthOf(look)) * 100}%`;
  const pic = video ?? <span className="absolute inset-0 bg-gradient-to-br from-sky-700 to-indigo-900" />;
  const words = (size: number, color = "#fff", align: "center" | "left" = "center") =>
    tiny ? (
      <span className="grid h-full w-full place-content-center gap-[2px] px-[10%]">
        <span className="block h-[2px] rounded" style={{ background: color }} />
        <span className="block h-[2px] w-4/5 rounded" style={{ background: color }} />
      </span>
    ) : (
      <span className="grid h-full w-full place-items-center px-[6%]" style={{ fontSize: `${size}cqw`, lineHeight: 1.3, color, textAlign: align }}>
        {SAMPLE}
      </span>
    );
  const textOn = (bg: string) => (isLight(bg) ? "#111" : "#fff");

  if (style === "frames") {
    const t = frameTemplateOf(look.pipTemplate)!;
    const { cam, text } = frameBoxes(t, look.pipVideoSide);
    const at = (b: PipBox) => ({ left: `${b.x}%`, top: `${b.y}%`, width: `${b.w}%`, height: `${b.h}%` });
    const edge = `${tiny ? 1 : 2}px solid ${t.border}`;
    return (
      <div className="absolute inset-0" style={{ background: t.bg, containerType: "size" }}>
        {backdrop}
        <div className="absolute overflow-hidden bg-[#0b0d1a]" style={{ ...at(text), border: edge, borderRadius: tiny ? 3 : 8 }}>{words(3.2, "#fff")}</div>
        <div className="absolute overflow-hidden bg-black" style={{ ...at(cam), border: edge, borderRadius: t.circle ? "50%" : tiny ? 2 : 6 }}>{pic}</div>
      </div>
    );
  }

  if (style === "corner") {
    const { video: vb, text: tb } = cornerLayout(look);
    const circle = cornerShapeOf(look) === "circle";
    const at = (b: PipBox) => ({ left: `${b.x}%`, top: `${b.y}%`, width: `${b.w}%`, height: `${b.h}%` });
    return (
      <div className="absolute inset-0 bg-gradient-to-br from-[#1b1530] to-[#0b0b0d]" style={{ containerType: "size" }}>
        {backdrop}
        <div className="absolute" style={at(tb)}>{words(3.4, "#fff")}</div>
        <div
          className="absolute overflow-hidden bg-black"
          style={{ ...at(vb), borderRadius: circle ? "50%" : tiny ? 2 : 6, boxShadow: look.pipFrame ? `0 0 0 ${tiny ? 1 : 3}px ${look.pipFrame}` : undefined }}
        >
          {pic}
        </div>
      </div>
    );
  }

  if (pipIsFree(look)) {
    const { video: vb, text: tb } = pipBoxesOf(look);
    const bg = look.pipBgColor || (style === "broadcast" ? "#06080f" : "#0b0b0d");
    const accent = look.pipAccent || "#1d4ed8";
    const at = (b: PipBox) => ({ left: `${b.x}%`, top: `${b.y}%`, width: `${b.w}%`, height: `${b.h}%` });
    return (
      <div className="absolute inset-0" style={{ background: bg, containerType: "size" }}>
        {backdrop}
        {style === "broadcast" && (
          <>
            <div className="absolute inset-x-0 top-0 flex items-center justify-center font-extrabold uppercase text-white" style={{ height: look.pipTopText && !tiny ? "9%" : "3%", background: accent, fontSize: "2cqw" }}>{!tiny && look.pipTopText}</div>
            <div className="absolute inset-x-0 bottom-0 flex items-center justify-center font-extrabold uppercase text-white" style={{ height: look.pipBottomText && !tiny ? "9%" : "3%", background: accent, fontSize: "2cqw" }}>{!tiny && look.pipBottomText}</div>
          </>
        )}
        <div className="absolute overflow-hidden rounded bg-black" style={{ ...at(vb), ...(style === "broadcast" ? { border: `${tiny ? 1 : 3}px solid ${accent}` } : {}) }}>{pic}</div>
        <div className="absolute" style={at(tb)}>{words(3, bgUrl ? "#fff" : textOn(bg))}</div>
      </div>
    );
  }

  if (style === "cards") {
    const { video: vb, text: tb } = pipBoxesOf(look);
    const at = (b: PipBox) => ({ left: `${b.x}%`, top: `${b.y}%`, width: `${b.w}%`, height: `${b.h}%` });
    const two = !!look.pipSecondVersion;
    return (
      <div className="absolute inset-0" style={{ background: look.pipBgColor || "linear-gradient(135deg,#0f3b4a,#1b1530)", containerType: "size" }}>
        {backdrop}
        <div className="absolute overflow-hidden bg-black" style={at(vb)}>{pic}</div>
        {cardBoxes(tb, two ? 2 : 1).map((b, i) => (
          <div key={i} className="absolute overflow-hidden border border-white/10 bg-gradient-to-br from-[#123047] to-[#0b1220]" style={{ ...at(b), boxShadow: tiny ? undefined : "0 4px 14px rgba(0,0,0,0.45)" }}>
            {tiny ? words(2, "#fff") : (
              <span className="grid h-full w-full place-items-center px-[8%] text-center text-white" style={{ fontSize: "1.7cqw", lineHeight: 1.3 }}>
                {i === 0 ? SAMPLE : "Car Dieu a tant aimé le monde qu'il a donné son Fils unique…"}
              </span>
            )}
          </div>
        ))}
      </div>
    );
  }

  if (style === "broadcast") {
    const accent = look.pipAccent || "#1d4ed8";
    const bar = (text: string | undefined) =>
      text && !tiny ? (
        <div className="flex h-[9%] flex-none items-center justify-center font-extrabold uppercase tracking-wider text-white" style={{ background: accent, fontSize: "2cqw" }}>
          {text}
        </div>
      ) : (
        <div className="h-[4%] flex-none" style={{ background: accent }} />
      );
    return (
      <div className="absolute inset-0 flex flex-col bg-[#06080f]" style={{ containerType: "size" }}>
        {backdrop}
        {bar(look.pipTopText)}
        <div className="relative flex min-h-0 flex-1 gap-[2%] p-[2%]" style={{ flexDirection: videoFirst ? "row" : "row-reverse" }}>
          <div className="relative overflow-hidden rounded bg-black" style={{ width: vw, border: `${tiny ? 1 : 3}px solid ${accent}` }}>{pic}</div>
          <div className="relative" style={{ width: tw }}>{words(3, "#fff")}</div>
        </div>
        {bar(look.pipBottomText)}
      </div>
    );
  }

  if (style === "clean") {
    const bg = look.pipBgColor || "#0b0b0d";
    const fg = textOn(bg);
    const refTop = look.pipRefPos === "top";
    const ref = !tiny && (
      <div className="absolute left-[2%] right-[2%] font-bold" style={{ textAlign: look.pipRefAlign ?? "left", color: fg, fontSize: "3cqw", ...(refTop ? { top: "3%" } : { bottom: "3%" }) }}>
        {SAMPLE_REF}
      </div>
    );
    return (
      <div className="absolute inset-0 flex flex-col" style={{ background: bg, containerType: "size" }}>
        {backdrop}
        <div className="relative flex min-h-0 flex-1 gap-[3%] px-[4%] pb-[2%] pt-[4%]" style={{ flexDirection: videoFirst ? "row-reverse" : "row" }}>
          <div className="relative" style={{ width: tw }}>
            <div className="absolute" style={{ inset: tiny ? 0 : refTop ? "16% 0 0 0" : "0 0 16% 0" }}>{words(3, fg, "left")}</div>
            {ref}
          </div>
          <div className="relative overflow-hidden rounded bg-black" style={{ width: vw }}>{pic}</div>
        </div>
        <div className="flex h-[7%] flex-none items-center justify-center italic" style={{ color: fg, opacity: 0.85, fontSize: "1.6cqw" }}>
          {!tiny && look.pipBottomText}
        </div>
      </div>
    );
  }

  const bg = look.pipBgColor || "#0a0a0c";
  return (
    <div className="absolute inset-0 flex" style={{ flexDirection: videoFirst ? "row" : "row-reverse", containerType: "size" }}>
      <div className="relative h-full bg-black" style={{ width: vw }}>{pic}</div>
      <div className="relative h-full" style={{ width: tw, background: bg }}>
        {backdrop}
        <span className="relative block h-full">{words(3.4, bgUrl ? "#fff" : textOn(bg))}</span>
      </div>
    </div>
  );
}

/** Whether a #rrggbb colour is light enough to need dark words on it. */
export function isLight(hex: string): boolean {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return false;
  const n = parseInt(m[1]!, 16);
  return 0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) > 160;
}
