import { useMemo } from "react";
import { CaptureStage } from "./capture-stage";
import { VisualsStage } from "./visuals-stage";
import { useSettings } from "../hooks/use-settings";
import { useVisualsDeck } from "../lib/visuals-bus";
import { outputFor } from "../lib/visuals";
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
}: {
  state: LiveState;
  screenId: string;
  scale?: boolean;
  playAudio?: boolean;
  micDeviceId?: string | null;
}) {
  const settings = useSettings().data;
  const deck = useVisualsDeck(settings?.visuals);
  const vout = outputFor(deck, screenId);
  const vmode = deck ? vout.mode : "words";
  const wordsState = useMemo(
    () => (vmode === "both" || vmode === "layer" ? { ...state, theme: { ...state.theme, wordsOnly: true } } : state),
    [state, vmode],
  );
  const words =
    vmode === "visuals" ? null : (
      <CaptureStage state={wordsState} scale={scale} playAudio={playAudio} micDeviceId={micDeviceId ?? null} />
    );
  return (
    <>
      {deck && vmode !== "words" && <VisualsStage deck={deck} output={vout} words={vmode === "layer" ? words : undefined} />}
      {vmode !== "layer" && words}
    </>
  );
}
