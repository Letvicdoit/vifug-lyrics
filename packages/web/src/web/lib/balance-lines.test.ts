import { expect, test } from "bun:test";
import { balanceLines, rowsFor, splitLongLines } from "./balance-lines";

test("even rows, not a ragged last row", () => {
  const rows = balanceLines("For God so loved the world, that he gave his only begotten Son", 2);
  expect(rows.length).toBe(2);
  expect(Math.abs(rows[0]!.length - rows[1]!.length)).toBeLessThan(12);
  expect(rows.join(" ")).toBe("For God so loved the world, that he gave his only begotten Son");
});

test("three rows for a verse, every word kept in order", () => {
  const v = "For God so loved the world, that he gave his only begotten Son, that whosoever believeth in him should not perish, but have everlasting life.";
  const rows = balanceLines(v, 3);
  expect(rows.length).toBe(3);
  expect(rows.join(" ")).toBe(v);
  const lens = rows.map((r) => r.length);
  expect(Math.max(...lens) - Math.min(...lens)).toBeLessThan(15);
});

test("never more rows than words", () => {
  expect(balanceLines("Amen", 3)).toEqual(["Amen"]);
  expect(balanceLines("", 2)).toEqual([]);
});

test("rows needed grows with length, up to the limit", () => {
  expect(rowsFor("Jesus wept.", 3)).toBe(1);
  expect(rowsFor("x".repeat(90), 3)).toBe(2);
  expect(rowsFor("x".repeat(400), 3)).toBe(3);
});

test("only lines too long for one row are split", () => {
  const out = splitLongLines(["Amazing grace", "How sweet the sound that saved a wretch like me and set me free"]);
  expect(out[0]).toEqual({ text: "Amazing grace", from: 0 });
  expect(out.length).toBe(3);
  expect(out[1]!.from).toBe(1);
  expect(out[2]!.from).toBe(1);
});
