import { marginEdges } from "./slide-render";
import type { LiveTheme } from "../lib/live-bus";

/**
 * The margins broadcasters work to. Both are measured in from each edge as a
 * share of that edge, the same way Vifug's text margin is, so a preset is
 * simply a margin value.
 *
 * Action safe (93% of the picture) is where anything that matters should sit;
 * title safe (90%) is where TEXT is meant to stay, because TVs and projectors
 * may crop or round the very edge of the picture ("overscan").
 */
export const SAFE_PRESETS = [
  { id: "edge", label: "Edge to edge", pct: 2, hint: "Almost the whole screen. Only for a screen you know shows everything." },
  { id: "action", label: "Action safe", pct: 3.5, hint: "The broadcast action-safe area: the inner 93% of the picture." },
  { id: "title", label: "Title safe", pct: 5, hint: "The broadcast title-safe area: the inner 90%, where text is meant to stay." },
  { id: "comfortable", label: "Comfortable", pct: 8, hint: "Plenty of room round the words. Vifug's usual setting." },
] as const;

/** Title safe, drawn as a reference whatever the margin is. */
export const TITLE_SAFE_PCT = 5;

/**
 * The guide drawn over a picture of the screen.
 *
 * Red is the line the words never cross - the operator's own margin. The dashed
 * amber one is the broadcast title-safe line, so it is plain at a glance
 * whether the margin is inside the industry standard. Put it over a preview or,
 * when setting a projector up, over the real output.
 */
export function SafeGuide({ theme, showReference = true }: { theme: LiveTheme; showReference?: boolean }) {
  const e = marginEdges(theme);
  const box = (m: { top: number; right: number; bottom: number; left: number }) => ({
    position: "absolute" as const,
    top: `${m.top}%`,
    right: `${m.right}%`,
    bottom: `${m.bottom}%`,
    left: `${m.left}%`,
  });
  return (
    <div aria-hidden style={{ position: "absolute", inset: 0, pointerEvents: "none", zIndex: 50 }}>
      {showReference && (
        <div
          style={{
            ...box({ top: TITLE_SAFE_PCT, right: TITLE_SAFE_PCT, bottom: TITLE_SAFE_PCT, left: TITLE_SAFE_PCT }),
            border: "1px dashed rgba(251,191,36,.9)",
          }}
        />
      )}
      <div style={{ ...box(e), border: "2px solid #ef4444", boxShadow: "0 0 0 1px rgba(0,0,0,.5)" }} />
    </div>
  );
}
