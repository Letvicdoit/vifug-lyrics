/**
 * A picture or video from the media library used as a capture, so it can sit
 * beside the words (Side by side), under a lower third or in a corner like a
 * camera. The id carries the file's address and whether it is a picture.
 */

export const MEDIA_PREFIX = "media:";
export type MediaSourceKind = "image" | "video";

export const isMediaSource = (id: string) => id.startsWith(MEDIA_PREFIX);
export const mediaSourceId = (url: string, kind: MediaSourceKind) => `${MEDIA_PREFIX}${kind}:${encodeURIComponent(url)}`;
export function parseMediaSource(id: string): { url: string; kind: MediaSourceKind } {
  const rest = id.slice(MEDIA_PREFIX.length);
  const i = rest.indexOf(":");
  const kind = rest.slice(0, i) === "image" ? "image" : "video";
  return { kind, url: decodeURIComponent(rest.slice(i + 1)) };
}
