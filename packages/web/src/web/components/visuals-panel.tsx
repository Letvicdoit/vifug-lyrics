import { useEffect, useMemo, useRef, useState } from "react";
import {
  Eye, EyeOff, Mic, Piano, Plus, Square, Trash2, Wand2, X, Settings2, Image as ImageIcon, Film, Palette, Sparkles, Upload,
} from "lucide-react";
import { useVisualsEditor } from "../hooks/use-visuals";
import { visualsNow } from "../lib/visuals-bus";
import { useSettings } from "../hooks/use-settings";
import { uploadMediaFile, useMedia, type MediaItem } from "../hooks/use-media";
import { useQueryClient } from "@tanstack/react-query";
import {
  BLEND_MODES, DEFAULT_OUTPUT, EFFECTS, GENERATORS, OUTPUT_MODES, beatAt, beatMs, newEffect, newLayer, tapTempo, uid,
  type BlendMode, type Effect, type EffectType, type OutputMode, type VisualClip, type VisualDeck, type VisualLayer,
} from "../lib/visuals";
import { MAIN_SCREEN } from "../lib/screens";
import { getDesktopAPI, type DisplayInfo } from "../lib/desktop";
import { canUseExternalDisplay, showProjector } from "../lib/tablet-shell";
import { listenMidi, midiSupported } from "../lib/midi";
import { midiActionLabel, midiKey, midiLabel, midiTargets } from "../lib/visuals";
import { ClipView, VisualsStage } from "./visuals-stage";

/** What the effects editor is working on: a layer, or the whole mix. */
type FxTarget = { kind: "layer"; id: string } | { kind: "master" };

/**
 * The Visuals tab: a grid of clips in layers, fired by clicking, mixed with
 * blend modes and effects and driven by the beat.
 *
 * Rows are layers, top layer first, as they stack on screen. Columns are
 * slots: clicking a column's number fires that column on every layer at once,
 * which is how a whole look changes on a downbeat.
 */
