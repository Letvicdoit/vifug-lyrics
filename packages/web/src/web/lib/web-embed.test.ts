import { describe, expect, it, test } from "bun:test";
import { embedFor, isWebSource, parseWebSource, webSourceId, youtubeStart, needsDesktop } from "./web-embed";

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
  it("turns Facebook video and live links into Facebook's player", () => {
    const fb = (u: string, m = false) => embedFor(u, m);
    const a = fb("https://www.facebook.com/SomeChurch/videos/1234567890/");
    expect("error" in a ? a.error : a.kind).toBe("facebook");
    expect("error" in a ? "" : a.href).toBe("https://www.facebook.com/SomeChurch/videos/1234567890/");
    expect(src("https://www.facebook.com/SomeChurch/videos/1234567890/")).toBe(
      "https://www.facebook.com/plugins/video.php?href=" + encodeURIComponent("https://www.facebook.com/SomeChurch/videos/1234567890/") + "&show_text=false&autoplay=true&mute=0&allowfullscreen=true",
    );
    expect(src("https://m.facebook.com/watch/?v=987", true)).toContain(encodeURIComponent("https://www.facebook.com/watch/?v=987") + "&show_text=false&autoplay=true&mute=1");
    expect(src("https://web.facebook.com/watch/live/?v=55")).toContain("plugins/video.php");
    expect(src("https://fb.watch/abcDEF/")).toContain(encodeURIComponent("https://fb.watch/abcDEF/"));
    expect(src("https://www.facebook.com/share/v/1AbCd/")).toContain("plugins/video.php");
    expect(src("https://www.facebook.com/reel/42")).toContain("plugins/video.php");
    expect(src("https://www.facebook.com/SomeChurch/live")).toContain("plugins/video.php");
    expect(src("https://www.facebook.com/SomeChurch")).toMatch(/Facebook video/);
  });
});

test("turns Instagram and TikTok videos into their players, and their live streams into desktop pages", () => {
  const ig = embedFor("https://www.instagram.com/reel/C1a2B3c4D5e/?igsh=abc", false);
  expect("error" in ig ? ig.error : ig.src).toBe("https://www.instagram.com/reel/C1a2B3c4D5e/embed/");
  const post = embedFor("https://instagram.com/p/C1a2B3c4D5e/", false);
  expect("error" in post ? post.error : post.src).toBe("https://www.instagram.com/p/C1a2B3c4D5e/embed/");
  const igLive = embedFor("https://www.instagram.com/somechurch/live/", false);
  expect("error" in igLive ? igLive.error : [igLive.kind, igLive.site, needsDesktop(igLive)]).toEqual(["live", "Instagram", true]);
  expect("error" in embedFor("https://www.instagram.com/somechurch/", false)).toBe(true);

  const tt = embedFor("https://www.tiktok.com/@somechurch/video/7234567890123456789?lang=en", true);
  expect("error" in tt ? tt.error : tt.src.split("?")[0]).toBe("https://www.tiktok.com/player/v1/7234567890123456789");
  expect("error" in tt ? "" : tt.src).toContain("muted=1");
  const ttLive = embedFor("https://www.tiktok.com/@somechurch/live", false);
  expect("error" in ttLive ? ttLive.error : [ttLive.kind, ttLive.site, ttLive.src]).toEqual(["live", "TikTok", "https://www.tiktok.com/@somechurch/live"]);
  expect("error" in embedFor("https://vm.tiktok.com/ZMabc123/", false)).toBe(true);
  const page = embedFor("https://example.org/", false);
  expect("error" in page ? true : needsDesktop(page)).toBe(false);
});
