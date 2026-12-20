import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { CaptureStage } from "./capture-stage";
import { SlideRender } from "./slide-render";
import { StageView } from "./stage-view";
import { TimerOverlay } from "./timer-overlay";
import { useLiveState } from "../hooks/use-live";
import { useSettings, type AppSettings } from "../hooks/use-settings";
import { useScreenTheme } from "../hooks/use-screen-theme";
import { useOnlineLook } from "../hooks/use-online-look";
import { useFullscreen } from "../hooks/use-fullscreen";
import { usePreviewState, requestTake, requestSide } from "../lib/preview-bus";
import { subscribeSnapshot } from "../lib/realtime";
import { resolveShortcuts, comboFromEvent, formatCombo } from "../lib/shortcuts";
import { MAIN_SCREEN, screenThemeFor, type Screen } from "../lib/screens";
import { STAGE_IDLE, type StageDisplayPayload } from "../lib/stage-display";
import type { LiveState } from "../lib/live-bus";
import { CaptureView } from "./capture";
import {
  MV_CHANGED, MV_ITEMS_KEY, MV_LAYOUT_KEY, MV_MAX_SLOTS, MV_SLOTS_KEY,
  defaultSlots as defaultSlotsFor, itemOf, readItems, readLayout, type MultiviewItem, type MultiviewLayout, type StoredSlots,
} from "../lib/multiview-send";
export type { MultiviewLayout } from "../lib/multiview-send";

/*
 * Multiview: every picture Vifug is putting out, on one screen, the way OBS's
 * multiview shows Preview and Program above a row of sources.
 *
 * The screen is split into 4, 8 or 16 views. The 8 layout is OBS's: Preview
 * and Program across the top at full size - fixed, and not counted as views -
 * with eight numbered views under them. Each view is a
 * slot the operator fills from a menu on it: Preview, Program, any extra
 * output screen, the stream overlay, the stage display, a clock, one kind of
 * content (lyrics, Bible, presentation, media), or a camera or capture card
 * plugged into this computer. It is silent and changes nothing on air by
 * itself - the one control is the TAKE button, which sends what is cued in
 * Preview to Program, exactly like GO LIVE - so it is safe to leave open on a
 * spare screen for a whole service.
 *
 * Shared by the /#/multiview window (a monitor of its own, or a browser tab)
 * and the operator's "open in this window" overlay.
 */


const LAYOUTS: { id: MultiviewLayout; title: string; slots: number }[] = [
  { id: "4", title: "Four views, two by two", slots: 4 },
  { id: "8", title: "Preview and Program on top, eight views below", slots: 8 },
  { id: "16", title: "Sixteen views, four by four", slots: 16 },
];
const MAX_SLOTS = MV_MAX_SLOTS;

const LAYOUT_KEY = MV_LAYOUT_KEY;
const SLOTS_KEY = MV_SLOTS_KEY;

/**
 * What a slot shows, as a string so it stores and compares simply:
 * "preview" | "program" | "stream" | "stage" | "clock" | "screen:<id>" |
 * "kind:lyric|bible|presentation|media" | "camera:<deviceId>" | "" (empty).
 */
type SourceKey = string;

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