export function VisualsPanel({ onOpenSettings, standalone }: {
  onOpenSettings?: () => void;
  /** Running as Vlume, maybe with no operator window: offer to open the screen output from here. */
  standalone?: boolean;
}) {
  const { deck, update } = useVisualsEditor();
  const settings = useSettings().data;
  const [fx, setFx] = useState<FxTarget>({ kind: "master" });
  const [selected, setSelected] = useState<{ layer: string; col: number } | null>(null);
  const [picking, setPicking] = useState<{ layer: string; col: number } | null>(null);

  const setLayer = (id: string, fn: (l: VisualLayer) => VisualLayer, opts?: { save?: boolean }) =>
    update((d) => ({ ...d, layers: d.layers.map((l) => (l.id === id ? fn(l) : l)) }), opts);

  const fire = (layerId: string, col: number) => {
    setLayer(layerId, (l) => (l.clips[col] ? { ...l, active: col } : l));
    setSelected({ layer: layerId, col });
  };
  const fireColumn = (col: number) =>
    update((d) => ({ ...d, layers: d.layers.map((l) => (l.clips[col] ? { ...l, active: col } : { ...l, active: null })) }));
  const stopAll = () => update((d) => ({ ...d, layers: d.layers.map((l) => ({ ...l, active: null })) }));

  const putClip = (layerId: string, col: number, clip: VisualClip | null) =>
    setLayer(layerId, (l) => {
      const clips = [...l.clips];
      clips[col] = clip;
      return { ...l, clips, active: !clip && l.active === col ? null : l.active };
    });

  // Drag a clip on to another cell to move it there (swapping with what was there).
  const drag = useRef<{ layer: string; col: number } | null>(null);
  const drop = (to: { layer: string; col: number }) => {
    const from = drag.current;
    drag.current = null;
    if (!from || (from.layer === to.layer && from.col === to.col)) return;
    update((d) => {
      const a = d.layers.find((l) => l.id === from.layer)?.clips[from.col] ?? null;
      const b = d.layers.find((l) => l.id === to.layer)?.clips[to.col] ?? null;
      return {
        ...d,
        layers: d.layers.map((l) => {
          if (l.id !== from.layer && l.id !== to.layer) return l;
          const clips = [...l.clips];
          if (l.id === from.layer) clips[from.col] = b;
          if (l.id === to.layer) clips[to.col] = a;
          const active = l.active !== null && !clips[l.active] ? null : l.active;
          return { ...l, clips, active };
        }),
      };
    });
  };

  const addLayer = () =>
    update((d) => ({ ...d, layers: [newLayer(`Layer ${d.layers.length + 1}`, d.columns), ...d.layers] }));
  const removeLayer = (id: string) => {
    const l = deck.layers.find((x) => x.id === id);
    const n = l?.clips.filter(Boolean).length ?? 0;
    if (n && !window.confirm(`Remove ${l!.name} and its ${n} clip${n === 1 ? "" : "s"}? This cannot be undone.`)) return;
    update((d) => ({ ...d, layers: d.layers.filter((l) => l.id !== id) }));
    if (fx.kind === "layer" && fx.id === id) setFx({ kind: "master" });
  };
  const addColumn = () =>
    update((d) => ({ ...d, columns: d.columns + 1, layers: d.layers.map((l) => ({ ...l, clips: [...l.clips, null] })) }));

  const fxEffects = fx.kind === "master" ? deck.master.effects : deck.layers.find((l) => l.id === fx.id)?.effects ?? [];
  const setFxEffects = (fn: (e: Effect[]) => Effect[], opts?: { save?: boolean }) =>
    fx.kind === "master"
      ? update((d) => ({ ...d, master: { ...d.master, effects: fn(d.master.effects) } }), opts)
      : setLayer(fx.id, (l) => ({ ...l, effects: fn(l.effects) }), opts);
  const fxName = fx.kind === "master" ? "the whole mix" : deck.layers.find((l) => l.id === fx.id)?.name ?? "";

  const screens = [{ id: MAIN_SCREEN, name: "Main screen" }, ...(settings?.screens ?? []).filter((s) => s.id !== MAIN_SCREEN)];
  const setMode = (screenId: string, mode: OutputMode) =>
    update((d) => ({
      ...d,
      outputs: { ...d.outputs, [screenId]: { ...(d.outputs[screenId] ?? DEFAULT_OUTPUT), mode } },
    }));

  const sel = selected ? deck.layers.find((l) => l.id === selected.layer) : null;
  const selClip = sel && selected ? sel.clips[selected.col] ?? null : null;

  return (
    <div className="v-scroll flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4 *:shrink-0">
      {/* Mix, tempo and master */}
      <div className="flex flex-wrap items-stretch gap-3">
        <div className="w-full max-w-[320px] shrink-0">
          <div className="relative aspect-video w-full overflow-hidden rounded-lg border border-[var(--v-border)] bg-black">
            <VisualsStage deck={deck} output={{ ...DEFAULT_OUTPUT, mode: "visuals" }} />
          </div>
          <p className="mt-1 text-[11px] text-[var(--v-text-faint)]">The mix, as a screen showing visuals draws it.</p>
        </div>
        <div className="flex min-w-[260px] flex-1 flex-col gap-3">
          <Tempo deck={deck} update={update} />
          <div className="rounded-lg border border-[var(--v-border)] bg-[var(--v-surface-2)] p-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--v-text-faint)]">Master</span>
              <label className="flex flex-1 items-center gap-2 text-[12px] text-[var(--v-text-faint)]">
                Opacity
                <input
                  type="range" min={0} max={100} value={deck.master.opacity} aria-label="Master opacity"
                  onChange={(e) => update((d) => ({ ...d, master: { ...d.master, opacity: Number(e.target.value) } }))}
                  className="min-w-24 flex-1"
                />
                <b className="w-8 text-right tabular-nums text-[var(--v-text)]">{deck.master.opacity}</b>
              </label>
              <PillButton active={fx.kind === "master"} onClick={() => setFx({ kind: "master" })}>
                <Wand2 className="h-3.5 w-3.5" /> Effects{deck.master.effects.length ? ` (${deck.master.effects.length})` : ""}
              </PillButton>
              <PillButton onClick={stopAll}>
                <Square className="h-3.5 w-3.5" /> Stop all
              </PillButton>
            </div>
          </div>
          <div className="rounded-lg border border-[var(--v-border)] bg-[var(--v-surface-2)] p-3">
            <div className="mb-2 flex items-center gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--v-text-faint)]">Screens</span>
              {onOpenSettings && (
                <button type="button" onClick={onOpenSettings} className="ml-auto flex items-center gap-1 text-[12px] text-[var(--v-accent)] hover:underline">
                  <Settings2 className="h-3.5 w-3.5" /> Layers and mapping per screen
                </button>
              )}
            </div>
            <ul className="space-y-1.5">
              {screens.map((sc) => (
                <li key={sc.id} className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="min-w-28 font-medium">{sc.name}</span>
                  <select
                    value={(deck.outputs[sc.id] ?? DEFAULT_OUTPUT).mode}
                    onChange={(e) => setMode(sc.id, e.target.value as OutputMode)}
                    aria-label={`What ${sc.name} shows`}
                    className="flex-1 rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-2 py-1 text-xs text-[var(--v-text)]"
                  >
                    {OUTPUT_MODES.map((m) => (
                      <option key={m.id} value={m.id}>{m.label}</option>
                    ))}
                  </select>
                </li>
              ))}
            </ul>
            {standalone && (
              <OutputControl
                onOpen={() => {
                  // Opened from Vlume to show visuals: a main screen still on words
                  // only would open showing no visuals at all.
                  if ((deck.outputs[MAIN_SCREEN] ?? DEFAULT_OUTPUT).mode === "words") setMode(MAIN_SCREEN, "visuals");
                }}
              />
            )}
            {screens.every((sc) => (deck.outputs[sc.id] ?? DEFAULT_OUTPUT).mode === "words") && (
              <p className="mt-2 text-[12px] text-[var(--v-text-faint)]">
                Every screen shows words only, so the visuals are not on any screen yet. Choose what a screen shows above.
              </p>
            )}
          </div>
        </div>
      </div>

      {/* The grid */}
      <div className="v-scroll overflow-x-auto rounded-lg border border-[var(--v-border)] bg-[var(--v-surface-2)]">
        <table className="border-separate border-spacing-1 p-1">
          <thead>
            <tr>
              <th className="sticky left-0 z-10 bg-[var(--v-surface-2)] px-2 text-left text-[11px] font-semibold uppercase tracking-wide text-[var(--v-text-faint)]">
                Layers
              </th>
              <th><span className="sr-only">Layer controls</span></th>
              {Array.from({ length: deck.columns }, (_, c) => (
                <th key={c}>
                  <button
                    type="button"
                    onClick={() => fireColumn(c)}
                    title="Play this column on every layer"
                    aria-label={`Play column ${c + 1}`}
                    className="min-h-7 w-full rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] text-[11px] font-semibold tabular-nums text-[var(--v-text-dim)] hover:border-[var(--v-accent)] hover:text-[var(--v-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--v-accent)]"
                  >
                    {c + 1}
                  </button>
                </th>
              ))}
              <th>
                <button type="button" onClick={addColumn} title="Add a column" aria-label="Add a column" className="grid h-7 w-7 place-items-center rounded-md text-[var(--v-text-faint)] hover:bg-[var(--v-surface-3)] hover:text-[var(--v-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--v-accent)]">
                  <Plus className="h-4 w-4" />
                </button>
              </th>
            </tr>
          </thead>
          <tbody>
            {deck.layers.map((l) => (
              <tr key={l.id}>
                <td className="sticky left-0 z-10 bg-[var(--v-surface-2)] align-top">
                  <LayerHead
                    layer={l}
                    fxActive={fx.kind === "layer" && fx.id === l.id}
                    onFx={() => setFx({ kind: "layer", id: l.id })}
                    onChange={(fn, opts) => setLayer(l.id, fn, opts)}
                    onRemove={deck.layers.length > 1 ? () => removeLayer(l.id) : undefined}
                  />
                </td>
                <td className="align-middle">
                  <button
                    type="button"
                    onClick={() => setLayer(l.id, (x) => ({ ...x, active: null }))}
                    title={`Stop ${l.name}`}
                    aria-label={`Stop ${l.name}`}
                    className={`grid h-[92px] w-7 place-items-center rounded-md border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--v-accent)] ${l.active === null ? "border-[var(--v-border)] text-[var(--v-text-faint)]" : "border-red-500/50 text-red-400 hover:bg-red-500/10"}`}
                  >
                    <X className="h-4 w-4" />
                  </button>
                </td>
                {l.clips.map((clip, c) => (
                  <td key={c}>
                    <Cell
                      clip={clip}
                      playing={l.active === c}
                      selected={selected?.layer === l.id && selected.col === c}
                      onClick={() => (clip ? fire(l.id, c) : setPicking({ layer: l.id, col: c }))}
                      onDragStart={() => (drag.current = { layer: l.id, col: c })}
                      onDrop={() => drop({ layer: l.id, col: c })}
                    />
                  </td>
                ))}
                <td />
              </tr>
            ))}
          </tbody>
        </table>
        <div className="flex items-center gap-2 border-t border-[var(--v-border)] px-3 py-2 text-[12px] text-[var(--v-text-faint)]">
          <button type="button" onClick={addLayer} className="flex items-center gap-1 text-[var(--v-accent)] hover:underline">
            <Plus className="h-3.5 w-3.5" /> Add a layer
          </button>
          <span className="ml-auto">Click a clip to play it · click an empty cell to add one · drag clips to move them</span>
        </div>
      </div>

      {/* The clip that was clicked */}
      {sel && selClip && selected && (
        <ClipInspector
          clip={selClip}
          layerName={sel.name}
          onChange={(c) => putClip(sel.id, selected.col, c)}
          onReplace={() => setPicking(selected)}
          onMove={(by) => {
            const to = selected.col + by;
            if (to < 0 || to >= deck.columns) return;
            drag.current = selected;
            drop({ layer: selected.layer, col: to });
            setSelected({ layer: selected.layer, col: to });
          }}
          onRemove={() => {
            putClip(sel.id, selected.col, null);
            setSelected(null);
          }}
        />
      )}

      <EffectsEditor
        name={fxName}
        effects={fxEffects}
        onChange={setFxEffects}
      />

      <MidiCard deck={deck} update={update} />

      {picking && (
        <ClipPicker
          onClose={() => setPicking(null)}
          onPick={(clip) => {
            putClip(picking.layer, picking.col, clip);
            setSelected(picking);
            setPicking(null);
          }}
        />
      )}
    </div>
  );
}

