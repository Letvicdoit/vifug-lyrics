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
    ...(deviceId ? { deviceId: { ideal: deviceId } } : {}),
    // RNNoise does the noise; the browser's would only fight it.
    noiseSuppression: false,
    echoCancellation: cleanup.echoCancellation === true,
  };
}
