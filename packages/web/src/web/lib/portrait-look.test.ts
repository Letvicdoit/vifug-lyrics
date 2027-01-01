import { expect, test } from "bun:test";
import { DEFAULT_THEME } from "./live-bus";
import { FULL_BOX, STACKED_CAMERA_BOX, clampBox, portraitTheme, wordsBox } from "./portrait-look";

test("a dragged camera box stays inside the frame and never vanishes", () => {
  expect(clampBox({ x: 95, y: -5, w: 40, h: 3 })).toEqual({ x: 60, y: 0, w: 40, h: 10 });
  expect(clampBox({ x: 0, y: 0, w: 140, h: 100 })).toEqual(FULL_BOX);
});

test("the words go where the camera leaves room", () => {
  // No camera: the words have the frame.
  expect(wordsBox(null).over).toBe(false);
  // Camera on top (side by side): the words below it.
  const below = wordsBox(STACKED_CAMERA_BOX);
  expect(below.over).toBe(false);
  expect(below.box.y).toBeGreaterThanOrEqual(56);
  // Camera at the bottom: the words above it.
  const above = wordsBox({ x: 0, y: 50, w: 100, h: 50 });
  expect(above.box.y + above.box.h).toBeLessThanOrEqual(50);
  // Camera filling the frame: a lower third over it.
  const over = wordsBox(FULL_BOX);
  expect(over.over).toBe(true);
  expect(over.box.y).toBeGreaterThan(50);
});

test("upright words are fitted, not the wide screen's size", () => {
  const t = portraitTheme({ ...DEFAULT_THEME, fontSize: 96 }, { x: 5, y: 60, w: 90, h: 30 }, { over: true });
  expect(t.fontSize).toBeNull();
  expect(t.textFrame).toEqual({ x: 5, y: 60, w: 90, h: 30 });
  expect(t.background).toBeNull();
  expect(t.textOutline).toBeTruthy();
  expect(portraitTheme(DEFAULT_THEME, FULL_BOX, { over: true, bar: true }).textBar).toBeTruthy();
});

test("words pinned to the top or bottom, over the camera only where it reaches", () => {
  const top = wordsBox(STACKED_CAMERA_BOX, "top");
  expect(top.box.y).toBeLessThan(10);
  expect(top.over).toBe(true);
  const bottom = wordsBox(STACKED_CAMERA_BOX, "bottom");
  expect(bottom.box.y).toBeGreaterThan(56);
  expect(bottom.over).toBe(false);
  expect(wordsBox(null, "bottom").over).toBe(false);
  expect(wordsBox(FULL_BOX, "top").over).toBe(true);
});
