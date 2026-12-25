import { expect, test } from "bun:test";
import { micCleanupKey, micCleanupOf, micConstraints, parseMicCleanup } from "./mic-cleanup";

test("nothing is cleaned up until chosen", () => {
  expect(micCleanupOf(undefined)).toEqual({ noiseReduction: false, echoCancellation: false });
  expect(micCleanupOf({})).toEqual({ noiseReduction: false, echoCancellation: false });
  // The browser's own clean-up is always switched off explicitly.
  expect(micConstraints(null, {})).toEqual({ noiseSuppression: false, echoCancellation: false });
});

test("choices survive the round trip through a key", () => {
  for (const audio of [{}, { noiseSuppression: true }, { echoCancellation: true }, { noiseSuppression: true, echoCancellation: true }]) {
    expect(parseMicCleanup(micCleanupKey(audio))).toEqual(micCleanupOf(audio));
  }
  expect(micCleanupKey({ noiseSuppression: true, echoCancellation: true })).toBe("nr,ec");
  expect(micConstraints("abc", { echoCancellation: true })).toEqual({ deviceId: { ideal: "abc" }, noiseSuppression: false, echoCancellation: true });
});
