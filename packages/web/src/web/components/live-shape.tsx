import { useEffect, useRef, useState } from "react";
import { ArrowLeftRight, Crop, Maximize2, ScanFace } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { PortraitPicture } from "../pages/portrait";
import { useSettings, useUpdateSettings, type AppSettings } from "../hooks/use-settings";
import { FULL_BOX, STACKED_CAMERA_BOX, clampBox, type Box } from "../lib/portrait-look";
import { useLiveState } from "../hooks/use-live";

/**
 * Which picture the Live view shows: the wide one the room sees (1920x1080),
 * the upright one streamed to Instagram and TikTok (9:16), or both - one
 * filling the view and the other floating over it, movable, swappable.
 */
export type LiveShape = "wide" | "tall" | "both";
const KEY = "vifug:live-view";
const SWAP_KEY = "vifug:live-view-swap";
const POS_KEY = "vifug:live-view-float";

export function useLiveShape() {
  const [shape, setShape] = useState<LiveShape>(() => {
    const v = typeof localStorage === "undefined" ? null : localStorage.getItem(KEY);
    return v === "tall" || v === "both" ? v : "wide";
  });
  const [swapped, setSwapped] = useState(() => typeof localStorage !== "undefined" && localStorage.getItem(SWAP_KEY) === "1");
  const pick = (s: LiveShape) => {
    setShape(s);
    try { localStorage.setItem(KEY, s); } catch { /* not kept */ }
  };
  /** Shows the upright picture too when the operator has not chosen a shape themselves. */
  const showUpright = () => {
    if (typeof localStorage !== "undefined" && localStorage.getItem(KEY)) return;
    setShape((s) => (s === "wide" ? "both" : s));
  };
  const swap = () =>
    setSwapped((v) => {
      try { localStorage.setItem(SWAP_KEY, v ? "0" : "1"); } catch { /* not kept */ }
      return !v;
    });
  return { shape, pick, swapped, swap, showUpright };
}

/** The 16:9 / 9:16 / Both switch, for the Live header. */
export function LiveShapeSwitch({ shape, onPick }: { shape: LiveShape; onPick: (s: LiveShape) => void }) {
  const opts: [LiveShape, string, string][] = [
    ["wide", "16:9", "The wide picture the room sees (1920×1080)"],
    ["tall", "9:16", "The upright picture streamed to Instagram and TikTok"],
    ["both", "Both", "Both: one fills the view, the other floats over it"],
  ];
  return (
    <span role="group" aria-label="Live picture shape" className="flex overflow-hidden rounded border border-white/25">
      {opts.map(([id, label, title]) => (
        <button
          key={id}
          type="button"
          title={title}
          aria-pressed={shape === id}
          onClick={() => onPick(id)}
          className={`px-1.5 text-[10px] font-semibold leading-[18px] ${shape === id ? "bg-white/90 !text-black" : "bg-black/20 text-current hover:bg-black/35"}`}
        >
          {label}
        </button>
      ))}
    </span>
  );
}

/** The upright picture centred at full height in a wide box, with the camera box editor. */
function TallInWide({ editable = true }: { editable?: boolean }) {
  const [editing, setEditing] = useState(false);
  return (
    <div style={{ position: "absolute", inset: 0, display: "flex", justifyContent: "center", background: "#000" }}>
      <div style={{ position: "relative", height: "100%", aspectRatio: "9 / 16" }}>
        <PortraitPicture />
        {editable && editing && <CameraBoxEditor onDone={() => setEditing(false)} />}
      </div>
      {editable && !editing && (
        <button
          type="button"
          onClick={() => setEditing(true)}
          title="Size and place the camera in the upright picture"
          className="absolute left-1.5 top-1.5 flex items-center gap-1 rounded-md border border-white/25 bg-black/65 px-2 py-1 text-[11px] font-semibold text-white hover:bg-black/85"
        >
          <Crop className="h-3 w-3" /> Camera box
        </button>
      )}
    </div>
  );
}

