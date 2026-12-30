import { expect, test } from "bun:test";
import { parseFormats } from "./rich-text";
import { prayerDeck, prayerLabelFormats, PRAYER_TEMPLATE, PRAYER_YELLOW } from "./prayer-points";

test("the template is a title slide and seven prayer slides", () => {
  const deck = prayerDeck(PRAYER_TEMPLATE);
  expect(deck.title).toBe("Intercessory Prayer Points");
  expect(deck.slides).toHaveLength(8);
  expect(deck.slides[0]!.body).toBe("INTERCESSORY PRAYER POINTS");
  expect(deck.slides[0]!.format).toBeNull();
  expect(deck.slides[1]!.body.split("\n")).toEqual([
    "Prayer 1:",
    "Father, thank You for preserving my life, family, and sanity throughout 2026. For the seen and unseen battles You won for me, receive all the glory, in Jesus’ name. Amen.",
    "1 Thess 5:18",
  ]);
  expect(deck.slides[7]!.body.endsWith("Isa 43:19")).toBe(true);
});

test("every prayer's label and number is bold yellow, and nothing else", () => {
  for (const s of prayerDeck(PRAYER_TEMPLATE).slides.slice(1)) {
    const f = parseFormats(s.format);
    expect(f).toHaveLength(1);
    expect(s.body.slice(f[0]!.start, f[0]!.end)).toMatch(/^Prayer \d:$/);
    expect(f[0]!.color).toBe(PRAYER_YELLOW);
    expect(f[0]!.bold).toBe(true);
  }
});

test("labels written other ways are found; other text is left alone", () => {
  const cut = (b: string) => prayerLabelFormats(b).map((f) => b.slice(f.start, f.end));
  expect(cut("PRAYER POINT 12 - Lord, ...")).toEqual(["PRAYER POINT 12 -"]);
  expect(cut("Prayer 3: Father, ...")).toEqual(["Prayer 3:"]);
  expect(cut("Father, we pray")).toEqual([]);
  expect(cut("A prayer 3 times a day")).toEqual([]);
});

test("pasted prayers without a title still make a deck", () => {
  const deck = prayerDeck("Prayer 1:\nLord, ...\n\nPrayer 2:\nFather, ...");
  expect(deck.title).toBe("Prayer points");
  expect(deck.slides).toHaveLength(2);
});
