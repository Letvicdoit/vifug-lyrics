import { describe, expect, it } from "bun:test";
import { passageLines, verseRange, verseSpan } from "./bible-passage";

describe("bible passage", () => {
  it("writes a span", () => {
    expect(verseSpan([1])).toBe("1");
    expect(verseSpan([1, 2])).toBe("1-2");
    expect(verseSpan([1, 2, 3])).toBe("1-3");
    expect(verseSpan([3, 1, 2, 5])).toBe("1-3,5");
    expect(verseSpan([2, 4, 6])).toBe("2,4,6");
  });
  it("makes a range, clamped", () => {
    expect(verseRange(1, 3, 53)).toEqual([1, 2, 3]);
    expect(verseRange(3, 1, 53)).toEqual([1, 2, 3]);
    expect(verseRange(50, 99, 53)).toEqual([50, 51, 52, 53]);
  });
  it("numbers lines only when there are several verses", () => {
    const t = ["a", "b", "c"];
    expect(passageLines([2], t)).toEqual(["b"]);
    expect(passageLines([1, 3], t)).toEqual(["1 a", "3 c"]);
    expect(passageLines([1, 9], t)).toEqual(["1 a"]);
  });
});