function PillButton({ active, onClick, label, children }: { active?: boolean; onClick: () => void; label?: string; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-pressed={active}
      className={`flex min-h-8 items-center gap-1.5 rounded-md border px-2.5 text-[12px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--v-accent)] ${
        active
          ? "border-[var(--v-accent)] bg-[var(--v-accent-soft)] text-[var(--v-accent)]"
          : "border-[var(--v-border)] bg-[var(--v-surface-3)] text-[var(--v-text-dim)] hover:border-[var(--v-accent)]"
      }`}
    >
      {children}
    </button>
  );
}

/** Tempo: tap it, hear it through the microphone, or type it; and nudge the downbeat. */
function Tempo({ deck, update }: { deck: VisualDeck; update: ReturnType<typeof useVisualsEditor>["update"] }) {
  const taps = useRef<number[]>([]);
  const light = useRef<HTMLSpanElement>(null);
  const tempo = useRef(deck);
  tempo.current = deck;

  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const { phase } = beatAt(tempo.current, visualsNow());
      if (light.current) light.current.style.opacity = phase < 0.2 ? "1" : "0.18";
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  const tap = () => {
    const now = visualsNow();
    taps.current = [...taps.current.slice(-15), now];
    const bpm = tapTempo(taps.current);
    // Every tap is also a beat, so the pulse lands where the hand does.
    update((d) => ({ ...d, bpm: bpm ?? d.bpm, beatAnchor: now, beatSource: "tap" }), { save: bpm !== null });
  };
  const setBpm = (bpm: number) => update((d) => ({ ...d, bpm: Math.min(240, Math.max(40, Math.round(bpm * 10) / 10)) }));

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[var(--v-border)] bg-[var(--v-surface-2)] p-3">
      <span ref={light} aria-hidden className="h-3 w-3 rounded-full bg-[var(--v-accent)] shadow-[0_0_10px_var(--v-accent)]" />
      <label className="flex items-center gap-1 text-[12px] text-[var(--v-text-faint)]">
        <input
          type="number" min={40} max={240} step={0.1} value={deck.bpm} aria-label="Beats per minute"
          onChange={(e) => setBpm(Number(e.target.value) || 120)}
          className="w-20 rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-2 py-1 text-sm font-semibold tabular-nums text-[var(--v-text)]"
        />
        BPM
      </label>
      <button
        type="button"
        onClick={tap}
        className="min-h-9 rounded-md bg-[var(--v-accent)] px-5 text-sm font-semibold text-black transition-transform active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
      >
        Tap
      </button>
      <PillButton label="÷2 Halve the tempo" onClick={() => setBpm(deck.bpm / 2)}>÷2</PillButton>
      <PillButton label="×2 Double the tempo" onClick={() => setBpm(deck.bpm * 2)}>×2</PillButton>
      <PillButton onClick={() => update((d) => ({ ...d, beatAnchor: visualsNow() }), { save: false })}>
        Beat 1 now
      </PillButton>
      <PillButton
        active={deck.beatSource === "mic"}
        onClick={() => update((d) => ({ ...d, beatSource: d.beatSource === "mic" ? "tap" : "mic" }))}
      >
        <Mic className="h-3.5 w-3.5" /> {deck.beatSource === "mic" ? "Following the music" : "Follow the music"}
      </PillButton>
      <span className="w-full text-[11px] text-[var(--v-text-faint)]">
        {deck.beatSource === "mic"
          ? "Listening to the microphone for the beat (Settings › Audio chooses which one). Tap to take over."
          : `One beat every ${(beatMs(deck.bpm) / 1000).toFixed(2)}s. Tap along four times to set it.`}
      </span>
    </div>
  );
}

