import { describe, expect, it } from "bun:test";
import { checkUrl, classifyUrl, isUrlSource, urlOfSource, urlSourceId } from "./url-stream";

describe("url stream", () => {
  it("round-trips a link through a source id", () => {
    const u = "http://192.168.1.20:8080/video?x=1&y=2";
    expect(isUrlSource(urlSourceId(u))).toBe(true);
    expect(urlOfSource(urlSourceId(u))).toBe(u);
  });
  it("tells kinds apart", () => {
    expect(classifyUrl("http://a/live/stream.m3u8")).toBe("hls");
    expect(classifyUrl("https://a/clip.MP4")).toBe("video");
    expect(classifyUrl("http://192.168.1.20:8080/video")).toBe("mjpeg");
    expect(classifyUrl("http://cam.local/mjpg/video.mjpg")).toBe("mjpeg");
  });
  it("checks an address", () => {
    expect(checkUrl("http://192.168.1.20:8080/video", false)).toBeNull();
    expect(checkUrl("not a link", false)).toMatch(/web address/);
    expect(checkUrl("rtsp://cam/stream", false)).toMatch(/RTSP/);
    expect(checkUrl("http://192.168.1.20/video", true)).toMatch(/secure/);
    expect(checkUrl("https://cam.example.com/video", true)).toBeNull();
  });
});
