import { useEffect, useMemo, useState } from "react";
import type { StageDisplayPayload } from "../lib/stage-display";
import { subscribeSnapshot } from "../lib/realtime";
import { useSettings } from "../hooks/use-settings";
import { TimerOverlay } from "../components/timer-overlay";
import { StageView } from "../components/stage-view";
import { STAGE_IDLE } from "../lib/stage-display";
import { useThemes } from "../hooks/use-songs";
import { themeToLive } from "../lib/live-bus";

/**
 * Stage / confidence display for the worship team.
 *
 * Shows the CURRENT slide big, the NEXT slide small, a live clock and any
 * service notes. Runs on a separate device (tablet at the front, monitor
 * facing the platform) and syncs over the server SSE feed at /api/stage/stream.
 *
 * The picture itself is StageView, shared with the operator's own preview of
 * this screen - see components/stage-view.tsx.
 *
 * Open at:  <app-url>/#/stage
 */
function useClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  return now;
}

export default function StagePage() {
  const [state, setState] = useState<StageDisplayPayload>(STAGE_IDLE);
  const now = useClock();
  const settings = useSettings({ refetchInterval: 4000 }).data;
  const themes = useThemes().data;
  const stageTheme = useMemo(() => {
    const row = settings?.stageThemeId ? themes?.find((t) => t.id === settings.stageThemeId) : null;
    return row ? themeToLive(row as unknown as Record<string, unknown>) : null;
  }, [settings?.stageThemeId, themes]);

  useEffect(() => {
    document.title = "Vifug Stage Display";
    document.body.style.background = "#000";
    return subscribeSnapshot("stage", (raw) => {
      setState({ ...STAGE_IDLE, ...(raw as Partial<StageDisplayPayload>) } as StageDisplayPayload);
    });
  }, []);

  const clock = useMemo(
    () => now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
    [now],
  );

  return (
    <>
      <TimerOverlay timer={settings?.timer} screen="stage" />
      <StageView state={state} clock={clock} parts={settings?.stageParts} theme={stageTheme} />
    </>
  );
}