function LayerHead({
  layer: l,
  fxActive,
  onFx,
  onChange,
  onRemove,
}: {
  layer: VisualLayer;
  fxActive: boolean;
  onFx: () => void;
  onChange: (fn: (l: VisualLayer) => VisualLayer, opts?: { save?: boolean }) => void;
  onRemove?: () => void;
}) {
  return (
    <div className={`w-56 rounded-md border p-2 ${l.hidden ? "border-[var(--v-border)] opacity-60" : "border-[var(--v-border)]"} bg-[var(--v-surface-3)]`}>
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => onChange((x) => ({ ...x, hidden: !x.hidden }))}
          aria-label={l.hidden ? `Show ${l.name}` : `Hide ${l.name}`}
          title={l.hidden ? "Hidden: not in the mix" : "In the mix"}
          className="grid h-7 w-7 shrink-0 place-items-center rounded text-[var(--v-text-dim)] hover:bg-[var(--v-surface-2)] hover:text-[var(--v-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--v-accent)]"
        >
          {l.hidden ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
        </button>
        <input
          value={l.name}
          onChange={(e) => onChange((x) => ({ ...x, name: e.target.value }))}
          aria-label="Layer name"
          className="min-w-0 flex-1 rounded bg-transparent px-1 text-[13px] font-semibold focus:bg-[var(--v-surface-2)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--v-accent)]"
        />
        <button
          type="button"
          onClick={onFx}
          title="Effects on this layer"
          className={`flex h-7 items-center gap-0.5 rounded px-1.5 text-[11px] tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--v-accent)] ${fxActive ? "bg-[var(--v-accent-soft)] text-[var(--v-accent)]" : "text-[var(--v-text-dim)] hover:text-[var(--v-text)]"}`}
        >
          <Wand2 className="h-3 w-3" /> {l.effects.length || "FX"}
        </button>
        {onRemove && (
          <button type="button" onClick={onRemove} aria-label={`Remove ${l.name}`} className="grid h-7 w-7 shrink-0 place-items-center rounded text-[var(--v-text-faint)] hover:bg-red-500/10 hover:text-red-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--v-accent)]">
            <Trash2 className="h-3 w-3" />
          </button>
        )}
      </div>
      <div className="mt-1 flex items-center gap-1.5">
        <input
          type="range" min={0} max={100} value={l.opacity} aria-label={`${l.name} opacity`}
          onChange={(e) => onChange((x) => ({ ...x, opacity: Number(e.target.value) }))}
          className="min-w-0 flex-1"
        />
        <select
          value={l.fadeMs}
          onChange={(e) => onChange((x) => ({ ...x, fadeMs: Number(e.target.value) }))}
          aria-label={`${l.name} fade time`}
          title="How long one clip takes to fade into the next"
          className="rounded border border-[var(--v-border)] bg-[var(--v-surface-2)] px-1 py-1 text-[11px] tabular-nums text-[var(--v-text)]"
        >
          {[0, 150, 300, 600, 1000, 2000, 4000].map((ms) => (
            <option key={ms} value={ms}>{ms ? `Fade ${ms / 1000}s` : "Cut"}</option>
          ))}
          {![0, 150, 300, 600, 1000, 2000, 4000].includes(l.fadeMs) && <option value={l.fadeMs}>Fade {(l.fadeMs / 1000).toFixed(1)}s</option>}
        </select>
      </div>
      <div className="mt-1 flex gap-1">
        <select
          value={l.blend}
          onChange={(e) => onChange((x) => ({ ...x, blend: e.target.value as BlendMode }))}
          aria-label={`${l.name} blend mode`}
          title="How this layer mixes with the layers under it"
          className="min-w-0 flex-1 rounded border border-[var(--v-border)] bg-[var(--v-surface-2)] px-1 py-1 text-[11px] text-[var(--v-text)]"
        >
          {BLEND_MODES.map((b) => (
            <option key={b.id} value={b.id}>{b.label}</option>
          ))}
        </select>
        <select
          value={l.auto ? `${l.auto.order}:${l.auto.every}` : ""}
          onChange={(e) => {
            const v = e.target.value;
            if (!v) return onChange((x) => ({ ...x, auto: null }));
            const [order, every] = v.split(":");
            onChange((x) => ({ ...x, auto: { order: order as "next" | "random", every: Number(every) } }));
          }}
          aria-label={`${l.name} autopilot`}
          title="Change clip by itself on the beat"
          className="min-w-0 flex-1 rounded border border-[var(--v-border)] bg-[var(--v-surface-2)] px-1 py-1 text-[11px] text-[var(--v-text)]"
        >
          <option value="">Autopilot off</option>
          {[1, 2, 4, 8, 16, 32].map((n) => (
            <option key={`n${n}`} value={`next:${n}`}>Next every {n} beat{n > 1 ? "s" : ""}</option>
          ))}
          {[4, 8, 16, 32].map((n) => (
            <option key={`r${n}`} value={`random:${n}`}>Random every {n} beats</option>
          ))}
        </select>
      </div>
    </div>
  );
}

