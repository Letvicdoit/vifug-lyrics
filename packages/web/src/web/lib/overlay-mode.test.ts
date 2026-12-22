import { expect, test } from "bun:test";
import { overlayModeFor, usesBand } from "./live-bus";

test("with nothing set per kind, songs and verses follow the one choice", () => {
  expect(overlayModeFor({}, "song")).toBe("fullscreen");
  expect(overlayModeFor({ overlayMode: "lower_third" }, "bible")).toBe("lower_third");
  expect(overlayModeFor({ overlayMode: "lower_third" }, "song")).toBe("lower_third");
});

test("lyrics full screen over the camera, verses as a lower third", () => {
  const c = { overlayMode: "lower_third" as const, overlayModeSong: "fullscreen" as const };
  expect(overlayModeFor(c, "song")).toBe("fullscreen");
  expect(overlayModeFor(c, undefined)).toBe("fullscreen");
  expect(overlayModeFor(c, "bible")).toBe("lower_third");
  expect(usesBand(c)).toBe(true);
});

test("the band's settings are hidden only when nothing uses the band", () => {
  expect(usesBand({ overlayModeSong: "fullscreen", overlayModeBible: "fullscreen" })).toBe(false);
  expect(usesBand({ overlayMode: "fullscreen", overlayModeBible: "lower_third" })).toBe(true);
});
