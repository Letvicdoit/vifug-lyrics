import { describe, expect, test } from "bun:test";
import { parseVLook, piecesOf, styleOf, tempoStepMs, vsettingsOf } from "./vlyrics";

const show = (lines: string[]) => piecesOf(lines).map((p) => (p.lead ? `${p.lead} | ${p.hero}` : p.hero) + (p.echo > 1 ? ` x${p.echo}` : ""));

describe("piecesOf", () => {
  test("small words lead into the main word", () => {
    expect(show(["I want to see you"])).toEqual(["I | want", "to | see", "you"]);
    expect(show(["Shining in the light of your glory"])).toEqual(["Shining", "in the | light", "of your | glory"]);
  });
  test("a word sung again and again is one piece", () => {
    expect(show(["Holy, holy, holy"])).toEqual(["Holy x3"]);
    expect(show(["Faithful, faithful, faithful forever"])).toEqual(["Faithful x3", "forever"]);
  });
  test("punctuation comes off the main word, and lines are kept apart", () => {
    const p = piecesOf(["Amazing grace!", "How sweet the sound"]);
    expect(p.map((x) => x.hero)).toEqual(["Amazing", "grace", "sweet", "sound"]);
    expect(p.map((x) => x.line)).toEqual([0, 0, 1, 1]);
  });
  test("a run of small words does not grow without end", () => {
    expect(show(["and all of the earth"])).toEqual(["and all of | the", "earth"]);
  });
  test("an empty slide has no pieces", () => {
    expect(piecesOf([])).toEqual([]);
    expect(piecesOf([""])).toEqual([]);
  });
});

describe("styles and settings", () => {
  test("repeats always echo, others take turns", () => {
    const [holy] = piecesOf(["Holy holy"]);
    expect(styleOf("bold", holy!, 0)).toBe("echo");
    const ps = piecesOf(["one two three four five"]);
    expect(ps.map((p, i) => styleOf("bold", p, i))).toEqual(["slide", "wipe", "rise", "stack", "slide"]);
    expect(ps.map((p, i) => styleOf("build", p, i))).toEqual(["zoom", "drop", "zoom", "drop", "zoom"]);
    expect(styleOf("headline", ps[2]!, 2)).toBe("light");
    expect(styleOf("minimal", holy!, 0)).toBe("echo");
  });
  test("reads stored settings safely", () => {
    expect(parseVLook('{"pack":"layers"}')).toEqual({ pack: "layers", showLine: true, accent: null });
    expect(parseVLook("nope")).toBeNull();
    for (const pack of ["build", "headline", "minimal"] as const) expect(parseVLook({ pack })?.pack).toBe(pack);
    expect(parseVLook({ pack: "unknown" })?.pack).toBe("bold");
  });
  test("your own touches are kept, checked and bounded", () => {
    const own = parseVLook({ pack: "build", motion: "zoom", size: 3, asWritten: true, hideLead: true, heroColor: "#ff0", ghost: true });
    expect(own).toEqual({ pack: "build", showLine: true, accent: null, motion: "zoom", size: 1.4, asWritten: true, hideLead: true, heroColor: "#ff0", ghost: true });
    // Unknown or default values are left out, so old looks stay exactly as saved.
    expect(parseVLook({ pack: "bold", motion: "spin", size: 1 })).toEqual({ pack: "bold", showLine: true, accent: null });
    const s = vsettingsOf({ enabled: true, advance: "tempo", bpm: 60, beatsPerPiece: 2 });
    expect(tempoStepMs(s)).toBe(2000);
    expect(vsettingsOf({ bpm: 9999 }).bpm).toBe(200);
  });
});
