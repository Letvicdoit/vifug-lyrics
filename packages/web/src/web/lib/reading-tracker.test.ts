import { expect, test } from "bun:test";
import { ReadingTracker } from "./reading-tracker";

const JOHN = "For God so loved the world, that he gave his only begotten Son, that whosoever believeth in him should not perish, but have everlasting life.";

test("the reading ends on a pause after its last words", () => {
  const r = new ReadingTracker();
  r.start(JOHN);
  expect(r.heard("for god so loved the world that he gave", 0)).toBe(false);
  expect(r.tick(5000)).toBe(false); // a pause half way is not the end
  expect(r.heard("his only begotten son that whosoever believeth in him", 6000)).toBe(false);
  expect(r.heard("should not perish but have everlasting life", 9000)).toBe(false);
  expect(r.progress).toBe(1);
  expect(r.tick(9800)).toBe(false);
  expect(r.tick(10_600)).toBe(true);
  expect(r.state).toBe("finished");
});

test("the reading ends when the talk moves on without a pause", () => {
  const r = new ReadingTracker();
  r.start(JOHN);
  r.heard("for god so loved the world that he gave his only begotten son", 0);
  r.heard("that whosoever believeth in him should not perish but have everlasting life", 1000);
  expect(r.heard("now church what does this mean for", 2000)).toBe(false);
  expect(r.heard("us today", 2500)).toBe(true);
});

test("words that are not the passage do not count as reading it", () => {
  const r = new ReadingTracker();
  r.start(JOHN);
  r.heard("good morning everyone please turn with me to john chapter three", 0);
  expect(r.progress).toBe(0);
  expect(r.tick(60_000)).toBe(false);
});

test("a reader who skips the last verse is still caught once the talk moves on", () => {
  const r = new ReadingTracker();
  r.start(JOHN);
  r.heard("for god so loved the world that he gave his only begotten son that whosoever believeth in him", 0);
  let done = false;
  for (const w of "and you know church this is the heart of the gospel message we preach every single sunday morning".split(" ")) done = r.heard(w, 1000) || done;
  expect(done).toBe(true);
});
