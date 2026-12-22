/**
 * A web page or a live video service shown full screen from a link.
 *
 * YouTube (a watch, live, short or share link, or a channel's /live page),
 * Facebook (a video, a live video, a reel or a fb.watch link) and Vimeo
 * links are turned into their embeddable player; any other
 * address is shown as a page. A page can refuse to be shown inside another
 * (many do) - that cannot be detected from here, so the card says so.
 */

import { isVifugLiveUrl } from "./vifug-share";

export const WEB_PREFIX = "web:";
export const isWebSource = (id: string) => id.startsWith(WEB_PREFIX);

/** "web:m:<link>" starts muted, "web:u:<link>" starts with sound. */
export function webSourceId(url: string, muted: boolean): string {
  return `${WEB_PREFIX}${muted ? "m" : "u"}:${encodeURIComponent(url)}`;
}
export function parseWebSource(id: string): { url: string; muted: boolean } {
  const rest = id.slice(WEB_PREFIX.length);
  return { muted: rest.startsWith("m:"), url: decodeURIComponent(rest.slice(2)) };
}

export type EmbedKind = "youtube" | "facebook" | "vimeo" | "vifug" | "page";
export type Embed = { kind: EmbedKind; src: string };

const YT_ID = /^[\w-]{11}$/;

/** "90", "90s", "1m30s", "1h2m3s" -> seconds; 0 when absent or unreadable. */
export function youtubeStart(t: string | null): number {
  if (!t) return 0;
  if (/^\d+s?$/.test(t)) return parseInt(t, 10);
  const m = t.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
  if (!m || !m[0]) return 0;
  return Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0);
}

/** The embeddable address for a link, or why there is none. */
export function embedFor(raw: string, muted: boolean): Embed | { error: string } {
  let u: URL;
  try { u = new URL(raw.trim()); } catch { return { error: "That does not look like a web address. It should start with https://" }; }
  if (u.protocol !== "https:" && u.protocol !== "http:") return { error: "The link must start with https://" };
  const host = u.hostname.replace(/^www\.|^m\./, "").toLowerCase();
  const mute = muted ? "1" : "0";

  if (host === "youtube.com" || host === "youtube-nocookie.com" || host === "youtu.be" || host === "music.youtube.com") {
    let id = "";
    const parts = u.pathname.split("/").filter(Boolean);
    if (host === "youtu.be") id = parts[0] ?? "";
    else if (u.pathname === "/watch") id = u.searchParams.get("v") ?? "";
    else if (["live", "embed", "shorts", "v"].includes(parts[0] ?? "")) id = parts[1] ?? "";
    // No controls, no keyboard, no annotations: this is a picture on the
    // church's screen, and a mouse passing over it must not bring up the
    // title, the progress bar or the "watch on YouTube" strip.
    const common = `autoplay=1&mute=${mute}&playsinline=1&rel=0&modestbranding=1&controls=0&disablekb=1&fs=0&iv_load_policy=3`;
    if (YT_ID.test(id)) {
      // A shared link can say where to start ("&t=90", "?t=1m30s"): keep it.
      const start = youtubeStart(u.searchParams.get("t") ?? u.searchParams.get("start"));
      return { kind: "youtube", src: `https://www.youtube-nocookie.com/embed/${id}?${common}${start ? `&start=${start}` : ""}` };
    }
    // A channel's own "live now" page: /channel/UC.../live
    const ch = parts[0] === "channel" && parts[2] === "live" ? parts[1] : "";
    if (ch) return { kind: "youtube", src: `https://www.youtube-nocookie.com/embed/live_stream?channel=${ch}&${common}` };
    if (parts[0]?.startsWith("@")) {
      return { error: "A channel handle (@name) cannot be embedded. Open the video or live stream on YouTube, copy its address from the browser (it has watch?v= in it), and paste that." };
    }
    if (u.searchParams.get("list") && parts[0] === "playlist") {
      return { kind: "youtube", src: `https://www.youtube-nocookie.com/embed/videoseries?list=${u.searchParams.get("list")}&${common}` };
    }
    return { error: "Could not find a YouTube video in that link. Copy the address of the video's own page." };
  }

  if (host === "facebook.com" || host === "web.facebook.com" || host === "fb.watch" || host === "fb.com") {
    // The player wants the post's own address. A link that is already the
    // player (plugins/video.php?href=...) is unwrapped first.
    const inner = u.pathname.startsWith("/plugins/video.php") ? u.searchParams.get("href") : null;
    const href = inner ?? u.toString();
    const path = u.pathname;
    const isVideo =
      !!inner ||
      host === "fb.watch" ||
      /\/videos?\//.test(path) ||
      path.startsWith("/watch") ||
      path.startsWith("/reel/") ||
      path.startsWith("/share/v/") ||
      path.startsWith("/share/r/") ||
      /\/live(\/|$)/.test(path);
    if (!isVideo) {
      return { error: "That is a Facebook page, not a video. Open the live video on Facebook, click Share › Copy link (or copy the address from the browser while the video is open), and paste that." };
    }
    return {
      kind: "facebook",
      src: `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(href)}&show_text=false&autoplay=true&mute=${muted ? "true" : "false"}&allowfullscreen=false`,
    };
  }

  if (host === "vimeo.com" || host === "player.vimeo.com") {
    const id = u.pathname.split("/").filter(Boolean).find((p) => /^\d+$/.test(p));
    if (id) return { kind: "vimeo", src: `https://player.vimeo.com/video/${id}?autoplay=1&muted=${mute}&title=0&byline=0&portrait=0&controls=0` };
  }

  // Another Vifug's live screen: shown as it is, and not clicked into.
  if (isVifugLiveUrl(u)) return { kind: "vifug", src: u.toString() };

  return { kind: "page", src: u.toString() };
}
