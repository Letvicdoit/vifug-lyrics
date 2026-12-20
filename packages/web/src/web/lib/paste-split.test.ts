import { describe, expect, it } from "bun:test";
import { fitToSlides, parsePastedSong } from "./paste-split";

const song = `Verse 1
Amazing grace how sweet the sound
That saved a wretch like me
I once was lost but now am found
Was blind but now I see

Chorus
My chains are gone
I've been set free`;

describe("fitToSlides", () => {
  it("cuts each section into boxes of the chosen line count, keeping its label", () => {
    const two = fitToSlides(parsePastedSong(song), 2);
    expect(two.map((s) => s.label)).toEqual(["Verse 1", "Verse 1", "Chorus"]);
    expect(two.map((s) => s.lyrics.split("\n").length)).toEqual([2, 2, 2]);
    const three = fitToSlides(parsePastedSong(song), 3);
    expect(three.map((s) => s.lyrics.split("\n").length)).toEqual([3, 1, 2]);
  });
  it("splits a line too long for one row before counting", () => {
    const long = "For God so loved the world that he gave his only begotten Son";
    const out = fitToSlides(parsePastedSong(long), 2);
    expect(out).toHaveLength(1);
    expect(out[0]!.lyrics.split("\n").length).toBe(2);
  });
  it("leaves a section that already fits alone", () => {
    const out = fitToSlides(parsePastedSong("Short line\nAnother"), 2);
    expect(out[0]!.lyrics).toBe("Short line\nAnother");
  });
  it("breaks a whole song pasted without blank lines into slides", () => {
    const lines = Array.from({ length: 7 }, (_, i) => `Line number ${i + 1}`).join("\n");
    expect(fitToSlides(parsePastedSong(lines), 2).map((s) => s.lyrics.split("\n").length)).toEqual([2, 2, 2, 1]);
  });
});
