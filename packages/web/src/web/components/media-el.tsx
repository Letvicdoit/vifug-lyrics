import { useEffect, useRef, useState } from "react";
import { Film } from "lucide-react";
import { useMediaUrl } from "../hooks/use-media-url";
import { useAudioOutputMuted, useRoutedAudio } from "../hooks/use-audio-output";

/**
 * <img> and <video> that understand a browser-held file.
 *
 * Everywhere a thumbnail is drawn from a MediaItem's url, that url may be a
 * "session:<id>" marker for a file that was never uploaded. These resolve it
 * for the document they are rendered in and draw nothing until they can - the
 * alternative being a broken-image icon in the media library for a picture the
 * operator is looking straight at.
 */
export function MediaImg({ src, ...rest }: React.ImgHTMLAttributes<HTMLImageElement> & { src?: string | null }) {
  const url = useMediaUrl(src);
  if (!url) return <span aria-hidden style={{ display: "block", width: "100%", height: "100%" }} />;
  return <img src={url} {...rest} />;
}

export function MediaVideo({
  src,
  ...rest
}: React.VideoHTMLAttributes<HTMLVideoElement> & { src?: string | null }) {
  const url = useMediaUrl(src);
  if (!url) return <span aria-hidden style={{ display: "block", width: "100%", height: "100%" }} />;
  return <video src={url} {...rest} />;
}

/**
 * A video as a still for the library: a frame from a moment in, since the
 * very first frame of most clips (a fade in) is black, which read as "no
 * thumbnail". A file the computer cannot decode shows a film icon instead of
 * an empty box.
 */
export function VideoThumb({ src, className }: { src?: string | null; className?: string }) {
  const url = useMediaUrl(src);
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [url]);
  if (!url || failed) {
    return (
      <span aria-hidden className={`${className ?? ""} grid place-items-center bg-[var(--v-surface-3)] text-[var(--v-text-faint)]`}>
        <Film className="h-6 w-6" />
      </span>
    );
  }
  return (
    <video
      // Media fragment: the browser fetches just enough to show the frame at 1s.
      src={url.includes("#") ? url : `${url}#t=1`}
      preload="metadata"
      muted
      playsInline
      disablePictureInPicture
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

export function MediaAudio({
  src,
  ...rest
}: React.AudioHTMLAttributes<HTMLAudioElement> & { src?: string | null }) {
  const url = useMediaUrl(src);
  // Auditioning a track from the library plays out of the same device as the
  // service does - checking it on the laptop speakers is not checking it.
  const ref = useRef<HTMLAudioElement>(null);
  useRoutedAudio(ref, url);
  const outputMuted = useAudioOutputMuted();
  if (!url) return null;
  // muted after the spread, so the master mute wins over a caller's own value
  // rather than being overwritten by it.
  return <audio ref={ref} src={url} {...rest} muted={outputMuted || rest.muted} />;
}
