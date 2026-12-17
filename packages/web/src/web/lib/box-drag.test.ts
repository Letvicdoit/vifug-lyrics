import { describe, expect, test } from "bun:test";
import { dragBox } from "./box-drag";

const start = { x: 20, y: 20, w: 30, h: 30 };

describe("dragBox", () => {
  test("move keeps the size and stays on the canvas", () => {
    expect(dragBox(start, "move", 10, 5).box).toEqual({ x: 30, y: 25, w: 30, h: 30 });
    expect(dragBox(start, "move", 200, -200).box).toEqual({ x: 70, y: 0, w: 30, h: 30 });
  });

  test("the left edge resizes from the left, keeping the right edge", () => {
    expect(dragBox(start, "w", -10, 0).box).toEqual({ x: 10, y: 20, w: 40, h: 30 });
  });

  test("the top edge resizes from the top, keeping the bottom", () => {
    expect(dragBox(start, "n", 0, -7).box).toEqual({ x: 20, y: 13, w: 30, h: 37 });
  });

  test("corners change both sides", () => {
    expect(dragBox(start, "nw", -5, -5).box).toEqual({ x: 15, y: 15, w: 35, h: 35 });
    expect(dragBox(start, "se", 5, 5).box).toEqual({ x: 20, y: 20, w: 35, h: 35 });
    expect(dragBox(start, "ne", 5, -5).box).toEqual({ x: 20, y: 15, w: 35, h: 35 });
    expect(dragBox(start, "sw", -5, 5).box).toEqual({ x: 15, y: 20, w: 35, h: 35 });
  });

  test("an edge snaps to the screen's edge and shows the guide", () => {
    const r = dragBox(start, "w", -19.3, 0);
    expect(r.box.x).toBe(0);
    expect(r.box.w).toBe(50);
    expect(r.guideX).toBe(0);
    const e = dragBox(start, "e", 49.5, 0);
    expect(e.box.x + e.box.w).toBe(100);
  });

  test("snaps to extra guides, such as the other box's edge", () => {
    const r = dragBox(start, "e", 12.6, 0, { gx: [63] });
    expect(r.box.x + r.box.w).toBe(63);
    expect(r.guideX).toBe(63);
  });

  test("never smaller than the minimum or off the canvas", () => {
    expect(dragBox(start, "e", -100, 0, { minW: 10 }).box.w).toBe(10);
    expect(dragBox(start, "n", 0, -100).box).toEqual({ x: 20, y: 0, w: 30, h: 50 });
  });
});
