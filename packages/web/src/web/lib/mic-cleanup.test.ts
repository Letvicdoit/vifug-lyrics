import { expect, test } from "bun:test";
import { cleanAudio, isMixerFeed, micCleanupKey, micCleanupOf, micConstraints, parseMicCleanup, programmeCleanup } from "./mic-cleanup";

test("nothing is cleaned up until chosen", () => {
  expect(micCleanupOf(undefined)).toEqual({ noiseReduction: false, echoCancellation: false, mixer: "auto" });
  expect(micCleanupOf({})).toEqual({ noiseReduction: false, echoCancellation: false, mixer: "auto" });
  // The browser's own clean-up is always switched off explicitly.
  expect(micConstraints(null, {})).toEqual({ noiseSuppression: false, echoCancellation: false, autoGainControl: true });
});

test("choices survive the round trip through a key", () => {
  for (const audio of [
    {},
    { noiseSuppression: true },
    { echoCancellation: true },
    { noiseSuppression: true, echoCancellation: true },
    { mixerFeed: "on" as const },
    { mixerFeed: "off" as const, echoCancellation: true },
  ]) {
    expect(parseMicCleanup(micCleanupKey(audio))).toEqual(micCleanupOf(audio));
  }
  expect(micCleanupKey({ noiseSuppression: true, echoCancellation: true })).toBe("nr,ec");
  expect(micConstraints("abc", { echoCancellation: true })).toEqual({ deviceId: { ideal: "abc" }, noiseSuppression: false, echoCancellation: true, autoGainControl: true });
});

test("a capture card's sound comes untouched: no call clean-up, no gain riding", () => {
  const c = cleanAudio("card");
  expect(c.echoCancellation).toBe(false);
  expect(c.noiseSuppression).toBe(false);
  expect(c.autoGainControl).toBe(false);
  expect(c.channelCount).toEqual({ ideal: 2 });
});

test("a mixer or interface is told apart from a microphone by its name", () => {
  for (const name of [
    "Focusrite Scarlett 2i2 USB",
    "Microphone (USB Audio CODEC )",
    "Line In (Realtek High Definition Audio)",
    "BEHRINGER UMC204HD",
    "Yamaha MG10XU",
    "X32 Rack",
    "Line (2- Allen & Heath ZED)",
    "Stereo Mix (Realtek(R) Audio)",
    "BlackHole 2ch",
    "RODECaster Pro II",
  ]) {
    expect(isMixerFeed(name, "auto")).toBe(true);
  }
  for (const name of [
    "MacBook Pro Microphone",
    "Microphone Array (Intel Smart Sound Technology)",
    "Headset Microphone (Jabra EVOLVE 20)",
    "Default - Microphone (Realtek(R) Audio)",
    "AirPods Pro",
    "",
  ]) {
    expect(isMixerFeed(name, "auto")).toBe(false);
  }
  expect(isMixerFeed(null, "auto")).toBe(false);
});

test("the operator's choice beats the name", () => {
  expect(isMixerFeed("MacBook Pro Microphone", "on")).toBe(true);
  expect(isMixerFeed("Focusrite Scarlett 2i2", "off")).toBe(false);
});

test("a mixer opens as it comes: stereo, no gain riding; a mic keeps its gain", () => {
  const mixer = micConstraints("desk", { mixer: "auto" }, "Behringer UMC404HD");
  expect(mixer.autoGainControl).toBe(false);
  expect(mixer.channelCount).toEqual({ ideal: 2 });
  expect(mixer.echoCancellation).toBe(false);
  expect(micConstraints("desk", { mixer: "auto", echoCancellation: true }, "Behringer UMC404HD").echoCancellation).toBe(true);
  expect(micConstraints("mic", { mixer: "auto" }, "MacBook Pro Microphone").autoGainControl).toBe(true);
});

test("a mixer's music goes to a stream or recording without the noise reduction", () => {
  const chosen = parseMicCleanup("nr,ec");
  expect(programmeCleanup(chosen, true)).toEqual({ noiseReduction: false, echoCancellation: true, mixer: "auto" });
  // A microphone keeps what was chosen.
  expect(programmeCleanup(chosen, false)).toEqual(chosen);
});
