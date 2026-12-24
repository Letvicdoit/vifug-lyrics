import { describe, expect, test } from "bun:test";
import { hasWords, newestFirst, shelfOf } from "./media-shelf";

describe("flyers and backgrounds", () => {
  test("a picture with words on it is a flyer", () => {
    expect(shelfOf({ type: "image", role: null }, "WELCOME TO CHURCH Sunday 9am")).toBe("flyer");
    expect(shelfOf({ type: "image", role: null }, "")).toBe("background");
    expect(shelfOf({ type: "image", role: null }, "lll eee ii |")).toBe("background");
  });
  test("videos are backgrounds unless moved", () => {
    expect(shelfOf({ type: "video", role: null }, "")).toBe("background");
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
