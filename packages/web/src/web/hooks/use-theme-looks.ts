import { useMemo } from "react";
import { useLiveState } from "./use-live";
import { useSettings } from "./use-settings";
import { useThemes } from "./use-songs";
import { parseCaptureLooks, type CaptureLooks } from "../lib/live-bus";

/**
 * The lower-third and side-by-side design a capture would wear now: the theme
 * on screen's, else the main (lyrics) theme's - the same order the output uses.
 */
export function useThemeLooks(): CaptureLooks | null {
  const live = useLiveState();
  const settings = useSettings().data;
  const themes = useThemes().data;
  return useMemo(() => {
    const row = themes?.find((t) => t.id === settings?.activeThemeId) ?? themes?.[0];
    const main = parseCaptureLooks(row?.captureLooks) ?? {};
    const onScreen = live.theme?.captureLooks ?? {};
    const merged = { overlay: onScreen.overlay ?? main.overlay, pip: onScreen.pip ?? main.pip };
    return merged.overlay || merged.pip ? merged : null;
  }, [live.theme?.captureLooks, settings?.activeThemeId, themes]);
}
