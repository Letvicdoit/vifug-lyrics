import { describe, expect, test } from "bun:test";
import { barBackground, captionRatio, themeToLive, DEFAULT_THEME } from "./live-bus";
import { mergeOverride } from "./theme-resolve";

describe("text bar transparency", () => {
  test("a solid bar keeps its colour", () => {
    expect(barBackground({ color: "#112233" })).toBe("#112233");
    expect(barBackground({ color: "#112233", opacity: 100 })).toBe("#112233");
  });
  test("opacity turns a hex colour into rgba", () => {
    expect(barBackground({ color: "#ff0000", opacity: 50 })).toBe("rgba(255, 0, 0, 0.5)");
    expect(barBackground({ color: "#0f0", opacity: 25 })).toBe("rgba(0, 255, 0, 0.25)");
  });
  test("a theme's saved bar keeps its opacity", () => {
    const t = themeToLive({ textBar: JSON.stringify({ color: "#000000", radius: 10, opacity: 40 }) });
    expect(t.textBar).toEqual({ color: "#000000", radius: 10, opacity: 40 });
    const old = themeToLive({ textBar: JSON.stringify({ color: "#000000", radius: 10 }) });
    expect(old.textBar).toEqual({ color: "#000000", radius: 10 });
  });
  test("a Settings bar overrides the theme's; null removes it", () => {
    const base = { ...DEFAULT_THEME, textBar: { color: "#111111", radius: 0 } };
    expect(mergeOverride(base, { textBar: { color: "#000000", opacity: 55, radius: 10 } }).textBar).toEqual({ color: "#000000", opacity: 55, radius: 10 });
    expect(mergeOverride(base, { textBar: null }).textBar).toBeNull();
    expect(mergeOverride(base, {}).textBar).toEqual(base.textBar);
  });
});

describe("reference size", () => {
  test("defaults to 55% of the verse", () => {
    expect(captionRatio({})).toBe(0.55);
    expect(captionRatio(mergeOverride(DEFAULT_THEME, { referenceSize: 80 }))).toBe(0.8);
  });
});
