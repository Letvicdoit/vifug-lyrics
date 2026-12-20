import { expect, test } from "bun:test";
import { addUse } from "./bible-history";

const use = (verses: number[], live = false, versionId = "kjv") => ({
  versionId, version: versionId.toUpperCase(), code: "JHN", chapter: 3, verses,
  caption: `John 3:${verses.join("-")}`, snippet: "For God so loved", live,
});

test("newest first, a passage used again moves to the top", () => {
  let list = addUse([], use([16]));
  list = addUse(list, use([17]));
  list = addUse(list, use([16]));
  expect(list.map((e) => e.verses[0])).toEqual([16, 17]);
});

test("once live, it stays marked live", () => {
  let list = addUse([], use([16], true));
  list = addUse(list, use([16], false));
  expect(list[0]!.live).toBe(true);
});

test("a different version is a different use", () => {
  let list = addUse([], use([16]));
  list = addUse(list, use([16], false, "niv"));
  expect(list.length).toBe(2);
});

test("a range is one entry", () => {
  const list = addUse([], use([16, 17, 18]));
  expect(list[0]!.key).toBe("JHN-3-16_17_18");
});