type Handle = "move" | "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";
const HANDLES: [Handle, React.CSSProperties, string][] = [
  ["nw", { left: 0, top: 0 }, "nwse-resize"],
  ["n", { left: "calc(50% - 6px)", top: 0 }, "ns-resize"],
  ["ne", { right: 0, top: 0 }, "nesw-resize"],
  ["e", { right: 0, top: "calc(50% - 6px)" }, "ew-resize"],
  ["se", { right: 0, bottom: 0 }, "nwse-resize"],
  ["s", { left: "calc(50% - 6px)", bottom: 0 }, "ns-resize"],
  ["sw", { left: 0, bottom: 0 }, "nesw-resize"],
  ["w", { left: 0, top: "calc(50% - 6px)" }, "ew-resize"],
];

/**
 * Where the camera sits in the upright picture: drag inside the box to move
 * it, drag a corner or an edge to resize it. The words make room for it
 * (lib/portrait-look.ts wordsBox). Saved in Settings, so the stream and every
 * window show the same thing.
 */
export function CameraBoxEditor({ onDone }: { onDone: () => void }) {
  const settings = useSettings().data;
  const update = useUpdateSettings();
  const qc = useQueryClient();
  const areaRef = useRef<HTMLDivElement>(null);
  const live = useLiveState();
  // The same starting point the upright picture uses (pages/portrait.tsx).
  const box: Box = clampBox(settings?.portrait?.cameraBox ?? (live.capture?.layout === "pip" ? STACKED_CAMERA_BOX : FULL_BOX));
  const follow = settings?.portrait?.follow !== false;

  const write = (patch: NonNullable<AppSettings["portrait"]>, save: boolean) => {
    const cur = qc.getQueryData<AppSettings>(["settings"]) ?? settings;
    if (!cur) return;
    const next: AppSettings = { ...cur, portrait: { ...(cur.portrait ?? {}), ...patch } };
    // While dragging, only the picture on this screen follows; let go and it is saved.
    if (save) update.mutate(next);
    else qc.setQueryData(["settings"], next);
  };

  const start = (h: Handle) => (e: React.PointerEvent) => {
    const area = areaRef.current?.getBoundingClientRect();
    if (!area) return;
    e.preventDefault();
    e.stopPropagation();
    const x0 = e.clientX;
    const y0 = e.clientY;
    const b0 = box;
    let last = b0;
    const move = (ev: PointerEvent) => {
      const dx = ((ev.clientX - x0) / area.width) * 100;
      const dy = ((ev.clientY - y0) / area.height) * 100;
      let { x, y, w, h: hh } = b0;
      if (h === "move") {
        x += dx;
        y += dy;
      } else {
        if (h.includes("w")) { x = Math.min(b0.x + b0.w - 10, Math.max(0, b0.x + dx)); w = b0.x + b0.w - x; }
        if (h.includes("e")) w = Math.min(100 - b0.x, Math.max(10, b0.w + dx));
        if (h.includes("n")) { y = Math.min(b0.y + b0.h - 10, Math.max(0, b0.y + dy)); hh = b0.y + b0.h - y; }
        if (h.includes("s")) hh = Math.min(100 - b0.y, Math.max(10, b0.h + dy));
      }
      last = clampBox({ x, y, w, h: hh });
      write({ cameraBox: last }, false);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      write({ cameraBox: last }, true);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const btn = "flex items-center gap-1 rounded-md border border-white/25 bg-black/75 px-1.5 py-1 text-[10px] font-semibold text-white hover:bg-black/90";
  return (
    <div ref={areaRef} className="select-none" style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.25)" }}>
      <div
        onPointerDown={start("move")}
        title="Drag to move; drag a corner or an edge to resize"
        style={{
          position: "absolute",
          left: `${box.x}%`,
          top: `${box.y}%`,
          width: `${box.w}%`,
          height: `${box.h}%`,
          outline: "2px solid #fff",
          boxShadow: "0 0 0 9999px rgba(0,0,0,0.35)",
          cursor: "move",
          touchAction: "none",
        }}
      >
        {HANDLES.map(([h, pos, cursor]) => (
          <span
            key={h}
            onPointerDown={start(h)}
            aria-label={`Resize ${h}`}
            style={{ position: "absolute", width: 12, height: 12, background: "#fff", border: "1px solid #000", borderRadius: 2, cursor, touchAction: "none", ...pos }}
          />
        ))}
      </div>
      {/* Clear of the handles: they sit on the box's edges, the buttons across the middle. */}
      <div className="pointer-events-none absolute inset-x-4 top-1/2 flex -translate-y-1/2 flex-col items-center gap-1 [&>button]:pointer-events-auto">
        <button type="button" className={btn} title="The camera fills the whole upright picture" onClick={() => write({ cameraBox: null }, true)}>
          <Maximize2 className="h-3 w-3" /> Fill
        </button>
        <button type="button" className={btn} aria-pressed={follow} title="The camera keeps the person in the middle" onClick={() => write({ follow: !follow }, true)}>
          <ScanFace className="h-3 w-3" /> {follow ? "Following" : "Follow person"}
        </button>
        <button type="button" className={`${btn} !bg-white !text-black`} onClick={onDone}>
          Done
        </button>
      </div>
    </div>
  );
}

/**
 * The Live view's content for the chosen shape. `wide` is the room's picture
 * as the operator page already draws it. In "both" the floating one can be
 * dragged anywhere in the view, and remembers where it was left.
 */
export function LiveShapeView({ shape, swapped, onSwap, wide }: { shape: LiveShape; swapped: boolean; onSwap: () => void; wide: React.ReactNode }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number }>(() => {
    try {
      const v = JSON.parse(localStorage.getItem(POS_KEY) ?? "null") as { x: number; y: number } | null;
      if (v && Number.isFinite(v.x) && Number.isFinite(v.y)) return v;
    } catch { /* default */ }
    return { x: 97, y: 34 };
  });
  useEffect(() => {
    try { localStorage.setItem(POS_KEY, JSON.stringify(pos)); } catch { /* not kept */ }
  }, [pos]);

  if (shape === "wide") return <>{wide}</>;
  if (shape === "tall") return <TallInWide />;

  // Both: the floating picture is upright (9:16, tall and narrow) or wide (16:9).
  const floatTall = !swapped;
  const size: React.CSSProperties = floatTall ? { height: "62%", aspectRatio: "9 / 16" } : { width: "40%", aspectRatio: "16 / 9" };
  const startDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("button")) return;
    const box = boxRef.current?.getBoundingClientRect();
    const me = e.currentTarget.getBoundingClientRect();
    if (!box) return;
    e.preventDefault();
    const offX = e.clientX - me.left;
    const offY = e.clientY - me.top;
    const move = (ev: PointerEvent) => {
      // pos: the floating picture's top-right corner, as a % of the view, kept inside it.
      const left = Math.min(box.width - me.width, Math.max(0, ev.clientX - box.left - offX));
      const top = Math.min(box.height - me.height, Math.max(0, ev.clientY - box.top - offY));
      setPos({ x: ((left + me.width) / box.width) * 100, y: (top / box.height) * 100 });
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };
  return (
    <div ref={boxRef} style={{ position: "absolute", inset: 0 }}>
      {floatTall ? wide : <TallInWide />}
      <div
        onPointerDown={startDrag}
        title="Drag to move"
        style={{
          position: "absolute",
          right: `${100 - Math.min(100, Math.max(0, pos.x))}%`,
          top: `${Math.min(96, Math.max(0, pos.y))}%`,
          ...size,
          maxHeight: "96%",
          maxWidth: "96%",
          overflow: "hidden",
          borderRadius: 6,
          boxShadow: "0 0 0 2px rgba(255,255,255,0.85), 0 6px 18px rgba(0,0,0,0.6)",
          cursor: "move",
          background: "#000",
          containerType: "size",
        }}
      >
        <div style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
          {floatTall ? <PortraitPicture /> : <div style={{ position: "absolute", inset: 0, containerType: "size" }}>{wide}</div>}
        </div>
        <button
          type="button"
          onClick={onSwap}
          title="Swap: float the other picture"
          aria-label="Swap the pictures"
          className="absolute bottom-1 right-1 rounded bg-black/70 p-1 text-white hover:bg-black/90"
        >
          <ArrowLeftRight className="h-3 w-3" />
        </button>
      </div>
    </div>
  );
}
