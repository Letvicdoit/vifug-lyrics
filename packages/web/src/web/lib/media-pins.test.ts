import { expect, test } from "bun:test";
import { pinnedFirst } from "./media-pins";

test("pinned items come first, in pin order, the rest keep theirs", () => {
  const items = ["a", "b", "c", "d"].map((id) => ({ id }));
  expect(pinnedFirst(items, ["d", "b"]).map((m) => m.id)).toEqual(["d", "b", "a", "c"]);
  expect(pinnedFirst(items, []).map((m) => m.id)).toEqual(["a", "b", "c", "d"]);
  expect(pinnedFirst(items, ["gone"]).map((m) => m.id)).toEqual(["a", "b", "c", "d"]);
});
