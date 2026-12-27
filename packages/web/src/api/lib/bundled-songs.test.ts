import { describe, expect, test } from "bun:test";
import { songKey } from "./song-key";
import { openHymnalSongs } from "../seed-data/open-hymnal";
import { parseStructure } from "./structure";

describe("bundled songs", () => {
  test("the same hymn under another title is recognised by its first words", () => {
    expect(songKey("Rock of Ages, Cleft for Me")).toBe(songKey("Rock of Ages, cleft for me, let me hide"));
    expect(songKey("Hark! The Herald Angels Sing")).toBe("hark the herald angels sing");
  });
  test("every bundled song parses into verses", () => {
    expect(openHymnalSongs.length).toBe(10);
    for (const s of openHymnalSongs) {
      const sections = parseStructure(s.raw, s.title);
      expect(sections.length).toBeGreaterThan(1);
      expect(sections.every((x) => x.lyrics.trim().length > 20)).toBe(true);
    }
  });
});
