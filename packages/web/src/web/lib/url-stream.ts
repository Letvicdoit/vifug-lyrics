/**
 * A camera or video from a link: an IP-camera or phone-camera app's stream
 * (MJPEG "/video"), an HLS playlist (.m3u8), or a plain video file.
 *
 * Every Vifug screen that shows the capture opens the link itself, like a
 * phone pairing, so the result is a MediaStream the rest of the capture
 * pipeline (shapes, LUTs, chroma key, lower thirds) already understands.
 * Cameras seldom send the headers a web page needs to read their pictures, so
 * when opening the link directly fails the desktop app's server fetches it
 * instead (see /api/stream-proxy).
 */

export const URL_PREFIX = "url:";
export const isUrlSource = (id: string) => id.startsWith(URL_PREFIX);
export const urlSourceId = (url: string) => URL_PREFIX + encodeURIComponent(url);
export const urlOfSource = (id: string) => decodeURIComponent(id.slice(URL_PREFIX.length));

export type UrlKind = "hls" | "video" | "mjpeg";

/** What sort of stream a link probably is, from its address alone. */
export function classifyUrl(raw: string): UrlKind {
  let path = raw;
  try { path = new URL(raw).pathname; } catch { /* keep as is */ }
  const p = path.toLowerCase();
  if (p.endsWith(".m3u8")) return "hls";
  if (/\.(mp4|webm|ogv|ogg|mov|m4v)$/.test(p)) return "video";
  return "mjpeg"; // "/video", "/mjpg/video.mjpg", "/stream" ... what camera apps serve
}

/** Is this a usable address, and if not, why. Returns null when fine. */
export function checkUrl(raw: string, pageIsSecure: boolean): string | null {
  let u: URL;
  try { u = new URL(raw.trim()); } catch { return "That does not look like a web address. It should start with http:// or https://"; }
  if (u.protocol === "rtsp:") return "RTSP links cannot play in a browser. Use the camera's web (http) stream, or an app that offers one.";
  if (u.protocol !== "http:" && u.protocol !== "https:") return "The link must start with http:// or https://";
  if (u.protocol === "http:" && pageIsSecure) {
    return "This page is secure (https) so the browser blocks http:// cameras. Use the desktop app, or an https:// link.";
  }
  return null;
}

/** Make a stream's tracks run a cleanup the first time any is stopped. */
function onStop(stream: MediaStream, cleanup: () => void) {
  let done = false;
  const once = () => { if (!done) { done = true; cleanup(); } };
  for (const t of stream.getTracks()) {
    const stop = t.stop.bind(t);
    t.stop = () => { stop(); once(); };
  }
}

const proxied = (url: string) => `/api/stream-proxy?url=${encodeURIComponent(url)}`;
const FIRST_FRAME_MS = 8000;

function mjpeg(src: string): Promise<MediaStream> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    let canvas: HTMLCanvasElement | null = null;
    let raf = 0;
    let stopped = false;
    const timer = setTimeout(() => { teardown(); reject(new Error("no picture")); }, FIRST_FRAME_MS);
    const teardown = () => { stopped = true; cancelAnimationFrame(raf); clearTimeout(timer); img.src = ""; };
    img.onerror = () => { teardown(); reject(new Error("could not open")); };
    img.onload = () => {
      if (canvas) return;
      clearTimeout(timer);
      canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth || 1280;
      canvas.height = img.naturalHeight || 720;
      const ctx = canvas.getContext("2d")!;
      const draw = () => {
        if (stopped) return;
        try { ctx.drawImage(img, 0, 0, canvas!.width, canvas!.height); } catch { /* frame not ready */ }
        raf = requestAnimationFrame(draw);
      };
      draw();
      const stream = canvas.captureStream(30);
      onStop(stream, teardown);
      resolve(stream);
    };
    img.src = src;
  });
}

async function video(src: string, hls: boolean): Promise<MediaStream> {
  const el = document.createElement("video");
  el.crossOrigin = "anonymous";
  el.muted = true;
  el.playsInline = true;
  el.loop = !hls;
  let destroy = () => {};
  if (hls && !el.canPlayType("application/vnd.apple.mpegurl")) {
    const Hls = (await import("hls.js")).default;
    if (!Hls.isSupported()) throw new Error("this browser cannot play HLS");
    const h = new Hls({ lowLatencyMode: true });
    h.loadSource(src);
    h.attachMedia(el);
    destroy = () => h.destroy();
  } else {
    el.src = src;
  }
  await new Promise<void>((ok, bad) => {
    const t = setTimeout(() => bad(new Error("no picture")), FIRST_FRAME_MS);
    el.onloadeddata = () => { clearTimeout(t); ok(); };
    el.onerror = () => { clearTimeout(t); bad(new Error("could not open")); };
    void el.play().catch(() => { /* autoplay can wait for data */ });
  });
  const cap = (el as HTMLVideoElement & { captureStream?: () => MediaStream }).captureStream;
  if (!cap) throw new Error("this browser cannot capture video from a link");
  const stream = cap.call(el);
  onStop(stream, () => { destroy(); el.pause(); el.removeAttribute("src"); el.load(); });
  return stream;
}

/** Open a link as a MediaStream: directly first, then through the app's own server. */
export async function openUrlStream(url: string): Promise<MediaStream> {
  const kind = classifyUrl(url);
  const open = (src: string) => (kind === "mjpeg" ? mjpeg(src) : video(src, kind === "hls"));
  try {
    return await open(url);
  } catch (direct) {
    try {
      return await open(proxied(url));
    } catch {
      const why = direct instanceof Error ? direct.message : "failed";
      throw new Error(
        `${why}. Check the address, that the camera is on the same network, and that its app is running. ` +
        `Some cameras only work from the desktop app.`,
      );
    }
  }
}

/** Links the operator has saved, kept in this browser. */
export type SavedLink = { url: string; name: string };
const KEY = "vifug.cameraLinks.v1";
export function loadLinks(): SavedLink[] {
  try { return (JSON.parse(localStorage.getItem(KEY) ?? "[]") as SavedLink[]).filter((l) => l && typeof l.url === "string"); } catch { return []; }
}
export function saveLinks(links: SavedLink[]) {
  try { localStorage.setItem(KEY, JSON.stringify(links.slice(0, 20))); } catch { /* not kept */ }
}
