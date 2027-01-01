import { useCallback, useEffect, useRef, useState } from "react";
import { inputIsMixer, openMic, parseMicCleanup, programmeCleanup } from "../lib/mic-input";
import { mixWithOutputSound } from "../lib/output-sound";
import { getDesktopAPI } from "../lib/desktop";
import { findOutputSource } from "../lib/output-source";
import {
  STREAM_QUALITIES,
  destinationUrl,
  loadStreamConfig,
  readyDestinations,
  isPortrait,
  wantsMediaSound,
  type StreamConfig,
} from "../lib/stream-destinations";

/**
 * Streams the live output to the destinations in Settings.
 *
 * It captures the same surface the recorder does - the projector window, or
 * an offscreen 1080p copy of the output when no projector is open - so what
 * goes to YouTube is exactly what the room sees, with no operator screens in
 * frame. Chunks go to the desktop app's main process, where ffmpeg encodes
 * them and pushes to every destination (see desktop/electron/stream.ts).
 *
 * Destinations that want the picture upright (Instagram, TikTok) get a second
 * stream of their own: the upright picture (/portrait) in an off-screen
 * window, recorded the same way and sent to a second ffmpeg, the "portrait"
 * channel. Both carry the same microphone.
 *
 * The sound is the microphone and, unless the input is a mixer that already
 * has it, what Vifug itself plays - videos, YouTube clips, music
 * (lib/output-sound.ts).
 */

export type StreamerStatus = "idle" | "starting" | "live" | "error";

const PROJECTOR_WINDOW_TITLE = "Vifug Projector";

export function useStreamConfig(): StreamConfig {
  const [config, setConfig] = useState(loadStreamConfig);
  useEffect(() => {
    const sync = () => setConfig(loadStreamConfig());
    window.addEventListener("vifug:stream-config", sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("vifug:stream-config", sync);
      window.removeEventListener("storage", sync);
    };
  }, []);
  return config;
}

