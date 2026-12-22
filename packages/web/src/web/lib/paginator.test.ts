import { expect, test } from "bun:test";
import { generateSlides } from "./paginator";

const section = (lyrics: string, extra = {}) => ({ id: "v1", label: "Verse 1", type: "verse", lyrics, ...extra });

test("two lines per slide stays two rows when a line is long", () => {
  const slides = generateSlides(
    section("Amazing grace\nHow sweet the sound that saved a wretch like me and set my spirit free\nI once was lost"),
    { linesPerSlide: 2, mode: "fixed" },
  );
  for (const s of slides) expect(s.sourceLines.length).toBeLessThanOrEqual(2);
  for (const s of slides) for (const l of s.sourceLines) expect(l.length).toBeLessThanOrEqual(42);
  expect(slides.flatMap((s) => s.sourceLines).join(" ")).toBe(
    "Amazing grace How sweet the sound that saved a wretch like me and set my spirit free I once was lost",
  );
});

test("short lines are left exactly as written", () => {
  const slides = generateSlides(section("Amazing grace\nHow sweet the sound"), { linesPerSlide: 2, mode: "fixed" });
  expect(slides).toHaveLength(1);
  expect(slides[0]!.sourceLines).toEqual(["Amazing grace", "How sweet the sound"]);
});

test("three lines per slide", () => {
  const slides = generateSlides(section("a\nb\nc\nd"), { linesPerSlide: 3, mode: "fixed" });
  expect(slides.map((s) => s.sourceLines.length)).toEqual([3, 1]);
});

test("a translation under the words keeps the lines as written", () => {
  const long = "How sweet the sound that saved a wretch like me and set my spirit free";
  const slides = generateSlides(section(long, { translationLyrics: "Bawo ni ohùn" }), { linesPerSlide: 2, mode: "fixed", dualLanguage: true });
  expect(slides[0]!.sourceLines).toEqual([long]);
});
