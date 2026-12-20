import { useLayoutEffect, useRef, useState } from "react";

/**
 * Rows of text drawn as large as a box allows, each row kept on one line.
 *
 * The rows are decided by the caller (a lyric's two lines, a verse balanced
 * into three); this only finds the one size at which the widest row fills
 * the width and all of them fit the height, measured against the real font
 * in the real box, so the small Preview, the Live monitor and the projector
 * all show the same rows in the same proportions. Nothing wraps, so nothing
 * comes out ragged.
 */
export type FitRow = {
  text: string;
  /** Size relative to the others: 1 for the words, less for a reference. */
  scale?: number;
  color?: string;
  weight?: number;
  /** Extra space after this row, in row heights. */
  gapAfter?: number;
};

const LINE = 1.16;

let canvas: HTMLCanvasElement | null = null;
function widthAt100(text: string, family: string, weight: number): number {
  canvas ??= document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) return text.length * 55;
  ctx.font = `${weight} 100px ${family}`;
  return ctx.measureText(text).width;
}

export function FitLines({
  rows,
  align = "center",
  fontFamily,
  shadow,
  maxRowShare = 0.5,
  fill = 0.94,
  lineHeight = LINE,
  padX = 3,
}: {
  rows: FitRow[];
  align?: "left" | "center" | "right";
  fontFamily?: string;
  /** A dark shadow for text that has no band behind it. */
  shadow?: boolean;
  /** No row taller than this share of the box, so one short word is not enormous. */
  maxRowShare?: number;
  /** How much of the box the text may use. */
  fill?: number;
  /** Row height as a multiple of the font size. */
  lineHeight?: number;
  /** Space kept clear at each side, in percent of the box. */
  padX?: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [px, setPx] = useState(0);
  const key = rows.map((r) => `${r.text}|${r.scale ?? 1}|${r.weight ?? 700}`).join("\n");

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth * (1 - (2 * padX) / 100) * fill;
      const h = el.clientHeight * fill;
      if (w <= 0 || h <= 0 || !rows.length) return;
      const family = getComputedStyle(el).fontFamily || "sans-serif";
      let widest = 0;
      let tall = 0;
      for (const r of rows) {
        const s = r.scale ?? 1;
        widest = Math.max(widest, (widthAt100(r.text, family, r.weight ?? 700) / 100) * s);
        tall += s * lineHeight * (1 + (r.gapAfter ?? 0));
      }
      const byWidth = widest > 0 ? w / widest : h;
      const byHeight = h / tall;
      const byRow = (el.clientHeight * maxRowShare) / lineHeight;
      setPx(Math.max(4, Math.min(byWidth, byHeight, byRow) * 0.98));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    // A web font that arrives after the first measure changes every width.
    void document.fonts?.ready.then(measure).catch(() => {});
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, fill, maxRowShare, lineHeight, padX]);

  return (
    <div
      ref={box}
      style={{
        position: "absolute",
        inset: 0,
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        alignItems: { left: "flex-start", center: "center", right: "flex-end" }[align],
        padding: `0 ${padX}%`,
        fontFamily: fontFamily || "var(--font-lyric), system-ui, sans-serif",
        textAlign: align,
        visibility: px ? "visible" : "hidden",
      }}
    >
      {rows.map((r, i) => (
        <div
          key={i}
          style={{
            fontSize: `${(px * (r.scale ?? 1)).toFixed(2)}px`,
            lineHeight,
            fontWeight: r.weight ?? 700,
            color: r.color ?? "#ffffff",
            whiteSpace: "nowrap",
            marginBottom: r.gapAfter ? `${(px * (r.scale ?? 1) * lineHeight * r.gapAfter).toFixed(2)}px` : undefined,
            textShadow: shadow ? "0 2px 10px rgba(0,0,0,0.9), 0 0 2px rgba(0,0,0,0.9)" : "0 1px 3px rgba(0,0,0,0.35)",
            letterSpacing: "0.005em",
          }}
        >
          {r.text}
        </div>
      ))}
    </div>
  );
}
