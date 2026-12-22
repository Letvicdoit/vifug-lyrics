import { useCallback, useEffect, useRef, useState } from "react";
import { usesBand } from "../lib/live-bus";
import {
  X, RotateCcw, Image as ImageIcon, Film, Camera, Trash2,
  AlignStartVertical, AlignCenterVertical, AlignEndVertical,
  AlignStartHorizontal, AlignCenterHorizontal, AlignEndHorizontal,
  ArrowDownToLine, ArrowDown, ArrowUp, ArrowUpToLine, Play, Undo2, Redo2,
  Monitor, MonitorSpeaker, Type, PanelBottom, Columns2, Check, ChevronDown,
} from "lucide-react";
import { useSettings, useUpdateSettings } from "../hooks/use-settings";
import { MAIN_SCREEN } from "../lib/screens";
import { StageView } from "./stage-view";
import { CaptureStage } from "./capture-stage";
import { LowerThirdStyle, SAMPLE_SOURCE } from "./capture";
import { SideBySideStyle, cornerLayout, cornerSizeOf, logo2BoxOf, logoBoxOf, nearestCorner, pipBoxesOf, tagBoxOf } from "./side-by-side-style";

/** What sits on top of side by side and the lower third: two logos and a tag. */
type Extra = "logo" | "logo2" | "tag";
const EXTRA_BOX = { logo: "brandLogoBox", logo2: "brandLogo2Box", tag: "brandTagBox" } as const;
const EXTRA_URL = { logo: "brandLogo", logo2: "brandLogo2", tag: "brandTag" } as const;
import { useCaptureList } from "../lib/capture-list";
import { parseCaptureLooks, type CaptureLooks, type PipBox } from "../lib/live-bus";
import type { StageDisplayPayload } from "../lib/stage-display";
import { SlideRender } from "./slide-render";
import { DEFAULT_VLOOK, VPACKS, parseVLook, type VPack } from "../lib/vlyrics";
import { DEFAULT_LYRIC_MOTION, LYRIC_MOTION_STYLES, parseLyricMotion, type LyricMotion, type LyricMotionStyle } from "../lib/lyric-motion";
import { FontPicker } from "./font-picker";
import { MediaPicker } from "./media-picker";
import { useDialog } from "../hooks/use-dialog";
import type { Theme as ThemeRow, ThemeDraft } from "../hooks/use-songs";
import { themeToLive, parseTextFrame, parseLayers, TEXT_MOTIONS, LAYER_MOTIONS, type LiveState, type LiveTheme, type TextFrame, type ThemeLayer, type LayerMotion } from "../lib/live-bus";
import { useMedia } from "../hooks/use-media";
import { dragBox, round, HANDLE_PLACES, RESIZE_HANDLES, type BoxHandle } from "../lib/box-drag";

/**
 * A visual theme designer: the slide, big, with the box the words sit in drawn
 * on top of it. Drag the box to move it, drag its edges and corners to resize
 * it, and everything else - font, colour, outline, shadow, alignment, the
 * background colour and dimming - sits beside it with the slide updating as
 * you go. The box is stored on the theme, so a lower-third look, a left-hand
 * column or a centred card is one theme like any other.
 */

const PRESETS: { label: string; frame: TextFrame | null }[] = [
  { label: "Full screen", frame: null },
  { label: "Lower third", frame: { x: 6, y: 64, w: 88, h: 30 } },
  { label: "Top band", frame: { x: 6, y: 6, w: 88, h: 26 } },
  { label: "Left half", frame: { x: 4, y: 8, w: 46, h: 84 } },
  { label: "Right half", frame: { x: 50, y: 8, w: 46, h: 84 } },
  { label: "Centre card", frame: { x: 18, y: 24, w: 64, h: 52 } },
];

const SAMPLES: { label: string; lines: string[]; caption: string; sub?: string }[] = [
  // Lyrics carry no "Verse 1" on the audience screen (only the stage display
  // shows the section name), so the samples do not either.
  { label: "1 line", lines: ["Amazing grace, how sweet the sound"], caption: "" },
  { label: "2 lines", lines: ["Amazing grace, how sweet the sound", "That saved a wretch like me"], caption: "" },
  { label: "4 lines", lines: ["Amazing grace, how sweet the sound", "That saved a wretch like me", "I once was lost, but now am found", "Was blind, but now I see"], caption: "" },
  { label: "Scripture", lines: ["For God so loved the world, that he gave his only begotten Son, that whosoever believeth in him should not perish, but have everlasting life."], caption: "John 3:16 · KJV" },
  // A speaker's name bar: the name, with the title under it in smaller type.
  { label: "Speaker", lines: ["Pastor John Adeyemi"], caption: "", sub: "Senior Pastor" },
  // A presentation slide: a heading and a few short points.
  { label: "Slide", lines: ["Three ways to pray", "Ask  ·  Seek  ·  Knock"], caption: "" },
];
const sampleIndex = (label: string) => Math.max(0, SAMPLES.findIndex((x) => x.label === label));
const sampleFor = (purpose: string | null | undefined) =>
  sampleIndex(purpose === "scripture" ? "Scripture" : purpose === "speaker" ? "Speaker" : purpose === "presentation" ? "Slide" : "2 lines");

type Handle = BoxHandle;
const HANDLES: { id: Exclude<Handle, "move">; style: React.CSSProperties; cursor: string }[] = [
  { id: "nw", style: { left: 0, top: 0 }, cursor: "nwse-resize" },
  { id: "n", style: { left: "50%", top: 0 }, cursor: "ns-resize" },
  { id: "ne", style: { left: "100%", top: 0 }, cursor: "nesw-resize" },
  { id: "e", style: { left: "100%", top: "50%" }, cursor: "ew-resize" },
  { id: "se", style: { left: "100%", top: "100%" }, cursor: "nwse-resize" },
  { id: "s", style: { left: "50%", top: "100%" }, cursor: "ns-resize" },
  { id: "sw", style: { left: 0, top: "100%" }, cursor: "nesw-resize" },
  { id: "w", style: { left: 0, top: "50%" }, cursor: "ew-resize" },
];

const MIN_W = 10;
const MIN_H = 8;

