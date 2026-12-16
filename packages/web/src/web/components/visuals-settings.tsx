import { useRef, useState } from "react";
import { Clapperboard, Monitor, Move, Crop } from "lucide-react";
import type { AppSettings } from "../hooks/use-settings";
import { useVisualsEditor } from "../hooks/use-visuals";
import { MAIN_SCREEN } from "../lib/screens";
import {
  BLEND_MODES, DEFAULT_OUTPUT, FULL_CROP, OUTPUT_MODES, SQUARE_CORNERS,
  type BlendMode, type OutputMode, type Point, type VisualOutput,
} from "../lib/visuals";
import { MappedOutput, VisualsStage } from "./visuals-stage";

const CROPS: { label: string; crop: VisualOutput["crop"] }[] = [
  { label: "All of it", crop: FULL_CROP },
  { label: "Left half", crop: { x: 0, y: 0, w: 50, h: 100 } },
  { label: "Right half", crop: { x: 50, y: 0, w: 50, h: 100 } },
  { label: "Left third", crop: { x: 0, y: 0, w: 33.3, h: 100 } },
  { label: "Middle third", crop: { x: 33.3, y: 0, w: 33.4, h: 100 } },
  { label: "Right third", crop: { x: 66.7, y: 0, w: 33.3, h: 100 } },
  { label: "Top half", crop: { x: 0, y: 0, w: 100, h: 50 } },
  { label: "Bottom half", crop: { x: 0, y: 50, w: 100, h: 50 } },
];

/**
 * Settings › Visuals: what each screen shows of the visuals, and how its
 * picture is mapped - which part of the mix it shows, and where its corners
 * land, for LED walls split over several outputs and projectors that cannot
 * hit their surface square-on. The clips themselves are played from the
 * Visuals tab.
 */
export function VisualsSettings({ settings }: { settings: AppSettings | undefined }) {
  const { deck, update } = useVisualsEditor();
  const screens = [{ id: MAIN_SCREEN, name: "Main screen" }, ...(settings?.screens ?? []).filter((s) => s.id !== MAIN_SCREEN)];
  const [screenId, setScreenId] = useState(MAIN_SCREEN);
  const out = deck.outputs[screenId] ?? DEFAULT_OUTPUT;
  const name = screens.find((s) => s.id === screenId)?.name ?? screenId;
  const setOut = (patch: Partial<VisualOutput>, opts?: { save?: boolean }) =>
    update((d) => ({ ...d, outputs: { ...d.outputs, [screenId]: { ...(d.outputs[screenId] ?? DEFAULT_OUTPUT), ...patch } } }), opts);

  return (
    <div className="space-y-4">
      <Card title="What each screen shows" icon={Monitor}>
        <ul className="space-y-2">
          {screens.map((sc) => {
            const o = deck.outputs[sc.id] ?? DEFAULT_OUTPUT;
            return (
              <li
                key={sc.id}
                className={`flex flex-wrap items-center gap-2 rounded-md border px-3 py-2 text-sm ${sc.id === screenId ? "border-[var(--v-accent)] bg-[var(--v-accent-soft)]" : "border-[var(--v-border)] bg-[var(--v-surface-3)]"}`}
              >
                <button type="button" onClick={() => setScreenId(sc.id)} className="min-h-7 min-w-32 rounded text-left font-medium hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--v-accent)]">
                  {sc.name}
                </button>
                <select
                  value={o.mode}
                  onChange={(e) => {
                    setScreenId(sc.id);
                    update((d) => ({ ...d, outputs: { ...d.outputs, [sc.id]: { ...o, mode: e.target.value as OutputMode } } }));
                  }}
                  aria-label={`What ${sc.name} shows`}
                  className="ml-auto rounded-md border border-[var(--v-border)] bg-[var(--v-surface-2)] px-2 py-1 text-xs text-[var(--v-text)]"
                >
                  {OUTPUT_MODES.map((m) => (
                    <option key={m.id} value={m.id}>{m.label}</option>
                  ))}
                </select>
              </li>
            );
          })}
        </ul>
        <p className="mt-2 text-[12px] text-[var(--v-text-faint)]">
          {OUTPUT_MODES.find((m) => m.id === out.mode)?.hint}. Screens are added under <b>Streaming &amp; output</b>; a screen there
          has to follow the live output to show words. Every screen gets the visuals, phones and tablets used as screens too.
        </p>
      </Card>

      <Card title={`${name}: layers`} icon={Clapperboard}>
        <div className="flex flex-wrap gap-2">
          {deck.layers.map((l) => {
            const on = !out.layers || out.layers.includes(l.id);
            return (
              <label key={l.id} className="flex min-h-9 items-center gap-2 rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-3 text-sm">
                <input
                  type="checkbox"
                  checked={on}
                  onChange={(e) => {
                    const all = deck.layers.map((x) => x.id);
                    const cur = out.layers ?? all;
                    const next = e.target.checked ? [...cur, l.id] : cur.filter((id) => id !== l.id);
                    setOut({ layers: next.length === all.length ? null : next });
                  }}
                />
                {l.name}
              </label>
            );
          })}
        </div>
        {out.mode === "layer" && (
          <label className="mt-3 flex items-center gap-2 text-sm">
            The words mix in as
            <select
              value={out.wordsBlend}
              onChange={(e) => setOut({ wordsBlend: e.target.value as BlendMode })}
              className="rounded-md border border-[var(--v-border)] bg-[var(--v-surface-2)] px-2 py-1 text-xs text-[var(--v-text)]"
            >
              {BLEND_MODES.map((b) => (
                <option key={b.id} value={b.id}>{b.label}</option>
              ))}
            </select>
          </label>
        )}
      </Card>

      <Card title={`${name}: part of the picture`} icon={Crop}>
        <div className="flex flex-wrap gap-1.5">
          {CROPS.map((c) => {
            const on = JSON.stringify(c.crop) === JSON.stringify(out.crop);
            return (
              <button
                key={c.label}
                type="button"
                onClick={() => setOut({ crop: c.crop })}
                className={`min-h-7 rounded-md border px-2.5 text-[12px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--v-accent)] ${on ? "border-[var(--v-accent)] bg-[var(--v-accent-soft)] text-[var(--v-accent)]" : "border-[var(--v-border)] bg-[var(--v-surface-3)]"}`}
              >
                {c.label}
              </button>
            );
          })}
        </div>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {(["x", "y", "w", "h"] as const).map((k) => (
            <label key={k} className="text-[12px] text-[var(--v-text-faint)]">
              {{ x: "From the left", y: "From the top", w: "Width", h: "Height" }[k]} · <b className="tabular-nums text-[var(--v-text)]">{Math.round(out.crop[k])}%</b>
              <input
                type="range" min={k === "w" || k === "h" ? 5 : 0} max={100} step={0.5} value={out.crop[k]}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  const c = { ...out.crop, [k]: v };
                  c.w = Math.min(c.w, 100 - c.x);
                  c.h = Math.min(c.h, 100 - c.y);
                  c.x = Math.min(c.x, 100 - c.w);
                  c.y = Math.min(c.y, 100 - c.h);
                  setOut({ crop: c });
                }}
                className="w-full"
              />
            </label>
          ))}
        </div>
        <p className="mt-2 text-[12px] text-[var(--v-text-faint)]">
          For an LED wall driven by two or three outputs, give each screen its own part and the picture runs across them.
          The words and everything else on the screen are cropped the same way.
        </p>
      </Card>

      <Card title={`${name}: corners`} icon={Move}>
        <CornerEditor
          corners={out.corners}
          onChange={(corners, done) => setOut({ corners }, { save: done })}
          preview={
            <MappedOutput output={out}>
              <VisualsStage deck={deck} output={{ ...out, mode: "visuals" }} />
            </MappedOutput>
          }
        />
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setOut({ corners: SQUARE_CORNERS })}
            className="min-h-7 rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-2.5 text-[12px] hover:border-[var(--v-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--v-accent)]"
          >
            Square again
          </button>
          <span className="text-[12px] text-[var(--v-text-faint)]">
            Drag a corner to where the picture should end on the wall or screen. The projector shows it as you drag.
          </span>
        </div>
      </Card>
    </div>
  );
}

