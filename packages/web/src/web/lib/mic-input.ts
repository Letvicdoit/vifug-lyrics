/**
 * Opening the microphone, with the clean-up the operator chose.
 *
 * Nothing is applied unless it was asked for. Browsers clean up a mic by
 * default (noise suppression and echo cancellation are on unless a page says
 * otherwise), and that clean-up eats the quiet ends of words, pumps on music
 * and makes a good mic sound like a phone call. So every mic the app opens
 * says "off" explicitly, and turns things on only when Settings say so:
 *
 * - Noise reduction: RNNoise (Xiph's recurrent-network denoiser, run as
 *   WebAssembly in an AudioWorklet). It removes fans, air conditioning, hum,
 *   crowd murmur and keyboard noise and keeps the voice, and it works the same
 *   on every computer, unlike the browser's built-in suppressor.
 * - Echo cancellation: the browser's own canceller, for a mic that hears the
 *   app's speakers.
 *
 * The stream that comes back is the cleaned one, so whatever listens to it
 * (Auto-Follow, the meters, the Listen button, a capture) hears exactly the
 * same thing. Stopping its track lets go of the device and the denoiser too.
 */
import { loadRnnoise, RnnoiseWorkletNode } from "@sapphi-red/web-noise-suppressor";
import workletUrl from "@sapphi-red/web-noise-suppressor/rnnoiseWorklet.js?url";
import wasmUrl from "@sapphi-red/web-noise-suppressor/rnnoise.wasm?url";
import simdUrl from "@sapphi-red/web-noise-suppressor/rnnoise_simd.wasm?url";

import { micConstraints, type MicCleanup } from "./mic-cleanup";
export { micCleanupKey, micCleanupOf, micConstraints, parseMicCleanup, type MicCleanup } from "./mic-cleanup";

let wasm: Promise<ArrayBuffer> | null = null;

/** Open the mic with only the clean-up asked for. */
export async function openMic(deviceId: string | null | undefined, cleanup: MicCleanup): Promise<MediaStream> {
  const raw = await navigator.mediaDevices.getUserMedia({ audio: micConstraints(deviceId, cleanup) });
  if (!cleanup.noiseReduction) return raw;
  try {
    return await denoise(raw);
  } catch {
    // An old browser without AudioWorklet or WebAssembly: the plain mic beats no mic.
    return raw;
  }
}

/** Put a stream through RNNoise; the result's track stops the original when it is stopped. */
export async function denoise(raw: MediaStream): Promise<MediaStream> {
  wasm ??= loadRnnoise({ url: wasmUrl, simdUrl }).catch((e) => {
    wasm = null;
    throw e;
  });
  // RNNoise works on 48 kHz frames.
  const ctx = new AudioContext({ sampleRate: 48000 });
  try {
    await ctx.audioWorklet.addModule(workletUrl);
    const node = new RnnoiseWorkletNode(ctx, { maxChannels: 1, wasmBinary: await wasm });
    const out = ctx.createMediaStreamDestination();
    out.channelCount = 1;
    ctx.createMediaStreamSource(raw).connect(node).connect(out);
    if (ctx.state === "suspended") void ctx.resume().catch(() => {});
    const track = out.stream.getAudioTracks()[0]!;
    const stop = track.stop.bind(track);
    track.stop = () => {
      stop();
      raw.getTracks().forEach((t) => t.stop());
      node.destroy();
      void ctx.close().catch(() => {});
    };
    // The device going away (unplugged) ends the cleaned track as well.
    raw.getAudioTracks()[0]?.addEventListener("ended", () => track.stop());
    return out.stream;
  } catch (e) {
    void ctx.close().catch(() => {});
    throw e;
  }
}
