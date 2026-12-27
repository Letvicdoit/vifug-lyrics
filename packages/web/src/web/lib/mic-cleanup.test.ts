import { expect, test } from "bun:test";
import { cleanAudio, micCleanupKey, micCleanupOf, micConstraints, parseMicCleanup } from "./mic-cleanup";

test("nothing is cleaned up until chosen", () => {
  expect(micCleanupOf(undefined)).toEqual({ noiseReduction: false, echoCancellation: false });
  expect(micCleanupOf({})).toEqual({ noiseReduction: false, echoCancellation: false });
  // The browser's own clean-up is always switched off explicitly.
  expect(micConstraints(null, {})).toEqual({ noiseSuppression: false, echoCancellation: false, autoGainControl: false, channelCount: { ideal: 2 }, sampleRate: { ideal: 48000 } });
});

test("choices survive the round trip through a key", () => {
  for (const audio of [{}, { noiseSuppression: true }, { echoCancellation: true }, { noiseSuppression: true, echoCancellation: true }]) {
    expect(parseMicCleanup(micCleanupKey(audio))).toEqual(micCleanupOf(audio));
  }
  expect(micCleanupKey({ noiseSuppression: true, echoCancellation: true })).toBe("nr,ec");
  expect(micConstraints("abc", { echoCancellation: true })).toEqual({ deviceId: { ideal: "abc" }, noiseSuppression: false, echoCancellation: true, autoGainControl: false, channelCount: { ideal: 2 }, sampleRate: { ideal: 48000 } });
});

test("a capture card's sound comes untouched: no call clean-up, no gain riding", () => {
  const c = cleanAudio("card");
  expect(c.echoCancellation).toBe(false);
  expect(c.noiseSuppression).toBe(false);
  expect(c.autoGainControl).toBe(false);
  expect(c.channelCount).toEqual({ ideal: 2 });
});
