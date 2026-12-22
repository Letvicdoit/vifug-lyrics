import { useEffect, useMemo, useRef, useState } from "react";
import { Monitor, Pin, PinOff, X, Copy, Check, ExternalLink } from "lucide-react";
import type { StageDisplayPayload, StagePart } from "../lib/stage-display";
import { StageView } from "./stage-view";
import { useSettings } from "../hooks/use-settings";
import { useThemes } from "../hooks/use-songs";
import { themeToLive } from "../lib/live-bus";
import { VButton } from "./bits";
import { useT } from "../lib/i18n";

/**
 * A look at the stage monitor without walking onto the platform.
 *
 * The confidence monitor is the one screen the operator cannot see: it faces
 * the preacher and the band, away from the desk. Until now the only way to
 * know what was on it - or whether it had frozen, or was still showing the
 * last song - was to go and look, mid-service, in front of the congregation.
 *
 * So this is the same picture, in the corner of the operator's own screen.
 * It renders StageView from the payload that was actually sent, so it cannot
 * drift from the monitor it claims to be showing.
 *
 * A popover rather than a pane in the rail: at the width the rail can spare,
 * the clock would be four pixels tall and the whole thing useless. Opened on
 * demand it can be big enough to read, and pinned it stays put for anyone who
 * wants it there all service.
 */
const PIN_KEY = "vifug:stage-peek-pinned";

export function StagePeek({
  payload,
  stageUrl,
  onOpenOnMonitor,
  parts,
}: {
  payload: StageDisplayPayload;
  /** Address of the stage display, for the people opening it on a tablet. */
  stageUrl: string;
  /** Desktop only: put it straight onto a monitor. Absent in a browser. */
  onOpenOnMonitor?: () => void;
  /** Whatever the monitor is set to leave out, this leaves out too. */
  parts?: Partial<Record<StagePart, boolean>> | null;
}) {
  const tr = useT();
  // The stage display's own theme, so this thumbnail matches the monitor.
  const stageThemeId = useSettings().data?.stageThemeId;
  const themes = useThemes().data;
  const stageTheme = useMemo(() => {
    const row = stageThemeId ? themes?.find((t) => t.id === stageThemeId) : null;
    return row ? themeToLive(row as unknown as Record<string, unknown>) : null;
  }, [stageThemeId, themes]);
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [copied, setCopied] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  // The pin outlives a reload: an operator who wants this up wants it up for
  // the whole service, not until the next time the page refreshes.
  useEffect(() => {
    try {
      if (localStorage.getItem(PIN_KEY) === "1") {
        setPinned(true);
        setOpen(true);
      }
    } catch {
      /* private window: not pinned, which is the safe default */
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(PIN_KEY, pinned ? "1" : "0");
    } catch {
      /* nothing to do: the pin simply will not survive a reload */
    }
  }, [pinned]);

  // Click-away and Esc close it - unless it is pinned, in which case the
  // operator has said they want it there and a stray click must not take it.
  useEffect(() => {
    if (!open || pinned) return;
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("click", onClick);
    window.addEventListener("keydown", onEsc);
    return () => {
      window.removeEventListener("click", onClick);
      window.removeEventListener("keydown", onEsc);
    };
  }, [open, pinned]);

  /*
   * The clock ticks here, and only while anyone is looking.
   *
   * StageView is handed the time rather than reading it, so this preview and
   * the monitor show the same thing; running the interval only when open
   * keeps a closed popover from re-rendering the operator page every second
   * for nobody's benefit.
   */
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    if (!open) return;
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, [open]);
  const clock = useMemo(
    () => now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
    [now],
  );

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(stageUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      /* clipboard refused: the address is on screen to read off anyway */
    }
  };

  const liveNow = payload.status === "live" && !!payload.current;

  return (
    <div className="relative" ref={ref}>
      <VButton variant="ghost" size="sm" onClick={() => setOpen((v) => !v)} title="What the stage monitor is showing" aria-label={tr("Stage")}>
        <Monitor className="h-4 w-4" />
        <span className="hidden xl:inline">{tr("Stage")}</span>
        <span
          className={`ml-0.5 h-1.5 w-1.5 rounded-full ${
            liveNow ? "bg-[var(--v-ok)]" : "bg-[var(--v-text-faint)]"
          }`}
        />
      </VButton>

      {open && (
        <div className="absolute right-0 top-[calc(100%+6px)] z-50 w-[420px] rounded-lg border border-[var(--v-border)] bg-[var(--v-surface-2)] p-2 shadow-2xl">
          <div className="mb-2 flex items-center justify-between px-1">
            <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--v-text-faint)]">
              <Monitor className="h-3.5 w-3.5" /> Stage display
            </span>
            <div className="flex items-center gap-1">
              <button
                onClick={() => setPinned((v) => !v)}
                title={pinned ? "Unpin" : "Keep this open"}
                aria-label={pinned ? "Unpin the stage preview" : "Keep the stage preview open"}
                aria-pressed={pinned}
                className={`rounded p-1 transition-colors hover:bg-[var(--v-surface-3)] ${
                  pinned ? "text-[var(--v-accent)]" : "text-[var(--v-text-faint)]"
                }`}
              >
                {pinned ? <Pin className="h-3.5 w-3.5" /> : <PinOff className="h-3.5 w-3.5" />}
              </button>
              <button
                onClick={() => {
                  setPinned(false);
                  setOpen(false);
                }}
                title="Close"
                aria-label="Close the stage preview"
                className="rounded p-1 text-[var(--v-text-faint)] transition-colors hover:bg-[var(--v-surface-3)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* The picture itself, at the size the real screen draws it. */}
          <div className="relative aspect-video w-full overflow-hidden rounded-md border border-[var(--v-border)] bg-black">
            <StageView state={payload} clock={clock} scale parts={parts} theme={stageTheme} />
          </div>

          <p className="mt-2 px-1 text-[11px] text-[var(--v-text-faint)]">
            {liveNow
              ? "This is what the band and the preacher can see right now."
              : "Nothing is live, so the monitor is showing its standby screen."}
          </p>

          <div className="mt-2 flex gap-1.5">
            {onOpenOnMonitor && (
              <VButton variant="subtle" size="sm" className="flex-1" onClick={onOpenOnMonitor}>
                <ExternalLink className="h-3.5 w-3.5" /> Open on a monitor
              </VButton>
            )}
            <VButton variant="subtle" size="sm" className="flex-1" onClick={copy}>
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? "Copied" : "Copy link"}
            </VButton>
          </div>
        </div>
      )}
    </div>
  );
}
