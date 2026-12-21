import { describe, expect, test } from "bun:test";
import { keepIfSame } from "./use-live";
import { DEFAULT_THEME, IDLE_STATE, type LiveState } from "../lib/live-bus";

const frame = (over: Partial<LiveState>): LiveState =>
  ({ ...IDLE_STATE, status: "live", sourceLines: ["A mighty fortress"], theme: DEFAULT_THEME, ...over }) as LiveState;

describe("keepIfSame", () => {
  test("keeps the state held when only the frame numbers differ", () => {
    const a = frame({ rev: 3, origin: "x" });
    const b = frame({ rev: 4, srev: 9, origin: "y" });
    expect(keepIfSame(a, b)).toBe(a);
  });

  test("an echo from the server, with its keys in another order, counts as the same", () => {
    const a = frame({ rev: 1 });
    const echo = JSON.parse(JSON.stringify({ srev: 2, ...a, theme: { ...a.theme } })) as LiveState;
    const reordered = Object.fromEntries(Object.entries(echo).reverse()) as LiveState;
    expect(keepIfSame(a, reordered)).toBe(a);
  });

  test("takes the new state when what is on screen changed", () => {
    const a = frame({ rev: 1 });
    const b = frame({ rev: 2, sourceLines: ["Our helper He"] });
    expect(keepIfSame(a, b)).toBe(b);
  });
});
