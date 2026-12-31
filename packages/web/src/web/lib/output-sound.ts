/**
 * The output's own sound - videos, YouTube and other clips, music - in the
 * operator window, desktop app only.
 *
 * The window the room hears (the projector, or the off-screen recording
 * surface when no projector is open) plays that sound itself. Two things
 * could not reach it there:
 *
 * - the online audience: a stream and a recording carried the microphone
 *   only, so a video played in the service was silent on YouTube;
 * - the speaker chosen in the Audio Mixer: a video file is routed there, but
 *   a YouTube clip is a page inside the window, and a page cannot be sent to
 *   another speaker from inside it, so it played out of the system default.
 *
 * So, while either is wanted, the operator window records that window's
 * sound (tab capture of the whole window, frames and all), plays it to the
 * chosen speaker, and hands a copy to the stream and the recorder.
 *
 * Capturing a window takes its sound away from the room - Chromium mutes a
 * captured window, whatever the constraints say - so the playback here is
 * what the room hears. If the capture cannot start, nothing is taken away
 * and the window goes on playing it itself, as before. When neither is
 * wanted any more the capture stops and the window plays its own sound again.
 */
import { getDesktopAPI } from "./desktop";

type Capture = { key: number; stream: MediaStream };

let capture: Capture | null = null;
/** The window muted for the Audio Mixer (Media at zero): a capture is not, so it is applied here. */
let sourceMuted = false;
/** Streams and recordings currently taking the sound. */
let holders = 0;
/** The operator chose a speaker other than the system default. */
let roomDevice: string | null = null;
let roomMuted = false;

let ctx: AudioContext | null = null;
/** Where the captured sound joins the graph; every mix listens here, so a mix survives the window changing. */
let bus: GainNode | null = null;
let busSource: MediaStreamAudioSourceNode | null = null;
let room: HTMLAudioElement | null = null;
let timer: number | null = null;
let busy = false;
/** After playback here was refused: leave the window alone until then. */
let retryAt = 0;

export function outputSoundSupported(): boolean {
  const api = getDesktopAPI();
  return !!api?.outputSoundWhich && !!api.outputSoundSource;
}

function wanted(): boolean {
  return holders > 0 || roomDevice !== null;
}

/** Joins the captured sound to the mixing graph, once there is both. */
function connectBus() {
  if (!ctx || !bus || !capture || busSource) return;
  busSource = ctx.createMediaStreamSource(capture.stream);
  busSource.connect(bus);
}

/** The mixing graph; only made once a stream or recording asks for the sound. */
function graph(): { ctx: AudioContext; bus: GainNode } {
  if (!ctx || ctx.state === "closed") {
    ctx = new AudioContext({ sampleRate: 48000 });
    bus = ctx.createGain();
    busSource = null;
  }
  if (ctx.state === "suspended") void ctx.resume().catch(() => {});
  connectBus();
  return { ctx, bus: bus! };
}

function applyLevels() {
  if (bus && ctx) bus.gain.setTargetAtTime(sourceMuted ? 0 : 1, ctx.currentTime, 0.02);
  if (room) room.muted = roomMuted || sourceMuted;
}

async function routeRoom() {
  const el = room as (HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> }) | null;
  if (!el?.setSinkId) return;
  try {
    await el.setSinkId(roomDevice ?? "");
  } catch {
    // The speaker has gone: the system default still beats silence.
    await el.setSinkId("").catch(() => {});
  }
}

function drop() {
  capture?.stream.getTracks().forEach((t) => t.stop());
  capture = null;
  try {
    busSource?.disconnect();
  } catch {
    /* already gone */
  }
  busSource = null;
  if (room) {
    room.pause();
    room.srcObject = null;
    room = null;
  }
}

