import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { CaptureStage } from "./capture-stage";
import { SlideRender } from "./slide-render";
import { StageView } from "./stage-view";
import { TimerOverlay } from "./timer-overlay";
import { useLiveState } from "../hooks/use-live";
import { useSettings, type AppSettings } from "../hooks/use-settings";
import { useScreenTheme } from "../hooks/use-screen-theme";
import { useOnlineLook } from "../hooks/use-online-look";
import { useFullscreen } from "../hooks/use-fullscreen";
import { usePreviewState } from "../lib/preview-bus";
import { subscribeSnapshot } from "../lib/realtime";
import { MAIN_SCREEN, screenThemeFor, type Screen } from "../lib/screens";
import { STAGE_IDLE, type StageDisplayPayload } from "../lib/stage-display";
import type { LiveState } from "../lib/live-bus";

/*
 * Multiview: every picture Vifug is putting out, on one screen, the way OBS's
 * multiview shows Preview and Program above a row of sources.
 *
 * Preview and Program sit large across the top; under them, every extra
 * output screen, the stream overlay, the stage display and a clock. It is a
 * monitor and nothing more - silent, and it changes nothing on air - so it is
 * safe to leave open on a spare screen for a whole service.
 *
 * Shared by the /#/multiview window (a monitor of its own, or a browser tab)
 * and the operator's "open in this window" overlay.
 */

export type MultiviewLayout = "obs" | "grid";
type TileId = "preview" | "program" | "stream" | "stage" | "clock" | `screen:${string}`;

const LAYOUT_KEY = "vifug:multiview-layout";
const HIDDEN_KEY = "vifug:multiview-hidden";

function readLocal<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function writeLocal(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* not worth failing over */
  }
}

function useClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  return now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

/* ---------------- the frame every tile shares ---------------- */

const TONES = {
  preview: { border: "#22c55e", label: "#22c55e" },
  program: { border: "#ef4444", label: "#ef4444" },
  plain: { border: "rgba(255,255,255,0.18)", label: "rgba(255,255,255,0.85)" },
} as const;

function Tile({
  label,
  tone = "plain",
  lit = false,
  badge,
  onSelect,
  solo,
  checker = false,
  children,
}: {
  label: string;
  tone?: keyof typeof TONES;
  /** Program is on air: thicker border, like OBS's red frame. */
  lit?: boolean;
  badge?: string;
  onSelect: () => void;
  solo: boolean;
  /** A transparent picture (the stream overlay) is drawn over a checkerboard. */
  checker?: boolean;
  children: ReactNode;
}) {
  const t = TONES[tone];
  return (
    // The cell decides the room; the tile is the largest 16:9 box inside it.
    <div style={{ containerType: "size", minWidth: 0, minHeight: 0, display: "grid", placeItems: "var(--mv-align, center)" }}>
      <button
        type="button"
        onClick={onSelect}
        title={solo ? "Back to all views" : `Show ${label} on its own`}
        aria-label={solo ? `Back to all views from ${label}` : `Show ${label} on its own`}
        style={{
          position: "relative",
          width: "min(100cqw, calc(100cqh * 16 / 9))",
          aspectRatio: "16 / 9",
          overflow: "hidden",
          padding: 0,
          cursor: "pointer",
          background: checker
            ? "repeating-conic-gradient(#1a1a1a 0% 25%, #0d0d0d 0% 50%) 50% / 20px 20px"
            : "#000",
          border: `${lit ? 4 : 2}px solid ${t.border}`,
          boxSizing: "border-box",
        }}
      >
        <div style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>{children}</div>
        <span
          style={{
            position: "absolute",
            left: "50%",
            bottom: 6,
            transform: "translateX(-50%)",
            maxWidth: "90%",
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
            background: "rgba(0,0,0,0.75)",
            color: t.label,
            fontSize: 13,
            fontWeight: 700,
            letterSpacing: "0.06em",
            textTransform: "uppercase",
            padding: "2px 10px",
            borderRadius: 3,
            pointerEvents: "none",
          }}
        >
          {label}
          {badge ? <span style={{ marginLeft: 8, color: "rgba(255,255,255,0.6)" }}>{badge}</span> : null}
        </span>
      </button>
    </div>
  );
}

