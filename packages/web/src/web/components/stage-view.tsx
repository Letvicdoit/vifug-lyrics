import type { CSSProperties } from "react";
import type { LiveTheme } from "../lib/live-bus";
import {
  stageShows,
  type StageDisplayPayload,
  type StagePart,
} from "../lib/stage-display";

/**
 * What the band and the preacher see, drawn once and shown twice.
 *
 * This used to live inside pages/stage.tsx and could only ever be on the
 * stage monitor itself - which meant the only way to find out what that
 * monitor was showing was to walk round and look at it, mid-service, in
 * front of everybody. It is a component now so the operator can have the
 * same picture in the corner of their own screen.
 *
 * The two uses MUST render identically or the preview is a lie, so there is
 * one set of sizes here and no second code path. Everything is a multiple of
 * `--u`, one percent of the width of a 16:9 screen, which is the viewport on
 * the stage monitor and the container on the operator's thumbnail. That is
 * also why no Tailwind text-* or sm: classes survive below: both are tied to
 * the viewport, so in a 300px-wide preview they would draw the stage display
 * at full size inside a thumbnail.
 */
export function StageView({
  state,
  clock,
  scale = false,
  parts,
  theme,
}: {
  state: StageDisplayPayload;
  /** Passed in rather than ticked here, so a preview and the monitor agree. */
  clock: string;
  /** Draw against the container instead of the viewport, for a thumbnail. */
  scale?: boolean;
  /** Parts switched off in Settings. Absent = the whole display. */
  parts?: Partial<Record<StagePart, boolean>> | null;
  /**
   * A theme designed for the stage display (Settings, Themes, Design for:
   * Stage display). Its font, weight, colours, outline, shadow and alignment
   * dress the current slide; the layout around it stays fixed, so the clock
   * and the next slide are always where the band expects them.
   */
  theme?: LiveTheme | null;
}) {
  const showReference = stageShows(parts, "reference");
  const showClock = stageShows(parts, "clock");
  const showCounter = stageShows(parts, "counter");
  const showNext = stageShows(parts, "next");
  const showNotes = stageShows(parts, "notes");
  // With nothing left in a band, the band itself goes: the point of turning
  // the clock and the reference off is to give the words that space, not to
  // leave an empty strip where they used to be.
  const showHeader = showReference || showClock || showCounter;
  const showFooter = showNext || showNotes;
  const live = state.status === "live" && state.current;
  const blanked = state.status === "blank";

  // min(width, height x 16/9): on a 16:9 screen this is exactly 1% of the
  // width, and on anything narrower or shorter the whole display shrinks
  // together instead of the words outgrowing the box they sit in.
  const u = scale ? "min(1cqw, 1.7778cqh)" : "min(1vw, 1.7778vh)";
  const size = (n: number): CSSProperties => ({ fontSize: `calc(var(--u) * ${n})` });
  const root: CSSProperties = {
    ["--u" as string]: u,
    ...(scale ? { containerType: "size" } : {}),
    ...(theme?.bgColor ? { background: theme.bgColor } : {}),
  };
  const words: CSSProperties = theme
    ? {
        ...(theme.fontFamily ? { fontFamily: theme.fontFamily } : {}),
        fontWeight: theme.fontWeight ?? 700,
        color: theme.textColor,
        ...(theme.textOutline?.width
          ? { WebkitTextStroke: `calc(var(--u) * ${theme.textOutline.width / 12}) ${theme.textOutline.color}`, paintOrder: "stroke fill" }
          : {}),
        ...(theme.textShadow
          ? { textShadow: `calc(var(--u) * ${theme.textShadow.x / 12}) calc(var(--u) * ${theme.textShadow.y / 12}) calc(var(--u) * ${theme.textShadow.blur / 12}) ${theme.textShadow.color}` }
          : {}),
      }
    : {};
  const align = theme?.textAlign ?? "center";

  return (
    <div translate="no"
      className={`flex flex-col bg-black text-white ${scale ? "absolute inset-0" : "fixed inset-0"}`}
      style={root}
    >
      {/* Reference / title, and the clock the platform actually watches */}
      {showHeader && (
      <header
        className="flex items-center justify-between"
        style={{
          gap: "calc(var(--u) * 1.25)",
          padding: "calc(var(--u) * 1.25) calc(var(--u) * 2.5)",
        }}
      >
        {showReference ? (
          <div className="min-w-0">
            <div className="truncate font-semibold text-white/80" style={size(1.875)}>
              {state.current?.title || (state.mode === "bible" ? "Scripture" : "Vifug")}
            </div>
            <div className="truncate text-[color:#ffc233]" style={size(1.40625)}>
              {state.current?.caption || "-"}
            </div>
          </div>
        ) : (
          // Holds the right-hand side where it belongs when the left is off.
          <div className="min-w-0" />
        )}
        <div className="shrink-0 text-right">
          {showClock && (
            <div className="font-mono font-bold tabular-nums" style={size(2.8125)}>
              {clock}
            </div>
          )}
          {showCounter && (
            <div className="uppercase tracking-widest text-white/55" style={size(1.09375)}>
              {live
                ? `Slide ${(state.current!.index ?? 0) + 1} / ${state.current!.count || 1}`
                : blanked
                  ? "Blanked"
                  : "Standby"}
            </div>
          )}
        </div>
      </header>
      )}

      {/* CURRENT slide - big */}
      <main
        className="flex min-h-0 flex-1 items-center justify-center"
        style={{ paddingLeft: "calc(var(--u) * 3.75)", paddingRight: "calc(var(--u) * 3.75)" }}
      >
        {blanked ? (
          <div className="font-medium text-white/50" style={size(2.34)}>
            ● Screen blanked
          </div>
        ) : live ? (
          <div className="w-full" style={{ textAlign: align }}>
            {state.current!.lines.map((l, i) => (
              <div key={i} className="font-lyric font-bold leading-tight" style={{ ...size(4.5), ...words }}>
                {l}
              </div>
            ))}
          </div>
        ) : (
          <div className="text-center font-medium text-white/45" style={size(2.8125)}>
            Waiting for live slide…
          </div>
        )}
      </main>

      {/* NEXT slide + notes */}
      {showFooter && (
      <footer
        className={`grid border-t border-white/10 ${showNext && showNotes ? "grid-cols-2" : "grid-cols-1"}`}
        style={{
          gap: "calc(var(--u) * 1.875)",
          padding: "calc(var(--u) * 1.5625) calc(var(--u) * 2.5)",
        }}
      >
        {showNext && (
        <div className="min-w-0">
          <div
            className="font-semibold uppercase tracking-widest text-white/55"
            style={{ ...size(1.09375), marginBottom: "calc(var(--u) * 0.3125)" }}
          >
            Next
          </div>
          {state.next ? (
            <div className="min-w-0">
              <div className="truncate text-[color:#ffc233]" style={size(1.09375)}>
                {state.next.caption}
              </div>
              <div className="line-clamp-2 font-medium text-white/70" style={size(1.875)}>
                {state.next.lines.join(" / ")}
              </div>
            </div>
          ) : (
            <div className="text-white/45" style={size(1.875)}>
              End of list
            </div>
          )}
        </div>
        )}
        {showNotes && (
        <div className="min-w-0">
          <div
            className="font-semibold uppercase tracking-widest text-white/55"
            style={{ ...size(1.09375), marginBottom: "calc(var(--u) * 0.3125)" }}
          >
            Notes
          </div>
          <div
            className="line-clamp-3 whitespace-pre-wrap text-white/70"
            style={size(1.5625)}
          >
            {state.notes?.trim() ? state.notes : "-"}
          </div>
        </div>
        )}
      </footer>
      )}
    </div>
  );
}
