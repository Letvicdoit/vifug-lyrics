/**
 * A web page or a live video service shown full screen from a link.
 *
 * YouTube (a watch, live, short or share link, or a channel's /live page),
 * Vimeo, Facebook, Instagram and TikTok video links are turned into their
 * embeddable player. Instagram and TikTok live streams have no such player and
 * refuse to be shown inside a page, so they are "live" pages the desktop app
 * opens in a browser view of its own. Any other address is shown as a page. A page can refuse to be shown inside another
 * (many do) - that cannot be detected from here, so the card says so.
 */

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

export type EmbedKind = "youtube" | "vimeo" | "facebook" | "instagram" | "tiktok" | "live" | "page";
/** href: for Facebook, the video's own address, which its SDK player wants. */
export type Embed = { kind: EmbedKind; src: string; href?: string; site?: string };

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
    // enablejsapi: the Audio Mixer's Media volume and mute reach the player.
    const common = `autoplay=1&mute=${mute}&playsinline=1&rel=0&modestbranding=1&controls=1&enablejsapi=1`;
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

  if (host === "vimeo.com" || host === "player.vimeo.com") {
    const id = u.pathname.split("/").filter(Boolean).find((p) => /^\d+$/.test(p));
    if (id) return { kind: "vimeo", src: `https://player.vimeo.com/video/${id}?autoplay=1&muted=${mute}` };
  }

  // Facebook will not show its own pages inside another program, so a video or
  // live link goes to Facebook's embeddable video player instead.
  if (host === "facebook.com" || host === "web.facebook.com" || host === "fb.watch" || host === "fb.com") {
    const parts = u.pathname.split("/").filter(Boolean);
    const isVideo =
      host === "fb.watch" ||
      parts.includes("videos") ||
      parts[0] === "watch" ||
      parts[0] === "reel" ||
      (parts[0] === "share" && ["v", "r"].includes(parts[1] ?? "")) ||
      parts[parts.length - 1] === "live";
    if (!isVideo) {
      return { error: "Could not find a Facebook video in that link. Open the video or live stream on Facebook, copy its address (or use Share, then Copy link), and paste that." };
    }
    // The player wants the full www address of the video.
    const href = host === "fb.watch" ? u.toString() : `https://www.facebook.com${u.pathname}${u.search}`;
    return {
      kind: "facebook",
      href,
      src: `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(href)}&show_text=false&autoplay=true&mute=${mute}&allowfullscreen=true`,
    };
  }

  if (host === "instagram.com") {
    const parts = u.pathname.split("/").filter(Boolean);
    if (parts[1] === "live" || parts[0] === "live") return { kind: "live", site: "Instagram", src: `https://www.instagram.com${u.pathname}` };
    const code = ["p", "reel", "reels", "tv"].includes(parts[0] ?? "") ? parts[1] : "";
    if (code && /^[\w-]+$/.test(code)) {
      const type = parts[0] === "p" || parts[0] === "tv" ? "p" : "reel";
      return { kind: "instagram", src: `https://www.instagram.com/${type}/${code}/embed/` };
    }
    return { error: "Could not find an Instagram video or live stream in that link. Open the reel, post or live stream on Instagram, use Share, then Copy link, and paste that." };
  }

  if (host === "tiktok.com" || host === "vm.tiktok.com" || host === "vt.tiktok.com") {
    const parts = u.pathname.split("/").filter(Boolean);
    if (host !== "tiktok.com") {
      return { error: "Short TikTok links cannot be opened here. Open the video or live stream in a web browser and copy the full tiktok.com address from the address bar." };
    }
    if (parts[0]?.startsWith("@") && parts[1] === "live") return { kind: "live", site: "TikTok", src: `https://www.tiktok.com/${parts[0]}/live` };
    const id = parts.find((p) => /^\d{8,}$/.test(p));
    if (id) {
      return { kind: "tiktok", src: `https://www.tiktok.com/player/v1/${id}?autoplay=1&muted=${mute}&controls=1&rel=0&description=0&music_info=0&progress_bar=1&play_button=1&volume_control=1&fullscreen_button=1` };
    }
    return { error: "Could not find a TikTok video or live stream in that link. Copy the address of the video's own page, or of the live stream (it ends in /live)." };
  }

  return { kind: "page", src: u.toString() };
}

/** Whether a link can only be shown by the desktop app (Instagram and TikTok live streams). */
export function needsDesktop(e: Embed): boolean {
  return e.kind === "live";
}
