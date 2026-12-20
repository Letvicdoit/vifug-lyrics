/**
 * Moving and resizing a box on a design canvas, in percent of the canvas.
 * Shared by the theme designer's text box and its side-by-side video and
 * words boxes: drag the middle to move, any edge or corner to resize, and the
 * edges snap to guides (the canvas's edges and centre, and any others given).
 */

export type Box = { x: number; y: number; w: number; h: number };
/** "move", or the edge or corner being dragged (compass points). */
export type BoxHandle = "move" | "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";
export const RESIZE_HANDLES: Exclude<BoxHandle, "move">[] = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];

export const round = (n: number) => Math.round(n * 2) / 2;

export function snap(v: number, guides: number[], reach = 1.2): { v: number; hit: number | null } {
  for (const g of guides) if (Math.abs(v - g) <= reach) return { v: g, hit: g };
  return { v, hit: null };
}

export type DragOptions = {
  minW?: number;
  minH?: number;
  /** Extra vertical guide lines (x positions) and horizontal ones (y positions). */
  gx?: number[];
  gy?: number[];
};

/**
 * Where a box goes when `handle` is dragged by (dx, dy). Returns the new box
 * (rounded to half a percent, kept on the canvas) and the guide lines it
 * snapped to, to draw while dragging.
 */
export function dragBox(start: Box, handle: BoxHandle, dx: number, dy: number, opts: DragOptions = {}): { box: Box; guideX: number | null; guideY: number | null } {
  const minW = opts.minW ?? 10;
  const minH = opts.minH ?? 8;
  const gx = [0, 50, 100, ...(opts.gx ?? [])];
  const gy = [0, 50, 100, ...(opts.gy ?? [])];
  let { x, y, w, h } = start;
  const hitX: number[] = [];
  const hitY: number[] = [];
  if (handle === "move") {
    let nx = start.x + dx;
    let ny = start.y + dy;
    // The box's left, centre and right edges snap to the guides.
    for (const off of [0, w / 2, w]) {
      const s = snap(nx + off, gx);
      if (s.hit !== null) {
        nx = s.v - off;
        hitX.push(s.hit);
        break;
      }
    }
    for (const off of [0, h / 2, h]) {
      const s = snap(ny + off, gy);
      if (s.hit !== null) {
        ny = s.v - off;
        hitY.push(s.hit);
        break;
      }
    }
    x = Math.min(100 - w, Math.max(0, nx));
    y = Math.min(100 - h, Math.max(0, ny));
  } else {
    const right = start.x + start.w;
    const bottom = start.y + start.h;
    if (handle.includes("w")) {
      const s = snap(Math.min(right - minW, Math.max(0, start.x + dx)), gx);
      x = s.v;
      w = right - x;
      if (s.hit !== null) hitX.push(s.hit);
    }
    if (handle.includes("e")) {
      const s = snap(Math.max(x + minW, Math.min(100, right + dx)), gx);
      w = s.v - x;
      if (s.hit !== null) hitX.push(s.hit);
    }
    if (handle.includes("n")) {
      const s = snap(Math.min(bottom - minH, Math.max(0, start.y + dy)), gy);
      y = s.v;
      h = bottom - y;
      if (s.hit !== null) hitY.push(s.hit);
    }
    if (handle.includes("s")) {
      const s = snap(Math.max(y + minH, Math.min(100, bottom + dy)), gy);
      h = s.v - y;
      if (s.hit !== null) hitY.push(s.hit);
    }
  }
  return { box: { x: round(x), y: round(y), w: round(w), h: round(h) }, guideX: hitX[0] ?? null, guideY: hitY[0] ?? null };
}

/** Where a handle sits on its box, and the pointer it shows. */
export const HANDLE_PLACES: Record<Exclude<BoxHandle, "move">, { left: string; top: string; cursor: string }> = {
  nw: { left: "0", top: "0", cursor: "nwse-resize" },
  n: { left: "50%", top: "0", cursor: "ns-resize" },
  ne: { left: "100%", top: "0", cursor: "nesw-resize" },
  e: { left: "100%", top: "50%", cursor: "ew-resize" },
  se: { left: "100%", top: "100%", cursor: "nwse-resize" },
  s: { left: "50%", top: "100%", cursor: "ns-resize" },
  sw: { left: "0", top: "100%", cursor: "nesw-resize" },
  w: { left: "0", top: "50%", cursor: "ew-resize" },
};
