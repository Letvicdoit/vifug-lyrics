import { useCallback, useEffect, useRef, useState } from "react";
import { getDesktopAPI, type TvCastState, type TvDevice } from "../lib/desktop";
import { findOutputSource } from "../lib/output-source";
import { loadStreamConfig } from "../lib/stream-destinations";

/**
 * Cast the live screen to a smart TV on the same network (the desktop app only).
 *
 * Scanning and the cast itself happen in the desktop app (tvcast.ts, the same
 * way the OBS plugin Vcast does it: SSDP scan, DLNA play command, MPEG-TS over
 * HTTP). What this adds is the picture: it records the live output, the same
 * surface recording and streaming capture, and hands the chunks over. The TV
 * therefore shows exactly what the room sees.
 *
 * The picture only. There is no sound on a TV cast yet: the room's speakers
 * stay the source of sound.
 */

export type TvCastQuality = { id: "720" | "1080"; label: string; width: number; height: number; fps: number; videoKbps: number };

/** Modest on purpose: a TV on Wi-Fi buffers more happily at these than at a streaming service's rates. */
export const TV_QUALITIES: TvCastQuality[] = [
  { id: "1080", label: "1080p (sharper)", width: 1920, height: 1080, fps: 30, videoKbps: 6000 },
  { id: "720", label: "720p (smoother on weak Wi-Fi)", width: 1280, height: 720, fps: 30, videoKbps: 3500 },
];

export type TvCastStatus = "idle" | "starting" | "live" | "error";

export function useTvCaster() {
  const desktop = getDesktopAPI();
  const supported = !!desktop?.tvDiscover && !!desktop.tvCastStart;

  const [devices, setDevices] = useState<TvDevice[]>([]);
  const [scanning, setScanning] = useState(false);
  const [scanned, setScanned] = useState(false);
  const [status, setStatus] = useState<TvCastStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [castingTo, setCastingTo] = useState<string | null>(null);
  const [viewers, setViewers] = useState(0);

  const recRef = useRef<MediaRecorder | null>(null);
  const streamsRef = useRef<MediaStream[]>([]);
  const temporarySurfaceRef = useRef(false);
  const queueRef = useRef<Promise<void>>(Promise.resolve());

  const cleanup = useCallback(() => {
    const rec = recRef.current;
    recRef.current = null;
    if (rec && rec.state !== "inactive") {
      try {
        rec.stop();
      } catch {
        /* already stopped */
      }
    }
    streamsRef.current.forEach((s) => s.getTracks().forEach((t) => t.stop()));
    streamsRef.current = [];
    if (temporarySurfaceRef.current) void getDesktopAPI()?.recorderRelease?.();
    temporarySurfaceRef.current = false;
  }, []);

  // The cast ending on its own (the TV switched off, ffmpeg stopped) must show.
  useEffect(() => {
    const off = getDesktopAPI()?.onTvCastState?.((s: TvCastState) => {
      setViewers(s.viewers);
      if (s.running) {
        setCastingTo(s.device?.name ?? null);
        return;
      }
      cleanup();
      setCastingTo(null);
      if (s.error) {
        setError(s.error);
        setStatus("error");
      } else {
        setStatus((cur) => (cur === "error" ? cur : "idle"));
      }
    });
    // Already casting when the dialog is opened (it was started earlier).
    void getDesktopAPI()
      ?.tvCastStatus?.()
      .then((s) => {
        if (s.running) {
          setStatus("live");
          setCastingTo(s.device?.name ?? null);
          setViewers(s.viewers);
        }
      })
      .catch(() => {});
    return off;
  }, [cleanup]);

  const scan = useCallback(async () => {
    const d = getDesktopAPI();
    if (!d?.tvDiscover) return;
    setScanning(true);
    setError(null);
    try {
      setDevices(await d.tvDiscover());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not scan the network.");
    } finally {
      setScanning(false);
      setScanned(true);
    }
  }, []);

  const start = useCallback(
    async (udn: string, quality: TvCastQuality) => {
      const d = getDesktopAPI();
      if (!d?.tvCastStart || !d.listCaptureSources) {
        setStatus("error");
        setError("Casting to a TV needs the desktop app.");
        return;
      }
      setError(null);
      setStatus("starting");
      try {
        const size = { width: quality.width, height: quality.height };
        const surface = d.recorderSurface
          ? await d.recorderSurface(size)
          : { title: "Vifug Projector", temporary: false };
        temporarySurfaceRef.current = surface.temporary;
        const found = await findOutputSource(d, surface, size);
        if (found) temporarySurfaceRef.current = found.surface.temporary;
        if (!found?.source) throw new Error("Could not find the live output to cast.");

        const video = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            mandatory: {
              chromeMediaSource: "desktop",
              chromeMediaSourceId: found.source.id,
              maxWidth: Math.max(1920, quality.width),
              maxHeight: Math.max(1080, quality.height),
              maxFrameRate: quality.fps,
            },
          } as unknown as MediaTrackConstraints,
        });
        streamsRef.current = [video];

        const res = await d.tvCastStart({
          udn,
          height: quality.height,
          fps: quality.fps,
          videoKbps: quality.videoKbps,
          hasAudio: false,
          encoder: loadStreamConfig().encoder,
        });
        if (!res.ok) throw new Error(res.error || "The TV would not take the stream.");

        const mimeType = ["video/webm;codecs=vp8", "video/webm"].find((m) => MediaRecorder.isTypeSupported(m)) ?? "video/webm";
        const rec = new MediaRecorder(new MediaStream(video.getVideoTracks()), {
          mimeType,
          videoBitsPerSecond: Math.max(6_000_000, quality.videoKbps * 1500),
        });
        recRef.current = rec;
        queueRef.current = Promise.resolve();
        rec.ondataavailable = (e) => {
          if (!e.data.size) return;
          queueRef.current = queueRef.current
            .then(() => e.data.arrayBuffer())
            .then((buf) => getDesktopAPI()?.tvCastChunk?.(buf))
            .catch(() => {});
        };
        rec.start(250);
        setStatus("live");
      } catch (e) {
        cleanup();
        void d.tvCastStop?.();
        setStatus("error");
        setError(e instanceof Error ? e.message : "Could not start the cast.");
      }
    },
    [cleanup],
  );

  const stop = useCallback(() => {
    cleanup();
    void queueRef.current.then(() => getDesktopAPI()?.tvCastStop?.());
    setStatus("idle");
    setCastingTo(null);
  }, [cleanup]);

  return { supported, devices, scanning, scanned, scan, status, error, castingTo, viewers, start, stop, clearError: () => setError(null) };
}