/** A screen's picture plus its timer, scaled to the tile. */
function Picture({ state, timer, timerScreen }: { state: LiveState; timer?: AppSettings["timer"]; timerScreen?: "live" | "stream" }) {
  return (
    <>
      <CaptureStage state={state} scale />
      {timerScreen && (
        <div style={{ position: "absolute", inset: 0, containerType: "size" }}>
          <TimerOverlay timer={timer} screen={timerScreen} scale />
        </div>
      )}
    </>
  );
}

const STATUS_BADGE: Record<string, string | undefined> = { blank: "Blank", clear: "Clear", idle: "Idle" };

/* ---------------- tiles that need hooks of their own ---------------- */

function ScreenTile({ sc, settings, solo, onSelect }: { sc: Screen; settings?: AppSettings; solo: boolean; onSelect: () => void }) {
  const sent = useLiveState(sc.id);
  const state = useScreenTheme(sent, screenThemeFor(sc, sent.kind));
  const timer = useMemo(() => {
    const t = settings?.timer;
    if (!t || sc.showTimer === undefined) return t;
    return { ...t, screens: { ...t.screens, live: sc.showTimer } };
  }, [settings?.timer, sc.showTimer]);
  return (
    <Tile label={sc.name} badge={STATUS_BADGE[state.status]} solo={solo} onSelect={onSelect}>
      <Picture state={state} timer={timer} timerScreen="live" />
    </Tile>
  );
}

function StreamTile({ live, settings, solo, onSelect }: { live: LiveState; settings?: AppSettings; solo: boolean; onSelect: () => void }) {
  // The same choice the /stream page makes: a stream theme wins, otherwise
  // the "online audience" look decides.
  const themed = useScreenTheme(live, settings?.streamThemeId);
  const online = useOnlineLook(live, settings);
  const state = settings?.streamThemeId ? themed : online;
  return (
    <Tile label="Stream" solo={solo} onSelect={onSelect} checker>
      <SlideRender state={state} transparent scale />
      <div style={{ position: "absolute", inset: 0, containerType: "size" }}>
        <TimerOverlay timer={settings?.timer} screen="stream" scale />
      </div>
    </Tile>
  );
}

function StageTile({ clock, settings, solo, onSelect }: { clock: string; settings?: AppSettings; solo: boolean; onSelect: () => void }) {
  const [state, setState] = useState<StageDisplayPayload>(STAGE_IDLE);
  useEffect(
    () =>
      subscribeSnapshot("stage", (raw) =>
        setState({ ...STAGE_IDLE, ...(raw as Partial<StageDisplayPayload>) } as StageDisplayPayload),
      ),
    [],
  );
  return (
    <Tile label="Stage display" solo={solo} onSelect={onSelect}>
      <div style={{ position: "absolute", inset: 0, containerType: "size" }}>
        <StageView state={state} clock={clock} scale parts={settings?.stageParts} />
      </div>
    </Tile>
  );
}

function ClockTile({ clock, settings, solo, onSelect }: { clock: string; settings?: AppSettings; solo: boolean; onSelect: () => void }) {
  return (
    <Tile label="Clock" solo={solo} onSelect={onSelect}>
      <div
        style={{
          position: "absolute",
          inset: 0,
          containerType: "size",
          display: "grid",
          placeItems: "center",
          color: "#fff",
          fontVariantNumeric: "tabular-nums",
          fontWeight: 700,
          fontSize: "min(22cqh, 11cqw)",
        }}
      >
        {clock}
      </div>
      {/* The service timer, wherever it is shown, so the clock tile also
          answers "how long is left". */}
      <div style={{ position: "absolute", inset: 0, containerType: "size" }}>
        <TimerOverlay timer={settings?.timer ? { ...settings.timer, screens: { ...settings.timer.screens, live: true } } : settings?.timer} screen="live" scale />
      </div>
    </Tile>
  );
}

/* ---------------- the multiview itself ---------------- */