function CornerEditor({
  corners,
  onChange,
  preview,
}: {
  corners: VisualOutput["corners"];
  onChange: (c: VisualOutput["corners"], done: boolean) => void;
  preview: React.ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const dragging = useRef<number | null>(null);
  const latest = useRef(corners);
  latest.current = corners;

  const at = (e: React.PointerEvent): Point | null => {
    const r = box.current?.getBoundingClientRect();
    if (!r) return null;
    const x = ((e.clientX - r.left) / r.width) * 100;
    const y = ((e.clientY - r.top) / r.height) * 100;
    return { x: Math.round(Math.min(150, Math.max(-50, x)) * 10) / 10, y: Math.round(Math.min(150, Math.max(-50, y)) * 10) / 10 };
  };
  const move = (e: React.PointerEvent, done: boolean) => {
    const i = dragging.current;
    if (i === null) return;
    const p = at(e);
    if (!p) return;
    const next = [...latest.current] as VisualOutput["corners"];
    next[i] = p;
    onChange(next, done);
  };

  return (
    <div className="px-6 py-4">
      <div
        ref={box}
        className="relative aspect-video w-full max-w-xl touch-none select-none rounded-sm outline outline-1 outline-dashed outline-[var(--v-border)]"
        onPointerMove={(e) => move(e, false)}
        onPointerUp={(e) => {
          move(e, true);
          dragging.current = null;
        }}
      >
        <div className="absolute inset-0 overflow-hidden rounded-sm bg-black" style={{ containerType: "size" }}>
          {preview}
        </div>
        {corners.map((p, i) => (
          <span
            key={i}
            role="slider"
            aria-label={["Top-left corner", "Top-right corner", "Bottom-right corner", "Bottom-left corner"][i]}
            aria-valuetext={`${p.x}%, ${p.y}%`}
            tabIndex={0}
            onPointerDown={(e) => {
              dragging.current = i;
              (e.currentTarget.parentElement as HTMLElement).setPointerCapture(e.pointerId);
            }}
            onKeyDown={(e) => {
              const step = e.shiftKey ? 2 : 0.5;
              const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
              if (!d) return;
              e.preventDefault();
              const next = [...corners] as VisualOutput["corners"];
              next[i] = { x: p.x + d[0]!, y: p.y + d[1]! };
              onChange(next, true);
            }}
            className="absolute z-10 h-5 w-5 -translate-x-1/2 -translate-y-1/2 cursor-grab rounded-full border-2 border-white bg-[var(--v-accent)] shadow focus:outline-none focus:ring-2 focus:ring-white"
            style={{ left: `${p.x}%`, top: `${p.y}%` }}
          />
        ))}
      </div>
    </div>
  );
}

function Card({ title, icon: Icon, children }: { title: string; icon: typeof Monitor; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-[var(--v-border)] bg-[var(--v-surface-2)] p-4">
      <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold">
        <Icon className="h-4 w-4 text-[var(--v-accent)]" /> {title}
      </h3>
      {children}
    </section>
  );
}
