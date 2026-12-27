import { expect, test } from "bun:test";
import { hiFiOpus } from "./cast";

const SDP = "v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111 63\r\na=rtpmap:111 opus/48000/2\r\na=fmtp:111 minptime=10;useinbandfec=1\r\na=rtpmap:63 red/48000/2\r\n";

test("phone sound asks for 128 kbps stereo Opus", () => {
  const out = hiFiOpus(SDP);
  expect(out).toContain("a=fmtp:111 minptime=10;stereo=1;sprop-stereo=1;maxaveragebitrate=128000;useinbandfec=1\r\n");
  expect(out.match(/a=fmtp:111/g)?.length).toBe(1);
  // Done twice, nothing doubles.
  expect(hiFiOpus(out)).toBe(out);
});

test("an Opus line with no parameters gets them", () => {
  const out = hiFiOpus("a=rtpmap:109 opus/48000/2\r\na=rtpmap:0 PCMU/8000\r\n");
  expect(out).toBe("a=rtpmap:109 opus/48000/2\r\na=fmtp:109 stereo=1;sprop-stereo=1;maxaveragebitrate=128000;useinbandfec=1\r\na=rtpmap:0 PCMU/8000\r\n");
});

test("no Opus, no change", () => {
  expect(hiFiOpus("v=0\r\nm=video 9\r\n")).toBe("v=0\r\nm=video 9\r\n");
});
