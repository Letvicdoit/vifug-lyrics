import { describe, expect, test } from "bun:test";
import { keyWordIndex, parseLyricMotion, wordAnimation, wordStep, DEFAULT_LYRIC_MOTION } from "./lyric-motion";

describe("keyWordIndex", () => {
  test("the longest word that is not a small word", () => {
    expect(keyWordIndex("Amazing grace how sweet the sound")).toBe(0);
    expect(keyWordIndex("How great is our God")).toBe(1);
    expect(keyWordIndex("Hallelujah, hallelujah!")).toBe(1);
  });
  test("a one-word line, or one of only small words, has none", () => {
    expect(keyWordIndex("Hallelujah")).toBe(-1);
    expect(keyWordIndex("and the of")).toBe(-1);
    expect(keyWordIndex("")).toBe(-1);
  });
});

describe("parseLyricMotion", () => {
  test("off when nothing is on", () => {
    expect(parseLyricMotion(null)).toBeNull();
    expect(parseLyricMotion('{"style":"none","emphasis":false}')).toBeNull();
    expect(parseLyricMotion("not json")).toBeNull();
  });
  test("clamps what it reads", () => {
    expect(parseLyricMotion('{"style":"pop","emphasis":true,"size":5,"stepMs":1}')).toEqual({ style: "pop", emphasis: true, size: 1.8, color: null, stepMs: 30 });
    expect(parseLyricMotion({ style: "bogus", emphasis: true })?.style).toBe("none");
  });
});

describe("word timing", () => {
  test("a long slide speeds up so the last word is not late", () => {
    expect(wordStep(DEFAULT_LYRIC_MOTION, 5)).toBe(DEFAULT_LYRIC_MOTION.stepMs);
    expect(wordStep(DEFAULT_LYRIC_MOTION, 101)).toBe(25);
  });
  test("each word is delayed by its place", () => {
    expect(wordAnimation({ ...DEFAULT_LYRIC_MOTION, style: "word" }, 3, 100)).toContain("300ms both");
    expect(wordAnimation({ ...DEFAULT_LYRIC_MOTION, style: "none" }, 3, 100)).toBeUndefined();
  });
});
