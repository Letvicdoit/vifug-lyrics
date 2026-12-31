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

import { isMixerFeed, micConstraints, type MicCleanup } from "./mic-cleanup";
import { PHONE_MIC_WAITING, audioTrackKey, liveAudioTrack } from "./phone-mic";
export { isMixerFeed, micCleanupKey, micCleanupOf, micConstraints, parseMicCleanup, programmeCleanup, type MicCleanup, type MixerFeed } from "./mic-cleanup";

let wasm: Promise<ArrayBuffer> | null = null;

/**
 * The name of the input that will open: the chosen one, or the system's
 * default. Names are only given once the page may use the mic; before that
 * this is null and the input is treated as a microphone.
 */
export async function inputLabel(deviceId: string | null | undefined): Promise<string | null> {
  try {
    const inputs = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "audioinput");
    const d = inputs.find((i) => i.deviceId === (deviceId || "default")) ?? (deviceId ? null : inputs[0]);
    return d?.label || null;
  } catch {
    return null;
  }
}

/** Is the input that will open a mixer or interface, by the operator's choice or its name? */
export async function inputIsMixer(deviceId: string | null | undefined, cleanup: MicCleanup): Promise<boolean> {
  if (cleanup.mixer === "on" || cleanup.mixer === "off") return cleanup.mixer === "on";
  return isMixerFeed(await inputLabel(deviceId), "auto");
}

/** Open the mic with only the clean-up asked for. */
export async function openMic(deviceId: string | null | undefined, cleanup: MicCleanup): Promise<MediaStream> {
  const label = cleanup.mixer === "on" || cleanup.mixer === "off" ? null : await inputLabel(deviceId);
  const raw = await navigator.mediaDevices.getUserMedia({ audio: micConstraints(deviceId, cleanup, label) });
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

/*
 * The phone microphone, for whatever needs it.
 *
 * The page that pairs with the phone (pages/index.tsx) puts the received
 * stream here, so the mixer's meter, its Test and Listen buttons and
 * Auto-Follow all hear the phone when it is the chosen microphone. Before,
 * only Auto-Follow did: the meter opened the computer's own mic and showed
 * its level under the phone's name, and Test and Listen were switched off.
 */
let phoneStream: MediaStream | null = null;
const phoneSubs = new Set<() => void>();

/** Set by the page that holds the phone pairing; null when the phone is not the microphone. */
export function setPhoneMicStream(stream: MediaStream | null): void {
  if (phoneStream === stream) return;
  phoneStream = stream;
  phoneSubs.forEach((f) => f());
}

/** Changes when the phone's audio connects, drops or comes back. */
export const phoneTrackKey = (): string => audioTrackKey(phoneStream);

/** Told when the phone stream is set or cleared. Returns an unsubscribe. */
export function onPhoneMicStream(f: () => void): () => void {
  phoneSubs.add(f);
  return () => phoneSubs.delete(f);
}

/**
 * Open the phone's microphone the way openMic opens a local one.
 *
 * A copy of the phone's track, so stopping it never ends the phone's own; and
 * a muted element playing it, because Chromium only feeds a received audio
 * stream into Web Audio (meters, the denoiser, the on-device engine) while an
 * element is playing it. The phone sends its mic as it is, so noise reduction
 * runs here; echo cancellation cannot be added to a stream after the fact.
 * Throws PHONE_MIC_WAITING while the phone has not connected.
 */
export async function openPhoneMic(
  cleanup: Pick<MicCleanup, "noiseReduction">,
  from: MediaStream | null = phoneStream,
): Promise<MediaStream> {
  const track = liveAudioTrack(from);
  if (!track) throw new Error(PHONE_MIC_WAITING);
  const copy = track.clone();
  const raw = new MediaStream([copy]);
  const el = new Audio();
  el.muted = true;
  el.srcObject = new MediaStream([track]);
  void el.play().catch(() => {});
  const stopCopy = copy.stop.bind(copy);
  copy.stop = () => {
    stopCopy();
    el.pause();
    el.srcObject = null;
  };
  if (!cleanup.noiseReduction) return raw;
  return denoise(raw).catch(() => raw);
}
