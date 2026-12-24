import { describe, expect, test } from "bun:test";
import { decideLyricMove, runAtEnd, sameWord } from "./lyric-follow";

const w = (s: string) => s.toLowerCase().split(/\s+/).filter((x) => x.length > 1);
const song = [
  "Amazing grace how sweet the sound that saved a wretch like me",
  "I once was lost but now am found was blind but now I see",
  "How great is our God sing with me how great is our God", // chorus
  "Twas grace that taught my heart to fear and grace my fears relieved",
  "How great is our God sing with me how great is our God", // chorus again
].map(w);
const base = { slides: song, lookahead: 3, aheadWords: 3, sinceMove: 5000, cameFrom: -1 };

describe("lyric follow: ahead of the singer", () => {
  test("words that sound alike", () => {
    expect(sameWord("sounds", "sound")).toBe(true);
    expect(sameWord("wretched", "wretch")).toBe(false);
    expect(sameWord("graced", "grace")).toBe(true);
  });
  test("a run in order, one slip forgiven", () => {
    expect(runAtEnd(w("that saved uh wretch like"), song[0]!).len).toBe(4);
  });
  test("moves on as the last words of the slide are sung", () => {
    expect(decideLyricMove({ ...base, current: 0, heard: w("sweet the sound that saved wretch") })?.to).toBe(1);
    expect(decideLyricMove({ ...base, current: 0, heard: w("amazing grace how sweet") })).toBeNull();
  });
  test("a chorus that repeats its own words waits for the second time", () => {
    expect(decideLyricMove({ ...base, current: 2, heard: w("how great is our god") })).toBeNull();
    expect(decideLyricMove({ ...base, current: 2, heard: w("sing with me how great is our god") })?.to).toBe(3);
  });
  test("the first two words of the next slide are enough", () => {
    expect(decideLyricMove({ ...base, aheadWords: 0, current: 0, heard: w("la la once was") })).toEqual({ to: 1, why: "next" });
  });
  test("switches from a verse straight to the chorus", () => {
    // On verse 2 (slide 3), the singer goes to the chorus: its next appearance is slide 4.
    expect(decideLyricMove({ ...base, current: 3, heard: w("how great is our god") })?.to).toBe(4);
    // Back to verse one from the chorus.
    expect(decideLyricMove({ ...base, current: 2, heard: w("amazing grace how sweet the") })).toEqual({ to: 0, why: "jump" });
  });
  test("does not get pulled back while the old slide is finished", () => {
    expect(decideLyricMove({ ...base, current: 1, cameFrom: 0, sinceMove: 1500, heard: w("that saved wretch like me") })).toBeNull();
    expect(decideLyricMove({ ...base, current: 1, sinceMove: 300, heard: w("now am found was blind but") })).toBeNull();
  });
});