function Cell({
  clip,
  playing,
  selected,
  onClick,
  onDragStart,
  onDrop,
}: {
  clip: VisualClip | null;
  playing: boolean;
  selected: boolean;
  onClick: () => void;
  onDragStart: () => void;
  onDrop: () => void;
}) {
  const [over, setOver] = useState(false);
  return (
    <button
      type="button"
      onClick={onClick}
      draggable={!!clip}
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = "move";
        onDragStart();
      }}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        onDrop();
      }}
      aria-label={clip ? `${playing ? "Playing: " : "Play "}${clip.name}` : "Add a clip here"}
      aria-pressed={clip ? playing : undefined}
      className={`relative block h-[92px] w-[148px] overflow-hidden rounded-md border-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--v-accent)] ${
        playing
          ? "border-[var(--v-accent)] shadow-[0_0_0_1px_var(--v-accent)]"
          : selected
            ? "border-[var(--v-text-dim)]"
            : over
              ? "border-[var(--v-accent)] border-dashed"
              : clip
                ? "border-transparent hover:border-[var(--v-border)]"
                : "border-dashed border-[var(--v-border)] hover:border-[var(--v-accent)]"
      } ${clip ? "bg-black" : "bg-[var(--v-surface-3)]"}`}
    >
      {clip ? (
        <>
          <div className="pointer-events-none absolute inset-0" style={{ containerType: "size" }}>
            <ClipView clip={clip} still={!playing} />
          </div>
          <span className="absolute inset-x-0 bottom-0 truncate bg-black/70 px-1 text-[11px] font-medium text-white">{clip.name}</span>
          {playing && <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-[var(--v-accent)]" />}
        </>
      ) : (
        <span className="grid h-full place-items-center text-[var(--v-text-faint)]">
          <Plus className="h-4 w-4" />
        </span>
      )}
    </button>
  );
}

function ClipInspector({
  clip,
  layerName,
  onChange,
  onReplace,
  onRemove,
  onMove,
}: {
  clip: VisualClip;
  layerName: string;
  onChange: (c: VisualClip) => void;
  onReplace: () => void;
  onRemove: () => void;
  onMove: (by: -1 | 1) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg border border-[var(--v-border)] bg-[var(--v-surface-2)] p-3 text-sm">
      <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--v-text-faint)]">Clip on {layerName}</span>
      <input
        value={clip.name}
        onChange={(e) => onChange({ ...clip, name: e.target.value })}
        aria-label="Clip name"
        className="w-44 rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-2 py-1 text-sm"
      />
      {clip.kind === "video" && (
        <label className="flex items-center gap-2 text-[12px] text-[var(--v-text-faint)]">
          Speed
          <input
            type="range" min={0.25} max={2} step={0.05} value={clip.speed ?? 1} aria-label="Playback speed"
            onChange={(e) => onChange({ ...clip, speed: Number(e.target.value) })}
          />
          <b className="w-10 tabular-nums text-[var(--v-text)]">{(clip.speed ?? 1).toFixed(2)}×</b>
        </label>
      )}
      {(clip.kind === "generator" || clip.kind === "color") && (
        <label className="flex items-center gap-2 text-[12px] text-[var(--v-text-faint)]">
          Colour
          <input
            type="color"
            value={clip.kind === "color" ? clip.src : clip.color ?? "#7c3aed"}
            onChange={(e) => onChange(clip.kind === "color" ? { ...clip, src: e.target.value } : { ...clip, color: e.target.value })}
            aria-label="Colour"
            className="h-7 w-10 rounded border border-[var(--v-border)] bg-transparent"
          />
        </label>
      )}
      <div className="ml-auto flex gap-2">
        <PillButton label="Move clip one column left" onClick={() => onMove(-1)}>←</PillButton>
        <PillButton label="Move clip one column right" onClick={() => onMove(1)}>→</PillButton>
        <PillButton onClick={onReplace}>Replace…</PillButton>
        <PillButton onClick={onRemove}>
          <Trash2 className="h-3.5 w-3.5" /> Remove
        </PillButton>
      </div>
    </div>
  );
}