/** The "what is in this view" menu, handed to whichever tile fills the slot. */
const PickerContext = createContext<ReactNode>(null);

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
  const picker = useContext(PickerContext);
  return (
    // The cell decides the room; the tile is the largest 16:9 box inside it.
    <div style={{ containerType: "size", minWidth: 0, minHeight: 0, display: "grid", placeItems: "var(--mv-align, center)" }}>
      <div style={{ position: "relative", width: "min(100cqw, calc(100cqh * 16 / 9))", aspectRatio: "16 / 9" }}>
        <button
          type="button"
          onClick={onSelect}
          title={solo ? "Back to all views" : `Show ${label} on its own`}
          aria-label={solo ? `Back to all views from ${label}` : `Show ${label} on its own`}
          style={{
            position: "absolute",
            inset: 0,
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
        {picker && <div style={{ position: "absolute", top: 8, left: 8, zIndex: 2 }}>{picker}</div>}
      </div>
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

/* ---------------- one kind of content: lyrics, Bible, slides, media ---------------- */

type ContentKind = "lyric" | "bible" | "presentation" | "media";
const KINDS: { kind: ContentKind; label: string; empty: string }[] = [
  { kind: "lyric", label: "Lyrics", empty: "No lyrics yet" },
  { kind: "bible", label: "Bible", empty: "No scripture yet" },
  { kind: "presentation", label: "Presentation", empty: "No slides yet" },
  { kind: "media", label: "Media", empty: "No media yet" },
];
const lastKey = (kind: ContentKind) => `vifug:multiview-last:${kind}`;

/**
 * The last frame of each kind that went on air, remembered so a Bible view
 * keeps the last verse up while a song is on, and so a multiview opened later
 * on this computer starts with it too.
 */
function useLastShown(live: LiveState): Partial<Record<ContentKind, LiveState>> {
  const [last, setLast] = useState<Partial<Record<ContentKind, LiveState>>>(() => {
    const out: Partial<Record<ContentKind, LiveState>> = {};
    for (const k of KINDS) {
      const v = readLocal<LiveState | null>(lastKey(k.kind), null);
      if (v) out[k.kind] = v;
    }
    return out;
  });
  useEffect(() => {
    const kind = live.kind as ContentKind | undefined;
    if (live.status !== "live" || !kind) return;
    setLast((prev) => (prev[kind] === live ? prev : { ...prev, [kind]: live }));
    writeLocal(lastKey(kind), live);
  }, [live]);
  return last;
}

function KindTile({
  kind,
  label,
  empty,
  live,
  preview,
  last,
  solo,
  onSelect,
}: {
  kind: ContentKind;
  label: string;
  empty: string;
  live: LiveState;
  preview: LiveState;
  last?: LiveState;
  solo: boolean;
  onSelect: () => void;
}) {
  // On air beats cued beats last shown: the view answers "what is the
  // congregation seeing from this", then "what is about to go up".
  const onAir = live.status === "live" && live.kind === kind;
  const cued = !onAir && preview.status === "live" && preview.kind === kind;
  const state = onAir ? live : cued ? preview : last;
  return (
    <Tile
      label={label}
      tone={onAir ? "program" : cued ? "preview" : "plain"}
      lit={onAir}
      badge={onAir ? "On air" : cued ? "Cued" : state ? "Last shown" : undefined}
      solo={solo}
      onSelect={onSelect}
    >
      {state ? (
        <Picture state={state} />
      ) : (
        <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", color: "rgba(255,255,255,0.35)", fontSize: 13 }}>
          {empty}
        </div>
      )}
    </Tile>
  );
}

/* ---------------- cameras and capture cards ---------------- */

type Camera = { deviceId: string; label: string };

/** The cameras and capture cards on this computer, kept up to date as they are plugged in. */
function useCameras(): [Camera[], () => void] {
  const [cams, setCams] = useState<Camera[]>([]);
  const refresh = useCallback(() => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    navigator.mediaDevices
      .enumerateDevices()
      .then((ds) =>
        setCams(
          ds
            .filter((d) => d.kind === "videoinput" && d.deviceId)
            .map((d, i) => ({ deviceId: d.deviceId, label: d.label || `Camera ${i + 1}` })),
        ),
      )
      .catch(() => {});
  }, []);
  useEffect(() => {
    refresh();
    navigator.mediaDevices?.addEventListener?.("devicechange", refresh);
    return () => navigator.mediaDevices?.removeEventListener?.("devicechange", refresh);
  }, [refresh]);
  return [cams, refresh];
}

function CameraTile({
  deviceId,
  label,
  solo,
  onSelect,
  onStarted,
}: {
  deviceId: string;
  label: string;
  solo: boolean;
  onSelect: () => void;
  /** The first picture also unlocks the cameras' real names, so the list is read again. */
  onStarted: () => void;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);
  const started = useRef(onStarted);
  started.current = onStarted;

  useEffect(() => {
    let stream: MediaStream | null = null;
    let cancelled = false;
    setError(null);
    navigator.mediaDevices
      ?.getUserMedia({ video: { deviceId: { exact: deviceId } }, audio: false })
      .then((s) => {
        if (cancelled) {
          s.getTracks().forEach((t) => t.stop());
          return;
        }
        stream = s;
        if (ref.current) ref.current.srcObject = s;
        started.current();
      })
      .catch(() => setError("Camera unavailable - in use by another program, or not allowed"));
    return () => {
      cancelled = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [deviceId]);

  return (
    <Tile label={label} solo={solo} onSelect={onSelect}>
      <video ref={ref} aria-label={label} autoPlay muted playsInline style={{ width: "100%", height: "100%", objectFit: "contain" }} />
      {error && (
        <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", padding: 16, color: "rgba(255,255,255,0.6)", fontSize: 13, textAlign: "center" }}>
          {error}
        </div>
      )}
    </Tile>
  );
}

function EmptyTile({ solo, onSelect }: { solo: boolean; onSelect: () => void }) {
  return (
    <Tile label="Empty" solo={solo} onSelect={onSelect}>
      <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", color: "rgba(255,255,255,0.35)", fontSize: 13, textAlign: "center", padding: 12 }}>
        Choose a view with the menu at the top left
      </div>
    </Tile>
  );
}

/* ---------------- the multiview itself ---------------- */


/**
 * `onTake` is given by the operator window when the multiview is drawn over it
 * (it can call its own GO LIVE directly). A multiview in a window of its own
 * leaves it out and asks the operator window over the preview channel.
 */
export function Multiview({ onExit, exitLabel = "Close", onTake }: { onExit?: () => void; exitLabel?: string; onTake?: () => void }) {
  const settings = useSettings({ refetchInterval: 4000 }).data;
  const live = useLiveState(MAIN_SCREEN);
  const preview = usePreviewState();
  const clock = useClock();
  const fullscreen = useFullscreen();
  const [cameras, refreshCameras] = useCameras();
  const lastShown = useLastShown(live);

  const screens = useMemo(() => (settings?.screens ?? []).filter((sc) => sc.id !== MAIN_SCREEN), [settings?.screens]);

  const [layout, setLayoutState] = useState<MultiviewLayout>(readLayout);
  // Nothing stored for a layout until chosen once: the default is filled in
  // from the screens that exist.
  const [stored, setStored] = useState<StoredSlots>(() => readLocal<StoredSlots>(SLOTS_KEY, {}));
  const slots = useMemo(() => {
    const base = stored[layout] ?? defaultSlotsFor(screens.map((sc) => sc.id), layout);
    return [...base, ...Array(MAX_SLOTS).fill("")].slice(0, MAX_SLOTS);
  }, [stored, screens, layout]);
  // A view's number, or -1 / -2 for the fixed Preview / Program of the 8 layout.
  const [solo, setSolo] = useState<number | null>(null);
  // Things sent here from elsewhere in the app: a link or camera, or a still of a slide.
  const [items, setItems] = useState<Record<string, MultiviewItem>>(readItems);

  // A change made in one multiview (the overlay, or a window on another
  // monitor) shows in the others on this computer.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === SLOTS_KEY) setStored(readLocal<StoredSlots>(SLOTS_KEY, {}));
      if (e.key === LAYOUT_KEY) setLayoutState(readLayout());
      if (e.key === MV_ITEMS_KEY) setItems(readItems());
    };
    // Sent from this same window (Send to Multiview), where no storage event fires.
    const onSent = () => {
      setStored(readLocal<StoredSlots>(SLOTS_KEY, {}));
      setItems(readItems());
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener(MV_CHANGED, onSent);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener(MV_CHANGED, onSent);
    };
  }, []);

  const setLayout = (l: MultiviewLayout) => {
    setLayoutState(l);
    setSolo(null);
    writeLocal(LAYOUT_KEY, l);
  };
  const setSlot = (i: number, key: SourceKey) => {
    const list = [...slots];
    list[i] = key;
    const next = { ...stored, [layout]: list };
    setStored(next);
    writeLocal(SLOTS_KEY, next);
  };
  const resetSlots = () => {
    const next = { ...stored };
    delete next[layout];
    setStored(next);
    writeLocal(SLOTS_KEY, next);
  };

  // Controls fade out, like the projector's: this is a screen to watch.
  const [controls, setControls] = useState(true);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const holdControls = useRef(false);
  const reveal = useCallback(() => {
    setControls(true);
    if (hideTimer.current) clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => {
      // Not while a view's menu is open - it would vanish under the pointer.
      if (!holdControls.current) setControls(false);
    }, 4000);
  }, []);
  useEffect(() => {
    reveal();
    return () => {
      if (hideTimer.current) clearTimeout(hideTimer.current);
    };
  }, [reveal]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && solo !== null) {
        e.preventDefault();
        e.stopPropagation();
        setSolo(null);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [solo]);

  // Take: Preview to Program. Needs something cued, and an operator window on
  // this computer to carry it out (see preview-bus).
  const cued = preview.state.status === "live" || !!preview.state.capture;
  const canTake = cued && (!!onTake || preview.available);
  const take = useCallback(() => {
    if (onTake) onTake();
    else requestTake();
  }, [onTake]);
  // The take key (T unless rebound in Settings). A multiview window of its own
  // also answers the Go live key (Enter), since it has no other use for it.
  // Drawn over the operator window, the operator's own shortcut handler does
  // both, so this one stands down there rather than taking twice.
  const shortcuts = useMemo(() => resolveShortcuts(settings?.shortcuts), [settings?.shortcuts]);
  const takeKey = shortcuts.take[0];
  useEffect(() => {
    if (onTake) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.repeat) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "SELECT" || t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return;
      const combo = comboFromEvent(e);
      if (!combo) return;
      if (shortcuts.take.includes(combo) || shortcuts.goLive.includes(combo)) {
        e.preventDefault();
        if (canTake) take();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onTake, canTake, take, shortcuts]);

  // The layout key (L unless rebound): 4 -> 8 -> 16 -> 4. Works in the overlay
  // and in a window of its own.
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const layoutKey = shortcuts.mviewLayout[0];
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.repeat) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "SELECT" || t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return;
      const combo = comboFromEvent(e);
      if (!combo) return;
      if (shortcuts.mviewLayout.includes(combo)) {
        e.preventDefault();
        const order: MultiviewLayout[] = ["4", "8", "16"];
        setLayout(order[(order.indexOf(layoutRef.current) + 1) % order.length]!);
        return;
      }
      // Next / previous view: each one on its own in turn, then back to all of them.
      const dir = shortcuts.mviewNext.includes(combo) ? 1 : shortcuts.mviewPrev.includes(combo) ? -1 : 0;
      if (!dir) return;
      e.preventDefault();
      const l = layoutRef.current;
      const n = l === "4" ? 4 : l === "16" ? 16 : 8;
      // The 8 layout's fixed Preview and Program (-1, -2) come first.
      const order: number[] = [...(l === "8" ? [-1, -2] : []), ...Array.from({ length: n }, (_, i) => i)];
      setSolo((cur) => {
        if (cur === null) return dir > 0 ? order[0]! : order[order.length - 1]!;
        const at = order.indexOf(cur) + dir;
        return at < 0 || at >= order.length ? null : order[at]!;
      });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shortcuts]);

  // Everything a slot can show, for its menu.
  const options: { key: SourceKey; label: string; group: string }[] = [
    // The 8 layout already shows both, fixed, above its views.
    ...(layout === "8"
      ? []
      : [
          { key: "preview", label: "Preview", group: "Vifug" },
          { key: "program", label: "Program (main screen)", group: "Vifug" },
        ]),
    ...screens.map((sc) => ({ key: `screen:${sc.id}`, label: sc.name, group: "Vifug" })),
    { key: "stream", label: "Stream overlay", group: "Vifug" },
    { key: "stage", label: "Stage display", group: "Vifug" },
    { key: "clock", label: "Clock and timer", group: "Vifug" },
    ...KINDS.map((k) => ({ key: `kind:${k.kind}`, label: k.label, group: "Content" })),
    ...cameras.map((c) => ({ key: `camera:${c.deviceId}`, label: c.label, group: "Cameras & capture cards" })),
    ...slots
      .filter((k) => /^(pin|capture):/.test(k))
      .map((k) => ({ key: k, label: itemOf(k, items)?.label ?? "Sent item", group: "Sent to Multiview" })),
  ];
  const labelOf = (key: SourceKey) => options.find((o) => o.key === key)?.label ?? "Empty";

  const renderKey = (key: SourceKey, i: number): ReactNode => {
    const isSolo = solo === i;
    const sel = () => setSolo((cur) => (cur === i ? null : i));
    if (key === "preview")
      return (
        <Tile label="Preview" tone="preview" solo={isSolo} onSelect={() => { sel(); requestSide("preview"); }} badge={preview.available ? undefined : "this computer only"}>
          <Picture state={preview.state} />
        </Tile>
      );
    if (key === "program")
      return (
        <Tile label="Program" tone="program" lit={live.status === "live"} badge={STATUS_BADGE[live.status]} solo={isSolo} onSelect={() => { sel(); requestSide("live"); }}>
          <Picture state={live} timer={settings?.timer} timerScreen="live" />
        </Tile>
      );
    if (key === "stream") return <StreamTile live={live} settings={settings} solo={isSolo} onSelect={sel} />;
    if (key === "stage") return <StageTile clock={clock} settings={settings} solo={isSolo} onSelect={sel} />;
    if (key === "clock") return <ClockTile clock={clock} settings={settings} solo={isSolo} onSelect={sel} />;
    if (key.startsWith("screen:")) {
      const sc = screens.find((x) => `screen:${x.id}` === key);
      if (sc) return <ScreenTile sc={sc} settings={settings} solo={isSolo} onSelect={sel} />;
    }
    if (key.startsWith("kind:")) {
      const k = KINDS.find((x) => `kind:${x.kind}` === key);
      if (k)
        return (
          <KindTile
            kind={k.kind}
            label={k.label}
            empty={k.empty}
            live={live}
            preview={preview.state}
            last={lastShown[k.kind]}
            solo={isSolo}
            onSelect={sel}
          />
        );
    }
    if (key.startsWith("pin:") || key.startsWith("capture:")) {
      const item = itemOf(key, items);
      if (item?.kind === "pin")
        return (
          <Tile label={item.label} solo={isSolo} onSelect={sel}>
            <Picture state={item.state} />
          </Tile>
        );
      if (item?.kind === "capture")
        return (
          <Tile label={item.label} solo={isSolo} onSelect={sel}>
            <div style={{ position: "absolute", inset: 0, background: "#000" }}>
              <CaptureView sourceId={item.sourceId} />
            </div>
          </Tile>
        );
    }
    if (key.startsWith("camera:")) {
      const deviceId = key.slice("camera:".length);
      const cam = cameras.find((c) => c.deviceId === deviceId);
      return <CameraTile deviceId={deviceId} label={cam?.label ?? "Camera"} solo={isSolo} onSelect={sel} onStarted={refreshCameras} />;
    }
    return <EmptyTile solo={isSolo} onSelect={sel} />;
  };
  const render = (i: number) => renderKey(slots[i] ?? "", i);

  const picker = (i: number) => {
    const key = slots[i] ?? "";
    const known = key === "" || options.some((o) => o.key === key);
    return (
      <select
        aria-label={`View ${i + 1}: ${labelOf(key)}`}
        title="Choose what this view shows"
        value={key}
        onFocus={() => (holdControls.current = true)}
        onBlur={() => {
          holdControls.current = false;
          reveal();
        }}
        onChange={(e) => setSlot(i, e.target.value)}
        onClick={(e) => e.stopPropagation()}
        style={{
          ...BTN,
          height: 28,
          padding: "0 6px",
          fontSize: 12,
          maxWidth: 190,
          opacity: controls ? 1 : 0,
          pointerEvents: controls ? "auto" : "none",
          transition: "opacity 200ms ease",
        }}
      >
        <option value="">{i + 1}. Empty</option>
        {!known && <option value={key}>{i + 1}. (not connected)</option>}
        {["Vifug", "Content", "Cameras & capture cards", "Sent to Multiview"].map((g) => {
          const items = options.filter((o) => o.group === g);
          if (!items.length) return null;
          return (
            <optgroup key={g} label={g}>
              {items.map((o) => (
                <option key={o.key} value={o.key}>
                  {i + 1}. {o.label}
                </option>
              ))}
            </optgroup>
          );
        })}
      </select>
    );
  };

  const cell = (i: number) => (
    <PickerContext.Provider key={i} value={picker(i)}>
      <Slot>{render(i)}</Slot>
    </PickerContext.Provider>
  );

  // Preview and Program of the 8 layout: not slots, so no menu and no number.
  const fixedCell = (key: "preview" | "program") => (
    <PickerContext.Provider key={key} value={null}>
      <Slot>{renderKey(key, key === "preview" ? -1 : -2)}</Slot>
    </PickerContext.Provider>
  );

  const count = LAYOUTS.find((l) => l.id === layout)!.slots;
  let body: ReactNode;
  if (solo !== null && solo >= 0 && solo < count) {
    body = <div style={{ display: "grid", height: "100%" }}>{cell(solo)}</div>;
  } else if (solo !== null && solo < 0 && layout === "8") {
    body = <div style={{ display: "grid", height: "100%" }}>{fixedCell(solo === -1 ? "preview" : "program")}</div>;
  } else if (layout === "8") {
    // OBS's arrangement: Preview and Program across the top, eight views under.
    body = (
      <div
        style={{
          display: "grid",
          height: "100%",
          // The top row is only as tall as two 16:9 views need at full width
          // (and never more than two thirds of the screen), so what is left
          // goes to the row below rather than to a black band.
          gridTemplateRows: "min(62%, calc((100vw - 18px) / 2 * 9 / 16)) minmax(0, 1fr)",
          gap: 6,
        }}
      >
        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 6, minHeight: 0 }}>
          {fixedCell("preview")}
          {fixedCell("program")}
        </div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
            gridTemplateRows: "repeat(2, minmax(0, 1fr))",
            gap: 6,
            minHeight: 0,
            ["--mv-align" as string]: "start center",
          }}
        >
          {[0, 1, 2, 3, 4, 5, 6, 7].map(cell)}
        </div>
      </div>
    );
  } else {
    const side = layout === "4" ? 2 : 4;
    body = (
      <div
        style={{
          display: "grid",
          height: "100%",
          gridTemplateColumns: `repeat(${side}, minmax(0, 1fr))`,
          gridTemplateRows: `repeat(${side}, minmax(0, 1fr))`,
          gap: 6,
        }}
      >
        {Array.from({ length: count }, (_, i) => cell(i))}
      </div>
    );
  }

  return (
    <div
      onMouseMove={reveal}
      onPointerDown={reveal}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 70,
        background: "#050505",
        padding: 6,
        boxSizing: "border-box",
        overflow: "hidden",
        display: "grid",
        gridTemplateRows: "auto minmax(0, 1fr)",
        gap: 6,
      }}
    >
      {/* A slim bar of its own, so the controls never sit over a view's menu. */}
      <div style={{ display: "flex", alignItems: "center", gap: 6, height: 34 }}>
        <span style={{ color: "rgba(255,255,255,0.55)", fontSize: 12, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", marginRight: "auto", paddingLeft: 4 }}>
          Multiview
        </span>
        <button
          type="button"
          onClick={take}
          disabled={!canTake}
          title={
            canTake
              ? `Send what is in Preview to Program (${takeKey ? formatCombo(takeKey) : "no key set"})`
              : preview.available || onTake
                ? "Nothing is cued in Preview"
                : "Take works from a multiview on the same computer as the controls"
          }
          style={{
            ...BTN,
            background: canTake ? "#dc2626" : "rgba(255,255,255,0.08)",
            borderColor: canTake ? "#ef4444" : "rgba(255,255,255,0.2)",
            color: canTake ? "#fff" : "rgba(255,255,255,0.4)",
            cursor: canTake ? "pointer" : "not-allowed",
            fontWeight: 800,
            letterSpacing: "0.05em",
          }}
        >
          TAKE: Preview to Program{takeKey ? ` (${formatCombo(takeKey)})` : ""}
        </button>
        <span style={{ color: "rgba(255,255,255,0.45)", fontSize: 12 }}>Views</span>
        <div title="Number of views" style={{ display: "flex", borderRadius: 8, overflow: "hidden", border: "1px solid rgba(255,255,255,0.25)" }}>
          {LAYOUTS.map((l) => (
            <button
              key={l.id}
              type="button"
              onClick={() => setLayout(l.id)}
              aria-pressed={layout === l.id}
              aria-label={`${l.id} views: ${l.title}`}
              title={`${l.title}${layoutKey ? ` (${formatCombo(layoutKey)} switches layout)` : ""}`}
              style={{ ...BTN, border: "none", borderRadius: 0, minWidth: 44, background: layout === l.id ? "rgba(255,255,255,0.22)" : BTN.background }}
            >
              {l.id}
            </button>
          ))}
        </div>
        <button type="button" onClick={resetSlots} style={BTN} title="Put the views back to the default set">
          Reset views
        </button>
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
      {body}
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
