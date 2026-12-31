import { expect, test } from "bun:test";
import { parseFormats } from "./rich-text";
import { prayerDeck, prayerLabelFormats, PRAYER_TEMPLATE, PRAYER_YELLOW, findScriptureRefs, isPrayer, refreshPrayerFormats } from "./prayer-points";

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

test("every scripture reference on a prayer slide is found, wherever it is", () => {
  const t = "Prayer 2:\nLord, heal me (Psa 37:5; Isa 26:3) and keep me. Amen.\nPhil. 4:6-7, Rom 8:28; 12:1-2";
  expect(findScriptureRefs(t).map(([a, b]) => t.slice(a, b))).toEqual(["Psa 37:5", "Isa 26:3", "Phil. 4:6-7", "Rom 8:28; 12:1-2"]);
  expect(prayerLabelFormats(t).length).toBe(5);
});

test("full names, numbered books and chapters without a verse", () => {
  const t = "As Psalm 23 says, and Song of Songs 2:4, 1 Corinthians 13:4-7, II Cor 5:17 and 1st John 1:9. John 3:16, 18";
  expect(findScriptureRefs(t).map(([a, b]) => t.slice(a, b))).toEqual(["Psalm 23", "Song of Songs 2:4", "1 Corinthians 13:4-7", "II Cor 5:17", "1st John 1:9", "John 3:16, 18"]);
});

test("numbers after ordinary words are not references", () => {
  expect(findScriptureRefs("Prayer 1: order my steps in 2027, my job 2 days a week, Amen. 3:16")).toEqual([]);
});

test("a prayer is recognised without a label, and only its references turn yellow", () => {
  const t = "Father, keep my household in Your peace, in Jesus’ name. Amen.\nPsa 121:7; Isa 26:3";
  expect(isPrayer(t)).toBe(true);
  expect(prayerLabelFormats(t).map((f) => t.slice(f.start, f.end))).toEqual(["Psa 121:7", "Isa 26:3"]);
  expect(isPrayer("Welcome to our Sunday service. John 3:16")).toBe(false);
  expect(prayerLabelFormats("Welcome to our Sunday service. John 3:16")).toEqual([]);
});

test("after an edit the yellow goes back to the label and references only", () => {
  const t = "Prayer 1:\nLord, I release every burden, in Jesus’ name. Amen.\nPsa 37:5";
  const stretched = [{ start: 0, end: t.length, color: PRAYER_YELLOW }, { start: 10, end: 14, italic: true }];
  const out = refreshPrayerFormats(t, stretched);
  expect(out.filter((f) => f.color === PRAYER_YELLOW).map((f) => t.slice(f.start, f.end))).toEqual(["Prayer 1:", "Psa 37:5"]);
  expect(out.some((f) => f.italic)).toBe(true);
  // An ordinary slide's own colours are left alone.
  const plain = [{ start: 0, end: 5, color: "#ff0000" }];
  expect(refreshPrayerFormats("Hello world", plain)).toBe(plain);
});
