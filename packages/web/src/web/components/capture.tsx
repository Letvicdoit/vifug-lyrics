import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, Monitor, MonitorUp, AppWindow, X, Video, Check, Plus, Film } from "lucide-react";
import { getDesktopAPI, type CaptureSource } from "../lib/desktop";
import { colorFilterCss } from "../lib/color-filters";
import { applyLutToImageData, cacheLut, getCachedLut, parseCubeFile, type Lut3D } from "../lib/lut";
import { fetchCubeText } from "../hooks/use-luts";
import type { LiveCapture, CaptureLayout } from "../lib/live-bus";
import { overlayModeFor, usesBand } from "../lib/live-bus";
import { useRoutedAudio } from "../hooks/use-audio-output";
import { useDialog } from "../hooks/use-dialog";
import { useThemeLooks } from "../hooks/use-theme-looks";
import { SendToMultiview } from "./send-to-multiview";
import { BackgroundPicture, BandBible, LogoAndTag, PipMock, SideBySideStyle, type PipLook } from "./side-by-side-style";
import { OverlaySlider, TextPlacementGrid } from "./overlay-controls";
import QRCode from "qrcode";
import { embedFor, isWebSource, parseWebSource, webSourceId } from "../lib/web-embed";
import { vifugLiveUrl } from "../lib/vifug-share";
import { useDesktop } from "../hooks/use-desktop";
import { useNetworkOrigin } from "../hooks/use-network-origin";
import { useSettings, useUpdateSettings } from "../hooks/use-settings";
import { newPhoneMicRoom, phoneMicUrl } from "../lib/phone-mic";
import { isMediaSource, mediaSourceId, parseMediaSource } from "../lib/media-source";
import { useMedia } from "../hooks/use-media";
import { nameOf } from "./media-library";
import { useMediaUrl } from "../hooks/use-media-url";
import { BAND_DEFAULT_COLOR, BAND_DEFAULT_IMAGE } from "../lib/band-style";
import { checkUrl, loadLinks, openUrlStream, saveLinks, isUrlSource, urlOfSource, urlSourceId, type SavedLink } from "../lib/url-stream";
import { youtubeThumb } from "../lib/capture-list";
import { castPageUrl, newRoomCode, senderPresent, isCastSource, castRoomOf, openCastStream, closeCastStream } from "../lib/cast";

/**
 * Live screen/window mirroring.
 *
 * Electron exposes desktop sources through getUserMedia's legacy `mandatory`
 * constraints rather than getDisplayMedia - that's the only form that accepts
 * a specific chromeMediaSourceId, which is how we show ONE chosen window
 * instead of prompting the operator to pick again on the projector.
 */
/** Prefix marking a video-input device rather than a desktop source. */
export const CAMERA_PREFIX = "camera:";

export type CaptureAudioSource = "none" | "capture" | "mic";

/**
 * Opens the chosen source's video, plus audio if asked for.
 *
 * "capture" means different things per source type and both are handled here:
 * a camera/capture card carries its own audio track on the same device, while
 * a screen or window needs Chromium's desktop loopback constraint. "mic" is
 * fetched as a separate getUserMedia call and its track grafted onto the same
 * stream, since the room mic is a different device from whatever is being
 * captured.
 */
async function openSourceStream(
  sourceId: string,
  audioSource: CaptureAudioSource = "none",
  micDeviceId?: string | null,
): Promise<MediaStream> {
  // A phone camera or screen cast arrives over the network, not from a local
  // device: this screen connects to the sender itself. The stream is empty
  // until the phone connects, then fills with its video and sound.
  if (isCastSource(sourceId)) return openCastStream(castRoomOf(sourceId));

  // A camera or video given as a link (an IP-camera or phone-camera app, an
  // HLS playlist, a video file). Silent: there is no sound from a link.
  if (isUrlSource(sourceId)) return openUrlStream(urlOfSource(sourceId));

  const wantsCaptureAudio = audioSource === "capture";
  let stream: MediaStream;

  // Cameras and HDMI capture cards are ordinary video inputs, addressed by
  // deviceId - the desktop-source constraints below don't apply to them.
  if (sourceId.startsWith(CAMERA_PREFIX)) {
    const deviceId = sourceId.slice(CAMERA_PREFIX.length);
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: wantsCaptureAudio ? { deviceId: { ideal: deviceId } } : false,
        video: { deviceId: { ideal: deviceId }, width: { ideal: 1920 }, height: { ideal: 1080 } },
      });
    } catch {
      // Plenty of capture cards expose no audio input at all. Losing the
      // picture because the sound was unavailable is the wrong trade, so fall
      // back to video-only rather than surfacing a failure.
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { deviceId: { ideal: deviceId }, width: { ideal: 1920 }, height: { ideal: 1080 } },
      });
    }
  } else {
    const video = {
      mandatory: {
        chromeMediaSource: "desktop",
        chromeMediaSourceId: sourceId,
        maxWidth: 1920,
        maxHeight: 1080,
        maxFrameRate: 30,
      },
    } as unknown as MediaTrackConstraints;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        // Desktop loopback is system-wide, not per-window - Chromium offers no
        // way to capture one window's audio alone.
        audio: wantsCaptureAudio
          ? ({ mandatory: { chromeMediaSource: "desktop" } } as unknown as MediaTrackConstraints)
          : false,
        video,
      });
    } catch {
      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video });
    }
  }

  if (audioSource === "mic") {
    try {
      const mic = await navigator.mediaDevices.getUserMedia({
        audio: micDeviceId ? { deviceId: { ideal: micDeviceId } } : true,
      });
      mic.getAudioTracks().forEach((t) => stream.addTrack(t));
    } catch {
      /* no mic available - keep the video rather than failing the capture */
    }
  }

  return stream;
}

/** "#rrggbb" -> [r,g,b]. Falls back to broadcast green on anything unparseable. */
function hexToRgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) return [0, 177, 64];
  return [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)];
}

type ChromaKeyOpts = NonNullable<NonNullable<LiveCapture>["chromaKey"]>;

/**
 * Renders `video`'s frames onto a canvas, applying a real 3D LUT color
 * transform and/or chroma-key transparency in one pass over the same pixel
 * data - run every frame. A GPU shader (WebGL) would do this more cheaply,
 * but a 2D canvas needs no shader compilation, no context-loss handling, and
 * works identically across every platform the app already targets - well
 * worth the extra CPU for a feature used on one capture feed at a time, not
 * a whole video wall.
 */