/** Handles on a box's four edges and four corners: drag one to resize from that side. */
function ResizeHandles({ onBegin, onMove, onEnd, className }: { onBegin: (e: React.PointerEvent, h: Exclude<BoxHandle, "move">) => void; onMove: (e: React.PointerEvent) => void; onEnd: (e: React.PointerEvent) => void; className: string }) {
  return (
    <>
      {RESIZE_HANDLES.map((h) => (
        <span
          key={h}
          data-handle={h}
          onPointerDown={(e) => onBegin(e, h)}
          onPointerMove={onMove}
          onPointerUp={onEnd}
          onPointerCancel={onEnd}
          title="Drag to resize"
          className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-sm border border-black ${className}`}
          style={{ left: HANDLE_PLACES[h].left, top: HANDLE_PLACES[h].top, cursor: HANDLE_PLACES[h].cursor }}
        />
      ))}
    </>
  );
}

function parseShadow(raw: string | null | undefined): { color: string; blur: number; x: number; y: number } | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function parseOutline(raw: string | null | undefined): { color: string; width: number } {
  if (!raw) return { color: "#000000", width: 0 };
  try {
    const o = JSON.parse(raw) as { color?: string; width?: number };
    return { color: o.color ?? "#000000", width: Number(o.width) || 0 };
  } catch {
    return { color: "#000000", width: 0 };
  }
}

const label = "mb-1 block text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]";
const field = "w-full rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-2.5 py-1.5 text-sm outline-none focus:border-[var(--v-accent)]";

/**
 * One group of the designer's controls, folded or open. Which groups are open
 * is remembered, so the column stays as short as the operator left it.
 */
function Panel({ id, title, defaultOpen, children }: { id: string; title: string; defaultOpen?: boolean; children: React.ReactNode }) {
  const key = `vifug.themeDesigner.panel.${id}`;
  const [open, setOpen] = useState(() => {
    try {
      const v = localStorage.getItem(key);
      return v === null ? !!defaultOpen : v === "1";
    } catch {
      return !!defaultOpen;
    }
  });
  const toggle = () =>
    setOpen((o) => {
      try { localStorage.setItem(key, o ? "0" : "1"); } catch { /* private mode */ }
      return !o;
    });
  return (
    <section className="rounded-lg border border-[var(--v-border)] bg-[var(--v-surface)]">
      <button
        type="button"
        aria-expanded={open}
        onClick={toggle}
        className="flex min-h-11 w-full items-center justify-between gap-2 rounded-lg px-3 text-left text-[13px] font-semibold text-[var(--v-text)] hover:bg-[var(--v-surface-2)]"
      >
        {title}
        <ChevronDown className={`h-4 w-4 shrink-0 text-[var(--v-text-faint)] transition-transform duration-200 ${open ? "rotate-180" : ""}`} aria-hidden="true" />
      </button>
      {open && <div className="space-y-4 border-t border-[var(--v-border)] p-3">{children}</div>}
    </section>
  );
}

export function ThemeDesigner({
  theme,
  patch,
  previewBackground,
  activeBackgroundId,
  onPickBackground,
  mediaDefaults,
  onClose,
  embedded = false,
}: {
  /** Render inline (a Settings section) rather than as a dialog of its own. */
  embedded?: boolean;
  theme: ThemeRow;
  patch: (p: ThemeDraft) => void;
  /** The picture on the live screen right now (null = none). */
  activeBackgroundId?: string | null;
  /** Put a picture behind the words on the screen; the theme remembers it too. */
  onPickBackground?: (id: string | null) => void;
  mediaDefaults?: { fit?: "cover" | "contain" | "fill"; muted?: boolean };
  /** The picture behind the words on the live screen, so the canvas matches it. */
  previewBackground?: LiveTheme["background"];
  onClose?: () => void;
}) {
  const dialog = useDialog();
  // Edits show at once and are saved as they are made; the row catches up a
  // moment later, so what is drawn is never waiting on the network.
  const [draft, setDraft] = useState<ThemeDraft>({});
  const row = { ...theme, ...draft } as ThemeRow;
  /*
   * Undo and redo. Each change remembers what the fields it touched held
   * before, so stepping back is just saving those again. Changes to the same
   * fields in quick succession (a run of arrow-key nudges) are one step.
   */
  const rowRef = useRef(row);
  rowRef.current = row;
  type Step = { before: ThemeDraft; after: ThemeDraft; at: number };
  const undoStack = useRef<Step[]>([]);
  const redoStack = useRef<Step[]>([]);
  const [, setHistoryTick] = useState(0);
  // Set by the arrow-key handlers just before they change something, so a
  // run of nudges is one undo step and nothing else gets folded into it.
  const nudging = useRef(false);
  const apply = useCallback(
    (p: ThemeDraft) => {
      setDraft((d) => ({ ...d, ...p }));
      patch(p);
    },
    [patch],
  );
  const change = useCallback(
    (p: ThemeDraft) => {
      const cur = rowRef.current as unknown as Record<string, unknown>;
      const keys = Object.keys(p);
      const before = Object.fromEntries(keys.map((k) => [k, cur[k] ?? null])) as ThemeDraft;
      const last = undoStack.current[undoStack.current.length - 1];
      const now = Date.now();
      const sameKeys = !!last && keys.length === Object.keys(last.after).length && keys.every((k) => k in last.after);
      const merge = nudging.current;
      nudging.current = false;
      if (merge && last && sameKeys && now - last.at < 800) {
        last.after = { ...p };
        last.at = now;
      } else {
        undoStack.current = [...undoStack.current.slice(-99), { before, after: { ...p }, at: now }];
      }
      redoStack.current = [];
      setHistoryTick((n) => n + 1);
      apply(p);
    },
    [apply],
  );
  const undo = useCallback(() => {
    const step = undoStack.current.pop();
    if (!step) return;
    redoStack.current.push(step);
    setHistoryTick((n) => n + 1);
    apply(step.before);
  }, [apply]);
  const redo = useCallback(() => {
    const step = redoStack.current.pop();
    if (!step) return;
    undoStack.current.push({ ...step, at: 0 });
    setHistoryTick((n) => n + 1);
    apply(step.after);
  }, [apply]);
  useEffect(() => {
    setDraft({});
    undoStack.current = [];
    redoStack.current = [];
  }, [theme.id]);
  // Ctrl/Cmd+Z and Ctrl/Cmd+Shift+Z (or Ctrl+Y), except while typing in a
  // field, where the field's own undo is the one wanted.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      const k = e.key.toLowerCase();
      if (k === "z" && !e.shiftKey) { e.preventDefault(); undo(); }
      else if ((k === "z" && e.shiftKey) || k === "y") { e.preventDefault(); redo(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, redo]);
  /**
   * A click on a box gives it the keyboard, so the arrow keys and Delete act
   * on what was just clicked. The drag handlers cancel the press's default,
   * which is what used to keep focus from ever arriving.
   */
  const focusGroup = (e: React.PointerEvent) =>
    ((e.currentTarget as HTMLElement).closest('[role="group"]') as HTMLElement | null)?.focus({ preventScroll: true });

  // Which screen this design is for. Stored on the theme, so it opens on the
  // same screen next time; using it on that screen is a separate, explicit step.
  const settings = useSettings().data;
  const saveSettings = useUpdateSettings();
  const extraScreens = (settings?.screens ?? []).filter((sc) => sc.id !== MAIN_SCREEN);
  const target = row.screen && (row.screen === "stage" || extraScreens.some((sc) => sc.id === row.screen)) ? row.screen : "audience";
  const stageMode = target === "stage";
  const targetName = target === "audience" ? "the audience screen" : stageMode ? "the stage display" : extraScreens.find((sc) => sc.id === target)?.name ?? "";
  const usedOnTarget =
    target === "audience" ? null : stageMode ? settings?.stageThemeId === theme.id : extraScreens.find((sc) => sc.id === target)?.themeId === theme.id;
  const applyOnTarget = (on: boolean) => {
    if (!settings || target === "audience") return;
    if (stageMode) saveSettings.mutate({ ...settings, stageThemeId: on ? theme.id : null });
    else
      saveSettings.mutate({
        ...settings,
        screens: (settings.screens ?? []).map((sc) => (sc.id === target ? { ...sc, themeId: on ? theme.id : null } : sc)),
      });
  };

  // How the words sit with a camera: on their own, over it, or beside it.
  const [layoutTab, setLayoutTab] = useState<"words" | "overlay" | "pip">("words");
  useEffect(() => setLayoutTab("words"), [theme.id]);
  const looks: CaptureLooks = parseCaptureLooks(row.captureLooks) ?? {};
  const setCaptureLook = (k: "overlay" | "pip", p: Record<string, unknown>) =>
    change({ captureLooks: JSON.stringify({ ...looks, [k]: { ...looks[k], ...p } }) });
  const resetCaptureLook = (k: "overlay" | "pip") => {
    const next = { ...looks };
    delete next[k];
    change({ captureLooks: Object.keys(next).length ? JSON.stringify(next) : null });
  };
  const [liveExtra, setLiveExtra] = useState<{ which: Extra; box: PipBox } | null>(null);
  // The lower third band, dragged and resized on the canvas.
  const [liveBand, setLiveBand] = useState<PipBox | null>(null);
  // Side by side, placed by hand: the video and the words dragged on the canvas.
  const [livePip, setLivePip] = useState<{ video: PipBox; text: PipBox } | null>(null);
  const pipDrag = useRef<{ which: "video" | "text"; mode: BoxHandle; sx: number; sy: number; start: { video: PipBox; text: PipBox } } | null>(null);
  // Corner style: the video snaps to the corner it is dragged towards, and
  // the words' box (worked out, not dragged) steps aside for it.
  const cornerMode = !!looks.pip?.pipCorner;
  const [liveCorner, setLiveCorner] = useState<{ pipCorner: "tl" | "tr" | "bl" | "br"; pipCornerSize: number; pipCornerBox: PipBox | null } | null>(null);
  const pipStart = () => {
    const p = looks.pip ?? {};
    if (!cornerMode) return pipBoxesOf(p);
    const c = cornerLayout(p, parseTextFrame(row.textFrame));
    return { video: c.video, text: c.text };
  };
  const baseShownLooks: CaptureLooks = cornerMode
    ? liveCorner
      ? { ...looks, pip: { ...looks.pip, ...liveCorner } }
      : looks
    : livePip
      ? { ...looks, pip: { ...looks.pip, pipVideoBox: livePip.video, pipTextBox: livePip.text } }
      : looks;
  const k2: "overlay" | "pip" = layoutTab === "overlay" ? "overlay" : "pip";
  const withExtra: CaptureLooks = liveExtra
    ? { ...baseShownLooks, [k2]: { ...baseShownLooks[k2], [EXTRA_BOX[liveExtra.which]]: liveExtra.box } }
    : baseShownLooks;
  const shownLooks: CaptureLooks = liveBand
    ? { ...withExtra, overlay: { ...withExtra.overlay, overlayBandPos: { x: liveBand.x, y: liveBand.y }, overlayWidthPct: liveBand.w, overlayHeightPct: liveBand.h } }
    : withExtra;
  const cornerNow = cornerMode ? cornerLayout(shownLooks.pip ?? {}, parseTextFrame(row.textFrame)) : null;
  const pipShown = cornerNow
    ? { video: cornerNow.video, text: cornerNow.text }
    : (livePip ?? pipBoxesOf(looks.pip ?? {}));
  function pipBegin(e: React.PointerEvent, which: "video" | "text", mode: BoxHandle) {
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    pipDrag.current = { which, mode, sx: e.clientX, sy: e.clientY, start: pipStart() };
    focusGroup(e);
  }
  function pipMove(e: React.PointerEvent) {
    const d = pipDrag.current;
    const el = canvasRef.current;
    if (!d || !el) return;
    e.stopPropagation();
    const r = el.getBoundingClientRect();
    const dx = ((e.clientX - d.sx) / r.width) * 100;
    const dy = ((e.clientY - d.sy) / r.height) * 100;
    const st = d.start[d.which];
    if (cornerMode) {
      // The camera keeps its shape: its size follows the edge dragged, and the
      // corner or edge opposite stays put. Tucked into a corner, it stays there.
      const res = dragBox(st, d.mode, dx, dy, { minW: 5, minH: 5 });
      const next = res.box;
      setGuides({ x: res.guideX, y: res.guideY });
      if (d.mode === "move") {
        setLivePip({ ...d.start, video: next });
        setLiveCorner({ pipCorner: nearestCorner(next.x + next.w / 2, next.y + next.h / 2), pipCornerSize: cornerSizeOf(looks.pip ?? {}), pipCornerBox: next });
        return;
      }
      const ratioWH = st.w / st.h;
      const wantW = d.mode === "n" || d.mode === "s" ? next.h * ratioWH : next.w;
      const size = Math.min(0.5, Math.max(0.15, cornerSizeOf(looks.pip ?? {}) * (wantW / st.w)));
      const own = looks.pip?.pipCornerBox ?? null;
      let box: PipBox | null = null;
      if (own) {
        const sized = cornerLayout({ ...looks.pip, pipCornerSize: size, pipCornerBox: null }, parseTextFrame(row.textFrame)).video;
        box = {
          x: round(d.mode.includes("w") ? st.x + st.w - sized.w : st.x),
          y: round(d.mode.includes("n") ? st.y + st.h - sized.h : st.y),
          w: sized.w,
          h: sized.h,
        };
      }
      setLiveCorner({ pipCorner: looks.pip?.pipCorner ?? "br", pipCornerSize: size, pipCornerBox: box });
      return;
    }
    // The other box's edges are guides too, so the video and the words line up.
    const other = d.start[d.which === "video" ? "text" : "video"];
    const res = dragBox(st, d.mode, dx, dy, { minW: 10, minH: 10, gx: [other.x, other.x + other.w], gy: [other.y, other.y + other.h] });
    setGuides({ x: res.guideX, y: res.guideY });
    setLivePip({ ...d.start, [d.which]: res.box });
  }
  function pipEnd(e: React.PointerEvent) {
    if (!pipDrag.current) return;
    e.stopPropagation();
    pipDrag.current = null;
    if (cornerMode) {
      if (liveCorner) setCaptureLook("pip", liveCorner);
    } else if (livePip) setCaptureLook("pip", { pipVideoBox: livePip.video, pipTextBox: livePip.text });
    setLivePip(null);
    setLiveCorner(null);
    setGuides({ x: null, y: null });
  }
  // Arrow keys nudge a box that has focus; Shift moves it further.
  function pipKey(e: React.KeyboardEvent, which: "video" | "text") {
    const step = e.shiftKey ? 5 : 1;
    const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (!d) return;
    e.preventDefault();
    e.stopPropagation();
    nudging.current = true;
    if (cornerMode) {
      const v = cornerLayout(looks.pip ?? {}, parseTextFrame(row.textFrame)).video;
      const box = { ...v, x: round(Math.min(100 - v.w, Math.max(0, v.x + d[0]))), y: round(Math.min(100 - v.h, Math.max(0, v.y + d[1]))) };
      setCaptureLook("pip", { pipCornerBox: box, pipCorner: nearestCorner(box.x + box.w / 2, box.y + box.h / 2) });
      return;
    }
    const cur = pipBoxesOf(looks.pip ?? {});
    const b = cur[which];
    const moved = { ...b, x: round(Math.min(100 - b.w, Math.max(0, b.x + d[0]))), y: round(Math.min(100 - b.h, Math.max(0, b.y + d[1]))) };
    const next = { ...cur, [which]: moved };
    setCaptureLook("pip", { pipVideoBox: next.video, pipTextBox: next.text });
  }

  // The logo and tag over side by side: dragged and resized like the boxes above.
  const extraDrag = useRef<{ which: Extra; mode: BoxHandle; sx: number; sy: number; start: PipBox } | null>(null);
  const extraKey = (w: Extra) => EXTRA_BOX[w];
  // The logo and tag belong to the layout being designed: side by side or lower third.
  const extraLayout: "overlay" | "pip" = layoutTab === "overlay" ? "overlay" : "pip";
  const extraBox = (w: Extra) =>
    liveExtra?.which === w
      ? liveExtra.box
      : w === "logo"
        ? logoBoxOf(looks[extraLayout] ?? {})
        : w === "logo2"
          ? logo2BoxOf(looks[extraLayout] ?? {})
          : tagBoxOf(looks[extraLayout] ?? {});
  function extraBegin(e: React.PointerEvent, which: Extra, mode: BoxHandle) {
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    extraDrag.current = { which, mode, sx: e.clientX, sy: e.clientY, start: extraBox(which) };
    focusGroup(e);
  }
  function extraMove(e: React.PointerEvent) {
    const d = extraDrag.current;
    const el = canvasRef.current;
    if (!d || !el) return;
    e.stopPropagation();
    const r = el.getBoundingClientRect();
    const dx = ((e.clientX - d.sx) / r.width) * 100;
    const dy = ((e.clientY - d.sy) / r.height) * 100;
    const res = dragBox(d.start, d.mode, dx, dy, { minW: 4, minH: 3 });
    setGuides({ x: res.guideX, y: res.guideY });
    setLiveExtra({ which: d.which, box: res.box });
  }
  function extraEnd(e: React.PointerEvent) {
    if (!extraDrag.current) return;
    e.stopPropagation();
    extraDrag.current = null;
    if (liveExtra) setCaptureLook(extraLayout, { [extraKey(liveExtra.which)]: liveExtra.box });
    setLiveExtra(null);
    setGuides({ x: null, y: null });
  }
  function extraKeyDown(e: React.KeyboardEvent, which: Extra) {
    if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      e.stopPropagation();
      setCaptureLook(extraLayout, { [EXTRA_URL[which]]: null });
      canvasRef.current?.focus({ preventScroll: true });
      return;
    }
    if (e.key === "Escape") {
      e.stopPropagation();
      (e.currentTarget as HTMLElement).blur();
      return;
    }
    const step = e.shiftKey ? 5 : 1;
    const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (!d) return;
    e.preventDefault();
    e.stopPropagation();
    nudging.current = true;
    const b = extraBox(which);
    setCaptureLook(extraLayout, { [extraKey(which)]: { ...b, x: round(Math.min(100 - b.w, Math.max(0, b.x + d[0]))), y: round(Math.min(100 - b.h, Math.max(0, b.y + d[1]))) } });
  }

  const bandShown = !!looks.overlay && usesBand(looks.overlay);
  const bandBox = (): PipBox => {
    if (liveBand) return liveBand;
    const o = looks.overlay ?? {};
    const w = Math.min(100, Math.max(20, o.overlayWidthPct ?? 100));
    const h = Math.min(100, Math.max(10, o.overlayHeightPct ?? 32));
    return { x: o.overlayBandPos?.x ?? (100 - w) / 2, y: o.overlayBandPos?.y ?? 100 - h, w, h };
  };
  const bandDrag = useRef<{ mode: BoxHandle; sx: number; sy: number; start: PipBox } | null>(null);
  function bandBegin(e: React.PointerEvent, mode: BoxHandle) {
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    bandDrag.current = { mode, sx: e.clientX, sy: e.clientY, start: bandBox() };
    focusGroup(e);
  }
  function bandMove(e: React.PointerEvent) {
    const d = bandDrag.current;
    const el = canvasRef.current;
    if (!d || !el) return;
    e.stopPropagation();
    const r = el.getBoundingClientRect();
    const dx = ((e.clientX - d.sx) / r.width) * 100;
    const dy = ((e.clientY - d.sy) / r.height) * 100;
    const res = dragBox(d.start, d.mode, dx, dy, { minW: 20, minH: 10 });
    setGuides({ x: res.guideX, y: res.guideY });
    setLiveBand(res.box);
  }
  function bandEnd(e: React.PointerEvent) {
    if (!bandDrag.current) return;
    e.stopPropagation();
    bandDrag.current = null;
    if (liveBand) setCaptureLook("overlay", { overlayBandPos: { x: liveBand.x, y: liveBand.y }, overlayWidthPct: liveBand.w, overlayHeightPct: liveBand.h });
    setLiveBand(null);
    setGuides({ x: null, y: null });
  }
  function bandKey(e: React.KeyboardEvent) {
    const step = e.shiftKey ? 5 : 1;
    const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (!d) return;
    e.preventDefault();
    e.stopPropagation();
    nudging.current = true;
    const b = bandBox();
    setCaptureLook("overlay", { overlayBandPos: { x: round(Math.min(100 - b.w, Math.max(0, b.x + d[0]))), y: round(Math.min(100 - b.h, Math.max(0, b.y + d[1]))) } });
  }

  // The video in the preview: a drawn stand-in, or one of the operator's own captures.
  const captureItems = useCaptureList();
  const [videoId, setVideoId] = useState<string>(SAMPLE_SOURCE);
  const video = captureItems.find((c) => c.capture.sourceId === videoId)?.capture ?? null;

  const [sample, setSample] = useState(sampleFor(theme.purpose));
  // A Scripture theme is judged on a verse, a lyric theme on lines of a song,
  // a speaker's name bar on a name.
  useEffect(() => setSample(sampleFor(theme.purpose)), [theme.id, theme.purpose]);
  // Bumped by the Play button so the entrance and layer motion run again.
  const [replay, setReplay] = useState(0);
  const frame = parseTextFrame(row.textFrame);
  const shown: TextFrame = frame ?? { x: 8, y: 8, w: 84, h: 84 };
  // While dragging, the box follows the pointer without saving every pixel.
  const [live, setLive] = useState<TextFrame | null>(null);
  const box = live ?? shown;
  const [guides, setGuides] = useState<{ x: number | null; y: number | null }>({ x: null, y: null });

  const canvasRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ h: Handle; sx: number; sy: number; start: TextFrame } | null>(null);

  /* ---- Layers: pictures, videos and cameras placed on the slide ---- */
  const media = useMedia().data ?? [];
  const layers = parseLayers(row.layers);
  // While one is being dragged it follows the pointer without saving each pixel.
  const [liveLayer, setLiveLayer] = useState<ThemeLayer | null>(null);
  const shownLayers = layers.map((l) => (liveLayer && liveLayer.id === l.id ? liveLayer : l));
  const [selectedLayer, setSelectedLayer] = useState<string | null>(null);
  const [cameras, setCameras] = useState<{ id: string; name: string }[] | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const layerDrag = useRef<{ mode: BoxHandle; sx: number; sy: number; start: ThemeLayer } | null>(null);

  const saveLayers = (next: ThemeLayer[]) => change({ layers: next.length ? JSON.stringify(next) : null });
  const patchLayer = (id: string, p: Partial<ThemeLayer>) => saveLayers(layers.map((l) => (l.id === id ? { ...l, ...p } : l)));
  const addLayer = (kind: ThemeLayer["kind"], src: string, name: string) => {
    const id = `${Date.now()}-${Math.round(Math.random() * 1e5)}`;
    // A new one lands bottom-right at a modest size, clear of centred words.
    const box = kind === "image" ? { x: 78, y: 6, w: 16, h: 16 } : { x: 60, y: 54, w: 34, h: 38 };
    saveLayers([...layers, { id, kind, src, name, fit: kind === "image" ? "contain" : "cover", ...box }]);
    setSelectedLayer(id);
  };
  const findCameras = async () => {
    setCameraError(null);
    try {
      const probe = await navigator.mediaDevices.getUserMedia({ video: true });
      probe.getTracks().forEach((t) => t.stop());
      const devices = await navigator.mediaDevices.enumerateDevices();
      const found = devices
        .filter((d) => d.kind === "videoinput")
        .map((d, i) => ({ id: `camera:${d.deviceId}`, name: d.label || `Camera ${i + 1}` }));
      setCameras(found);
      if (!found.length) setCameraError("No camera or capture card was found on this computer.");
    } catch {
      setCameras([]);
      setCameraError("The camera could not be opened. Allow camera access and try again.");
    }
  };

  function layerBegin(e: React.PointerEvent, l: ThemeLayer, mode: BoxHandle) {
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    layerDrag.current = { mode, sx: e.clientX, sy: e.clientY, start: { ...l } };
    setSelectedLayer(l.id);
    canvasRef.current?.focus({ preventScroll: true });
  }
  function layerMove(e: React.PointerEvent) {
    const d = layerDrag.current;
    const el = canvasRef.current;
    if (!d || !el) return;
    e.stopPropagation();
    const r = el.getBoundingClientRect();
    const dx = ((e.clientX - d.sx) / r.width) * 100;
    const dy = ((e.clientY - d.sy) / r.height) * 100;
    const st = d.start;
    const res = dragBox(st, d.mode, dx, dy, { minW: 4, minH: 4 });
    setGuides({ x: res.guideX, y: res.guideY });
    setLiveLayer({ ...st, ...res.box });
  }
  function layerEnd(e: React.PointerEvent) {
    if (!layerDrag.current) return;
    e.stopPropagation();
    layerDrag.current = null;
    if (liveLayer) patchLayer(liveLayer.id, { x: liveLayer.x, y: liveLayer.y, w: liveLayer.w, h: liveLayer.h });
    setLiveLayer(null);
    setGuides({ x: null, y: null });
  }

  function begin(e: React.PointerEvent, h: Handle) {
    e.preventDefault();
    e.stopPropagation();
    setSelectedLayer(null);
    canvasRef.current?.focus({ preventScroll: true });
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { h, sx: e.clientX, sy: e.clientY, start: { ...box } };
  }

  function move(e: React.PointerEvent) {
    const d = drag.current;
    const el = canvasRef.current;
    if (!d || !el) return;
    const r = el.getBoundingClientRect();
    const dx = ((e.clientX - d.sx) / r.width) * 100;
    const dy = ((e.clientY - d.sy) / r.height) * 100;
    const res = dragBox(d.start, d.h, dx, dy, { minW: MIN_W, minH: MIN_H });
    setLive(res.box);
    setGuides({ x: res.guideX, y: res.guideY });
  }

  function end() {
    if (drag.current && live) change({ textFrame: JSON.stringify(live) });
    drag.current = null;
    setLive(null);
    setGuides({ x: null, y: null });
  }

  /*
   * Align & position. Works on whatever is selected: the words' box, or one
   * of the layers. Aligning moves it to an edge or the centre of the slide
   * without changing its size, which is the thing dragging is worst at -
   * "exactly centred" and "flush with the bottom" are a click, not a nudge.
   */
  const selected = selectedLayer ? layers.find((l) => l.id === selectedLayer) ?? null : null;
  const selBox: TextFrame = selected ? { x: selected.x, y: selected.y, w: selected.w, h: selected.h } : shown;
  const placeSelected = (p: Partial<TextFrame>) => {
    const f = { ...selBox, ...p };
    const minW = selected ? 4 : MIN_W;
    const minH = selected ? 4 : MIN_H;
    f.w = round(Math.min(100, Math.max(minW, f.w)));
    f.h = round(Math.min(100, Math.max(minH, f.h)));
    f.x = round(Math.min(100 - f.w, Math.max(0, f.x)));
    f.y = round(Math.min(100 - f.h, Math.max(0, f.y)));
    if (selected) patchLayer(selected.id, f);
    else change({ textFrame: JSON.stringify(f) });
  };
  /*
   * Stacking order. Everything on the slide sits in one pile, back to front:
   * the layers behind the words, the words, then the layers in front of them.
   * Moving something forward or backward swaps it with its neighbour in that
   * pile - and the words are in the pile too, so "send the words backward" is
   * the same as bringing the layer behind them forward.
   */
  const WORDS = "__words__";
  const stack: string[] = [
    ...layers.filter((l) => !l.front).map((l) => l.id),
    WORDS,
    ...layers.filter((l) => !!l.front).map((l) => l.id),
  ];
  const selId = selected ? selected.id : WORDS;
  const stackPos = stack.indexOf(selId);
  const restack = (to: number) => {
    const next = stack.filter((id) => id !== selId);
    next.splice(Math.min(next.length, Math.max(0, to)), 0, selId);
    const wordsAt = next.indexOf(WORDS);
    saveLayers(
      next
        .filter((id) => id !== WORDS)
        .map((id) => ({ ...layers.find((l) => l.id === id)!, front: next.indexOf(id) > wordsAt })),
    );
  };
  const ORDER: { title: string; icon: typeof ArrowUp; to: number; off: boolean }[] = [
    { title: "Send to the back", icon: ArrowDownToLine, to: 0, off: stackPos === 0 },
    { title: "Send backward", icon: ArrowDown, to: stackPos - 1, off: stackPos === 0 },
    { title: "Bring forward", icon: ArrowUp, to: stackPos + 1, off: stackPos === stack.length - 1 },
    { title: "Bring to the front", icon: ArrowUpToLine, to: stack.length - 1, off: stackPos === stack.length - 1 },
  ];

  const ALIGN: { id: string; title: string; icon: typeof AlignStartVertical; to: () => Partial<TextFrame> }[] = [
    { id: "l", title: "Align to the left edge", icon: AlignStartVertical, to: () => ({ x: 0 }) },
    { id: "ch", title: "Centre left to right", icon: AlignCenterVertical, to: () => ({ x: (100 - selBox.w) / 2 }) },
    { id: "r", title: "Align to the right edge", icon: AlignEndVertical, to: () => ({ x: 100 - selBox.w }) },
    { id: "t", title: "Align to the top", icon: AlignStartHorizontal, to: () => ({ y: 0 }) },
    { id: "cv", title: "Centre top to bottom", icon: AlignCenterHorizontal, to: () => ({ y: (100 - selBox.h) / 2 }) },
    { id: "b", title: "Align to the bottom", icon: AlignEndHorizontal, to: () => ({ y: 100 - selBox.h }) },
  ];
  /** Arrow keys nudge the selection half a percent; with Shift, five. */
  const nudge = (e: React.KeyboardEvent) => {
    // Delete takes away the selected picture, video or camera. The words'
    // box is not something that can be deleted, so it ignores the key.
    if ((e.key === "Delete" || e.key === "Backspace") && selected) {
      e.preventDefault();
      saveLayers(layers.filter((l) => l.id !== selected.id));
      setSelectedLayer(null);
      return;
    }
    if (e.key === "Escape" && selected) {
      e.preventDefault();
      e.stopPropagation();
      setSelectedLayer(null);
      return;
    }
    const step = e.shiftKey ? 5 : 0.5;
    const d: Record<string, Partial<TextFrame>> = {
      ArrowLeft: { x: selBox.x - step },
      ArrowRight: { x: selBox.x + step },
      ArrowUp: { y: selBox.y - step },
      ArrowDown: { y: selBox.y + step },
    };
    const move = d[e.key];
    if (!move) return;
    e.preventDefault();
    e.stopPropagation();
    nudging.current = true;
    placeSelected(move);
  };

  const outline = parseOutline(row.textOutline);
  const shadow = parseShadow(row.textShadow);
  const liveTheme: LiveTheme = {
    ...themeToLive(row as unknown as Record<string, unknown>),
    background: previewBackground ?? null,
    textFrame: live ? live : frame,
    layers: shownLayers,
  };
  const s = SAMPLES[sample]!;
  const bar = liveTheme.textBar ?? null;
  // The Scripture sample is a real verse, so the lower third can show it in
  // another translation, as it would a verse sent from the Bible tab.
  const scripture = s.label === "Scripture";
  const state: LiveState = {
    status: "live",
    sourceLines: s.lines,
    translationLines: s.sub ? [s.sub] : [],
    sectionLabel: scripture ? "John 3:16" : s.caption,
    songTitle: scripture ? "KJV" : "",
    ...(scripture ? { kind: "bible" as const, bibleRef: { versionId: "kjv", code: "JHN", chapter: 3, verses: [16] } } : {}),
    slideId: `sample-${sample}-${replay}`,
    slideIndex: 0,
    slideCount: 1,
    theme: { ...liveTheme, showCaption: !!s.caption },
    rev: 0,
  };

  const stageSample: StageDisplayPayload = {
    status: "live",
    current: { lines: s.lines, caption: s.caption || "Verse 1", title: scripture ? "Scripture" : "Amazing Grace", index: 0, count: 4 },
    next: { lines: ["’Twas grace that taught my heart to fear", "And grace my fears relieved"], caption: "Verse 2" },
    notes: "Key of G. Slow down for the last chorus.",
    mode: scripture ? "bible" : "lyrics",
    rev: 0,
  };

  useEffect(() => {
    if (embedded || !onClose) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, embedded]);

  const body = (
        <div className={embedded ? "grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]" : "grid min-h-0 flex-1 gap-4 overflow-y-auto p-4 lg:grid-cols-[minmax(0,1fr)_320px]"}>
          {/* The slide, with the text box on top of it. */}
          <div className={embedded ? "min-w-0 self-start xl:sticky xl:top-0" : "min-w-0"}>
            <div className="mb-3 space-y-2.5 rounded-lg border border-[var(--v-border)] bg-[var(--v-surface-2)] p-3">
              <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Screen this design is for">
                <span className="w-20 shrink-0 text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]">Design for</span>
                {[
                  { id: "audience", name: "Audience screen", Icon: Monitor },
                  { id: "stage", name: "Stage display", Icon: MonitorSpeaker },
                  ...extraScreens.map((sc) => ({ id: sc.id, name: sc.name, Icon: Monitor })),
                ].map(({ id, name, Icon }) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={target === id}
                    onClick={() => change({ screen: id === "audience" ? null : id })}
                    className={`inline-flex min-h-9 items-center gap-1.5 rounded-md border px-3 text-[12px] transition-colors ${
                      target === id
                        ? "border-[var(--v-accent)] bg-[var(--v-accent-soft)] text-[var(--v-accent)]"
                        : "border-[var(--v-border)] hover:bg-[var(--v-surface-3)]"
                    }`}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" /> {name}
                  </button>
                ))}
                {usedOnTarget !== null && (
                  <button
                    type="button"
                    onClick={() => applyOnTarget(!usedOnTarget)}
                    className={`ml-auto inline-flex min-h-9 items-center gap-1.5 rounded-md px-3 text-[12px] font-semibold ${
                      usedOnTarget ? "border border-emerald-600/50 text-emerald-400 hover:bg-emerald-600/10" : "bg-[var(--v-accent)] text-black hover:opacity-90"
                    }`}
                    title={usedOnTarget ? `Stop using this theme on ${targetName}` : undefined}
                  >
                    {usedOnTarget ? <><Check className="h-4 w-4" aria-hidden="true" /> On {targetName}</> : <>Use on {targetName}</>}
                  </button>
                )}
              </div>
              {!stageMode && (
                <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Layout to design">
                  <span className="w-20 shrink-0 text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]">Layout</span>
                  {([
                    { id: "words", name: "Full screen", Icon: Type, hint: "The words on their own" },
                    { id: "overlay", name: "Lower third", Icon: PanelBottom, hint: "The words over a camera or video" },
                    { id: "pip", name: "Side by side", Icon: Columns2, hint: "The words beside a camera or video" },
                  ] as const).map(({ id, name, Icon, hint }) => (
                    <button
                      key={id}
                      type="button"
                      title={hint}
                      aria-pressed={layoutTab === id}
                      onClick={() => setLayoutTab(id)}
                      className={`inline-flex min-h-9 items-center gap-1.5 rounded-md border px-3 text-[12px] transition-colors ${
                        layoutTab === id
                          ? "border-[var(--v-accent)] bg-[var(--v-accent-soft)] text-[var(--v-accent)]"
                          : "border-[var(--v-border)] hover:bg-[var(--v-surface-3)]"
                      }`}
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" /> {name}
                      {id !== "words" && looks[id] && <span className="h-1.5 w-1.5 rounded-full bg-[var(--v-accent)]" aria-label="designed" />}
                    </button>
                  ))}
                </div>
              )}
              <p className="text-[11px] text-[var(--v-text-faint)]">
                {stageMode
                  ? "The band and preacher's monitor. The theme's font, colours, outline, shadow and alignment dress the words; the clock, next slide and notes stay where they are."
                  : layoutTab === "words"
                    ? target === "audience"
                      ? "How the words look on their own. Choose which songs, Scripture or slides use this theme with the Use for buttons above."
                      : `How the words look on ${targetName}.`
                    : layoutTab === "overlay"
                      ? "How the words sit over a camera, capture card or YouTube video. Every capture shown with this theme uses this, unless it is given its own look."
                      : "How the words sit beside a camera, capture card or YouTube video. Every capture shown with this theme uses this, unless it is given its own look."}
              </p>
            </div>
            <div
              ref={canvasRef}
              className="relative aspect-video w-full select-none overflow-hidden rounded-lg border border-[var(--v-border)] bg-black outline-none focus-visible:border-[var(--v-accent)]"
              style={{ containerType: "size", touchAction: "none" }}
              tabIndex={0}
              onKeyDown={nudge}
              aria-label="Slide canvas. Arrow keys move the selected item."
              onPointerMove={move}
              onPointerUp={end}
              onPointerCancel={end}
            >
              {stageMode ? (
                <StageView state={stageSample} clock="10:30:00" scale theme={liveTheme} />
              ) : layoutTab !== "words" ? (
                <CaptureStage
                  key={replay}
                  scale
                  state={{
                    ...state,
                    theme: { ...state.theme, captureLooks: shownLooks },
                    capture: {
                      sourceId: video?.sourceId ?? SAMPLE_SOURCE,
                      name: video?.name ?? "Sample camera",
                      kind: video?.kind ?? "camera",
                      layout: layoutTab,
                    },
                  }}
                />
              ) : null}
              {!stageMode && layoutTab === "overlay" && guides.x !== null && <span className="pointer-events-none absolute inset-y-0 z-10 w-px bg-[var(--v-accent)]" style={{ left: `${guides.x}%` }} />}
              {!stageMode && layoutTab === "overlay" && guides.y !== null && <span className="pointer-events-none absolute inset-x-0 z-10 h-px bg-[var(--v-accent)]" style={{ top: `${guides.y}%` }} />}
              {!stageMode && layoutTab === "pip" && guides.x !== null && <span className="pointer-events-none absolute inset-y-0 z-10 w-px bg-[var(--v-accent)]" style={{ left: `${guides.x}%` }} />}
              {!stageMode && layoutTab === "pip" && guides.y !== null && <span className="pointer-events-none absolute inset-x-0 z-10 h-px bg-[var(--v-accent)]" style={{ top: `${guides.y}%` }} />}
              {!stageMode && layoutTab === "pip" &&
                (["video", "text"] as const).map((which) => {
                  const b = pipShown[which];
                  const label = which === "video" ? "Video" : "Words";
                  if (cornerMode && which === "text")
                    return (
                      <div
                        key={which}
                        aria-hidden="true"
                        className="pointer-events-none absolute border border-dashed border-white/30 transition-all duration-200"
                        style={{ left: `${b.x}%`, top: `${b.y}%`, width: `${b.w}%`, height: `${b.h}%` }}
                      >
                        <span className="absolute left-0 top-0 bg-white/70 px-1.5 text-[10px] font-semibold text-black">Words stay here</span>
                      </div>
                    );
                  return (
                    <div
                      key={which}
                      role="group"
                      tabIndex={0}
                      aria-label={cornerMode ? "Video. Drag it anywhere, its edges or corners to resize, arrow keys to nudge." : `${label} box. Drag to move, its edges or corners to resize, arrow keys to nudge.`}
                      onPointerDown={(e) => pipBegin(e, which, "move")}
                      onPointerMove={pipMove}
                      onPointerUp={pipEnd}
                      onPointerCancel={pipEnd}
                      onKeyDown={(e) => pipKey(e, which)}
                      className="absolute cursor-move border-2 border-dashed border-sky-400/50 outline-none hover:border-sky-400 focus-visible:border-sky-400"
                      style={{ left: `${b.x}%`, top: `${b.y}%`, width: `${b.w}%`, height: `${b.h}%`, touchAction: "none" }}
                    >
                      <span className="pointer-events-none absolute left-0 top-0 bg-sky-400 px-1.5 text-[10px] font-semibold text-black">{label}</span>
                      <ResizeHandles onBegin={(e, h) => pipBegin(e, which, h)} onMove={pipMove} onEnd={pipEnd} className="h-3.5 w-3.5 bg-sky-400" />
                    </div>
                  );
                })}
              {!stageMode && layoutTab === "overlay" && bandShown && (() => {
                const b = bandBox();
                return (
                  <div
                    role="group"
                    tabIndex={0}
                    aria-label="Lower third band. Drag to move, arrow keys to nudge."
                    onPointerDown={(e) => bandBegin(e, "move")}
                    onPointerMove={bandMove}
                    onPointerUp={bandEnd}
                    onPointerCancel={bandEnd}
                    onKeyDown={bandKey}
                    className="absolute cursor-move border-2 border-dashed border-sky-400/50 outline-none hover:border-sky-400 focus-visible:border-sky-400"
                    style={{ left: `${b.x}%`, top: `${b.y}%`, width: `${b.w}%`, height: `${b.h}%`, touchAction: "none" }}
                  >
                    <span className="pointer-events-none absolute left-0 top-0 bg-sky-400 px-1.5 text-[10px] font-semibold text-black">Band</span>
                    <ResizeHandles
                      onBegin={(e, h) => bandBegin(e, h)}
                      onMove={bandMove}
                      onEnd={bandEnd}
                      className="h-3.5 w-3.5 bg-sky-400"
                    />
                  </div>
                );
              })()}
              {!stageMode && (layoutTab === "pip" || layoutTab === "overlay") &&
                (["logo", "logo2", "tag"] as const)
                  .filter((w) => looks[extraLayout]?.[EXTRA_URL[w]])
                  .map((which) => {
                    const b = extraBox(which);
                    const label = which === "logo" ? "Logo" : which === "logo2" ? "Second logo" : "Tag";
                    return (
                      <div
                        key={which}
                        role="group"
                        tabIndex={0}
                        aria-label={`${label}. Drag to move, arrow keys to nudge, Delete to remove.`}
                        onPointerDown={(e) => extraBegin(e, which, "move")}
                        onPointerMove={extraMove}
                        onPointerUp={extraEnd}
                        onPointerCancel={extraEnd}
                        onKeyDown={(e) => extraKeyDown(e, which)}
                        className="absolute cursor-move border-2 border-dashed border-amber-300/60 outline-none hover:border-amber-300 focus-visible:border-amber-300"
                        style={{ left: `${b.x}%`, top: `${b.y}%`, width: `${b.w}%`, height: `${b.h}%`, touchAction: "none" }}
                      >
                        <span className="pointer-events-none absolute -top-4 left-0 bg-amber-300 px-1.5 text-[10px] font-semibold text-black">{label}</span>
                        <ResizeHandles
                          onBegin={(e, h) => extraBegin(e, which, h)}
                          onMove={extraMove}
                          onEnd={extraEnd}
                          className="h-3 w-3 bg-amber-300"
                        />
                      </div>
                    );
                  })}
              {!stageMode && layoutTab === "words" && (
              <>
              <SlideRender key={replay} state={state} scale />
              {/* Guides appear while a box edge is on the middle or an edge. */}
              {guides.x !== null && <span className="pointer-events-none absolute inset-y-0 w-px bg-[var(--v-accent)]" style={{ left: `${guides.x}%` }} />}
              {guides.y !== null && <span className="pointer-events-none absolute inset-x-0 h-px bg-[var(--v-accent)]" style={{ top: `${guides.y}%` }} />}
              <div
                role="group"
                aria-label="Text box"
                onPointerDown={(e) => begin(e, "move")}
                className="absolute cursor-move border-2 border-dashed border-[var(--v-accent)]"
                style={{ left: `${box.x}%`, top: `${box.y}%`, width: `${box.w}%`, height: `${box.h}%`, background: "rgba(0,229,204,0.06)" }}
              >
                {HANDLES.map((h) => (
                  <span
                    key={h.id}
                    onPointerDown={(e) => begin(e, h.id)}
                    data-handle={h.id}
                    className="absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-sm border border-black bg-[var(--v-accent)]"
                    style={{ ...h.style, cursor: h.cursor }}
                  />
                ))}
              </div>
              {/* One handle box per layer, over the picture the slide draws. */}
              {shownLayers.map((l) => (
                <div
                  key={l.id}
                  role="group"
                  aria-label={`Layer: ${l.name}`}
                  onPointerDown={(e) => layerBegin(e, l, "move")}
                  onPointerMove={layerMove}
                  onPointerUp={layerEnd}
                  onPointerCancel={layerEnd}
                  className={`absolute cursor-move border-2 ${selectedLayer === l.id ? "border-sky-400" : "border-sky-400/40 hover:border-sky-400"}`}
                  style={{ left: `${l.x}%`, top: `${l.y}%`, width: `${l.w}%`, height: `${l.h}%`, touchAction: "none" }}
                >
                  <span className="pointer-events-none absolute left-0 top-0 max-w-full truncate bg-sky-400 px-1 text-[10px] font-semibold text-black">
                    {l.name}
                  </span>
                  <ResizeHandles
                    onBegin={(e, h) => layerBegin(e, l, h)}
                    onMove={layerMove}
                    onEnd={layerEnd}
                    className="h-3.5 w-3.5 bg-sky-400"
                  />
                </div>
              ))}
              </>
              )}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]">Sample</span>
              {SAMPLES.map((x, i) => (
                <button
                  key={x.label}
                  onClick={() => setSample(i)}
                  className={`rounded-md border px-2.5 py-1 text-xs ${sample === i ? "border-[var(--v-accent)] bg-[var(--v-accent-soft)] text-[var(--v-accent)]" : "border-[var(--v-border)]"}`}
                >
                  {x.label}
                </button>
              ))}
              <span className="ml-auto flex items-center gap-1">
                <button type="button" onClick={undo} disabled={!undoStack.current.length} title="Undo (Ctrl+Z)" aria-label="Undo" className="grid h-7 w-7 place-items-center rounded-md border border-[var(--v-border)] hover:border-[var(--v-accent)] disabled:opacity-40">
                  <Undo2 className="h-3.5 w-3.5" />
                </button>
                <button type="button" onClick={redo} disabled={!redoStack.current.length} title="Redo (Ctrl+Shift+Z)" aria-label="Redo" className="grid h-7 w-7 place-items-center rounded-md border border-[var(--v-border)] hover:border-[var(--v-accent)] disabled:opacity-40">
                  <Redo2 className="h-3.5 w-3.5" />
                </button>
              </span>
              <span className="text-[11px] text-[var(--v-text-faint)]">
                {stageMode ? "Saved as you go." : layoutTab === "overlay" ? "Drag the band, the logo or the tag to move them, any edge or corner to resize. Saved as you go." : layoutTab === "pip" ? (cornerMode ? "Drag the video anywhere, any edge or corner to resize. The words move round it. Saved as you go." : "Drag the video and the words to place them, any edge or corner to resize. They snap to the screen's edges and centre, and to each other. Saved as you go.") : "Drag the box to move it, its edges to resize. Saved as you go."}
              </span>
            </div>
            {!stageMode && layoutTab !== "words" && (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span className="text-[11px] uppercase tracking-wide text-[var(--v-text-faint)]">Video</span>
                {[{ id: SAMPLE_SOURCE, name: "Sample picture" }, ...captureItems.map((c) => ({ id: c.capture.sourceId, name: c.capture.name }))].map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    aria-pressed={videoId === v.id}
                    onClick={() => setVideoId(v.id)}
                    className={`max-w-[180px] truncate rounded-md border px-2.5 py-1 text-xs ${videoId === v.id ? "border-[var(--v-accent)] bg-[var(--v-accent-soft)] text-[var(--v-accent)]" : "border-[var(--v-border)]"}`}
                  >
                    {v.name}
                  </button>
                ))}
                {!captureItems.length && (
                  <span className="text-[11px] text-[var(--v-text-faint)]">Add cameras in Media, Capture to see your own picture here.</span>
                )}
              </div>
            )}
          </div>

          {/* Everything else about the look. */}
          <div className="space-y-3">
            {!stageMode && layoutTab === "overlay" && (
              <Panel id="lowerThird" title="Lower third" defaultOpen>
                <LowerThirdStyle
                  bare
                  look={looks.overlay ?? { overlayMode: "lower_third", overlayHeightPct: 32, overlayWidthPct: 100, overlayBgEnabled: true, overlayBgColor: "#0a0a0c", overlayTextVerticalPos: "center", overlayTextAlign: "center" }}
                  onChange={(p) => setCaptureLook("overlay", p)}
                  hint="Seen in the preview. The font, colour, outline and shadow below are the words' own, in every layout."
                />
                {looks.overlay && (
                  <button type="button" onClick={() => resetCaptureLook("overlay")} className="inline-flex items-center gap-1.5 text-[11px] text-[var(--v-text-faint)] underline">
                    <RotateCcw className="h-3 w-3" /> Back to the standard lower third
                  </button>
                )}
              </Panel>
            )}
            {!stageMode && layoutTab === "pip" && (
              <Panel id="sideBySide" title="Side by side" defaultOpen>
                <SideBySideStyle look={looks.pip ?? {}} onChange={(p) => setCaptureLook("pip", p)} />
                {looks.pip && (
                  <button type="button" onClick={() => resetCaptureLook("pip")} className="inline-flex items-center gap-1.5 text-[11px] text-[var(--v-text-faint)] underline">
                    <RotateCcw className="h-3 w-3" /> Back to the standard side by side
                  </button>
                )}
              </Panel>
            )}
            {/* The stage display places its own words: no box to move there. */}
            {!stageMode && (
            <>
            {layoutTab !== "words" && (
              <p className="px-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--v-text-faint)]">The words, in every layout</p>
            )}
            <Panel id="position" title="Position and size" defaultOpen>
              <div>
              <p className={label}>Align &amp; position</p>
              <div className="mb-2 flex flex-wrap gap-1">
                <button
                  type="button"
                  onClick={() => setSelectedLayer(null)}
                  className={`rounded-md border px-2 py-1 text-[11px] ${!selected ? "border-[var(--v-accent)] bg-[var(--v-accent-soft)] text-[var(--v-accent)]" : "border-[var(--v-border)]"}`}
                >
                  Words
                </button>
                {layers.map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() => setSelectedLayer(l.id)}
                    className={`max-w-[130px] truncate rounded-md border px-2 py-1 text-[11px] ${selected?.id === l.id ? "border-sky-400 bg-sky-400/10 text-sky-300" : "border-[var(--v-border)]"}`}
                  >
                    {l.name}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-6 gap-1">
                {ALIGN.map((a) => {
                  const Icon = a.icon;
                  return (
                    <button
                      key={a.id}
                      type="button"
                      title={a.title}
                      aria-label={a.title}
                      onClick={() => placeSelected(a.to())}
                      className="grid h-8 place-items-center rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] hover:border-[var(--v-accent)]"
                    >
                      <Icon className="h-4 w-4" />
                    </button>
                  );
                })}
              </div>
              <div className="mt-2 grid grid-cols-4 gap-1.5">
                {(["x", "y", "w", "h"] as const).map((k) => (
                  <label key={k} className="text-[11px] text-[var(--v-text-faint)]">
                    {k === "x" ? "Left" : k === "y" ? "Top" : k === "w" ? "Width" : "Height"}
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step={0.5}
                      value={Math.round(selBox[k] * 2) / 2}
                      onChange={(e) => Number.isFinite(Number(e.target.value)) && placeSelected({ [k]: Number(e.target.value) })}
                      className={field}
                    />
                  </label>
                ))}
              </div>
              <div className="mt-2 flex flex-wrap gap-1">
                <button type="button" onClick={() => placeSelected({ x: (100 - selBox.w) / 2, y: (100 - selBox.h) / 2 })} className="rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-2 py-1 text-[11px] hover:border-[var(--v-accent)]">
                  Centre on the slide
                </button>
                <button type="button" onClick={() => placeSelected({ x: 0, y: 0, w: 100, h: 100 })} className="rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-2 py-1 text-[11px] hover:border-[var(--v-accent)]">
                  Fill the slide
                </button>
              </div>
              {layers.length > 0 && (
                <div className="mt-2">
                  <div className="flex items-center gap-1">
                    <span className="mr-1 text-[11px] text-[var(--v-text-faint)]">Order</span>
                    {ORDER.map((o) => {
                      const Icon = o.icon;
                      return (
                        <button
                          key={o.title}
                          type="button"
                          title={o.title}
                          aria-label={o.title}
                          disabled={o.off}
                          onClick={() => restack(o.to)}
                          className="grid h-8 flex-1 place-items-center rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] hover:border-[var(--v-accent)] disabled:opacity-35 disabled:hover:border-[var(--v-border)]"
                        >
                          <Icon className="h-4 w-4" />
                        </button>
                      );
                    })}
                  </div>
                  {/* The pile itself, front first, so the order is something to read rather than guess. */}
                  <ol className="mt-1.5 space-y-0.5 text-[11px]">
                    {[...stack].reverse().map((id, i) => {
                      const l = layers.find((x) => x.id === id);
                      const isSel = id === selId;
                      return (
                        <li key={id}>
                          <button
                            type="button"
                            onClick={() => setSelectedLayer(l ? l.id : null)}
                            className={`flex w-full items-center gap-1.5 rounded px-1.5 py-0.5 text-left ${isSel ? "bg-[var(--v-surface-3)] text-[var(--v-text)]" : "text-[var(--v-text-faint)] hover:text-[var(--v-text)]"}`}
                          >
                            <span className="w-8 shrink-0 text-[10px] uppercase tracking-wide">{i === 0 ? "Front" : i === stack.length - 1 ? "Back" : ""}</span>
                            <span className="min-w-0 truncate">{l ? l.name : "Words"}</span>
                          </button>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              )}
              <p className="mt-1 text-[11px] text-[var(--v-text-faint)]">
                Acts on {selected ? <b className="text-sky-300">{selected.name}</b> : <b className="text-[var(--v-accent)]">the words</b>}. Numbers are percent of the slide. Click an item and use the arrow keys to nudge it (Shift for bigger steps); Delete removes a picture, video, logo or tag, Escape lets go, and Ctrl+Z undoes.
              </p>
              </div>

              <div>
              <p className={label}>Text box</p>
              <div className="mb-2 grid grid-cols-3 gap-1">
                {PRESETS.map((p) => (
                  <button
                    key={p.label}
                    onClick={() => change({ textFrame: p.frame ? JSON.stringify(p.frame) : null })}
                    className="rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-1 py-1.5 text-[11px] hover:border-[var(--v-accent)]"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              <div className="mt-2 flex gap-1.5">
                {(["top", "center", "bottom"] as const).map((v) => (
                  <button
                    key={v}
                    onClick={() => change({ verticalPos: v })}
                    className={`flex-1 rounded-md border px-2 py-1 text-xs capitalize ${(row.verticalPos ?? "center") === v ? "border-[var(--v-accent)] bg-[var(--v-accent-soft)] text-[var(--v-accent)]" : "border-[var(--v-border)]"}`}
                  >
                    {v === "center" ? "Middle" : v}
                  </button>
                ))}
              </div>
              <p className="mt-1 text-[11px] text-[var(--v-text-faint)]">Where the words sit inside the box.</p>
              </div>
            </Panel>
            </>
            )}

            <Panel id="font" title="Font" defaultOpen>
              <div>
              <FontPicker value={row.fontFamily ?? null} onChange={(v) => change({ fontFamily: v })} />
              <div className="mt-2">
                <div className="flex items-center justify-between text-[11px] text-[var(--v-text-faint)]">
                  <span>Font size {row.fontSize ? `${row.fontSize}px` : "(auto-fit)"}</span>
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={!row.fontSize}
                      onChange={(e) => change({ fontSize: e.target.checked ? null : 64 })}
                    />
                    Auto-fit
                  </label>
                </div>
                <div className="mt-1 flex items-center gap-2">
                  <input
                    type="range"
                    min={24}
                    max={240}
                    step={2}
                    value={row.fontSize ?? 64}
                    onChange={(e) => change({ fontSize: Number(e.target.value) })}
                    className="min-w-0 flex-1"
                    aria-label="Font size"
                  />
                  <input
                    type="number"
                    min={12}
                    max={240}
                    placeholder="auto"
                    value={row.fontSize ?? ""}
                    onChange={(e) => change({ fontSize: e.target.value === "" ? null : Number(e.target.value) })}
                    className={field.replace("w-full", "w-20 shrink-0")}
                  />
                </div>
                <p className="mt-1 text-[11px] text-[var(--v-text-faint)]">
                  Auto-fit sizes the words to fill the box. A fixed size stays put and shows on the canvas straight away.
                </p>
              </div>
              <label className="mt-2 flex min-h-8 items-center gap-2 text-xs">
                <input type="checkbox" checked={row.textCase === "upper"} onChange={(e) => change({ textCase: e.target.checked ? "upper" : null })} />
                All capitals
              </label>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <label className="text-[11px] text-[var(--v-text-faint)]">
                  Weight
                  <select value={row.fontWeight ?? 600} onChange={(e) => change({ fontWeight: Number(e.target.value) })} className={field}>
                    {[300, 400, 500, 600, 700, 800, 900].map((w) => (
                      <option key={w} value={w}>{w}</option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="mt-2 flex gap-1.5">
                {(["left", "center", "right"] as const).map((a) => (
                  <button
                    key={a}
                    onClick={() => change({ textAlign: a })}
                    className={`flex-1 rounded-md border px-2 py-1 text-xs capitalize ${(row.textAlign ?? "center") === a ? "border-[var(--v-accent)] bg-[var(--v-accent-soft)] text-[var(--v-accent)]" : "border-[var(--v-border)]"}`}
                  >
                    {a}
                  </button>
                ))}
              </div>
              </div>
            </Panel>

            <Panel id="colours" title="Colours and background">
              <div>
              <p className={label}>Colours</p>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-[11px] text-[var(--v-text-faint)]">
                  Text
                  <input type="color" value={row.textColor ?? "#FFFFFF"} onChange={(e) => change({ textColor: e.target.value })} className="h-8 w-full cursor-pointer rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)]" />
                </label>
                <label className="text-[11px] text-[var(--v-text-faint)]">
                  Background
                  <input type="color" value={row.bgColor ?? "#000000"} onChange={(e) => change({ bgColor: e.target.value })} className="h-8 w-full cursor-pointer rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)]" />
                </label>
              </div>
              <div className="mt-2 rounded-md border border-[var(--v-border)] p-2">
                <label className="flex items-center gap-2 text-[12px]">
                  <input
                    type="checkbox"
                    checked={!!bar}
                    onChange={(e) => change({ textBar: e.target.checked ? JSON.stringify({ color: "#1d4ed8", radius: 15 }) : null })}
                  />
                  Bar behind the words
                </label>
                {bar && (
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <label className="text-[11px] text-[var(--v-text-faint)]">
                      Bar colour
                      <input type="color" value={bar.color.startsWith("#") ? bar.color.slice(0, 7) : "#1d4ed8"} onChange={(e) => change({ textBar: JSON.stringify({ ...bar, color: e.target.value }) })} className="h-8 w-full cursor-pointer rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)]" />
                    </label>
                    <label className="text-[11px] text-[var(--v-text-faint)]">
                      Rounded corners
                      <input type="range" min={0} max={100} value={bar.radius} onChange={(e) => change({ textBar: JSON.stringify({ ...bar, radius: Number(e.target.value) }) })} className="w-full" />
                    </label>
                    <label className="col-span-2 text-[11px] text-[var(--v-text-faint)]">
                      Opacity {bar.opacity ?? 100}%
                      <input type="range" min={0} max={100} value={bar.opacity ?? 100} onChange={(e) => change({ textBar: JSON.stringify({ ...bar, opacity: Number(e.target.value) }) })} className="w-full" />
                    </label>
                  </div>
                )}
                <p className="mt-1 text-[11px] text-[var(--v-text-faint)]">A bar the width of the text box, for a lower third, a name bar or subtitles. Lower the opacity to see the picture or camera through it.</p>
              </div>
              <label className="mt-2 block text-[11px] text-[var(--v-text-faint)]">
                Dim the background picture {row.overlayScrim ?? 0}%
                <input type="range" min={0} max={90} value={row.overlayScrim ?? 0} onChange={(e) => change({ overlayScrim: Number(e.target.value) })} className="w-full" />
              </label>
              </div>

              <div>
              <p className={label}>Background picture or video</p>
              <MediaPicker
                activeId={draft.backgroundId !== undefined ? draft.backgroundId : (activeBackgroundId ?? theme.backgroundId ?? null)}
                onSelect={(id) => {
                  change({ backgroundId: id });
                  onPickBackground?.(id);
                }}
                defaultFit={mediaDefaults?.fit ?? "cover"}
                defaultMuted={mediaDefaults?.muted ?? false}
              />
              <p className="mt-1 text-[11px] text-[var(--v-text-faint)]">
                Upload an image or video, paste a link, or pick a colour. It is saved with this theme and shows on the canvas straight away.
              </p>
              </div>
            </Panel>

            <Panel id="layers" title="Pictures, video and camera on the slide">
              <div>
              <p className="mb-2 text-[11px] text-[var(--v-text-faint)]">
                Add a logo, a looping video or a live camera to this theme. Drag each one on the slide to place it, and
                any of its edges or corners to resize it.
              </p>
              <div className="grid grid-cols-3 gap-1">
                <label className="relative flex cursor-pointer items-center justify-center gap-1 rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-1 py-1.5 text-[11px] hover:border-[var(--v-accent)]">
                  <ImageIcon className="h-3.5 w-3.5" /> Picture
                  <select
                    aria-label="Add a picture from the media library"
                    value=""
                    onChange={(e) => {
                      const m = media.find((x) => x.id === e.target.value);
                      if (m) addLayer("image", m.url, m.name || "Picture");
                    }}
                    className="absolute inset-0 cursor-pointer opacity-0"
                  >
                    <option value="">Choose a picture…</option>
                    {media.filter((m) => m.type === "image").map((m) => (
                      <option key={m.id} value={m.id}>{m.name || "Picture"}</option>
                    ))}
                  </select>
                </label>
                <label className="relative flex cursor-pointer items-center justify-center gap-1 rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-1 py-1.5 text-[11px] hover:border-[var(--v-accent)]">
                  <Film className="h-3.5 w-3.5" /> Video
                  <select
                    aria-label="Add a video from the media library"
                    value=""
                    onChange={(e) => {
                      const m = media.find((x) => x.id === e.target.value);
                      if (m) addLayer("video", m.url, m.name || "Video");
                    }}
                    className="absolute inset-0 cursor-pointer opacity-0"
                  >
                    <option value="">Choose a video…</option>
                    {media.filter((m) => m.type === "video").map((m) => (
                      <option key={m.id} value={m.id}>{m.name || "Video"}</option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  onClick={() => void findCameras()}
                  className="flex items-center justify-center gap-1 rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-1 py-1.5 text-[11px] hover:border-[var(--v-accent)]"
                >
                  <Camera className="h-3.5 w-3.5" /> Camera
                </button>
              </div>
              {cameras && cameras.length > 0 && (
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {cameras.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        addLayer("camera", c.id, c.name);
                        setCameras(null);
                      }}
                      className="max-w-full truncate rounded-md border border-sky-400/50 px-2 py-1 text-[11px] hover:bg-sky-400/10"
                    >
                      + {c.name}
                    </button>
                  ))}
                </div>
              )}
              {cameraError && <p className="mt-1 text-[11px] text-amber-500">{cameraError}</p>}
              {media.filter((m) => m.type === "image" || m.type === "video").length === 0 && (
                <p className="mt-1 text-[11px] text-[var(--v-text-faint)]">
                  Your media library is empty. Add pictures and videos in the Media tab first.
                </p>
              )}

              {layers.length > 0 && (
                <ul className="mt-2 space-y-1.5">
                  {layers.map((l) => (
                    <li
                      key={l.id}
                      onClick={() => setSelectedLayer(l.id)}
                      className={`rounded-md border p-2 ${selectedLayer === l.id ? "border-sky-400" : "border-[var(--v-border)]"}`}
                    >
                      <div className="flex items-center gap-1.5 text-[12px]">
                        {l.kind === "image" ? <ImageIcon className="h-3.5 w-3.5 shrink-0" /> : l.kind === "video" ? <Film className="h-3.5 w-3.5 shrink-0" /> : <Camera className="h-3.5 w-3.5 shrink-0" />}
                        <span className="min-w-0 flex-1 truncate">{l.name}</span>
                        <button
                          type="button"
                          aria-label={`Remove ${l.name}`}
                          title="Remove"
                          onClick={(e) => {
                            e.stopPropagation();
                            saveLayers(layers.filter((x) => x.id !== l.id));
                          }}
                          className="rounded p-0.5 text-[var(--v-text-faint)] hover:text-[var(--v-live)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[var(--v-text-faint)]">
                        <label className="flex items-center gap-1">
                          <input type="checkbox" checked={l.fit === "cover"} onChange={(e) => patchLayer(l.id, { fit: e.target.checked ? "cover" : "contain" })} />
                          Fill the box
                        </label>
                        <label className="flex min-w-[120px] flex-1 items-center gap-1">
                          Round
                          <input type="range" min={0} max={50} value={l.radius ?? 0} onChange={(e) => patchLayer(l.id, { radius: Number(e.target.value) })} className="min-w-0 flex-1" />
                        </label>
                        <label className="flex w-full items-center gap-1">
                          Motion
                          <select
                            value={l.motion ?? ""}
                            onChange={(e) => {
                              patchLayer(l.id, { motion: (e.target.value || undefined) as LayerMotion | undefined });
                              setReplay((n) => n + 1);
                            }}
                            className="min-w-0 flex-1 rounded border border-[var(--v-border)] bg-[var(--v-surface-3)] px-1 py-0.5 text-[11px] outline-none"
                          >
                            {LAYER_MOTIONS.map((m) => (
                              <option key={m.id} value={m.id}>{m.label}</option>
                            ))}
                          </select>
                        </label>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              </div>
            </Panel>

            <Panel id="motion" title="Motion">
              <div>
              <label className="block text-[11px] text-[var(--v-text-faint)]">
                The words come in with
                <select value={row.transition ?? "fade"} onChange={(e) => { change({ transition: e.target.value }); setReplay((n) => n + 1); }} className={field}>
                  {TEXT_MOTIONS.map((m) => (
                    <option key={m.id} value={m.id}>{m.label}</option>
                  ))}
                </select>
              </label>
              <label className="mt-2 block text-[11px] text-[var(--v-text-faint)]">
                Speed {((row.transitionMs ?? 300) / 1000).toFixed(1)}s
                <input type="range" min={100} max={2000} step={100} value={row.transitionMs ?? 300} onChange={(e) => change({ transitionMs: Number(e.target.value) })} className="w-full" />
              </label>
              <button
                type="button"
                onClick={() => setReplay((n) => n + 1)}
                className="mt-1 inline-flex items-center gap-1.5 rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-2.5 py-1 text-[11px] hover:border-[var(--v-accent)]"
              >
                <Play className="h-3 w-3" /> Play it on the slide
              </button>
              <p className="mt-1 text-[11px] text-[var(--v-text-faint)]">
                Plays each time the slide changes. Pictures, videos and cameras have their own motion, set on each one in the list above.
              </p>
              </div>
              <LyricMotionControls
                value={parseLyricMotion(row.lyricMotion)}
                onChange={(m) => { change({ lyricMotion: m ? JSON.stringify(m) : null }); setReplay((n) => n + 1); }}
              />
              <div className="mt-3 border-t border-[var(--v-border)] pt-3">
                <p className={label}>VLyrics</p>
                <label className="block text-[11px] text-[var(--v-text-faint)]">
                  Songs a few words at a time
                  <select
                    value={parseVLook(row.vlyrics)?.pack ?? ""}
                    onChange={(e) => {
                      const pack = e.target.value as VPack | "";
                      const cur = parseVLook(row.vlyrics) ?? DEFAULT_VLOOK;
                      change({ vlyrics: pack ? JSON.stringify({ ...cur, pack }) : null });
                    }}
                    className="mt-1 w-full rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-2 py-1.5 text-xs"
                    aria-label="VLyrics look"
                  >
                    <option value="">Off: show the whole slide</option>
                    {VPACKS.map((p) => (
                      <option key={p.id} value={p.id}>{p.label}</option>
                    ))}
                  </select>
                </label>
                <p className="mt-1 text-[11px] text-[var(--v-text-faint)]">
                  Plays only while VLyrics is on in Settings › VLyrics, where its other choices are.
                </p>
              </div>
            </Panel>

            <Panel id="outline" title="Outline and shadow">
              <div>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-[11px] text-[var(--v-text-faint)]">
                  Outline {outline.width}px
                  <input type="range" min={0} max={8} value={outline.width} onChange={(e) => change({ textOutline: JSON.stringify({ color: outline.color, width: Number(e.target.value) }) })} className="w-full" />
                </label>
                <label className="text-[11px] text-[var(--v-text-faint)]">
                  Outline colour
                  <input type="color" value={outline.color.startsWith("#") ? outline.color : "#000000"} onChange={(e) => change({ textOutline: JSON.stringify({ color: e.target.value, width: outline.width }) })} className="h-8 w-full cursor-pointer rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)]" />
                </label>
              </div>
              <label className="mt-2 block text-[11px] text-[var(--v-text-faint)]">
                Shadow {shadow ? `${shadow.blur}px blur` : "off"}
                <input
                  type="range"
                  min={0}
                  max={30}
                  value={shadow?.blur ?? 0}
                  onChange={(e) => {
                    const blur = Number(e.target.value);
                    change({ textShadow: blur === 0 ? null : JSON.stringify({ color: shadow?.color ?? "rgba(0,0,0,0.85)", blur, x: 0, y: Math.max(2, Math.round(blur / 4)) }) });
                  }}
                  className="w-full"
                />
              </label>
              </div>
            </Panel>

            <button
              onClick={() => change({ textFrame: null, fontFamily: null, textShadow: null, fontSize: null, verticalPos: "center", textAlign: "center" })}
              className="inline-flex items-center gap-1.5 text-[11px] text-[var(--v-text-faint)] underline"
            >
              <RotateCcw className="h-3 w-3" /> Reset box, font and shadow
            </button>
          </div>
        </div>
  );

  if (embedded) return body;

  return (
    <div className="fixed inset-0 z-[70] grid place-items-center bg-black/80 p-3 sm:p-6" onClick={onClose}>
      <div
        ref={dialog.ref}
        {...dialog.dialogProps}
        aria-labelledby="designer-title"
        onClick={(e) => e.stopPropagation()}
        className="focus:outline-none flex max-h-full w-full max-w-6xl flex-col overflow-hidden rounded-xl border border-[var(--v-border)] bg-[var(--v-surface-2)]"
      >
        <div className="flex items-center justify-between border-b border-[var(--v-border)] px-4 py-3">
          <h2 id="designer-title" className="text-sm font-semibold">
            Design theme: <span className="text-[var(--v-accent)]">{theme.name}</span>
          </h2>
          <button onClick={onClose} aria-label="Close the designer" className="rounded p-1 text-[var(--v-text-faint)] hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>

        {body}
      </div>
    </div>
  );
}

/**
 * Lyric animation: the words arrive one by one, and the key word of each line
 * can be drawn bigger, as in a lyric video.
 */
function LyricMotionControls({ value, onChange }: { value: LyricMotion | null; onChange: (m: LyricMotion | null) => void }) {
  const m = value ?? { ...DEFAULT_LYRIC_MOTION, style: "none" as LyricMotionStyle, emphasis: false };
  const set = (patch: Partial<LyricMotion>) => {
    const next = { ...m, ...patch };
    onChange(next.style === "none" && !next.emphasis ? null : next);
  };
  return (
    <div className="mt-3 border-t border-[var(--v-border)] pt-3">
      <p className={label}>Lyric animation</p>
      <label className="block text-[11px] text-[var(--v-text-faint)]">
        Each word
        <select
          value={m.style}
          onChange={(e) => set({ style: e.target.value as LyricMotionStyle })}
          className="mt-1 w-full rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-2 py-1.5 text-xs"
          aria-label="How each word arrives"
        >
          {LYRIC_MOTION_STYLES.map((s) => (
            <option key={s.id} value={s.id}>{s.label}</option>
          ))}
        </select>
      </label>
      {m.style !== "none" && (
        <label className="mt-2 block text-[11px] text-[var(--v-text-faint)]">
          Pace {m.stepMs < 90 ? "quick" : m.stepMs > 180 ? "slow" : "steady"}
          <input type="range" min={40} max={300} step={10} value={m.stepMs} onChange={(e) => set({ stepMs: Number(e.target.value) })} className="w-full" aria-label="Time between words" />
        </label>
      )}
      <label className="mt-2 flex min-h-8 items-center gap-2 text-xs">
        <input type="checkbox" checked={m.emphasis} onChange={(e) => set({ emphasis: e.target.checked })} />
        Make the key word of each line bigger
      </label>
      {m.emphasis && (
        <div className="mt-1 grid grid-cols-2 gap-2">
          <label className="text-[11px] text-[var(--v-text-faint)]">
            Bigger by {Math.round((m.size - 1) * 100)}%
            <input type="range" min={110} max={180} step={5} value={Math.round(m.size * 100)} onChange={(e) => set({ size: Number(e.target.value) / 100 })} className="w-full" aria-label="How much bigger the key word is" />
          </label>
          <div className="text-[11px] text-[var(--v-text-faint)]">
            Colour
            <div className="mt-1 flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => set({ color: null })}
                className={`rounded-md border px-2 py-1 text-[11px] ${m.color ? "border-[var(--v-border)]" : "border-[var(--v-accent)] bg-[var(--v-accent-soft)] text-[var(--v-accent)]"}`}
              >
                Same
              </button>
              <input
                type="color"
                value={m.color ?? "#f4c025"}
                onChange={(e) => set({ color: e.target.value })}
                className="h-7 w-9 cursor-pointer rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)]"
                aria-label="Key word colour"
              />
            </div>
          </div>
        </div>
      )}
      <p className="mt-1 text-[11px] text-[var(--v-text-faint)]">
        The key word is the longest word on the line that is not a small word like &ldquo;the&rdquo; or &ldquo;and&rdquo;.
        To choose the big words yourself, select them in the song editor and use its size buttons; a slide formatted that way is shown as written.
      </p>
    </div>
  );
}
