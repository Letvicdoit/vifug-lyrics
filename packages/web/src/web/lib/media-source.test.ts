import { describe, expect, test } from "bun:test";
import { isMediaSource, mediaSourceId, parseMediaSource } from "./media-source";

describe("media source ids", () => {
  test("round-trip a picture and a video", () => {
    const a = mediaSourceId("/media/a b.jpg?x=1", "image");
    expect(isMediaSource(a)).toBe(true);
    expect(parseMediaSource(a)).toEqual({ url: "/media/a b.jpg?x=1", kind: "image" });
    expect(parseMediaSource(mediaSourceId("session:vid:1", "video"))).toEqual({ url: "session:vid:1", kind: "video" });
  });
  test("other sources are not media", () => {
    expect(isMediaSource("camera:abc")).toBe(false);
  });
});
