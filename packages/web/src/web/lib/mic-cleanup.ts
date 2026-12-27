/** The mic clean-up choices, without the audio code (lib/mic-input.ts), so they can be tested. */
export type MicCleanup = {
  /** RNNoise noise reduction. Off unless chosen. */
  noiseReduction?: boolean;
  /** The browser's echo canceller. Off unless chosen. */
  echoCancellation?: boolean;
};

/** The settings block the mic choices live in (AppSettings["audio"]). */
export function micCleanupOf(audio: { noiseSuppression?: boolean; echoCancellation?: boolean } | null | undefined): MicCleanup {
  return { noiseReduction: audio?.noiseSuppression === true, echoCancellation: audio?.echoCancellation === true };
}

/**
 * The same choices as a short string ("", "nr", "ec", "nr,ec") for passing
 * down to a capture: a string compares equal across renders, so a capture is
 * not reopened every time its parent draws.
 */
export function micCleanupKey(audio: { noiseSuppression?: boolean; echoCancellation?: boolean } | null | undefined): string {
  const c = micCleanupOf(audio);
  return [c.noiseReduction && "nr", c.echoCancellation && "ec"].filter(Boolean).join(",");
}

export function parseMicCleanup(key: string | null | undefined): MicCleanup {
  const parts = (key ?? "").split(",");
  return { noiseReduction: parts.includes("nr"), echoCancellation: parts.includes("ec") };
}

/** getUserMedia audio constraints: the device, and the browser's own clean-up off unless asked for. */
export function micConstraints(deviceId: string | null | undefined, cleanup: MicCleanup): MediaTrackConstraints {
  return {
    ...cleanAudio(deviceId),
    echoCancellation: cleanup.echoCancellation === true,
  };
}

/**
 * Sound as the device gives it: none of the browser's call clean-up.
 * Chromium turns echo cancellation, noise suppression AND automatic gain on
 * unless a page says no; the gain control alone makes music pump and a
 * mixer feed rise and fall. Stereo at 48 kHz where the device has it (a
 * mixer, a capture card); a plain mic still comes as mono.
 */
export function cleanAudio(deviceId?: string | null): MediaTrackConstraints {
  return {
    ...(deviceId ? { deviceId: { ideal: deviceId } } : {}),
    echoCancellation: false,
    // RNNoise does the noise when it is chosen; the browser's would only fight it.
    noiseSuppression: false,
    autoGainControl: false,
    channelCount: { ideal: 2 },
    sampleRate: { ideal: 48000 },
  };
}
