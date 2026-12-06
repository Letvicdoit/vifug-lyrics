import { describe, expect, test } from "bun:test";
import { SwitchGuard, chapterOf, isAway, isInstruction } from "./switch-guard";

const ctx = { book: "john", chapter: 3 };

describe("isAway", () => {
  test("same chapter is not away", () => {
    expect(isAway("john 3:16", ctx)).toBe(false);
    expect(isAway("John 3", ctx)).toBe(false);
  });
  test("another chapter or book is away", () => {
    expect(isAway("john 4:1", ctx)).toBe(true);
    expect(isAway("romans 3:16", ctx)).toBe(true);
    expect(isAway("1 corinthians 13:4-7", ctx)).toBe(true);
  });
  test("nothing on screen means nothing to be away from", () => {
    expect(isAway("romans 8:1", null)).toBe(false);
  });
  test("parses queries", () => {
    expect(chapterOf("1 Corinthians 13:4-7")).toEqual({ book: "1 corinthians", chapter: 13 });
  });
});

describe("isInstruction", () => {
  test("a short instruction", () => {
    expect(isInstruction("Turn with me to Romans eight")).toBe(true);
    expect(isInstruction("Okay let's go to John three sixteen")).toBe(true);
  });
  test("a mention inside a longer thought is not", () => {
    expect(isInstruction("As the Lord says in John three sixteen for God so loved the world")).toBe(false);
    expect(isInstruction("This reminds me of Romans eight twenty eight where we are told that all things work together for good")).toBe(false);
  });
});

describe("SwitchGuard", () => {
  test("same chapter goes at once", () => {
    const g = new SwitchGuard();
    expect(g.decide({ why: "paraphrased", query: "john 3:17", words: 5, confidence: 76 }, ctx, "careful", 0).go).toBe(true);
  });
  test("quick mode never holds", () => {
    const g = new SwitchGuard();
    expect(g.decide({ why: "quoted", query: "romans 8:1", words: 6, confidence: 68 }, ctx, "quick", 0).go).toBe(true);
  });
  test("a few words of another verse are held", () => {
    const g = new SwitchGuard();
    const r = g.decide({ why: "quoted", query: "psalm 23:1", words: 6, confidence: 68 }, ctx, "careful", 0);
    expect(r).toEqual({ go: false, first: true });
  });
  test("a long quotation of another passage goes through", () => {
    const g = new SwitchGuard();
    expect(g.decide({ why: "quoted", query: "psalm 23:1", words: 12, confidence: 98 }, ctx, "careful", 0).go).toBe(true);
  });
  test("a passing mention is held, an instruction is not", () => {
    const g = new SwitchGuard();
    expect(g.decide({ why: "reference", query: "romans 8:28", words: 18, confidence: 100, sentence: "as Paul tells us in Romans eight twenty eight all things work together" }, ctx, "careful", 0).go).toBe(false);
    expect(g.decide({ why: "reference", query: "romans 8:28", words: 6, confidence: 100, sentence: "Turn with me to Romans eight" }, ctx, "careful", 100).go).toBe(true);
  });
  test("a held passage heard again later goes through", () => {
    const g = new SwitchGuard();
    const ev = { why: "paraphrased" as const, query: "psalm 23:1", words: 7, confidence: 78 };
    expect(g.decide(ev, ctx, "careful", 0).go).toBe(false);
    expect(g.decide(ev, ctx, "careful", 1000)).toEqual({ go: false, first: false });
    expect(g.decide(ev, ctx, "careful", 3000).go).toBe(true);
  });
  test("a stale hold is forgotten", () => {
    const g = new SwitchGuard();
    const ev = { why: "paraphrased" as const, query: "psalm 23:1", words: 7, confidence: 78 };
    g.decide(ev, ctx, "careful", 0);
    expect(g.decide(ev, ctx, "careful", 30_000)).toEqual({ go: false, first: true });
  });
});
