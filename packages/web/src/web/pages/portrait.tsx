import { useEffect } from "react";
import { SlideRender } from "../components/slide-render";
import { CaptureView } from "../components/capture";
import { LogoOverlay } from "../components/logo-overlay";
import { useLiveState } from "../hooks/use-live";
import { useSettings } from "../hooks/use-settings";
import { FULL_BOX, STACKED_CAMERA_BOX, clampBox, isFull, portraitTheme, wordsBox, type Box } from "../lib/portrait-look";

/**
 * The upright 9:16 picture streamed to Instagram and TikTok.
 *
 * The camera (the live capture when it is a camera, otherwise the online
 * audience's camera from Settings) fills the frame, or the box dragged for it
 * in Settings, keeping the person in the middle. Lyrics, a verse, a slide or a
 * lower third go where there is room, sized for the narrow screen (see
 * lib/portrait-look.ts). Anything else captured - a screen, a video link - is
 * shown whole across the frame.
 */
export default function PortraitPage() {
  useEffect(() => {
    document.title = "Vifug Portrait";
    document.body.style.overflow = "hidden";
    document.body.style.background = "#000";
  }, []);
  return (
    <div style={{ position: "fixed", inset: 0 }}>
      <PortraitPicture />
    </div>
  );
}

/** The upright picture filling its box: the page above, and the operator's Live view. */
export function PortraitPicture({ track = true }: { track?: boolean }) {
  const state = useLiveState();
  const settings = useSettings({ refetchInterval: 4000 }).data;

  const capture = state.capture ?? null;
  const camera = capture?.kind === "camera" ? capture.sourceId : capture ? null : settings?.online?.cameraId || null;
  const other = capture && capture.kind !== "camera" ? capture : null;
  const words = state.status === "live" && state.sourceLines.length > 0 && capture?.layout !== "full";
  const chosen = settings?.portrait?.cameraBox;
  const camBox: Box | null = camera
    ? clampBox(chosen ?? (capture?.layout === "pip" ? STACKED_CAMERA_BOX : FULL_BOX))
    : null;
  // A captured screen or link: whole, across the frame, high enough to leave the words room below.
  const otherBox: Box | null = other ? { x: 0, y: words ? 12 : 34, w: 100, h: 32 } : null;
  const placed = wordsBox(camBox ?? otherBox, settings?.portrait?.wordsAt ?? "auto");
  const bar = (settings?.portrait?.words ?? settings?.online?.words) === "bar";
  const theme = portraitTheme(state.theme, placed.box, { over: placed.over, bar, kind: state.kind });
  // The theme's background shows wherever the camera does not cover the frame.
  const backdrop = !camBox || !isFull(camBox);
  const at = (b: Box): React.CSSProperties => ({ position: "absolute", left: `${b.x}%`, top: `${b.y}%`, width: `${b.w}%`, height: `${b.h}%`, overflow: "hidden" });

  return (
    <div style={{ position: "absolute", inset: 0, background: "#000", overflow: "hidden", containerType: "size" }}>
      {backdrop && (
        <div style={{ position: "absolute", inset: 0 }}>
          <SlideRender
            state={{ ...state, theme: portraitTheme(state.theme, placed.box, { over: false, kind: state.kind }), sourceLines: [], sourceRuns: undefined, translationLines: [], sectionLabel: "", capture: undefined }}
            scale
          />
        </div>
      )}
      {camBox && camera && (
        <div style={at(camBox)}>
          <CaptureView sourceId={camera} muted fit="cover" track={track && settings?.portrait?.follow !== false} />
        </div>
      )}
      {otherBox && other && (
        <div style={at(otherBox)}>
          <CaptureView sourceId={other.sourceId} muted fit="contain" />
        </div>
      )}
      {words && (
        <div style={{ position: "absolute", inset: 0 }}>
          <SlideRender state={{ ...state, capture: undefined, theme }} transparent scale />
        </div>
      )}
      <LogoOverlay logo={settings?.logo} hasVideo={!!camera} />
    </div>
  );
}