function VideoFxCanvas({
  video,
  chromaKey,
  lutId,
}: {
  video: HTMLVideoElement;
  chromaKey?: ChromaKeyOpts | null;
  lutId?: string | null;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [lut, setLut] = useState<Lut3D | null>(null);

  // Fetch + parse the LUT once per id, then keep it in the module-level
  // cache in lib/lut.ts - re-parsing a 33^3 table on every mount would be
  // real, avoidable work for a file that never changes underneath its id.
  useEffect(() => {
    if (!lutId) {
      setLut(null);
      return;
    }
    const cached = getCachedLut(lutId);
    if (cached) {
      setLut(cached);
      return;
    }
    let cancelled = false;
    fetchCubeText(lutId)
      .then((text) => {
        const parsed = parseCubeFile(text);
        if (parsed) cacheLut(lutId, parsed);
        if (!cancelled) setLut(parsed);
      })
      .catch(() => {
        if (!cancelled) setLut(null);
      });
    return () => {
      cancelled = true;
    };
  }, [lutId]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;
    const keying = !!chromaKey?.enabled;
    const [kr, kg, kb] = keying ? hexToRgb(chromaKey!.color) : [0, 0, 0];
    // Max possible distance between two RGB colors, so similarity/smoothness
    // (0-1 sliders) scale to the same range regardless of the key color.
    const MAX_DIST = Math.sqrt(255 * 255 * 3);
    const cut = keying ? chromaKey!.similarity * MAX_DIST : 0;
    const soft = keying ? Math.max(1, chromaKey!.smoothness * MAX_DIST) : 1;
    let raf = 0;

    const draw = () => {
      if (video.readyState >= 2 && video.videoWidth) {
        if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
        }
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        if (lut || keying) {
          const frame = ctx.getImageData(0, 0, canvas.width, canvas.height);
          if (lut) applyLutToImageData(frame, lut);
          if (keying) {
            const d = frame.data;
            for (let i = 0; i < d.length; i += 4) {
              const dr = d[i] - kr, dg = d[i + 1] - kg, db = d[i + 2] - kb;
              const dist = Math.sqrt(dr * dr + dg * dg + db * db);
              if (dist < cut) d[i + 3] = 0;
              else if (dist < cut + soft) d[i + 3] = Math.round((255 * (dist - cut)) / soft);
            }
          }
          ctx.putImageData(frame, 0, 0);
        }
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [video, chromaKey, lut]);

  return <canvas ref={canvasRef} className="h-full w-full bg-black object-contain" />;
}

/**
 * Renders a live capture full-bleed. Used on the projector and in previews.
 * A web page or live video link is shown as the page itself; everything else
 * is a video stream.
 */
/** A stand-in for a camera, for designing a look without opening a real one. */
export const SAMPLE_SOURCE = "sample:";

export function CaptureView(props: Parameters<typeof StreamView>[0]) {
  if (props.sourceId.startsWith(SAMPLE_SOURCE)) return <SamplePicture />;
  if (isWebSource(props.sourceId)) return <WebView sourceId={props.sourceId} />;
  if (isMediaSource(props.sourceId)) return <MediaFileView {...props} />;
  return <StreamView {...props} />;
}

/** A picture or video from the media library, filling its box like a camera would. */
function MediaFileView({ sourceId, fit = "contain", muted = true, audioSource = "none", colorFilter }: Parameters<typeof StreamView>[0]) {
  const { url, kind } = parseMediaSource(sourceId);
  const src = useMediaUrl(url);
  const ref = useRef<HTMLVideoElement>(null);
  // Its sound plays only when the capture's sound is set to come from it.
  const silent = muted || audioSource !== "capture";
  useRoutedAudio(ref, src, silent);
  const style: React.CSSProperties = { position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: fit, filter: colorFilterCss(colorFilter) || undefined };
  if (!src) return null;
  return kind === "image" ? (
    <img src={src} alt="" style={style} draggable={false} />
  ) : (
    <video ref={ref} src={src} style={style} autoPlay loop playsInline muted={silent} />
  );
}

/** A preacher on stage: a camera shot, so a design can be seen with a person in it. */
function SamplePicture() {
  return (
    <img
      src="/sample-preacher.jpg"
      alt=""
      draggable={false}
      className="absolute inset-0 h-full w-full"
      style={{ objectFit: "cover", objectPosition: "50% 28%" }}
    />
  );
}

function insideAnotherWindow(): boolean {
  try { return window.self !== window.top; } catch { return true; }
}

/** A web page or YouTube/Facebook/Vimeo player, filling its box. */
function WebView({ sourceId }: { sourceId: string }) {
  const { url, muted } = parseWebSource(sourceId);
  const e = embedFor(url, muted);
  if ("error" in e) {
    return <div className="grid h-full w-full place-items-center bg-black p-6 text-center text-sm text-white/70">{e.error}</div>;
  }
  // This screen is itself being shown inside another Vifug: showing that
  // Vifug back here would nest the two screens inside each other for ever.
  if (e.kind === "vifug" && insideAnotherWindow()) {
    return <div className="grid h-full w-full place-items-center bg-black p-6 text-center text-sm text-white/50">Another Vifug's screen</div>;
  }
  return (
    <iframe
      key={e.src}
      src={e.src}
      title={e.kind === "vifug" ? "Another Vifug's live screen" : "Web page"}
      className="h-full w-full border-0 bg-black"
      // A video player is a picture on the screen, not something to point at:
      // a mouse over it (the operator's live monitor, or the projector on an
      // extended desktop) would otherwise bring up its title and controls.
      // An ordinary web page stays usable.
      style={e.kind === "page" ? undefined : { pointerEvents: "none" }}
      allow="autoplay; fullscreen; encrypted-media; picture-in-picture; clipboard-write"
      allowFullScreen
      referrerPolicy="strict-origin-when-cross-origin"
    />
  );
}

function StreamView({
  sourceId,
  muted = true,
  colorFilter,
  lutId,
  chromaKey,
  audioSource = "none",
  micDeviceId,
  fit = "contain",
}: {
  sourceId: string;
  /** How the picture fills its box. */
  fit?: "contain" | "cover";
  muted?: boolean;
  colorFilter?: string | null;
  /** A real uploaded 3D LUT, by id - takes over from `colorFilter` when set. */
  lutId?: string | null;
  chromaKey?: ChromaKeyOpts | null;
  /** Where this capture's sound comes from - see LiveCapture.audioSource. */
  audioSource?: CaptureAudioSource;
  /** Which mic, when audioSource is "mic". null = system default. */
  micDeviceId?: string | null;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);
  // Re-rendered once the video element exists so the chroma-key canvas (which
  // needs the actual DOM node, not just a ref) can mount against it.
  const [videoEl, setVideoEl] = useState<HTMLVideoElement | null>(null);
  // Capture sound leaves by the same door as everything else the app plays -
  // the output device chosen in Settings, not whatever the OS defaults to.
  useRoutedAudio(videoRef, videoEl, sourceId, muted);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let cancelled = false;

    // Clear any failure left by the source we were showing before. Without
    // this the message from a dead source outlives it: an operator who picks a
    // camera another program already holds, then switches to one that works,
    // keeps staring at "Capture unavailable" on the projector until the app is
    // restarted, because nothing ever puts this back to null.
    setError(null);

    openSourceStream(sourceId, audioSource, micDeviceId)
      .then((s) => {
        // The effect can be torn down mid-request; stop the orphan stream so
        // the OS capture indicator doesn't stay on after switching sources.
        if (cancelled) {
          closeCastStream(s);
          s.getTracks().forEach((t) => t.stop());
          return;
        }
        stream = s;
        if (videoRef.current) videoRef.current.srcObject = s;
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : "Capture failed");
      });

    return () => {
      cancelled = true;
      closeCastStream(stream);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [sourceId, audioSource, micDeviceId]);

  if (error) {
    return (
      <div className="grid h-full w-full place-items-center bg-black p-6 text-center text-sm text-white/70">
        Capture unavailable - {error}
      </div>
    );
  }

  // A real LUT needs the canvas pass to apply it, exactly like chroma key -
  // and takes over from the CSS preset when it's the thing actually active,
  // rather than stacking a rough CSS approximation on top of a real one.
  const usesCanvas = !!chromaKey?.enabled || !!lutId;
  const cssFilter = lutId ? "" : colorFilterCss(colorFilter);

  return (
    <div className="relative h-full w-full">
      <video
        ref={(el) => {
          videoRef.current = el;
          if (el && el !== videoEl) setVideoEl(el);
        }}
        autoPlay
        playsInline
        muted={muted}
        className={`h-full w-full bg-black ${fit === "cover" ? "object-cover" : "object-contain"} ${usesCanvas ? "invisible absolute inset-0" : ""}`}
        style={usesCanvas ? undefined : { filter: cssFilter }}
      />
      {usesCanvas && videoEl && (
        <div className="absolute inset-0" style={{ filter: cssFilter }}>
          <VideoFxCanvas video={videoEl} chromaKey={chromaKey} lutId={lutId} />
        </div>
      )}
    </div>
  );
}

/** How the words sit over the video in the "Lyrics over video" layout. */
export type LowerThirdLook = Pick<
  NonNullable<LiveCapture>,
  | "overlayMode" | "overlayModeSong" | "overlayModeBible" | "overlayHeightPct" | "overlayWidthPct" | "overlayBgEnabled" | "overlayBgColor" | "overlayBgImage" | "overlayTextVerticalPos" | "overlayTextAlign"
  | "overlayBandPos" | "overlayBibleVersion" | "overlayRefPos" | "overlayRefAlign" | "brandLogo" | "brandLogoBox" | "brandLogo2" | "brandLogo2Box" | "brandTag" | "brandTagColor" | "brandTagBox"
>;
// No height or colour here: left unset, a fitted band picks its own size
// and the app's blue (see LowerThirdBand).
const DEFAULT_LOOK: LowerThirdLook = {
  overlayMode: "lower_third",
  overlayWidthPct: 100,
  overlayBgEnabled: true,
  overlayTextVerticalPos: "center",
  overlayTextAlign: "center",
};
/** Everything the picker sets up besides the source and layout. */
export type CaptureLook = LowerThirdLook & PipLook & Pick<NonNullable<LiveCapture>, "shape">;
const PIP_KEY = "vifug.sideBySideLook.v1";
function loadPip(): PipLook {
  try { return JSON.parse(localStorage.getItem(PIP_KEY) ?? "{}") as PipLook; } catch { return {}; }
}
const FULL_KEY = "vifug.fullScreenLook.v1";
type FullLook = Pick<NonNullable<LiveCapture>, "shape">;
function loadFull(): FullLook {
  try { return JSON.parse(localStorage.getItem(FULL_KEY) ?? "{}") as FullLook; } catch { return {}; }
}
const LOOK_KEY = "vifug.lowerThirdLook.v1";
function loadLook(): LowerThirdLook {
  try {
    const saved = JSON.parse(localStorage.getItem(LOOK_KEY) ?? "{}") as Partial<LowerThirdLook>;
    // The old defaults, saved along with everything else: not a choice.
    if (saved.overlayHeightPct === 32) delete saved.overlayHeightPct;
    if (saved.overlayBgColor === "#0a0a0c" && !saved.overlayBgImage) delete saved.overlayBgColor;
    return { ...DEFAULT_LOOK, ...saved };
  } catch { return DEFAULT_LOOK; }
}

/** Modal source picker - lists screens and windows with live thumbnails. */
const LAYOUTS: { id: CaptureLayout; label: string; hint: string }[] = [
  { id: "full", label: "Full screen", hint: "Video only" },
  { id: "overlay", label: "Lyrics over video", hint: "Lower third / text on top" },
  { id: "pip", label: "Side by side", hint: "Video beside the words" },
];

export function CapturePicker({
  onPick,
  onAdd,
  addedIds,
  onClose,
}: {
  /** `look` is how the words sit when the layout is "Lyrics over video". */
  onPick: (source: CaptureSource, layout: CaptureLayout, look?: Partial<CaptureLook>) => void;
  /**
   * Given, the picker adds to "My captures" and stays open, so several
   * cameras and screens can be added in one go.
   */
  onAdd?: (source: CaptureSource, layout: CaptureLayout, look?: Partial<CaptureLook>) => void;
  /** Sources already in "My captures", marked on their tiles. */
  addedIds?: string[];
  onClose: () => void;
}) {
  const [layout, setLayout] = useState<CaptureLayout>("full");
  // How the lower third looks. Remembered, so next week's service starts from it.
  const [look, setLookState] = useState<LowerThirdLook>(loadLook);
  const setLook = (patch: Partial<LowerThirdLook>) =>
    setLookState((cur) => {
      const next = { ...cur, ...patch };
      try { localStorage.setItem(LOOK_KEY, JSON.stringify(next)); } catch { /* not kept */ }
      return next;
    });
  // How Side by side and Full screen look. Remembered too.
  const [pip, setPipState] = useState<PipLook>(loadPip);
  const setPip = (patch: Partial<PipLook>) =>
    setPipState((cur) => {
      const next = { ...cur, ...patch };
      try { localStorage.setItem(PIP_KEY, JSON.stringify(next)); } catch { /* not kept */ }
      return next;
    });
  const [full, setFullState] = useState<FullLook>(loadFull);
  const setFull = (patch: Partial<FullLook>) =>
    setFullState((cur) => {
      const next = { ...cur, ...patch };
      try { localStorage.setItem(FULL_KEY, JSON.stringify(next)); } catch { /* not kept */ }
      return next;
    });
  // The theme on screen may already design the lower third and side by side.
  // Then that is the default, and "Custom" gives this capture a look of its own.
  const themeLooks = useThemeLooks();
  const [custom, setCustom] = useState<{ overlay: boolean; pip: boolean }>(() => ({
    overlay: !themeLooks?.overlay,
    pip: !themeLooks?.pip,
  }));
  const overlayShown: LowerThirdLook = custom.overlay ? look : { ...look, ...themeLooks?.overlay };
  const pipShown: PipLook = custom.pip ? pip : { ...pip, ...themeLooks?.pip };
  const lookFor = (l: CaptureLayout): Partial<CaptureLook> & { ownLook?: boolean } =>
    l === "overlay"
      ? custom.overlay ? { ...look, ownLook: true } : { ownLook: false }
      : l === "pip"
        ? custom.pip ? { ...pip, ownLook: true } : { ownLook: false }
        : full;
  // The source being previewed before it is cued.
  const [chosen, setChosen] = useState<CaptureSource | null>(null);
  const [phoneOpen, setPhoneOpen] = useState(false);
  // The last one added, named in the line that confirms it.
  const [justAdded, setJustAdded] = useState<string | null>(null);
  const added = new Set(addedIds ?? []);
  const [sources, setSources] = useState<CaptureSource[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const desktop = getDesktopAPI();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Cameras and capture cards come from the browser's device list, not from
  // Electron's desktop sources, so they're fetched separately and merged.
  const loadCameras = useCallback(async (): Promise<CaptureSource[]> => {
    try {
      const probe = await navigator.mediaDevices.getUserMedia({ video: true });
      probe.getTracks().forEach((t) => t.stop());
      const devices = await navigator.mediaDevices.enumerateDevices();
      return devices
        .filter((d) => d.kind === "videoinput")
        .map((d, i) => ({
          id: `${CAMERA_PREFIX}${d.deviceId}`,
          name: d.label || `Camera ${i + 1}`,
          kind: "camera" as const,
          thumbnail: "",
        }));
    } catch {
      return [];
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      const cameras = await loadCameras();
      if (cancelled) return;
      if (!desktop?.listCaptureSources) {
        // In a browser there are no desktop sources, but a capture card still
        // works - so show cameras rather than refusing outright.
        setSources(cameras);
        if (!cameras.length) setError("No capture card or camera found, and screen capture needs the desktop app.");
        return;
      }
      try {
        const desktopSources = await desktop.listCaptureSources();
        if (!cancelled) setSources([...cameras, ...desktopSources]);
      } catch {
        if (!cancelled) setError("Could not list screens and windows.");
      }
    };

    void load();
    // Windows open and close while the picker is up; refresh so the operator
    // isn't choosing from a stale list mid-service.
    const timer = setInterval(() => void load(), 3000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [desktop, loadCameras]);

  const cameras = sources?.filter((s) => s.kind === "camera") ?? [];
  const screens = sources?.filter((s) => s.kind === "screen") ?? [];
  const windows = sources?.filter((s) => s.kind === "window") ?? [];

  // Under the preview on a wide screen; at the top of the list on a narrow one.
  const layoutChoices = (
    <>
      <div className="mb-3 flex flex-wrap gap-1.5">
        {LAYOUTS.map((l) => (
          <button
            key={l.id}
            onClick={() => setLayout(l.id)}
            className={`rounded-md border px-2.5 py-1.5 text-left text-[12px] transition-colors ${
              layout === l.id
                ? "border-[var(--v-accent)] bg-[var(--v-accent-soft)] text-[var(--v-accent)]"
                : "border-[var(--v-border)] hover:bg-[var(--v-surface-3)]"
            }`}
          >
            <LayoutThumb layout={l.id} />
            <span className="mt-1.5 block font-medium">{l.label}</span>
            <span className="block text-[var(--v-text-faint)]">{l.hint}</span>
          </button>
        ))}
      </div>

      {(layout === "overlay" || layout === "pip") && (
        <LookChoice
          custom={custom[layout]}
          designed={!!themeLooks?.[layout]}
          onChange={(c) => setCustom((cur) => ({ ...cur, [layout]: c }))}
        />
      )}
      {layout === "overlay" && custom.overlay && <LowerThirdStyle look={look} onChange={setLook} />}
      {layout === "pip" && custom.pip && (
        <section className="mb-4 rounded-md border border-[var(--v-border)] bg-[var(--v-surface)] p-3 text-left">
          <p className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-[var(--v-text-faint)]">How side by side looks</p>
          <SideBySideStyle look={pip} onChange={setPip} />
        </section>
      )}
      {layout === "full" && <FullScreenStyle look={full} onChange={setFull} />}
    </>
  );

  const dialog = useDialog();

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4 sm:p-6" onClick={onClose}>
      <div
        ref={dialog.ref}
        {...dialog.dialogProps}
        aria-labelledby="capture-picker-title"
        onClick={(e) => e.stopPropagation()}
        className="focus:outline-none flex max-h-[88vh] w-full max-w-6xl flex-col overflow-hidden rounded-lg border border-[var(--v-border)] bg-[var(--v-surface-2)]"
      >
        <div className="border-b border-[var(--v-border)] px-4 pt-3">
          <div className="mb-3 flex items-center justify-between">
            <h2 id="capture-picker-title" className="text-sm font-semibold">
              {onAdd ? "Add cameras, screens and links" : "Capture a screen or window"}
            </h2>
            <button
              onClick={onClose}
              aria-label="Close capture picker"
              className="rounded p-1 text-[var(--v-text-faint)] hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
        {/* The picture comes first. The preview sits at the top (on the left on
            a wide screen) and never scrolls away, so a link, camera, screen or
            window shows in it the moment it is picked, with the layout choices
            right under it and the sources beside or below. */}
        <div className="flex min-h-0 flex-1 flex-col lg:grid lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
          <div className="shrink-0 border-b border-[var(--v-border)] p-4 lg:min-h-0 lg:overflow-y-auto lg:border-b-0 lg:border-r">
            <div className="mx-auto w-full max-w-md lg:max-w-none">
              {onAdd && justAdded && !chosen && (
                <div role="status" className="mb-3 flex items-center gap-2 rounded-md border border-emerald-600/40 bg-emerald-600/10 px-3 py-2 text-[13px]">
                  <Check className="h-4 w-4 shrink-0 text-emerald-500" aria-hidden="true" />
                  <span className="min-w-0 flex-1">
                    Added &ldquo;<span className="font-medium">{justAdded}</span>&rdquo;. {added.size} in your captures. Pick another, or close when you are done.
                  </span>
                  <button
                    type="button"
                    onClick={onClose}
                    className="shrink-0 rounded-md bg-[var(--v-accent)] px-3 py-1.5 text-xs font-semibold text-black"
                  >
                    Done
                  </button>
                </div>
              )}
              {!chosen && (
                <div className="mb-4 rounded-md border border-[var(--v-border)] bg-[var(--v-surface)] p-3">
                  <p className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-[var(--v-text-faint)]">
                    Layout preview: {LAYOUTS.find((l) => l.id === layout)?.label}
                  </p>
                  <div className="mx-auto w-full">
                    {layout === "pip" ? (
                      <span className="relative block aspect-video w-full overflow-hidden rounded-sm border border-white/10 bg-black" style={{ containerType: "size" }} aria-hidden="true">
                        <PipMock look={pipShown} />
                      </span>
                    ) : (
                      <LayoutThumb layout={layout} look={overlayShown} big />
                    )}
                  </div>
                  <p className="mt-2 text-[11px] text-[var(--v-text-faint)]">
                    Where the video and the words will sit. Choose a camera, screen, window or link and your own picture shows here straight away.
                  </p>
                </div>
              )}

              {chosen && (
                <div className="mb-4 rounded-md border border-[var(--v-border)] bg-[var(--v-surface)] p-3">
                  <p className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-[var(--v-text-faint)]">
                    How it will look on air: {chosen.name}
                  </p>
                  <div className="relative mx-auto aspect-video w-full overflow-hidden rounded bg-black" style={{ containerType: "size" }}>
                    <OnAirMock source={chosen} layout={layout} look={overlayShown} pip={pipShown} full={full} />
                  </div>
                  <p className="mt-2 text-[11px] text-[var(--v-text-faint)]">
                    A live look at &ldquo;{chosen.name}&rdquo; with sample text in the {LAYOUTS.find((l) => l.id === layout)?.label.toLowerCase()} layout.
                    Nothing goes to the screen until you press GO LIVE.
                  </p>
                  <div className="mt-2 flex flex-wrap items-center justify-end gap-2">
                    <div className="mr-auto">
                      <SendToMultiview align="left" item={() => ({ kind: "capture", label: chosen.name, sourceId: chosen.id })} />
                    </div>
                    <button
                      type="button"
                      onClick={() => setChosen(null)}
                      className="rounded-md border border-[var(--v-border)] px-3 py-1.5 text-xs hover:bg-[var(--v-surface-3)]"
                    >
                      Choose another
                    </button>
                    {onAdd && (
                      <button
                        type="button"
                        onClick={() => {
                          onAdd(chosen, layout, lookFor(layout));
                          setJustAdded(chosen.name);
                          setChosen(null);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-md border border-[var(--v-accent)] px-3 py-1.5 text-xs font-semibold text-[var(--v-accent)] hover:bg-[var(--v-accent-soft)]"
                      >
                        <Plus className="h-3.5 w-3.5" /> {added.has(chosen.id) ? "Update in my captures" : "Add to my captures"}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onPick(chosen, layout, lookFor(layout))}
                      className="rounded-md bg-[var(--v-accent)] px-3 py-1.5 text-xs font-semibold text-black"
                    >
                      {onAdd ? "Add and cue to Preview" : "Cue to Preview"}
                    </button>
                  </div>
                </div>
              )}

            </div>
            <div className="hidden lg:block">{layoutChoices}</div>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            <div className="lg:hidden">{layoutChoices}</div>
            <WebLinkCard selected={chosen?.id ?? null} onChoose={(src) => setChosen(src)} />

            <OtherVifugCard selected={chosen?.id ?? null} onChoose={(src) => setChosen(src)} />

            <MediaFileCard selected={chosen?.id ?? null} onChoose={(src) => setChosen(src)} />

            <LinkCameraCard selected={chosen?.id ?? null} onChoose={(src) => setChosen(src)} />

            <PhoneCameraCard
              open={phoneOpen}
              onToggle={() => setPhoneOpen((v) => !v)}
              selected={chosen?.id ?? null}
              onChoose={(src) => setChosen(src)}
            />

            {error && <p className="py-6 text-center text-xs text-[var(--v-text-faint)]">{error}</p>}
            {!error && !sources && (
              <p className="flex items-center justify-center gap-2 py-10 text-xs text-[var(--v-text-faint)]">
                <Loader2 className="h-4 w-4 animate-spin" /> Finding screens and windows…
              </p>
            )}

            {[
              { label: "Cameras & capture cards", icon: Video, items: cameras },
              { label: "Screens", icon: Monitor, items: screens },
              { label: "Windows", icon: AppWindow, items: windows },
            ].map(({ label, icon: Icon, items }) =>
              items.length ? (
                <section key={label} className="mb-4">
                  <h3 className="mb-2 flex items-center gap-1.5 text-[12px] uppercase tracking-wide text-[var(--v-text-faint)]">
                    <Icon className="h-3 w-3" /> {label}
                  </h3>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {items.map((s) => (
                      <button
                        key={s.id}
                        onClick={() => setChosen(s)}
                        aria-pressed={chosen?.id === s.id}
                        className={`group relative overflow-hidden rounded-md border-2 bg-black text-left transition-colors hover:border-[var(--v-accent)] ${chosen?.id === s.id ? "border-[var(--v-accent)]" : "border-[var(--v-border)]"}`}
                      >
                        {added.has(s.id) && (
                          <span className="absolute right-1 top-1 z-10 inline-flex items-center gap-1 rounded bg-emerald-600 px-1.5 py-0.5 text-[11px] font-semibold text-white">
                            <Check className="h-3 w-3" aria-hidden="true" /> Added
                          </span>
                        )}
                        {s.thumbnail ? (
                          <img src={s.thumbnail} alt="" className="aspect-video w-full object-contain" />
                        ) : s.kind === "camera" && chosen?.id !== s.id ? (
                          // A live look at each camera, so the operator can see what
                          // it shows before choosing. The chosen one is skipped: its
                          // big preview below holds the device, and a second open of
                          // the same capture card is often refused.
                          <CameraTile source={s} />
                        ) : (
                          // Video inputs have no still to show without opening the
                          // device, which would fight the operator's own preview.
                          <span className="grid aspect-video w-full place-items-center text-[var(--v-text-faint)]">
                            <Video className="h-6 w-6" />
                          </span>
                        )}
                        <span className="block truncate px-2 py-1.5 text-[12px] text-[var(--v-text)]" title={s.name}>
                          {s.name}
                        </span>
                      </button>
                    ))}
                  </div>
                </section>
              ) : null,
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * A stand-in for the real projector output, shown before a capture is cued:
 * the live source composed with sample text the way the chosen layout will
 * place the real lyrics or scripture.
 */
function OnAirMock({ source, layout, look, pip, full }: { source: CaptureSource; layout: CaptureLayout; look: LowerThirdLook; pip: PipLook; full: FullLook }) {
  const sample = "For God so loved the world, that he gave his only begotten Son";
  if (layout === "pip") return <PipMock look={pip} video={<CaptureView sourceId={source.id} />} />;
  // Full screen: as the output draws it - "show all" unless a fit was chosen.
  const shape = layout === "full" ? full.shape : null;
  return (
    <div className="absolute inset-0">
      <div className="absolute inset-0" style={shape?.zoom ? { transform: `scale(${shape.zoom})` } : undefined}>
        <CaptureView sourceId={source.id} fit={shape ? shape.fit ?? "cover" : "contain"} />
      </div>
      {layout === "overlay" && <LookBand look={look} text={sample} />}
    </div>
  );
}

/** Theme's design, or a look of this capture's own. */
function LookChoice({ custom, designed, onChange }: { custom: boolean; designed: boolean; onChange: (custom: boolean) => void }) {
  const pill = (active: boolean) =>
    `flex-1 min-h-9 rounded-md border px-2 text-[12px] transition-colors ${active ? "border-[var(--v-accent)] bg-[var(--v-accent-soft)] text-[var(--v-accent)]" : "border-[var(--v-border)] hover:bg-[var(--v-surface-3)]"}`;
  return (
    <div className="mb-3 text-left">
      <div className="flex gap-1.5" role="group" aria-label="Whose design">
        <button type="button" aria-pressed={!custom} onClick={() => onChange(false)} className={pill(!custom)}>
          Theme&rsquo;s design
        </button>
        <button type="button" aria-pressed={custom} onClick={() => onChange(true)} className={pill(custom)}>
          Custom for this capture
        </button>
      </div>
      <p className="mt-1 text-[11px] text-[var(--v-text-faint)]">
        {!custom
          ? designed
            ? "Looks the way the theme on screen designs it. Change it in Settings, Themes, and every capture using it follows."
            : "The theme on screen has no design for this yet, so the standard look is used. Design one in Settings, Themes."
          : "Only this capture looks like this."}
      </p>
    </div>
  );
}

/** Full screen: whether the picture fills the screen or shows all of it, and how far it is zoomed. */
function FullScreenStyle({ look, onChange }: { look: FullLook; onChange: (patch: Partial<FullLook>) => void }) {
  const fill = (look.shape?.fit ?? (look.shape ? "cover" : "contain")) === "cover";
  const pill = (active: boolean) =>
    `flex-1 min-h-8 rounded-md border px-2 py-1.5 text-[12px] transition-colors ${active ? "border-[var(--v-accent)] bg-[var(--v-accent-soft)] text-[var(--v-accent)]" : "border-[var(--v-border)] hover:bg-[var(--v-surface-3)]"}`;
  return (
    <section className="mb-4 rounded-md border border-[var(--v-border)] bg-[var(--v-surface)] p-3 text-left">
      <p className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-[var(--v-text-faint)]">How full screen looks</p>
      <div className="flex gap-1.5">
        <button type="button" aria-pressed={!fill} onClick={() => onChange({ shape: { ...look.shape, fit: "contain" } })} className={pill(!fill)}>
          Show all of it
        </button>
        <button type="button" aria-pressed={fill} onClick={() => onChange({ shape: { ...look.shape, fit: "cover" } })} className={pill(fill)}>
          Fill the screen
        </button>
      </div>
      <p className="mt-1 text-[11px] text-[var(--v-text-faint)]">
        {fill ? "No black bars; the edges are cut off when the shape differs from the screen." : "The whole picture, with black bars if its shape differs from the screen."}
      </p>
      <div className="mt-3">
        <OverlaySlider
          label="Zoom"
          min={100}
          max={300}
          value={Math.round((look.shape?.zoom ?? 1) * 100)}
          onChange={(v) => onChange({ shape: { ...look.shape, fit: look.shape?.fit ?? (fill ? "cover" : "contain"), zoom: v / 100 } })}
        />
      </div>
      <p className="mt-2 text-[11px] text-[var(--v-text-faint)]">Shape, corners and sliding the picture are in the Capture tab once it is added.</p>
    </section>
  );
}

/** The words over the video, as the chosen lower-third look will place them. */
function LookBand({ look, text }: { look: LowerThirdLook; text: string }) {
  const v = look.overlayTextVerticalPos ?? "center";
  const h = look.overlayTextAlign ?? "center";
  const items = v === "top" ? "items-start" : v === "bottom" ? "items-end" : "items-center";
  const justify = h === "left" ? "justify-start text-left" : h === "right" ? "justify-end text-right" : "justify-center text-center";
  const shadow = "0 2px 8px #000";
  // The preview shows a song line, so it follows the lyrics choice.
  if (overlayModeFor(look, "song") === "fullscreen") {
    return (
      <div className="absolute inset-0 grid place-items-center px-[8cqw] text-center text-white" style={{ fontSize: "5cqw", lineHeight: 1.25, textShadow: shadow }}>
        {text}
      </div>
    );
  }
  const bg =
    look.overlayBgEnabled === false
      ? "transparent"
      : look.overlayBgColor ?? (look.overlayBgImage === undefined ? `center / cover no-repeat url(${BAND_DEFAULT_IMAGE}) ${BAND_DEFAULT_COLOR}` : "#0a0a0c");
  return (
    <div
      className={`absolute bottom-0 left-1/2 flex -translate-x-1/2 px-[4cqw] py-[1.5cqh] text-white ${items} ${justify}`}
      style={{ width: `${look.overlayWidthPct ?? 100}%`, height: `${look.overlayHeightPct ?? 30}%`, background: bg, fontSize: "3.4cqw", lineHeight: 1.25, textShadow: shadow }}
    >
      <span>{text}</span>
    </div>
  );
}

/** Choose how the lower third looks, before the capture is cued. */
/** A titled part of a settings panel, set off from the part above by a rule. */
function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2.5 border-t border-[var(--v-border)] pt-3 first:border-t-0 first:pt-0">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--v-text-faint)]">{title}</p>
      {children}
    </div>
  );
}

export function LowerThirdStyle({ look, onChange, hint, bare }: { look: LowerThirdLook; onChange: (patch: Partial<LowerThirdLook>) => void; hint?: string; /** Inside a panel of its own: no frame or title. */ bare?: boolean }) {
  const band = usesBand(look);
  const pill = (active: boolean) =>
    `flex-1 rounded-md border px-2 py-1.5 text-[12px] transition-colors ${active ? "border-[var(--v-accent)] bg-[var(--v-accent-soft)] text-[var(--v-accent)]" : "border-[var(--v-border)] hover:bg-[var(--v-surface-3)]"}`;
  const body = (
    <div className="space-y-4">
      <Group title="Band">
        {([
          ["song", "Lyrics", "overlayModeSong"],
          ["bible", "Bible", "overlayModeBible"],
        ] as const).map(([kind, label, key]) => (
          <div key={kind} className="flex items-center gap-1.5">
            <span className="w-12 shrink-0 text-[12px] text-[var(--v-text-dim)]">{label}</span>
            <button type="button" aria-pressed={overlayModeFor(look, kind) === "lower_third"} onClick={() => onChange({ [key]: "lower_third" })} className={pill(overlayModeFor(look, kind) === "lower_third")}>Lower third band</button>
            <button type="button" aria-pressed={overlayModeFor(look, kind) === "fullscreen"} onClick={() => onChange({ [key]: "fullscreen" })} className={pill(overlayModeFor(look, kind) === "fullscreen")}>Words fill the screen</button>
          </div>
        ))}
        {band && (
          <>
            <div className="grid grid-cols-2 gap-3">
              <OverlaySlider label="Band height" min={10} max={80} value={look.overlayHeightPct ?? 30} onChange={(v) => onChange({ overlayHeightPct: v })} />
              <OverlaySlider label="Band width" min={20} max={100} value={look.overlayWidthPct ?? 100} onChange={(v) => onChange({ overlayWidthPct: v })} />
            </div>
            <TextPlacementGrid
              vertical={look.overlayTextVerticalPos ?? "center"}
              horizontal={look.overlayTextAlign ?? "center"}
              onChange={(vp, hp) => onChange({ overlayTextVerticalPos: vp, overlayTextAlign: hp })}
            />
            {look.overlayBandPos && (
              <div className="flex flex-wrap items-center gap-2 text-[12px] text-[var(--v-text-faint)]">
                <span className="min-w-0 flex-1">The band is where you dragged it.</span>
                <button type="button" onClick={() => onChange({ overlayBandPos: null })} className="min-h-8 rounded-md border border-[var(--v-border)] px-2.5 text-[12px] text-[var(--v-text)] hover:bg-[var(--v-surface-3)]">
                  Put it back at the bottom
                </button>
              </div>
            )}
          </>
        )}
      </Group>
      {band && (
        <Group title="Background">
          <div className="flex gap-1.5">
            <button type="button" onClick={() => onChange({ overlayBgEnabled: true })} className={pill(look.overlayBgEnabled !== false)}>With background</button>
            <button type="button" onClick={() => onChange({ overlayBgEnabled: false })} className={pill(look.overlayBgEnabled === false)}>No background</button>
          </div>
          {look.overlayBgEnabled !== false ? (
            <>
              <label className="flex items-center gap-2 text-[12px] text-[var(--v-text-faint)]">
                Colour
                <input
                  type="color"
                  aria-label="Band colour"
                  value={look.overlayBgColor ?? "#0a0a0c"}
                  onChange={(e) => onChange({ overlayBgColor: e.target.value, overlayBgImage: null })}
                  className="h-7 w-10 cursor-pointer rounded border border-[var(--v-border)] bg-transparent p-0"
                />
              </label>
              <BackgroundPicture value={look.overlayBgImage ?? null} onChange={(url) => onChange({ overlayBgImage: url })} />
            </>
          ) : (
            <p className="text-[11px] text-[var(--v-text-faint)]">The words sit straight on the video, with a dark shadow so they stay readable.</p>
          )}
        </Group>
      )}
      {band && (
        <Group title="Bible verses">
          <BandBible look={look} onChange={onChange} bare />
        </Group>
      )}
      <Group title="Logo and tag">
        <LogoAndTag look={look} onChange={onChange} />
      </Group>
      <p className="text-[11px] text-[var(--v-text-faint)]">
        {hint ?? "Seen in the preview below. You can still change these after the capture is cued, in the Media tab."}
      </p>
    </div>
  );
  if (bare) return body;
  return (
    <section className="mb-4 rounded-md border border-[var(--v-border)] bg-[var(--v-surface)] p-3 text-left">
      <p className="mb-3 text-[12px] font-semibold uppercase tracking-wide text-[var(--v-text-faint)]">How the lower third looks</p>
      {body}
    </section>
  );
}

const ROOM_KEY = "vifug:cast-room";
function savedRoom(): string {
  try {
    const r = window.localStorage.getItem(ROOM_KEY);
    if (r && /^[a-z0-9]{6,16}$/.test(r)) return r;
    const fresh = newRoomCode();
    window.localStorage.setItem(ROOM_KEY, fresh);
    return fresh;
  } catch {
    return newRoomCode();
  }
}

/**
 * Pair a phone (or another computer) as a capture source: a QR code to scan,
 * a light that goes green when it is sending, and the source itself to pick.
 * The same code is kept between sessions so the phone's saved link keeps working.
 */
function PhoneCameraCard({
  open,
  onToggle,
  selected,
  onChoose,
}: {
  open: boolean;
  onToggle: () => void;
  selected: string | null;
  onChoose: (s: CaptureSource) => void;
}) {
  const [room, setRoom] = useState(savedRoom);
  const [qr, setQr] = useState("");
  const [present, setPresent] = useState(false);
  const url = castPageUrl(room);
  const source: CaptureSource = { id: `cast:${room}`, name: "Phone / remote camera", kind: "camera", thumbnail: "" };

  useEffect(() => {
    if (!open) return;
    let off = false;
    void QRCode.toDataURL(url, { margin: 1, width: 240, color: { dark: "#0a0a0c", light: "#ffffff" } }).then((d) => !off && setQr(d));
    const poll = () => void senderPresent(room).then((p) => !off && setPresent(p));
    poll();
    const t = setInterval(poll, 2500);
    return () => {
      off = true;
      clearInterval(t);
    };
  }, [open, room, url]);

  return (
    <section className="mb-4 rounded-md border border-[var(--v-border)] bg-[var(--v-surface)] p-3 text-left">
      <button type="button" onClick={onToggle} className="flex w-full items-center justify-between text-left" aria-expanded={open}>
        <span className="flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wide text-[var(--v-text-faint)]">
          <Video className="h-3 w-3" /> Phone camera or screen cast over Wi-Fi
        </span>
        <span className="text-[12px] text-[var(--v-accent)]">{open ? "Hide" : "Connect a phone"}</span>
      </button>
      {open && (
        <div className="mt-3 flex flex-wrap items-start gap-4">
          {qr ? <img src={qr} alt="QR code to open the phone sender page" className="h-40 w-40 rounded bg-white" /> : <div className="h-40 w-40 rounded bg-[var(--v-surface-3)]" />}
          <div className="min-w-0 flex-1 text-[12px] text-[var(--v-text-faint)]">
            <ol className="list-decimal space-y-1 pl-4">
              <li>Put the phone on the same Wi-Fi as this computer.</li>
              <li>Scan the code with the phone&rsquo;s camera and open the link.</li>
              <li>Tap <b>Send my camera</b> (or <b>Share this screen</b> from a computer).</li>
              <li>Pick <b>Phone / remote camera</b> below.</li>
            </ol>
            <p className="mt-2 flex items-center gap-1.5">
              <span className={`inline-block h-2 w-2 rounded-full ${present ? "bg-green-500" : "bg-[var(--v-text-faint)]"}`} />
              {present ? "Phone is sending" : "Waiting for a phone…"}
            </p>
            <p className="mt-1 break-all text-[11px]">{url}</p>
            <div className="mt-2 flex gap-2">
              <button
                type="button"
                onClick={() => onChoose(source)}
                className={`rounded-md border px-3 py-1.5 text-xs ${selected === source.id ? "border-[var(--v-accent)] bg-[var(--v-accent-soft)] text-[var(--v-accent)]" : "border-[var(--v-border)] hover:bg-[var(--v-surface-3)]"}`}
              >
                Use Phone / remote camera
              </button>
              <button
                type="button"
                onClick={() => {
                  const fresh = newRoomCode();
                  try {
                    window.localStorage.setItem(ROOM_KEY, fresh);
                  } catch {
                    /* keep the code for this session only */
                  }
                  setRoom(fresh);
                  setPresent(false);
                }}
                className="rounded-md border border-[var(--v-border)] px-3 py-1.5 text-xs hover:bg-[var(--v-surface-3)]"
              >
                New code
              </button>
            </div>
            <p className="mt-2 text-[11px]">
              Pairing uses the internet for a moment; the video itself goes straight over your Wi-Fi. Anyone with this code could send a picture, so make a new one if it was shared.
            </p>
          </div>
        </div>
      )}
    </section>
  );
}

/**
 * A camera or video from a link: paste the address an IP-camera or phone
 * camera app shows (or an .m3u8 / video file link), save it, and use it as a
 * capture source like any other camera.
 */
function LinkCameraCard({ selected, onChoose }: { selected: string | null; onChoose: (s: CaptureSource) => void }) {
  const [open, setOpen] = useState(false);
  const [links, setLinks] = useState<SavedLink[]>(loadLinks);
  const [url, setUrl] = useState("");
  const [name, setName] = useState("");
  const [problem, setProblem] = useState<string | null>(null);

  const secure = typeof window !== "undefined" && window.location.protocol === "https:";
  const sourceOf = (l: SavedLink): CaptureSource => ({ id: urlSourceId(l.url), name: l.name || l.url, kind: "camera", thumbnail: "" });

  const add = () => {
    const trimmed = url.trim();
    const bad = checkUrl(trimmed, secure);
    if (bad) return setProblem(bad);
    setProblem(null);
    const link: SavedLink = { url: trimmed, name: name.trim() || (() => { try { return new URL(trimmed).host; } catch { return trimmed; } })() };
    const next = [link, ...links.filter((l) => l.url !== link.url)];
    setLinks(next);
    saveLinks(next);
    setUrl("");
    setName("");
    onChoose(sourceOf(link));
  };
  const remove = (l: SavedLink) => {
    const next = links.filter((x) => x.url !== l.url);
    setLinks(next);
    saveLinks(next);
  };

  return (
    <section className="mb-4 rounded-md border border-[var(--v-border)] bg-[var(--v-surface)] p-3 text-left">
      <button type="button" onClick={() => setOpen((v) => !v)} className="flex w-full items-center justify-between text-left" aria-expanded={open}>
        <span className="flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wide text-[var(--v-text-faint)]">
          <Video className="h-3 w-3" /> Camera or video from a link
          {links.length > 0 && <span className="font-normal normal-case">({links.length} saved)</span>}
        </span>
        <span className="text-[12px] text-[var(--v-accent)]">{open ? "Hide" : "Add a link"}</span>
      </button>
      {open && (
        <div className="mt-3 text-[12px] text-[var(--v-text-faint)]">
          <p>
            Paste the web address of a camera&rsquo;s stream: a phone running an IP-camera app (it shows an address like
            <span className="mx-1 rounded bg-[var(--v-surface-3)] px-1">http://192.168.1.20:8080/video</span>), a network camera&rsquo;s
            MJPEG address, an HLS <b>.m3u8</b> link, or a video file link.
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <input
              value={url}
              onChange={(e) => { setUrl(e.target.value); setProblem(null); }}
              onKeyDown={(e) => e.key === "Enter" && add()}
              placeholder="http://192.168.1.20:8080/video"
              aria-label="Camera link"
              className="min-w-[16rem] flex-1 rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-3 py-1.5 text-sm text-[var(--v-text)] outline-none focus:border-[var(--v-accent)]"
            />
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && add()}
              placeholder="Name (optional)"
              aria-label="Name for this camera"
              className="w-40 rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-3 py-1.5 text-sm text-[var(--v-text)] outline-none focus:border-[var(--v-accent)]"
            />
            <button type="button" onClick={add} className="rounded-md bg-[var(--v-accent)] px-3 py-1.5 text-xs font-semibold text-black">
              Add and use
            </button>
          </div>
          {problem && <p role="alert" className="mt-2 text-[12px] text-red-400">{problem}</p>}
          {links.length > 0 && (
            <ul className="mt-3 space-y-1">
              {links.map((l) => {
                const src = sourceOf(l);
                return (
                  <li key={l.url} className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onChoose(src)}
                      className={`min-w-0 flex-1 truncate rounded-md border px-3 py-1.5 text-left text-xs ${selected === src.id ? "border-[var(--v-accent)] bg-[var(--v-accent-soft)] text-[var(--v-accent)]" : "border-[var(--v-border)] text-[var(--v-text)] hover:bg-[var(--v-surface-3)]"}`}
                      title={l.url}
                    >
                      <b>{l.name}</b> <span className="text-[var(--v-text-faint)]">{l.url}</span>
                    </button>
                    <button type="button" onClick={() => remove(l)} aria-label={`Remove ${l.name}`} className="rounded p-1 hover:text-white"><X className="h-3.5 w-3.5" /></button>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="mt-3 text-[11px]">
            The camera and this computer must be on the same Wi-Fi. A link carries picture only, no sound. Anyone who has the link can watch
            that camera, so keep it to yourselves. For a phone with just a browser, use &ldquo;Phone camera over Wi-Fi&rdquo; below instead.
          </p>
        </div>
      )}
    </section>
  );
}

const WEB_KEY = "vifug.webLinks.v1";
type WebLink = { url: string; name: string; muted: boolean };
const loadWebLinks = (): WebLink[] => {
  try { return (JSON.parse(localStorage.getItem(WEB_KEY) ?? "[]") as WebLink[]).filter((l) => l && typeof l.url === "string"); } catch { return []; }
};

/**
 * A web page or video from a link - any YouTube or Facebook video or live stream, a Vimeo video, a
 * web page - shown full screen like any other capture, on any screen.
 */
function WebLinkCard({ selected, onChoose }: { selected: string | null; onChoose: (s: CaptureSource) => void }) {
  const [open, setOpen] = useState(false);
  const [links, setLinks] = useState<WebLink[]>(loadWebLinks);
  const [url, setUrl] = useState("");
  const [name, setName] = useState("");
  const [muted, setMuted] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const keep = (next: WebLink[]) => {
    setLinks(next);
    try { localStorage.setItem(WEB_KEY, JSON.stringify(next.slice(0, 20))); } catch { /* not kept */ }
  };
  const sourceOf = (l: WebLink): CaptureSource => ({ id: webSourceId(l.url, l.muted), name: l.name || l.url, kind: "window", thumbnail: "" });

  const add = () => {
    const trimmed = url.trim();
    const e = embedFor(trimmed, muted);
    if ("error" in e) return setProblem(e.error);
    setProblem(null);
    const link: WebLink = { url: trimmed, muted, name: name.trim() || (e.kind === "youtube" ? "YouTube" : e.kind === "facebook" ? "Facebook" : e.kind === "vimeo" ? "Vimeo" : (() => { try { return new URL(trimmed).host; } catch { return trimmed; } })()) };
    keep([link, ...links.filter((l) => l.url !== link.url)]);
    setUrl("");
    setName("");
    onChoose(sourceOf(link));
  };

  return (
    <section className="mb-4 rounded-md border border-[var(--v-border)] bg-[var(--v-surface)] p-3 text-left">
      <button type="button" onClick={() => setOpen((v) => !v)} className="flex w-full items-center justify-between text-left" aria-expanded={open}>
        <span className="flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wide text-[var(--v-text-faint)]">
          <Monitor className="h-3 w-3" /> YouTube, Facebook or web page from a link
          {links.length > 0 && <span className="font-normal normal-case">({links.length} saved)</span>}
        </span>
        <span className="text-[12px] text-[var(--v-accent)]">{open ? "Hide" : "Add a link"}</span>
      </button>
      {open && (
        <div className="mt-3 text-[12px] text-[var(--v-text-faint)]">
          <p>
            Copy the link of any YouTube or Facebook video or live stream (from the browser bar, or the Share button), a Vimeo video, or any web page,
            paste it here, and it fills the screen. It starts by itself, from the start time in the link if it has one.
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <input
              value={url}
              onChange={(e) => { setUrl(e.target.value); setProblem(null); }}
              onKeyDown={(e) => e.key === "Enter" && add()}
              placeholder="https://www.youtube.com/watch?v=..."
              aria-label="Web page or video link"
              className="min-w-[16rem] flex-1 rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-3 py-1.5 text-sm text-[var(--v-text)] outline-none focus:border-[var(--v-accent)]"
            />
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && add()}
              placeholder="Name (optional)"
              aria-label="Name for this link"
              className="w-40 rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-3 py-1.5 text-sm text-[var(--v-text)] outline-none focus:border-[var(--v-accent)]"
            />
            <button type="button" onClick={add} className="rounded-md bg-[var(--v-accent)] px-3 py-1.5 text-xs font-semibold text-black">
              Add and use
            </button>
          </div>
          <label className="mt-2 flex items-center gap-2">
            <input type="checkbox" checked={muted} onChange={(e) => setMuted(e.target.checked)} /> Start muted
          </label>
          {problem && <p role="alert" className="mt-2 text-[12px] text-red-400">{problem}</p>}
          {links.length > 0 && (
            <ul className="mt-3 space-y-1">
              {links.map((l) => {
                const src = sourceOf(l);
                return (
                  <li key={l.url} className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onChoose(src)}
                      title={l.url}
                      className={`min-w-0 flex-1 truncate rounded-md border px-3 py-1.5 text-left text-xs ${selected === src.id ? "border-[var(--v-accent)] bg-[var(--v-accent-soft)] text-[var(--v-accent)]" : "border-[var(--v-border)] text-[var(--v-text)] hover:bg-[var(--v-surface-3)]"}`}
                    >
                      <b>{l.name}</b> <span className="text-[var(--v-text-faint)]">{l.url}</span>
                    </button>
                    <button type="button" onClick={() => keep(links.filter((x) => x.url !== l.url))} aria-label={`Remove ${l.name}`} className="rounded p-1 hover:text-white"><X className="h-3.5 w-3.5" /></button>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="mt-3 text-[11px]">
            Needs an internet connection. Some web pages refuse to be shown inside another program and will stay blank; YouTube, Facebook, Vimeo and most
            live-stream pages are fine. A video that the owner has switched embedding off for will not play (YouTube says so on the screen). A Facebook
            video must be public to play here.
            The picture and sound come from the page itself, so layouts that put words over it work, but colour looks and chroma key do not.
          </p>
        </div>
      )}
    </section>
  );
}

const VIFUG_KEY = "vifug.otherVifugs.v1";
type OtherVifug = { url: string; name: string };
function loadOtherVifugs(): OtherVifug[] {
  try { return JSON.parse(localStorage.getItem(VIFUG_KEY) ?? "[]") as OtherVifug[]; } catch { return []; }
}

/**
 * Another laptop running Vifug, on the same network: its live screen (the
 * words, background and video, exactly as it shows them) used like a camera.
 */
function OtherVifugCard({ selected, onChoose }: { selected: string | null; onChoose: (s: CaptureSource) => void }) {
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState<OtherVifug[]>(loadOtherVifugs);
  const [address, setAddress] = useState("");
  const [name, setName] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const desktop = useDesktop();
  const { lanIps, port } = useNetworkOrigin(desktop);

  const keep = (next: OtherVifug[]) => {
    setSaved(next);
    try { localStorage.setItem(VIFUG_KEY, JSON.stringify(next.slice(0, 20))); } catch { /* not kept */ }
  };
  const sourceOf = (v: OtherVifug): CaptureSource => ({ id: webSourceId(v.url, false), name: v.name, kind: "window", thumbnail: "" });

  const add = () => {
    const r = vifugLiveUrl(address, port);
    if ("error" in r) return setProblem(r.error);
    const host = new URL(r.url).hostname;
    if (host === "localhost" || host === "127.0.0.1" || host === location.hostname || lanIps.includes(host)) {
      return setProblem("That is this laptop's own address. Type the address of the other laptop.");
    }
    setProblem(null);
    const v: OtherVifug = { url: r.url, name: name.trim() || `Vifug on ${host}` };
    keep([v, ...saved.filter((x) => x.url !== v.url)]);
    setAddress("");
    setName("");
    onChoose(sourceOf(v));
  };

  return (
    <section className="mb-4 rounded-md border border-[var(--v-border)] bg-[var(--v-surface)] p-3 text-left">
      <button type="button" onClick={() => setOpen((v) => !v)} className="flex w-full items-center justify-between text-left" aria-expanded={open}>
        <span className="flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wide text-[var(--v-text-faint)]">
          <MonitorUp className="h-3 w-3" /> Another laptop running Vifug
          {saved.length > 0 && <span className="font-normal normal-case">({saved.length} saved)</span>}
        </span>
        <span className="text-[12px] text-[var(--v-accent)]">{open ? "Hide" : "Connect"}</span>
      </button>
      {open && (
        <div className="mt-3 text-[12px] text-[var(--v-text-faint)]">
          <p>
            Show what another computer running Vifug has on its live screen: its words, background and video, exactly as it
            shows them. Both computers must be on the same Wi-Fi or network.
          </p>
          {lanIps.length > 0 && (
            <p className="mt-2 rounded-md bg-[var(--v-surface-3)] px-2.5 py-1.5">
              This laptop's address is <b className="font-mono text-[var(--v-text)]">{lanIps[0]}{port ? `:${port}` : ""}</b>. Type it on the other laptop to show this one there.
            </p>
          )}
          <div className="mt-2 flex flex-wrap gap-2">
            <input
              value={address}
              onChange={(e) => { setAddress(e.target.value); setProblem(null); }}
              onKeyDown={(e) => e.key === "Enter" && add()}
              placeholder="Its address, e.g. 192.168.1.20"
              aria-label="The other laptop's address"
              className="min-w-[14rem] flex-1 rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-3 py-1.5 text-sm text-[var(--v-text)] outline-none focus:border-[var(--v-accent)]"
            />
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && add()}
              placeholder="Name (optional)"
              aria-label="Name for this laptop"
              className="w-40 rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-3 py-1.5 text-sm text-[var(--v-text)] outline-none focus:border-[var(--v-accent)]"
            />
            <button type="button" onClick={add} className="rounded-md bg-[var(--v-accent)] px-3 py-1.5 text-xs font-semibold text-black">
              Add and use
            </button>
          </div>
          {problem && <p role="alert" className="mt-2 text-[12px] text-red-400">{problem}</p>}
          {saved.length > 0 && (
            <ul className="mt-3 space-y-1">
              {saved.map((v) => {
                const src = sourceOf(v);
                return (
                  <li key={v.url} className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onChoose(src)}
                      title={v.url}
                      className={`min-w-0 flex-1 truncate rounded-md border px-3 py-1.5 text-left text-xs ${selected === src.id ? "border-[var(--v-accent)] bg-[var(--v-accent-soft)] text-[var(--v-accent)]" : "border-[var(--v-border)] text-[var(--v-text)] hover:bg-[var(--v-surface-3)]"}`}
                    >
                      <b>{v.name}</b> <span className="text-[var(--v-text-faint)]">{v.url}</span>
                    </button>
                    <button type="button" onClick={() => keep(saved.filter((x) => x.url !== v.url))} aria-label={`Remove ${v.name}`} className="rounded p-1 hover:text-white"><X className="h-3.5 w-3.5" /></button>
                  </li>
                );
              })}
            </ul>
          )}
          <OtherVifugMic />
          <p className="mt-3 text-[11px]">
            The other laptop's address is in its Settings, Streaming &amp; output, under "On another device (same Wi-Fi)". If the
            picture stays blank, allow Vifug through that laptop's firewall (the same place has a button for it). The words
            update the moment the other laptop changes them; sound from its videos and backgrounds plays here too.
          </p>
        </div>
      )}
    </section>
  );
}

/**
 * The other laptop's microphone as this one's audio input: the phone
 * microphone link (Settings > AI auto-follow) works from a laptop's browser
 * just as from a phone, so auto-follow and the mixer here hear the same
 * room the other laptop hears.
 */
function OtherVifugMic() {
  const { data: settings } = useSettings();
  const update = useUpdateSettings();
  const [copied, setCopied] = useState(false);
  const on = !!settings?.autoFollowPhoneMic;
  const room = settings?.autoFollowPhoneMicRoom ?? null;
  const url = on && room ? phoneMicUrl(room) : null;
  const toggle = () => {
    if (!settings) return;
    update.mutate(
      on ? { ...settings, autoFollowPhoneMic: false } : { ...settings, autoFollowPhoneMic: true, autoFollowPhoneMicRoom: room ?? newPhoneMicRoom() },
    );
  };
  return (
    <div className="mt-3 rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] p-2.5">
      <label className="flex items-start gap-2 text-[var(--v-text)]">
        <input type="checkbox" checked={on} onChange={toggle} disabled={!settings} className="mt-0.5" />
        <span>
          <b className="font-semibold">Use that laptop's microphone here too</b>
          <span className="block text-[11px] text-[var(--v-text-faint)]">
            Both laptops then share one audio input: AI auto-follow and the Audio Mixer on this laptop listen through the other laptop's microphone.
          </span>
        </span>
      </label>
      {url && (
        <div className="mt-2 text-[12px]">
          <p>On the other laptop, open this link in its browser and press <b>Send my microphone</b>. Keep that page open.</p>
          <div className="mt-1.5 flex items-center gap-2">
            <code className="min-w-0 flex-1 truncate rounded bg-[var(--v-surface-2)] px-2 py-1 text-[11px] text-[var(--v-text-dim)]">{url}</code>
            <button
              type="button"
              onClick={() => void navigator.clipboard?.writeText(url).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); })}
              className="shrink-0 rounded-md border border-[var(--v-border)] px-2 py-1 text-[11px] text-[var(--v-text)] hover:border-[var(--v-accent)]"
            >
              {copied ? "Copied" : "Copy link"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * A picture or video from the media library, used like a camera: beside the
 * words, under a lower third, or in a corner while the Scripture fills the screen.
 */
function MediaFileCard({ selected, onChoose }: { selected: string | null; onChoose: (s: CaptureSource) => void }) {
  const [open, setOpen] = useState(false);
  const files = (useMedia().data ?? []).filter((m) => m.type === "image" || m.type === "video");
  const sourceOf = (m: (typeof files)[number]): CaptureSource => ({
    id: mediaSourceId(m.url, m.type === "image" ? "image" : "video"),
    // "Pastor_camera.mp4" reads as "Pastor camera" on its tile.
    name: nameOf(m).replace(/\.[a-z0-9]{2,5}$/i, "").replace(/_/g, " ").trim() || (m.type === "image" ? "Picture" : "Video"),
    kind: "window",
    thumbnail: m.type === "image" ? m.url : "",
  });
  return (
    <section className="mb-4 rounded-md border border-[var(--v-border)] bg-[var(--v-surface)] p-3 text-left">
      <button type="button" onClick={() => setOpen((v) => !v)} className="flex w-full items-center justify-between text-left" aria-expanded={open}>
        <span className="flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wide text-[var(--v-text-faint)]">
          <Film className="h-3 w-3" /> Picture or video from Media
          {files.length > 0 && <span className="font-normal normal-case">({files.length})</span>}
        </span>
        <span className="text-[12px] text-[var(--v-accent)]">{open ? "Hide" : "Choose one"}</span>
      </button>
      {open && (
        <div className="mt-3 text-[12px] text-[var(--v-text-faint)]">
          <p>Use a picture or video from the media library like a camera: beside the words, under a lower third, or in a corner.</p>
          {files.length ? (
            <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-4">
              {files.map((m) => {
                const src = sourceOf(m);
                const on = selected === src.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onChoose(src)}
                    aria-pressed={on}
                    title={src.name}
                    className={`overflow-hidden rounded-md border text-left ${on ? "border-[var(--v-accent)] ring-2 ring-[var(--v-accent)]" : "border-[var(--v-border)] hover:border-[var(--v-text-faint)]"}`}
                  >
                    <span className="relative block aspect-video bg-black">
                      {m.type === "image" ? (
                        <img src={m.url} alt="" className="h-full w-full object-cover" loading="lazy" />
                      ) : (
                        <video src={m.url} className="h-full w-full object-cover" muted preload="metadata" />
                      )}
                      <span className="absolute bottom-1 left-1 rounded bg-black/70 px-1 text-[10px] text-white">{m.type === "image" ? "Picture" : "Video"}</span>
                    </span>
                    <span className="block truncate px-1.5 py-1 text-[11px] text-[var(--v-text)]">{src.name}</span>
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="mt-2">Nothing in the media library yet. Add pictures or videos in the Media tab first.</p>
          )}
        </div>
      )}
    </section>
  );
}

/** A small live picture of a camera in the picker. Falls back to an icon if the device cannot be opened a second time. */
function CameraTile({ source }: { source: CaptureSource }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let stream: MediaStream | null = null;
    let cancelled = false;
    setFailed(false);
    openSourceStream(source.id)
      .then((st) => {
        if (cancelled) { st.getTracks().forEach((t) => t.stop()); return; }
        stream = st;
        if (ref.current) ref.current.srcObject = st;
      })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => {
      cancelled = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [source.id]);
  if (failed) {
    return (
      <span className="grid aspect-video w-full place-items-center text-[var(--v-text-faint)]" title="No preview: another program may be using this device">
        <Video className="h-6 w-6" />
      </span>
    );
  }
  return <video ref={ref} autoPlay playsInline muted className="aspect-video w-full bg-black object-contain" />;
}

/** Draw a picture (a video frame or an image) into a small JPEG. */
function toThumb(el: CanvasImageSource, w: number, h: number): string | null {
  if (!w || !h) return null;
  const c = document.createElement("canvas");
  c.width = 192;
  c.height = 108;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, 192, 108);
  const k = Math.min(192 / w, 108 / h);
  ctx.drawImage(el, (192 - w * k) / 2, (108 - h * k) / 2, w * k, h * k);
  try {
    return c.toDataURL("image/jpeg", 0.72);
  } catch {
    return null;
  }
}

/**
 * A small still of a source, for its tile in "My captures". Screens and
 * windows come with one; a camera is opened for a moment and one frame kept;
 * a YouTube link uses the video's own picture. Links, phones and cards that
 * are busy elsewhere get none, and their tile shows an icon instead.
 */
export async function snapshotSource(source: CaptureSource): Promise<string | null> {
  if (isWebSource(source.id)) return youtubeThumb(parseWebSource(source.id).url);
  if (isMediaSource(source.id) && !source.thumbnail) {
    // A video from the library: one frame from a second in.
    const v = document.createElement("video");
    v.muted = true;
    v.preload = "auto";
    v.src = parseMediaSource(source.id).url;
    try {
      await new Promise<void>((res, rej) => {
        const t = setTimeout(() => rej(new Error("no frame")), 4000);
        v.onloadeddata = () => { v.currentTime = Math.min(1, (v.duration || 2) / 2); };
        v.onseeked = () => { clearTimeout(t); res(); };
        v.onerror = () => { clearTimeout(t); rej(new Error("unreadable")); };
      });
      return toThumb(v, v.videoWidth, v.videoHeight);
    } catch {
      return null;
    }
  }
  if (source.thumbnail) {
    const img = new Image();
    img.src = source.thumbnail;
    try {
      await img.decode();
      return toThumb(img, img.naturalWidth, img.naturalHeight);
    } catch {
      return null;
    }
  }
  if (!source.id.startsWith(CAMERA_PREFIX)) return null;
  let stream: MediaStream | null = null;
  try {
    stream = await openSourceStream(source.id);
    const v = document.createElement("video");
    v.muted = true;
    v.playsInline = true;
    v.srcObject = stream;
    await v.play();
    await new Promise<void>((res, rej) => {
      const t = setTimeout(() => rej(new Error("no frame")), 2500);
      const tick = () => (v.videoWidth ? (clearTimeout(t), res()) : requestAnimationFrame(tick));
      tick();
    });
    // The first frame from many cameras is dark while exposure settles.
    await new Promise((r) => setTimeout(r, 350));
    return toThumb(v, v.videoWidth, v.videoHeight);
  } catch {
    return null;
  } finally {
    stream?.getTracks().forEach((t) => t.stop());
  }
}

/** A small picture of where the video and the words sit in each layout. */
function LayoutThumb({ layout, big = false, look }: { layout: CaptureLayout; big?: boolean; look?: LowerThirdLook }) {
  const video = "bg-gradient-to-br from-sky-700 to-indigo-900";
  const words = big ? (
    <span className="grid h-full w-full place-items-center px-[6%] text-center text-[clamp(10px,2.2vw,18px)] leading-snug text-white">
      For God so loved the world, that he gave his only begotten Son
    </span>
  ) : (
    <span className="grid h-full w-full place-content-center gap-[3px] px-[8%]">
      <span className="block h-[2px] rounded bg-white/90" />
      <span className="block h-[2px] w-4/5 rounded bg-white/90" />
    </span>
  );
  return (
    <span className={`relative block aspect-video overflow-hidden rounded-sm border border-white/10 bg-black ${big ? "w-full" : "w-28"}`} aria-hidden="true">
      {layout === "full" && <span className={`absolute inset-0 ${video}`} />}
      {layout === "overlay" && (
        <>
          <span className={`absolute inset-0 ${video}`} />
          {big && look ? (
            <span className="absolute inset-0 block"><LookBand look={look} text="For God so loved the world, that he gave his only begotten Son" /></span>
          ) : (
            <span className="absolute inset-x-0 bottom-0 h-[34%] bg-black/65">{words}</span>
          )}
        </>
      )}
      {layout === "pip" && (
        <>
          <span className={`absolute inset-y-0 left-0 w-1/2 ${video}`} />
          <span className="absolute inset-y-0 right-0 w-1/2 bg-[#0a0a0c]">{words}</span>
        </>
      )}
    </span>
  );
}
