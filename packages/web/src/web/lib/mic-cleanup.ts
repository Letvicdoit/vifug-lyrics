/** The mic clean-up choices, without the audio code (lib/mic-input.ts), so they can be tested. */
export type MicCleanup = {
  /** RNNoise noise reduction. Off unless chosen. */
  noiseReduction?: boolean;
  /** The browser's echo canceller. Off unless chosen. */
  echoCancellation?: boolean;
  /**
   * Whether the input is a mixer or audio interface rather than a microphone.
   * "auto" (the default) decides from the device's name; "on" and "off" are
   * the operator overriding that.
   */
  mixer?: MixerFeed;
};

export type MixerFeed = "auto" | "on" | "off";

/**
 * Names that mean the sound comes from a desk or an interface, not a mic in
 * the laptop: the brands churches plug in, and the generic names drivers give
 * a line input. A mixer's sound is already levelled by whoever runs the desk,
 * so the browser's gain control only makes it pump, and it is often stereo.
 */
const MIXER_NAME =
  /\b(mixer|mixing|interface|line[\s-]?in(put)?|usb audio codec|usb audio device|focusrite|scarlett|behringer|umc\s?\d|xenyx|x32|xr\d\d|wing|midas|yamaha|mg\d|presonus|studio\s?live|motu|m-audio|steinberg|ur\d\d|tascam|zoom|rodecaster|rode\s?caster|soundcraft|allen\s?&?\s?heath|zed|qu-?\d|mackie|profx|audient|evo|universal audio|apollo|volt|ssl\s?\d|arturia|minifuse|native instruments|komplete audio|roland|rubix|dante|avb|blackhole|loopback|voicemeeter|vb-audio|cable output|soundflower|stereo mix|what u hear|capture card|elgato|cam link|hdmi|atem|blackmagic|magewell|avermedia)\b/i;

/** Does this input sound like a mixer or interface? "on"/"off" settle it; "auto" goes by name. */
export function isMixerFeed(label: string | null | undefined, mixer: MixerFeed | undefined): boolean {
  if (mixer === "on") return true;
  if (mixer === "off") return false;
  return !!label && MIXER_NAME.test(label);
}

/** The settings block the mic choices live in (AppSettings["audio"]). */
type AudioChoices = { noiseSuppression?: boolean; echoCancellation?: boolean; mixerFeed?: MixerFeed | null } | null | undefined;

export function micCleanupOf(audio: AudioChoices): MicCleanup {
  return {
    noiseReduction: audio?.noiseSuppression === true,
    echoCancellation: audio?.echoCancellation === true,
    mixer: audio?.mixerFeed === "on" || audio?.mixerFeed === "off" ? audio.mixerFeed : "auto",
  };
}

/**
 * The same choices as a short string ("", "nr", "ec", "nr,ec", plus "mx" or
 * "nomx" when the mixer choice is not automatic) for passing down to a
 * capture: a string compares equal across renders, so a capture is not
 * reopened every time its parent draws.
 */
export function micCleanupKey(audio: AudioChoices): string {
  const c = micCleanupOf(audio);
  return [c.noiseReduction && "nr", c.echoCancellation && "ec", c.mixer === "on" && "mx", c.mixer === "off" && "nomx"]
    .filter(Boolean)
    .join(",");
}

export function parseMicCleanup(key: string | null | undefined): MicCleanup {
  const parts = (key ?? "").split(",");
  return {
    noiseReduction: parts.includes("nr"),
    echoCancellation: parts.includes("ec"),
    mixer: parts.includes("mx") ? "on" : parts.includes("nomx") ? "off" : "auto",
  };
}

/**
 * The clean-up for sound people listen to: a stream or a recording. RNNoise
 * keeps voices and removes the rest, in mono, so a desk's mix put through it
 * loses its instruments (9 to 22 dB down, measured). A mixer feed therefore
 * goes out as the desk sends it; Auto-Follow, which only needs the words,
 * keeps the noise reduction the operator chose.
 */
export function programmeCleanup(cleanup: MicCleanup, mixer: boolean): MicCleanup {
  return mixer ? { ...cleanup, noiseReduction: false } : cleanup;
}

/**
 * getUserMedia audio constraints: the device, and the browser's own clean-up
 * off unless asked for. label is the device's name, for telling a mixer from
 * a microphone when that is left to Vifug.
 */
export function micConstraints(
  deviceId: string | null | undefined,
  cleanup: MicCleanup,
  label?: string | null,
): MediaTrackConstraints {
  // A mixer or interface comes as the desk sends it: no automatic gain (it
  // makes music and a levelled mix rise and fall), stereo where it has it.
  // Echo cancellation stays the operator's choice.
  if (isMixerFeed(label, cleanup.mixer)) {
    return { ...cleanAudio(deviceId), echoCancellation: cleanup.echoCancellation === true };
  }
  // A microphone keeps the browser's automatic gain and comes as mono. Built-in
  // laptop mics and many headsets are near silent without that gain (recording
  // apps keep it on too), and asking a mono mic for stereo gains nothing.
  // A capture card feed still gets cleanAudio, untouched.
  return {
    ...(deviceId ? { deviceId: { ideal: deviceId } } : {}),
    // RNNoise does the noise when it is chosen; the browser's would only fight it.
    noiseSuppression: false,
    echoCancellation: cleanup.echoCancellation === true,
    autoGainControl: true,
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
