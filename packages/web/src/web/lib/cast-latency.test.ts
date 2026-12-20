import { expect, test } from "bun:test";
import { lowLatency } from "./cast";

test("asks for the smallest jitter buffer the browser offers", () => {
  const modern = { jitterBufferTarget: null as number | null };
  lowLatency(modern as unknown as RTCRtpReceiver);
  expect(modern.jitterBufferTarget).toBe(0);

  const older = { playoutDelayHint: null as number | null };
  lowLatency(older as unknown as RTCRtpReceiver);
  expect(older.playoutDelayHint).toBe(0);

  // Neither: left alone, no throw.
  expect(() => lowLatency({} as RTCRtpReceiver)).not.toThrow();
});
