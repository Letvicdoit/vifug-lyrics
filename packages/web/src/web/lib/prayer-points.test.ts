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

test("every prayer's label and number is bold yellow, its reference yellow, and the prayer itself is not", () => {
  const refs = ["1 Thess 5:18", "Psa 37:5", "Isa 26:3", "Psa 121:7", "Joel 2:25", "Phil 4:19", "Isa 43:19"];
  prayerDeck(PRAYER_TEMPLATE).slides.slice(1).forEach((s, i) => {
    const f = parseFormats(s.format);
    expect(f.map((r) => s.body.slice(r.start, r.end))).toEqual([`Prayer ${i + 1}:`, refs[i]]);
    expect(f.every((r) => r.color === PRAYER_YELLOW)).toBe(true);
    expect(f[0]!.bold).toBe(true);
  });
});

test("a last line that is not a reference stays white", () => {
  const cut = (b: string) => prayerLabelFormats(b).map((f) => b.slice(f.start, f.end));
  expect(cut("Prayer 1:\nLord, ...\nSong of Songs 2:4")).toEqual(["Prayer 1:", "Song of Songs 2:4"]);
  expect(cut("Prayer 2:\nLord, ...\nJohn 3:16-17")).toEqual(["Prayer 2:", "John 3:16-17"]);
  expect(cut("Prayer 3:\nLord, ...\nPhil. 4:19")).toEqual(["Prayer 3:", "Phil. 4:19"]);
  expect(cut("Prayer 4:\nLord, guard us.\nIn Jesus' name. Amen.")).toEqual(["Prayer 4:"]);
  expect(cut("Prayer 5: Lord, keep us at 5:30 tomorrow")).toEqual(["Prayer 5:"]);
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