export function useStreamer(micDeviceId?: string | null, onlineLowerThird = false, micCleanup = "", portraitWidth: number | null = null) {
  const [status, setStatus] = useState<StreamerStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [count, setCount] = useState(0);
  /** This stream sends the upright picture (Instagram, TikTok). */
  const [upright, setUpright] = useState(false);

  const recsRef = useRef<MediaRecorder[]>([]);
  /** This stream also captures the upright surface. */
  const portraitRef = useRef(false);
  const streamsRef = useRef<MediaStream[]>([]);
  const timerRef = useRef<number | null>(null);
  const temporarySurfaceRef = useRef(false);
  /** This stream is capturing the broadcast surface, not the room's picture. */
  const broadcastRef = useRef(false);
  /** Chunks must reach ffmpeg in the order they were recorded, one queue per channel. */
  const queuesRef = useRef<Record<"main" | "portrait", Promise<void>>>({ main: Promise.resolve(), portrait: Promise.resolve() });

  const supported = !!getDesktopAPI()?.streamStart;

  const cleanup = useCallback(() => {
    if (timerRef.current !== null) clearInterval(timerRef.current);
    timerRef.current = null;
    for (const rec of recsRef.current) {
      if (rec.state === "inactive") continue;
      try {
        rec.stop();
      } catch {
        /* already stopped */
      }
    }
    recsRef.current = [];
    if (portraitRef.current) {
      void getDesktopAPI()?.portraitRelease?.();
      portraitRef.current = false;
    }
    streamsRef.current.forEach((s) => s.getTracks().forEach((t) => t.stop()));
    streamsRef.current = [];
    if (broadcastRef.current) {
      void getDesktopAPI()?.broadcastRelease?.();
      broadcastRef.current = false;
    } else if (temporarySurfaceRef.current) {
      void getDesktopAPI()?.recorderRelease?.();
    }
    temporarySurfaceRef.current = false;
  }, []);

  // ffmpeg ending on its own (a wrong key, the network dropping) must show.
  useEffect(() => {
    const off = getDesktopAPI()?.onStreamState?.((state) => {
      if (state.running) return;
      cleanup();
      if (state.error) {
        setError(state.error);
        setStatus("error");
      } else {
        setStatus((s) => (s === "error" ? s : "idle"));
      }
    });
    return off;
  }, [cleanup]);

  const start = useCallback(async () => {
    setError(null);
    const desktop = getDesktopAPI();
    if (!desktop?.streamStart || !desktop.listCaptureSources) {
      setStatus("error");
      setError("Streaming needs the desktop app.");
      return;
    }
    const config = loadStreamConfig();
    const ready = readyDestinations(config);
    // Instagram and TikTok (or any destination set to it) get the upright picture.
    const urls = ready.filter((d) => !isPortrait(d)).map(destinationUrl).filter((u): u is string => !!u);
    const portraitUrls = ready.filter(isPortrait).map(destinationUrl).filter((u): u is string => !!u);
    if (!urls.length && !portraitUrls.length) {
      setStatus("error");
      setError("Add a destination and its stream key in Settings → Streaming & output.");
      return;
    }
    const quality = STREAM_QUALITIES.find((q) => q.id === config.quality) ?? STREAM_QUALITIES[0]!;
    setStatus("starting");

    const grab = async (sourceId: string, maxWidth: number, maxHeight: number) => {
      const video = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          mandatory: { chromeMediaSource: "desktop", chromeMediaSourceId: sourceId, maxWidth, maxHeight, maxFrameRate: quality.fps },
        } as unknown as MediaTrackConstraints,
      });
      streamsRef.current.push(video);
      return video.getVideoTracks();
    };
    const byTitle = async (title: string) =>
      (await desktop.listCaptureSources!()).find((x) => x.kind === "window" && (x.name === title || x.name.includes(title)));

    // Records `tracks` and feeds them to ffmpeg on `channel`.
    // The vertical canvas's own size (Settings -> Vertical canvas), else as wide as the wide picture is tall.
    const upright = (portraitWidth && STREAM_QUALITIES.find((q) => q.height === portraitWidth && q.fps === quality.fps)) || (portraitWidth && STREAM_QUALITIES.find((q) => q.height === portraitWidth)) || quality;
    const launch = async (channel: "main" | "portrait", tracks: MediaStreamTrack[], targetUrls: string[], hasAudio: boolean) => {
      const q = channel === "portrait" ? upright : quality;
      const res = await desktop.streamStart!({
        urls: targetUrls,
        channel,
        height: q.height,
        fps: quality.fps,
        videoKbps: q.videoKbps,
        hasAudio,
        encoder: config.encoder,
      });
      if (!res.ok) throw new Error(res.error || "Could not start the stream.");
      // VP8: cheap to encode in real time, and ffmpeg re-encodes it anyway.
      // Above 1080p, H.264 where the browser offers it: it is usually done by
      // the graphics chip, which VP8 at 4K is not.
      const audioCodec = hasAudio ? ",opus" : "";
      const candidates = [
        ...(quality.height > 1080 ? [`video/webm;codecs=h264${audioCodec}`] : []),
        `video/webm;codecs=vp8${audioCodec}`,
      ];
      const mimeType = candidates.find((m) => MediaRecorder.isTypeSupported(m)) ?? "video/webm";
      const rec = new MediaRecorder(new MediaStream(tracks), {
        mimeType,
        videoBitsPerSecond: Math.max(6_000_000, quality.videoKbps * 1500),
        // Above what ffmpeg then encodes, so its AAC starts from a clean copy.
        audioBitsPerSecond: 256_000,
      });
      recsRef.current.push(rec);
      queuesRef.current[channel] = Promise.resolve();
      rec.ondataavailable = (e) => {
        if (!e.data.size) return;
        queuesRef.current[channel] = queuesRef.current[channel]
          .then(() => e.data.arrayBuffer())
          .then((buf) => getDesktopAPI()?.streamChunk?.(buf, channel))
          .catch(() => {});
      };
      rec.start(250);
    };

    try {
      // The microphone is optional: no device, or permission refused, still
      // streams - with silence, which ffmpeg adds so the platforms accept it.
      let mic: MediaStreamTrack | null = null;
      const choices = parseMicCleanup(micCleanup);
      const mixer = await inputIsMixer(micDeviceId, choices);
      if (config.microphone) {
        try {
          // Only the clean-up chosen in Settings, and a mixer's music never
          // through the noise reduction (lib/mic-cleanup.ts).
          const m = await openMic(micDeviceId, programmeCleanup(choices, mixer));
          streamsRef.current.push(m);
          mic = m.getAudioTracks()[0] ?? null;
        } catch {
          mic = null;
        }
      }
      // Vifug's own sound with it, so a video played in the service is heard
      // online too. Not with a mixer feed unless asked: the desk usually has
      // the computer's sound in its mix already, and it would be heard twice.
      if (wantsMediaSound(config, config.microphone && mixer)) {
        const mixed = mixWithOutputSound(mic);
        if (mixed) {
          streamsRef.current.push(new MediaStream([mixed]));
          mic = mixed;
        }
      }

      if (urls.length) {
        // The online audience's own picture (camera + lower third) when that is
        // what Settings asks for; otherwise the room's picture, as recording uses.
        const useBroadcast = onlineLowerThird && !!desktop.broadcastSurface;
        broadcastRef.current = useBroadcast;
        const size = { width: quality.width, height: quality.height };
        const surface = useBroadcast
          ? await desktop.broadcastSurface!(size)
          : desktop.recorderSurface
            ? await desktop.recorderSurface(size)
            : { title: PROJECTOR_WINDOW_TITLE, temporary: false };
        temporarySurfaceRef.current = surface.temporary;
        // The broadcast picture has its own window; the room's picture is looked
        // for, and if it cannot be found a surface of its own is made for it.
        const found = useBroadcast ? null : await findOutputSource(desktop, surface, size);
        const target = useBroadcast ? await byTitle(surface.title) : found?.source;
        if (found) temporarySurfaceRef.current = found.surface.temporary;
        if (!target) throw new Error("Could not find the live output to stream.");
        const video = await grab(target.id, Math.max(1920, quality.width), Math.max(1080, quality.height));
        await launch("main", [...video, ...(mic ? [mic] : [])], urls, !!mic);
      }

      if (portraitUrls.length) {
        if (!desktop.portraitSurface) throw new Error("Streaming upright to Instagram and TikTok needs a newer desktop app.");
        // Upright: the vertical canvas size, or as wide as the wide picture is tall (720p -> 720x1280).
        const pw = upright.height;
        const ph = Math.round((upright.height * 16) / 9 / 2) * 2;
        const surface = await desktop.portraitSurface({ width: pw, height: ph });
        portraitRef.current = true;
        const target = await byTitle(surface.title);
        if (!target) throw new Error("Could not find the upright picture to stream.");
        const video = await grab(target.id, Math.max(1080, pw), Math.max(1920, ph));
        // Its own copy of the microphone: each recorder owns its tracks.
        const micCopy = mic && urls.length ? mic.clone() : mic;
        if (micCopy && micCopy !== mic) streamsRef.current.push(new MediaStream([micCopy]));
        await launch("portrait", [...video, ...(micCopy ? [micCopy] : [])], portraitUrls, !!micCopy);
      }

      setCount(urls.length + portraitUrls.length);
      setUpright(portraitUrls.length > 0);
      setSeconds(0);
      setStatus("live");
      timerRef.current = window.setInterval(() => setSeconds((s) => s + 1), 1000);
    } catch (e) {
      cleanup();
      void desktop.streamStop?.();
      setStatus("error");
      setError(e instanceof Error ? e.message : "Could not start the stream.");
    }
  }, [cleanup, micDeviceId, onlineLowerThird, micCleanup, portraitWidth]);

  const stop = useCallback(() => {
    cleanup();
    // After the last chunk has been handed over, so the ending is not cut off.
    const q = queuesRef.current;
    void q.main.then(() => getDesktopAPI()?.streamStop?.("main"));
    void q.portrait.then(() => getDesktopAPI()?.streamStop?.("portrait"));
    setStatus("idle");
  }, [cleanup]);

  const toggle = useCallback(() => {
    if (status === "live" || status === "starting") stop();
    else void start();
  }, [status, start, stop]);

  useEffect(
    () => () => {
      cleanup();
      void getDesktopAPI()?.streamStop?.();
    },
    [cleanup],
  );

  return { supported, status, error, seconds, count, upright, start, stop, toggle, clearError: () => setError(null) };
}
