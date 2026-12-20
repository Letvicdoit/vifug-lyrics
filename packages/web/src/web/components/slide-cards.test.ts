import { describe, expect, test } from "bun:test";
import { cardBoxes, pipStyleOf, pipStylePatch } from "./side-by-side-style";

describe("slide cards", () => {
  test("one card fills the box's width when the box is tall enough, centred", () => {
    expect(cardBoxes({ x: 50, y: 12, w: 40, h: 76 }, 1)).toEqual([{ x: 50, y: 30, w: 40, h: 40 }]);
  });

  test("two cards stack with a gap, as large as the height allows, centred", () => {
    const [a, b] = cardBoxes({ x: 50, y: 12, w: 44, h: 76 }, 2);
    expect(a).toEqual({ x: 53.5, y: 12, w: 37, h: 37 });
    expect(b).toEqual({ x: 53.5, y: 51, w: 37, h: 37 });
  });

  test("a narrow box limits the cards by its width", () => {
    const [a, b] = cardBoxes({ x: 0, y: 0, w: 20, h: 100 }, 2);
    expect(a!.w).toBe(20);
    expect(b!.y - (a!.y + a!.h)).toBe(2);
  });

  test("choosing Slide cards turns the other styles off, and back", () => {
    const on = { pipCorner: "br" as const, pipClean: true, ...pipStylePatch("cards", { pipCorner: "br" }) };
    expect(pipStyleOf(on)).toBe("cards");
    expect(on.pipCorner).toBeNull();
    expect(pipStyleOf({ ...on, ...pipStylePatch("clean", on) })).toBe("clean");
  });
});
