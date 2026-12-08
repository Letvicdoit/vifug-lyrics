/**
 * A web page or a live video service shown full screen from a link.
 *
 * YouTube (a watch, live, short or share link, or a channel's /live page),
 * and Vimeo links are turned into their embeddable player; any other
 * address is shown as a page. A page can refuse to be shown inside another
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

export type EmbedKind = "youtube" | "vimeo" | "page";
export type Embed = { kind: EmbedKind; src: string };

const YT_ID = /^[\w-]{11}$/;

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
    const common = `autoplay=1&mute=${mute}&playsinline=1&rel=0&modestbranding=1&controls=1`;
    if (YT_ID.test(id)) {
      return { kind: "youtube", src: `https://www.youtube-nocookie.com/embed/${id}?${common}` };
    }
    // A channel's own "live now" page: /channel/UC.../live
    const ch = parts[0] === "channel" && parts[2] === "live" ? parts[1] : "";
    if (ch) return { kind: "youtube", src: `https://www.youtube-nocookie.com/embed/live_stream?channel=${ch}&${common}` };
    if (parts[0]?.startsWith("@")) {
      return { error: "A channel handle (@name) cannot be embedded. Open the live video on YouTube, copy its address from the browser (it has watch?v= in it), and paste that." };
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

  return { kind: "page", src: u.toString() };
}
