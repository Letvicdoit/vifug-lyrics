import { describe, expect, test } from "bun:test";
import { categoryId, hasWords, newestFirst, shelfOf } from "./media-shelf";

describe("flyers and backgrounds", () => {
  test("a picture with words on it is a flyer", () => {
    expect(shelfOf({ type: "image", role: null }, "WELCOME TO CHURCH Sunday 9am")).toBe("flyer");
    expect(shelfOf({ type: "image", role: null }, "")).toBe("background");
    expect(shelfOf({ type: "image", role: null }, "lll eee ii |")).toBe("background");
  });
  test("videos are under Videos unless moved", () => {
    expect(shelfOf({ type: "video", role: null }, "")).toBe("video");
    expect(shelfOf({ type: "video", role: "background" }, "")).toBe("background");
    expect(shelfOf({ type: "video", role: "flyer" }, "")).toBe("flyer");
  });
  test("the operator's choice wins", () => {
    expect(shelfOf({ type: "image", role: "background" }, "NIGHT OF GLORY Friday")).toBe("background");
  });
  test("newest first", () => {
    expect(newestFirst([{ createdAt: "2026-01-01" }, { createdAt: "2026-12-01" }])[0]!.createdAt).toBe("2026-12-01");
  });
  test("words", () => expect(hasWords("Tithes and Offering")).toBe(true));
});

describe("categories the operator made", () => {
  test("a picture in a made category is kept there, not under Flyers", () => {
    expect(shelfOf({ type: "image", role: "c:sermons-abc" }, "night of glory friday", ["sermons-abc"])).toBe("c:sermons-abc");
  });
  test("once the category is deleted it goes back to Flyers, Videos or Backgrounds", () => {
    expect(shelfOf({ type: "image", role: "c:gone-xyz" }, "night of glory friday", [])).toBe("flyer");
    expect(shelfOf({ type: "video", role: "c:gone-xyz" }, "", [])).toBe("video");
  });
  test("ids are safe for the server", () => {
    expect(categoryId("Sermon series!")).toMatch(/^sermon-series-[a-z0-9]{1,3}$/);
    expect(categoryId("Église")).toMatch(/^eglise-/);
    expect(categoryId("…")).toMatch(/^category-/);
  });
});
