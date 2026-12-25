import { useMemo } from "react";
import { CaptureStage } from "./capture-stage";
import { VisualsStage } from "./visuals-stage";
import { useSettings } from "../hooks/use-settings";
import { useVisualsDeck } from "../lib/visuals-bus";
import { hasVisuals, outputFor } from "../lib/visuals";
import type { LiveState } from "../lib/live-bus";

/**
 * What one screen shows, visuals included: the words alone (as before), the
 * visuals alone, the visuals behind the words, or the words mixed in as a
 * layer. Over the visuals the slide draws only its words, so its own
 * background does not cover them.
 *
 * Shared by the projector and the operator's Live monitor, so the monitor is a
 * true picture of the screen.
 */
export function ScreenPicture({
  state,
  screenId,
  scale = false,
  playAudio = false,
  micDeviceId,
  micCleanup,
}: {
  state: LiveState;
  screenId: string;
  scale?: boolean;
  playAudio?: boolean;
  micDeviceId?: string | null;
  /** The mic clean-up chosen in Settings (lib/mic-input.ts micCleanupKey). */
  micCleanup?: string;
}) {
  const settings = useSettings().data;
  const deck = useVisualsDeck(settings?.visuals);
  const vout = outputFor(deck, screenId);
  /*
   * With nothing playing on the visuals, the screen shows the slide as it is,
   * background and all. Otherwise "visuals behind the words" took the slide's
   * own background away for visuals that were not there: words on black, and
   * a picture sent live showed nothing at all.
   */
  const vmode = deck && hasVisuals(deck, vout) ? vout.mode : "words";
  const wordsState = useMemo(
    () => (vmode === "both" || vmode === "layer" ? { ...state, theme: { ...state.theme, wordsOnly: true } } : state),
    [state, vmode],
  );
  const words =
    vmode === "visuals" ? null : (
      <CaptureStage state={wordsState} scale={scale} playAudio={playAudio} micDeviceId={micDeviceId ?? null} micCleanup={micCleanup} />
    );
  return (
    <>
      {deck && vmode !== "words" && <VisualsStage deck={deck} output={vout} words={vmode === "layer" ? words : undefined} />}
      {vmode !== "layer" && words}
    </>
  );
}
