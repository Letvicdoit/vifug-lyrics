/**
 * Keeps the person on camera in the middle of the shot.
 *
 * A camera filling a box of another shape (the narrow video side of Side by
 * side, or an upright 9:16 stream for Instagram and TikTok) shows only part of
 * the picture. Rather than always its middle, the part that holds the person:
 * MediaPipe's person detector looks at the camera a few times a second, on
 * this computer (no picture leaves it), and the crop glides after them.
 *
 * The detector's code ships with the app; its model (4.6 MB) is fetched from
 * Google the first time and kept in the browser cache, so tracking keeps
 * working offline after one use. If it cannot load, the shot simply stays
 * centred as before.
 */
import type { ObjectDetector } from "@mediapipe/tasks-vision";
import wasmLoaderPath from "@mediapipe/tasks-vision/wasm/vision_wasm_internal.js?url";
import wasmBinaryPath from "@mediapipe/tasks-vision/wasm/vision_wasm_internal.wasm?url";

const MODEL_URL = "https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/int8/1/efficientdet_lite0.tflite";
const CACHE = "vifug-models-v1";

/** Where the subject is, as fractions of the camera picture (0-1). */
export type Subject = { x: number; y: number; w: number; h: number };

async function modelBytes(): Promise<Uint8Array> {
  if (typeof caches !== "undefined") {
    try {
      const cache = await caches.open(CACHE);
      const hit = await cache.match(MODEL_URL);
      if (hit) return new Uint8Array(await hit.arrayBuffer());
      const res = await fetch(MODEL_URL);
      if (!res.ok) throw new Error(`model ${res.status}`);
      await cache.put(MODEL_URL, res.clone());
      return new Uint8Array(await res.arrayBuffer());
    } catch {
      /* fall through to a plain fetch */
    }
  }
  const res = await fetch(MODEL_URL);
  if (!res.ok) throw new Error(`model ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
}

let loading: Promise<ObjectDetector> | null = null;

/** One detector for the whole page, made on first use. */
export function personDetector(): Promise<ObjectDetector> {
  if (!loading) {
    loading = (async () => {
      const { ObjectDetector } = await import("@mediapipe/tasks-vision");
      const make = (delegate: "GPU" | "CPU") =>
        modelBytes().then((buf) =>
          ObjectDetector.createFromOptions(
            { wasmLoaderPath, wasmBinaryPath },
            {
              baseOptions: { modelAssetBuffer: buf, delegate },
              runningMode: "VIDEO",
              categoryAllowlist: ["person"],
              scoreThreshold: 0.35,
              maxResults: 5,
            },
          ),
        );
      try {
        return await make("GPU");
      } catch {
        return await make("CPU");
      }
    })().catch((e) => {
      loading = null;
      throw e;
    });
  }
  return loading;
}

/**
 * The one to follow among the people found: the biggest (nearest the camera),
 * with a preference for whoever was followed last, so the shot does not jump
 * between two people of about the same size.
 */
export function pickSubject(found: Subject[], last: Subject | null): Subject | null {
  if (!found.length) return null;
  const score = (s: Subject) => {
    const size = s.w * s.h;
    if (!last) return size;
    const dist = Math.hypot(s.x + s.w / 2 - (last.x + last.w / 2), s.y + s.h / 2 - (last.y + last.h / 2));
    return size * (dist < 0.15 ? 1.6 : 1);
  };
  return found.reduce((a, b) => (score(b) > score(a) ? b : a));
}

/**
 * object-position (in %) for a camera of aspect `video` (w/h) filling a box of
 * aspect `box` with object-fit: cover, so the point (cx, cy) of the picture is
 * as near the middle of the box as the picture allows.
 */
export function coverPosition(cx: number, cy: number, video: number, box: number): { x: number; y: number } {
  const along = (c: number, visible: number) => {
    if (visible >= 0.999) return 50;
    const p = (c - visible / 2) / (1 - visible);
    return Math.round(Math.min(1, Math.max(0, p)) * 1000) / 10;
  };
  // The fraction of the picture's width (or height) the box shows.
  const fw = video > box ? box / video : 1;
  const fh = video < box ? video / box : 1;
  return { x: along(cx, fw), y: along(cy, fh) };
}

/**
 * Follow the person in `video`: calls `onMove` with where the crop should sit,
 * eased so the shot drifts rather than jumps, and returns a stop function.
 * The aim point is the upper body (faces belong a little above the middle).
 */
export function followSubject(
  video: HTMLVideoElement,
  boxAspect: () => number,
  onMove: (pos: { x: number; y: number }) => void,
  opts: { everyMs?: number } = {},
): () => void {
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let raf = 0;
  let last: Subject | null = null;
  let lostFor = 0;
  // Where the crop is aimed, and where it is drawn now (eased toward the aim).
  const aim = { x: 0.5, y: 0.45 };
  const now = { x: 0.5, y: 0.45 };
  const every = opts.everyMs ?? 250;

  const draw = () => {
    if (stopped) return;
    // Ease: a few percent of the way each frame, and nothing for a twitch.
    const dx = aim.x - now.x;
    const dy = aim.y - now.y;
    if (Math.abs(dx) > 0.004) now.x += dx * 0.06;
    if (Math.abs(dy) > 0.004) now.y += dy * 0.06;
    const vAspect = video.videoWidth && video.videoHeight ? video.videoWidth / video.videoHeight : 16 / 9;
    onMove(coverPosition(now.x, now.y, vAspect, boxAspect()));
    raf = requestAnimationFrame(draw);
  };

  const look = async () => {
    if (stopped) return;
    try {
      const det = await personDetector();
      if (stopped) return;
      if (video.readyState >= 2 && video.videoWidth) {
        const res = det.detectForVideo(video, performance.now());
        const W = video.videoWidth;
        const H = video.videoHeight;
        const found: Subject[] = res.detections
          .map((d) => d.boundingBox)
          .filter((b): b is NonNullable<typeof b> => !!b)
          .map((b) => ({ x: b.originX / W, y: b.originY / H, w: b.width / W, h: b.height / H }));
        const s = pickSubject(found, last);
        if (s) {
          last = s;
          lostFor = 0;
          // A deadband: small moves (breathing, gestures) do not move the shot.
          const tx = s.x + s.w / 2;
          const ty = s.y + Math.min(s.h, 0.9) * 0.3;
          if (Math.abs(tx - aim.x) > 0.04) aim.x = tx;
          if (Math.abs(ty - aim.y) > 0.06) aim.y = ty;
        } else if (++lostFor * every > 4000) {
          // Nobody for a while: drift back to the middle.
          aim.x = 0.5;
          aim.y = 0.45;
          last = null;
        }
      }
    } catch {
      // No detector (offline on first use, no WebGL and no CPU fallback):
      // the shot stays centred and nothing is tried again for a minute.
      timer = setTimeout(look, 60000);
      return;
    }
    timer = setTimeout(look, every);
  };

  raf = requestAnimationFrame(draw);
  void look();
  return () => {
    stopped = true;
    if (timer) clearTimeout(timer);
    cancelAnimationFrame(raf);
  };
}
