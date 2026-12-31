import { expect, test } from "bun:test";
import { deepgramHints, deepgramUrl, redialDelay, uploadBehind } from "./deepgram";

const BOOKS = ["1 corinthians", "2 corinthians", "galatians", "song of solomon"];

test("English on nova-3 is told the Bible's book names, once each", () => {
  const terms = new URL(deepgramUrl({ model: "nova-3", language: "en" }, BOOKS)).searchParams.getAll("keyterm");
  expect(terms.slice(0, 3)).toEqual(["Corinthians", "Galatians", "Song of Solomon"]);
  expect(terms).toContain("verse thirteen");
  expect(terms.length).toBeLessThanOrEqual(100);
});

test("no hints for another language, an older model, or with Scripture following off", () => {
  expect(deepgramUrl({ model: "nova-2", language: "fr" }, BOOKS)).not.toContain("keyterm");
  expect(deepgramUrl({ model: "nova-3", language: "sw" }, BOOKS)).not.toContain("keyterm");
  expect(deepgramHints("nova-3", undefined)).toEqual([]);
});

test("a dropped line is dialled again, slower each time", () => {
  expect([0, 1, 2, 9].map(redialDelay)).toEqual([500, 1000, 2000, 8000]);
});

test("a queue of over four seconds of sound is behind", () => {
  expect(uploadBehind(5_000)).toBe(false);
  expect(uploadBehind(30_000)).toBe(true);
});