function EffectsEditor({
  name,
  effects,
  onChange,
}: {
  name: string;
  effects: Effect[];
  onChange: (fn: (e: Effect[]) => Effect[], opts?: { save?: boolean }) => void;
}) {
  const set = (id: string, patch: Partial<Effect>) => onChange((list) => list.map((e) => (e.id === id ? { ...e, ...patch } : e)));
  return (
    <div className="rounded-lg border border-[var(--v-border)] bg-[var(--v-surface-2)] p-3">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <Wand2 className="h-4 w-4 text-[var(--v-accent)]" />
        <span className="text-sm font-semibold">Effects on {name}</span>
        <select
          value=""
          onChange={(e) => e.target.value && onChange((list) => [...list, newEffect(e.target.value as EffectType)])}
          aria-label="Add an effect"
          className="ml-auto rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-2 py-1 text-xs text-[var(--v-text)]"
        >
          <option value="">+ Add an effect…</option>
          {EFFECTS.map((e) => (
            <option key={e.id} value={e.id}>{e.label}</option>
          ))}
        </select>
      </div>
      {!effects.length ? (
        <p className="text-[12px] text-[var(--v-text-faint)]">
          None yet. Effects stack in order: Zoom, Flash and Strobe set to <b>Beat</b> move with the tempo above. Choose a layer's
          <b> FX</b> button to put effects on one layer only.
        </p>
      ) : (
        <ul className="space-y-1.5">
          {effects.map((e) => {
            const info = EFFECTS.find((x) => x.id === e.type)!;
            const structural = e.type === "mirror" || e.type === "kaleido";
            return (
              <li key={e.id} className={`flex flex-wrap items-center gap-2 rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-2 py-1.5 ${e.on ? "" : "opacity-55"}`}>
                <label className="flex w-36 items-center gap-2 text-sm" title={info.hint}>
                  <input type="checkbox" checked={e.on} onChange={(ev) => set(e.id, { on: ev.target.checked })} aria-label={`${info.label} on`} />
                  {info.label}
                </label>
                {!structural && (
                  <input
                    type="range" min={0} max={100} value={e.amount} aria-label={`${info.label} amount`}
                    onChange={(ev) => set(e.id, { amount: Number(ev.target.value) })}
                    className="min-w-28 flex-1"
                  />
                )}
                {structural && <span className="flex-1 text-[12px] text-[var(--v-text-faint)]">{info.hint}</span>}
                {!structural && (
                  <button
                    type="button"
                    onClick={() => set(e.id, { beat: !e.beat })}
                    aria-pressed={e.beat}
                    title="Move with the beat"
                    className={`min-h-7 rounded px-2.5 text-[11px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--v-accent)] ${e.beat ? "bg-[var(--v-accent)] text-black" : "border border-[var(--v-border)] text-[var(--v-text-dim)]"}`}
                  >
                    Beat
                  </button>
                )}
                <button type="button" onClick={() => onChange((list) => list.filter((x) => x.id !== e.id))} aria-label={`Remove ${info.label}`} className="grid h-7 w-7 shrink-0 place-items-center rounded text-[var(--v-text-faint)] hover:bg-red-500/10 hover:text-red-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--v-accent)]">
                  <X className="h-3.5 w-3.5" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** Choose what goes in a cell: the media library, a built-in moving background, or a colour. */
function ClipPicker({ onClose, onPick }: { onClose: () => void; onPick: (c: VisualClip) => void }) {
  const media = useMedia();
  const qc = useQueryClient();
  const [tab, setTab] = useState<"library" | "builtin">("library");
  const [busy, setBusy] = useState(false);
  const [color, setColor] = useState("#1e40af");
  const fileRef = useRef<HTMLInputElement>(null);
  const items = useMemo(() => (media.data ?? []).filter((m) => m.type === "image" || m.type === "video"), [media.data]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const fromMedia = (m: MediaItem): VisualClip => ({
    id: uid("c"),
    name: (m.name ?? m.uri.split("/").pop() ?? "Clip").replace(/\.[a-z0-9]+$/i, "").slice(0, 40),
    kind: m.type === "video" ? "video" : "image",
    src: m.url,
  });

  const upload = async (files: FileList | null) => {
    const f = files?.[0];
    if (!f) return;
    setBusy(true);
    try {
      const m = await uploadMediaFile(f);
      await qc.invalidateQueries({ queryKey: ["media"] });
      onPick({ ...fromMedia(m), name: f.name.replace(/\.[a-z0-9]+$/i, "").slice(0, 40) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[80] grid place-items-center bg-black/60 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Add a clip"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-[var(--v-border)] bg-[var(--v-surface)] shadow-2xl"
      >
        <div className="flex items-center gap-2 border-b border-[var(--v-border)] px-4 py-3">
          <span className="font-semibold">Add a clip</span>
          <div className="ml-4 flex gap-1">
            <PillButton active={tab === "library"} onClick={() => setTab("library")}>
              <Film className="h-3.5 w-3.5" /> Your media
            </PillButton>
            <PillButton active={tab === "builtin"} onClick={() => setTab("builtin")}>
              <Sparkles className="h-3.5 w-3.5" /> Built in
            </PillButton>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="ml-auto grid h-8 w-8 place-items-center rounded text-[var(--v-text-faint)] hover:bg-[var(--v-surface-3)] hover:text-[var(--v-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--v-accent)]">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="v-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain p-4">
          {tab === "library" ? (
            <>
              <div className="mb-3 flex items-center gap-2">
                <PillButton onClick={() => fileRef.current?.click()}>
                  <Upload className="h-3.5 w-3.5" /> {busy ? "Adding…" : "Add a video or picture…"}
                </PillButton>
                <input ref={fileRef} type="file" accept="video/*,image/*" className="hidden" onChange={(e) => void upload(e.target.files)} />
                <span className="text-[12px] text-[var(--v-text-faint)]">Videos loop silently. Anything in Media is here too.</span>
              </div>
              {!items.length ? (
                <p className="text-sm text-[var(--v-text-faint)]">
                  No videos or pictures yet. Add one above, or choose a built-in moving background.
                </p>
              ) : (
                <div className="grid grid-cols-[repeat(auto-fill,minmax(140px,1fr))] gap-2">
                  {items.map((m) => {
                    const c = fromMedia(m);
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => onPick(c)}
                        className="group relative aspect-video overflow-hidden rounded-md border border-[var(--v-border)] bg-black hover:border-[var(--v-accent)]"
                      >
                        <div className="pointer-events-none absolute inset-0">
                          <ClipView clip={c} still />
                        </div>
                        <span className="absolute inset-x-0 bottom-0 flex items-center gap-1 truncate bg-black/65 px-1.5 py-0.5 text-[11px] text-white">
                          {m.type === "video" ? <Film className="h-3 w-3" /> : <ImageIcon className="h-3 w-3" />} {c.name}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </>
          ) : (
            <>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(140px,1fr))] gap-2">
                {GENERATORS.map((g) => {
                  const c: VisualClip = { id: uid("c"), name: g.label, kind: "generator", src: g.id, color: g.color };
                  return (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => onPick(c)}
                      className="relative aspect-video overflow-hidden rounded-md border border-[var(--v-border)] bg-black hover:border-[var(--v-accent)]"
                    >
                      <div className="pointer-events-none absolute inset-0" style={{ containerType: "size" }}>
                        <ClipView clip={c} />
                      </div>
                      <span className="absolute inset-x-0 bottom-0 bg-black/65 px-1.5 py-0.5 text-[11px] text-white">{g.label}</span>
                    </button>
                  );
                })}
              </div>
              <div className="mt-4 flex items-center gap-2 border-t border-[var(--v-border)] pt-3 text-sm">
                <Palette className="h-4 w-4 text-[var(--v-text-faint)]" /> A plain colour
                <input type="color" value={color} onChange={(e) => setColor(e.target.value)} aria-label="Colour" className="h-8 w-12 rounded border border-[var(--v-border)] bg-transparent" />
                <PillButton onClick={() => onPick({ id: uid("c"), name: "Colour", kind: "color", src: color })}>Add colour</PillButton>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * MIDI: link a pad, key, knob or fader on a controller to something here.
 * Choose what it should do, press Learn, then press or move the control.
 */
function MidiCard({ deck, update }: { deck: VisualDeck; update: ReturnType<typeof useVisualsEditor>["update"] }) {
  const targets = useMemo(() => midiTargets(deck), [deck]);
  const [target, setTarget] = useState(0);
  const [learning, setLearning] = useState(false);
  const [devices, setDevices] = useState<string[] | null>(null);
  const [last, setLast] = useState<string>("");
  const learnRef = useRef(false);
  learnRef.current = learning;
  const targetRef = useRef(targets[target]);
  targetRef.current = targets[target];
  const supported = midiSupported();
  const [open, setOpen] = useState(deck.midi.length > 0);

  useEffect(() => {
    if (!supported || !open) return;
    return listenMidi(
      (m) => {
        const key = midiKey(m);
        setLast(midiLabel(key));
        if (!learnRef.current || !targetRef.current) return;
        // A knob or fader sends a stream of values; one is enough to learn it.
        const action = targetRef.current.action;
        update((d) => ({ ...d, midi: [...d.midi.filter((x) => x.key !== key), { key, action }] }));
        setLearning(false);
      },
      setDevices,
    );
  }, [supported, open, update]);

  useEffect(() => {
    if (!learning) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setLearning(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [learning]);

  return (
    <div className="rounded-lg border border-[var(--v-border)] bg-[var(--v-surface-2)] p-3">
      <div className="flex flex-wrap items-center gap-2">
        <Piano className="h-4 w-4 text-[var(--v-accent)]" aria-hidden />
        <span className="text-sm font-semibold">MIDI controller</span>
        {open && devices && (
          <span className="text-[12px] text-[var(--v-text-faint)]">
            {devices.length ? `Connected: ${devices.join(", ")}` : "No MIDI device found. Plug one in; it is picked up straight away."}
          </span>
        )}
        <PillButton active={open} onClick={() => setOpen((o) => !o)}>
          {open ? "Hide" : deck.midi.length ? `Show (${deck.midi.length} linked)` : "Set up"}
        </PillButton>
      </div>
      {open && !supported && (
        <p className="mt-2 text-[12px] text-[var(--v-text-faint)]">
          This browser has no MIDI. Use the Vifug desktop app, Chrome or Edge.
        </p>
      )}
      {open && supported && (
        <>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <select
              value={target}
              onChange={(e) => setTarget(Number(e.target.value))}
              aria-label="What the control should do"
              className="min-w-0 flex-1 rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-2 py-1.5 text-xs text-[var(--v-text)]"
            >
              {targets.map((t, i) => (
                <option key={i} value={i}>{t.label}</option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setLearning((l) => !l)}
              aria-pressed={learning}
              className={`min-h-8 rounded-md px-3 text-[12px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--v-accent)] ${
                learning ? "animate-pulse bg-amber-400 text-black" : "bg-[var(--v-accent)] text-black"
              }`}
            >
              {learning ? "Press or move a control… (Esc to cancel)" : "Learn"}
            </button>
          </div>
          <p className="mt-1 text-[11px] text-[var(--v-text-faint)]" aria-live="polite">
            {last ? `Last control heard: ${last}` : "Pads and keys fire; knobs and faders set levels and effect amounts."}
          </p>
          {deck.midi.length > 0 && (
            <ul className="mt-2 space-y-1">
              {deck.midi.map((m) => {
                const label = midiActionLabel(deck, m.action);
                return (
                  <li key={m.key} className="flex items-center gap-2 rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-2 py-1 text-[12px]">
                    <span className="w-44 shrink-0 font-medium tabular-nums">{midiLabel(m.key)}</span>
                    <span className={`min-w-0 flex-1 truncate ${label ? "" : "text-amber-300"}`}>{label ?? "Its layer or effect has been removed"}</span>
                    <button
                      type="button"
                      onClick={() => update((d) => ({ ...d, midi: d.midi.filter((x) => x.key !== m.key) }))}
                      aria-label={`Unlink ${midiLabel(m.key)}`}
                      className="grid h-7 w-7 place-items-center rounded text-[var(--v-text-faint)] hover:bg-red-500/10 hover:text-red-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--v-accent)]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

/**
 * Vlume on its own: put the main screen on a projector or monitor without the
 * operator window. In the desktop app it opens Vifug's own projector window on
 * the chosen display; in a browser it opens the output in a window to drag to
 * the projector. Either way it is Vifug's main screen, so Vifug, VLyrics and
 * Vlume all drive the same picture.
 */
function OutputControl({ onOpen }: { onOpen: () => void }) {
  const desktop = getDesktopAPI();
  const [displays, setDisplays] = useState<DisplayInfo[]>([]);
  const [displayId, setDisplayId] = useState<number | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!desktop) return;
    const take = (list: DisplayInfo[]) => {
      setDisplays(list);
      // A second screen if there is one: that is where a projector is.
      setDisplayId((cur) => (cur != null && list.some((d) => d.id === cur) ? cur : (list.find((d) => !d.isPrimary) ?? list[0])?.id ?? null));
    };
    void desktop.listDisplays().then(take).catch(() => {});
    void desktop.projectorStatus({ screenId: MAIN_SCREEN }).then((s) => setOpen(s.open)).catch(() => {});
    const offDisplays = desktop.onDisplaysChanged(take);
    const offState = desktop.onProjectorState((s) => {
      if (!s.screenId || s.screenId === MAIN_SCREEN) setOpen(s.open);
    });
    return () => {
      offDisplays();
      offState();
    };
  }, [desktop]);

  const show = async () => {
    onOpen();
    if (desktop) {
      const r = await desktop.openProjector({ displayId: displayId ?? undefined, fullscreen: true, screenId: MAIN_SCREEN });
      setOpen(r.ok);
    } else if (canUseExternalDisplay()) {
      // The tablet and phone app: the screen plugged in by HDMI, USB-C or cast.
      setOpen(await showProjector());
    } else {
      window.open(`${location.origin}${location.pathname}#/projector`, "vifug-projector", "popup,width=960,height=540");
      setOpen(true);
    }
  };

  return (
    <div className="mt-3 border-t border-[var(--v-border)] pt-3">
      <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--v-text-faint)]">Show on a screen</p>
      <div className="flex flex-wrap items-center gap-2">
        {desktop && displays.length > 0 && (
          <select
            value={displayId ?? ""}
            onChange={(e) => setDisplayId(Number(e.target.value))}
            aria-label="Which screen or projector"
            className="min-w-0 flex-1 rounded-md border border-[var(--v-border)] bg-[var(--v-surface-3)] px-2 py-1 text-xs text-[var(--v-text)]"
          >
            {displays.map((d) => (
              <option key={d.id} value={d.id}>
                {d.label || `Display ${d.id}`} · {d.size.width}×{d.size.height}{d.isPrimary ? " (this screen)" : ""}
              </option>
            ))}
          </select>
        )}
        <button
          type="button"
          onClick={() => void show()}
          className="min-h-8 rounded-md bg-[var(--v-accent)] px-3 text-[12px] font-semibold text-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          {open ? "Show again" : desktop || canUseExternalDisplay() ? "Show on the projector" : "Open the output"}
        </button>
        {desktop && open && (
          <button
            type="button"
            onClick={() => void desktop.closeProjector({ screenId: MAIN_SCREEN }).then(() => setOpen(false))}
            className="min-h-8 rounded-md border border-[var(--v-border)] px-3 text-[12px] text-[var(--v-text-dim)] hover:text-[var(--v-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--v-accent)]"
          >
            Close it
          </button>
        )}
      </div>
      <p className="mt-1.5 text-[11px] text-[var(--v-text-faint)]">
        {desktop
          ? "Vifug's main screen, full screen on that display. Vifug and VLyrics send to the same screen, so words and visuals mix as chosen above."
          : "Drag the window onto the projector and press F for full screen. Phones and TVs can open the same output from Vifug's address."}
      </p>
    </div>
  );
}
