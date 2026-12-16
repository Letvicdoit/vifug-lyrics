import { describe, expect, it } from "bun:test";
import { embedFor, isWebSource, parseWebSource, webSourceId, youtubeStart } from "./web-embed";

const src = (u: string, m = false) => { const e = embedFor(u, m); return "error" in e ? e.error : e.src; };

describe("web embed", () => {
  it("round-trips a source id", () => {
    const id = webSourceId("https://example.com/a?b=1", true);
    expect(isWebSource(id)).toBe(true);
    expect(parseWebSource(id)).toEqual({ url: "https://example.com/a?b=1", muted: true });
    expect(parseWebSource(webSourceId("https://x.org", false)).muted).toBe(false);
  });
  it("embeds YouTube in every common shape", () => {
    const id = "dQw4w9WgXcQ";
    for (const u of [`https://www.youtube.com/watch?v=${id}`, `https://youtu.be/${id}?t=5`, `https://www.youtube.com/live/${id}?feature=share`, `https://m.youtube.com/watch?v=${id}&list=x`, `https://www.youtube.com/shorts/${id}`, `https://www.youtube.com/embed/${id}`]) {
      expect(src(u)).toContain(`youtube-nocookie.com/embed/${id}?autoplay=1&mute=0`);
    }
    expect(src(`https://youtu.be/${id}`, true)).toContain("mute=1");
  });
  it("keeps the start time of a shared link", () => {
    const id = "dQw4w9WgXcQ";
    expect(src(`https://youtu.be/${id}?t=90`)).toContain("&start=90");
    expect(src(`https://www.youtube.com/watch?v=${id}&t=1m30s`)).toContain("&start=90");
    expect(src(`https://www.youtube.com/watch?v=${id}`)).not.toContain("start=");
    expect(youtubeStart("1h2m3s")).toBe(3723);
    expect(youtubeStart("42s")).toBe(42);
    expect(youtubeStart("abc")).toBe(0);
  });
  it("handles a channel live page and refuses a bare handle", () => {
    expect(src("https://www.youtube.com/channel/UC1234567890abcdefghij/live")).toContain("live_stream?channel=UC1234567890abcdefghij");
    expect(src("https://www.youtube.com/@mychurch/live")).toMatch(/handle/);
    expect(src("https://www.youtube.com/")).toMatch(/Could not find/);
  });
  it("vimeo and ordinary pages", () => {
    expect(src("https://vimeo.com/123456789")).toContain("player.vimeo.com/video/123456789");
    expect(src("https://example.org/news")).toBe("https://example.org/news");
    expect(src("nonsense")).toMatch(/web address/);
    expect(src("ftp://x.com/a")).toMatch(/https/);
  });
});