export function Multiview({ onExit, exitLabel = "Close" }: { onExit?: () => void; exitLabel?: string }) {
  const settings = useSettings({ refetchInterval: 4000 }).data;
  const live = useLiveState(MAIN_SCREEN);
  const preview = usePreviewState();
  const clock = useClock();
  const fullscreen = useFullscreen();

  const [layout, setLayoutState] = useState<MultiviewLayout>(() => readLocal(LAYOUT_KEY, "obs"));
  const [hidden, setHiddenState] = useState<string[]>(() => readLocal(HIDDEN_KEY, []));
  const [solo, setSolo] = useState<TileId | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  const setLayout = (l: MultiviewLayout) => {
    setLayoutState(l);
    writeLocal(LAYOUT_KEY, l);
  };
  const toggleHidden = (id: string) => {
    setHiddenState((h) => {
      const next = h.includes(id) ? h.filter((x) => x !== id) : [...h, id];
      writeLocal(HIDDEN_KEY, next);
      return next;
    });
  };

  // Controls fade out, like the projector's: this is a screen to watch.
  const [controls, setControls] = useState(true);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reveal = useCallback(() => {
    setControls(true);
    if (hideTimer.current) clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => setControls(false), 4000);
  }, []);
  useEffect(() => {
    reveal();
    return () => {
      if (hideTimer.current) clearTimeout(hideTimer.current);
    };
  }, [reveal]);

  const screens = (settings?.screens ?? []).filter((sc) => sc.id !== MAIN_SCREEN);

  // Every tile, in the order they are laid out.
  const all: { id: TileId; label: string; node: (solo: boolean, onSelect: () => void) => ReactNode }[] = [
    {
      id: "preview",
      label: "Preview",
      node: (s, sel) => (
        <Tile label="Preview" tone="preview" solo={s} onSelect={sel} badge={preview.available ? undefined : "this computer only"}>
          <Picture state={preview.state} />
        </Tile>
      ),
    },
    {
      id: "program",
      label: "Program",
      node: (s, sel) => (
        <Tile label="Program" tone="program" lit={live.status === "live"} badge={STATUS_BADGE[live.status]} solo={s} onSelect={sel}>
          <Picture state={live} timer={settings?.timer} timerScreen="live" />
        </Tile>
      ),
    },
    ...screens.map((sc) => ({
      id: `screen:${sc.id}` as TileId,
      label: sc.name,
      node: (s: boolean, sel: () => void) => <ScreenTile sc={sc} settings={settings} solo={s} onSelect={sel} />,
    })),
    {
      id: "stream",
      label: "Stream",
      node: (s, sel) => <StreamTile live={live} settings={settings} solo={s} onSelect={sel} />,
    },
    {
      id: "stage",
      label: "Stage display",
      node: (s, sel) => <StageTile clock={clock} settings={settings} solo={s} onSelect={sel} />,
    },
    {
      id: "clock",
      label: "Clock",
      node: (s, sel) => <ClockTile clock={clock} settings={settings} solo={s} onSelect={sel} />,
    },
  ];

  const shown = all.filter((t) => !hidden.includes(t.id));
  const soloTile = solo ? shown.find((t) => t.id === solo) : undefined;
  const pick = (id: TileId) => () => setSolo((cur) => (cur === id ? null : id));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && solo) {
        e.preventDefault();
        e.stopPropagation();
        setSolo(null);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [solo]);

  let body: ReactNode;
  if (soloTile) {
    body = <div style={{ display: "grid", height: "100%" }}>{soloTile.node(true, pick(soloTile.id))}</div>;
  } else if (layout === "obs") {
    // OBS's default: the two that matter most, big, across the top.
    const top = shown.filter((t) => t.id === "preview" || t.id === "program");
    const rest = shown.filter((t) => t.id !== "preview" && t.id !== "program");
    const cols = Math.max(4, Math.ceil(rest.length / 2));
    body = (
      <div
        style={{
          display: "grid",
          height: "100%",
          // The top row is only as tall as its 16:9 tiles need at full width
          // (and never more than two thirds of the screen), so the room left
          // over goes to the row below instead of a black band between them.
          gridTemplateRows:
            top.length && rest.length
              ? `min(66%, calc((100vw - 12px - ${(top.length - 1) * 6}px) / ${top.length} * 9 / 16)) minmax(0, 1fr)`
              : "minmax(0, 1fr)",
          gap: 6,
        }}
      >
        {top.length > 0 && (
          <div style={{ display: "grid", gridTemplateColumns: `repeat(${top.length}, minmax(0, 1fr))`, gap: 6, minHeight: 0 }}>
            {top.map((t) => <Slot key={t.id}>{t.node(false, pick(t.id))}</Slot>)}
          </div>
        )}
        {rest.length > 0 && (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
              gridAutoRows: "minmax(0, 1fr)",
              gap: 6,
              minHeight: 0,
              // Hang the small tiles under the big ones rather than floating
              // them in the middle of their row.
              ["--mv-align" as string]: "start center",
            }}
          >
            {rest.map((t) => <Slot key={t.id}>{t.node(false, pick(t.id))}</Slot>)}
          </div>
        )}
      </div>
    );
  } else {
    const n = Math.max(1, shown.length);
    const cols = n <= 1 ? 1 : n <= 4 ? 2 : n <= 9 ? 3 : 4;
    body = (
      <div style={{ display: "grid", height: "100%", gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gridAutoRows: "minmax(0, 1fr)", gap: 6 }}>
        {shown.map((t) => <Slot key={t.id}>{t.node(false, pick(t.id))}</Slot>)}
      </div>
    );
  }

  return (
    <div
      onMouseMove={reveal}
      onPointerDown={reveal}
      style={{ position: "fixed", inset: 0, zIndex: 70, background: "#050505", padding: 6, boxSizing: "border-box", overflow: "hidden" }}
    >
      {body}

      <div
        style={{
          position: "absolute",
          top: 10,
          right: 10,
          display: "flex",
          gap: 6,
          opacity: controls || menuOpen ? 1 : 0,
          visibility: controls || menuOpen ? "visible" : "hidden",
          transition: "opacity 200ms ease",
          zIndex: 5,
        }}
      >
        <div style={{ display: "flex", borderRadius: 8, overflow: "hidden", border: "1px solid rgba(255,255,255,0.25)" }}>
          {(["obs", "grid"] as const).map((l) => (
            <button
              key={l}
              type="button"
              onClick={() => setLayout(l)}
              aria-pressed={layout === l}
              style={{ ...BTN, border: "none", borderRadius: 0, background: layout === l ? "rgba(255,255,255,0.22)" : BTN.background }}
            >
              {l === "obs" ? "Preview + Program" : "Grid"}
            </button>
          ))}
        </div>
        <div style={{ position: "relative" }}>
          <button type="button" onClick={() => setMenuOpen((o) => !o)} aria-expanded={menuOpen} style={BTN}>
            Views
          </button>
          {menuOpen && (
            <div
              style={{
                position: "absolute",
                right: 0,
                top: "calc(100% + 6px)",
                minWidth: 200,
                background: "rgba(20,20,20,0.96)",
                border: "1px solid rgba(255,255,255,0.2)",
                borderRadius: 8,
                padding: 6,
              }}
            >
              {all.map((t) => (
                <label key={t.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 8px", color: "#fff", fontSize: 13, cursor: "pointer" }}>
                  <input type="checkbox" aria-label={`Show ${t.label}`} checked={!hidden.includes(t.id)} onChange={() => toggleHidden(t.id)} />
                  {t.label}
                </label>
              ))}
            </div>
          )}
        </div>
        {fullscreen.supported && (
          <button type="button" onClick={() => void fullscreen.toggle()} style={BTN}>
            {fullscreen.active ? "Exit full screen" : "Full screen"}
          </button>
        )}
        {onExit && (
          <button type="button" onClick={onExit} style={BTN}>
            {exitLabel}
          </button>
        )}
      </div>
    </div>
  );
}

function Slot({ children }: { children: ReactNode }) {
  return <div style={{ display: "grid", minWidth: 0, minHeight: 0 }}>{children}</div>;
}

const BTN: React.CSSProperties = {
  background: "rgba(0,0,0,0.7)",
  color: "#fff",
  border: "1px solid rgba(255,255,255,0.25)",
  borderRadius: 8,
  height: 34,
  padding: "0 12px",
  fontSize: 13,
  fontWeight: 600,
  cursor: "pointer",
  backdropFilter: "blur(6px)",
};