async function attach(key: number) {
  const api = getDesktopAPI();
  const src = await api?.outputSoundSource?.();
  if (!src || src.key !== key) return;
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { mandatory: { chromeMediaSource: "tab", chromeMediaSourceId: src.id } } as unknown as MediaTrackConstraints,
    video: false,
  });
  if (!wanted()) {
    stream.getTracks().forEach((t) => t.stop());
    return;
  }
  drop();
  capture = { key, stream };
  // The room first: from this moment the window itself is silent.
  room = new Audio();
  room.srcObject = stream;
  await routeRoom();
  applyLevels();
  try {
    await room.play();
  } catch {
    // The room must never lose the sound to this: let go, and the window
    // plays it itself again. Wait a while before trying again.
    drop();
    retryAt = Date.now() + 30_000;
    return;
  }
  if (holders > 0) graph();
  // The window closing ends the capture: look again at once, not on the next tick.
  stream.getAudioTracks()[0]?.addEventListener("ended", () => {
    if (capture?.stream === stream) {
      drop();
      void refresh();
    }
  });
}

/** Follow whichever window is heard now; capture it, or let it go. */
async function refresh() {
  if (busy) return;
  busy = true;
  try {
    const api = getDesktopAPI();
    if (!wanted() || !api?.outputSoundWhich) {
      drop();
      return;
    }
    const which = await api.outputSoundWhich();
    if (!which) {
      drop();
      return;
    }
    if (sourceMuted !== which.muted) {
      sourceMuted = which.muted;
      applyLevels();
    }
    if (capture?.key === which.key && capture.stream.getAudioTracks().some((t) => t.readyState === "live")) return;
    if (Date.now() < retryAt) return;
    await attach(which.key);
  } catch {
    // No capture: the window keeps its own sound, and the next tick tries again.
  } finally {
    busy = false;
  }
}

function update() {
  if (wanted()) {
    timer ??= window.setInterval(() => void refresh(), 1000);
    void refresh();
  } else {
    if (timer !== null) clearInterval(timer);
    timer = null;
    drop();
  }
}

/**
 * The speaker the Audio Mixer's output is set to, and the master mute. A
 * chosen speaker (not the system default) is reason enough to capture: it is
 * the only way a YouTube clip reaches it.
 */
export function setOutputSoundRoom(deviceId: string | null, muted: boolean) {
  const next = outputSoundSupported() ? deviceId || null : null;
  const changed = roomDevice !== next;
  roomDevice = next;
  roomMuted = muted;
  applyLevels();
  if (changed) void routeRoom();
  update();
}

/**
 * A track carrying the microphone and the output's sound together, for a
 * stream or a recording. It goes on working when the projector opens or
 * closes mid-service. Stopping the track lets go of the capture when nothing
 * else needs it. Null outside the desktop app.
 */
export function mixWithOutputSound(mic: MediaStreamTrack | null): MediaStreamTrack | null {
  if (!outputSoundSupported()) return null;
  const g = graph();
  const out = g.ctx.createMediaStreamDestination();
  out.channelCount = 2;
  // A ceiling, not a squeeze: only peaks where a loud clip meets the mic are touched.
  const limiter = g.ctx.createDynamicsCompressor();
  limiter.threshold.value = -2;
  limiter.knee.value = 0;
  limiter.ratio.value = 20;
  limiter.attack.value = 0.003;
  limiter.release.value = 0.1;
  limiter.connect(out);
  g.bus.connect(limiter);
  let micSource: MediaStreamAudioSourceNode | null = null;
  if (mic) {
    micSource = g.ctx.createMediaStreamSource(new MediaStream([mic]));
    micSource.connect(limiter);
  }
  const track = out.stream.getAudioTracks()[0]!;
  holders++;
  update();
  let released = false;
  const stop = track.stop.bind(track);
  track.stop = () => {
    stop();
    if (released) return;
    released = true;
    mic?.stop();
    try {
      g.bus.disconnect(limiter);
      micSource?.disconnect();
      limiter.disconnect();
    } catch {
      /* the graph went first */
    }
    holders = Math.max(0, holders - 1);
    update();
  };
  return track;
}
