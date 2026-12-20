/**
 * Visuals: a live video mixer for the screens.
 *
 * A grid of clips (videos, pictures, built-in moving backgrounds) in layers
 * stacked on top of each other. Clicking a cell plays that clip on its layer;
 * each layer has its own opacity, blend mode and effects, and the whole mix has
 * effects of its own. Everything can move on the beat: a tempo tapped in or
 * heard through the microphone drives pulsing effects and can change clips by
 * itself every few beats.
 *
 * Each screen decides what it shows (VisualOutput): the words alone, the
 * visuals alone, the visuals behind the words, or the words mixed in as one
 * more layer. A screen can also show only part of the mix and have its picture
 * warped by dragging its corners, for LED walls and projection on to something
 * that is not a flat, square-on screen.
 *
 * This file is the model and the arithmetic, with no React in it, so that the
 * operator's panel, every projector and the tests agree on one set of rules.
 */

export type BlendMode =
  | "normal" | "screen" | "add" | "multiply" | "overlay" | "lighten" | "darken" | "difference" | "exclusion";

export const BLEND_MODES: { id: BlendMode; label: string }[] = [
  { id: "normal", label: "Normal" },
  { id: "screen", label: "Screen" },
  { id: "add", label: "Add" },
  { id: "multiply", label: "Multiply" },
  { id: "overlay", label: "Overlay" },
  { id: "lighten", label: "Lighten" },
  { id: "darken", label: "Darken" },
  { id: "difference", label: "Difference" },
  { id: "exclusion", label: "Exclusion" },
];

/** The CSS mix-blend-mode for a blend mode. */
export function blendCss(b: BlendMode | undefined): string {
  if (!b || b === "normal") return "normal";
  if (b === "add") return "plus-lighter";
  return b;
}

/** Moving backgrounds built in, drawn with CSS so they cost nothing to ship. */
export type GeneratorId = "aurora" | "tunnel" | "stripes" | "rings" | "plasma" | "starfield";

export const GENERATORS: { id: GeneratorId; label: string; color: string }[] = [
  { id: "aurora", label: "Aurora", color: "#7c3aed" },
  { id: "tunnel", label: "Tunnel", color: "#0ea5e9" },
  { id: "stripes", label: "Stripes", color: "#f97316" },
  { id: "rings", label: "Beat rings", color: "#22c55e" },
  { id: "plasma", label: "Plasma", color: "#ec4899" },
  { id: "starfield", label: "Stars", color: "#e2e8f0" },
];

export type VisualClip = {
  id: string;
  name: string;
  kind: "video" | "image" | "generator" | "color";
  /** video/image: the media address; generator: its id; color: a hex colour. */
  src: string;
  /** generator: its main colour. */
  color?: string;
  /** video: playback speed, 0.25-2. */
  speed?: number;
};

export type EffectType =
  | "blur" | "hue" | "boost" | "flash" | "contrast" | "invert" | "mono"
  | "zoom" | "spin" | "shake" | "glitch" | "strobe" | "mirror" | "kaleido";

export const EFFECTS: { id: EffectType; label: string; hint: string }[] = [
  { id: "zoom", label: "Zoom", hint: "Pushes in; on the beat it pumps" },
  { id: "flash", label: "Flash", hint: "Brighter; on the beat it flashes" },
  { id: "strobe", label: "Strobe", hint: "Blinks; on the beat it blinks in time" },
  { id: "hue", label: "Colour shift", hint: "Turns every colour round the wheel" },
  { id: "boost", label: "Colour boost", hint: "Stronger colours" },
  { id: "mono", label: "Black and white", hint: "Takes the colour out" },
  { id: "blur", label: "Blur", hint: "Softens the picture" },
  { id: "contrast", label: "Contrast", hint: "Darker darks, brighter lights" },
  { id: "invert", label: "Invert", hint: "A negative of the picture" },
  { id: "spin", label: "Spin", hint: "Turns the picture" },
  { id: "shake", label: "Shake", hint: "Jolts the picture on the beat" },
  { id: "glitch", label: "Glitch", hint: "Skews and colour-jumps on the beat" },
  { id: "mirror", label: "Mirror", hint: "Left half mirrored on to the right" },
  { id: "kaleido", label: "Kaleidoscope", hint: "Four mirrored quarters" },
];

export type Effect = {
  id: string;
  type: EffectType;
  /** 0-100. */
  amount: number;
  /** Move with the beat instead of holding still. */
  beat: boolean;
  on: boolean;
};

export type AutoPilot = {
  /** Change clip every this many beats. */
  every: number;
  order: "next" | "random";
};

export type VisualLayer = {
  id: string;
  name: string;
  /** 0-100. */
  opacity: number;
  blend: BlendMode;
  /** One per column; null = an empty cell. */
  clips: (VisualClip | null)[];
  /** The column playing, or null for nothing. */
  active: number | null;
  effects: Effect[];
  /** Taken out of the mix without losing what it plays. */
  hidden: boolean;
  /** Crossfade between clips, in milliseconds. */
  fadeMs: number;
  auto: AutoPilot | null;
};

export type OutputMode = "words" | "visuals" | "both" | "layer";

export const OUTPUT_MODES: { id: OutputMode; label: string; hint: string }[] = [
  { id: "words", label: "Words only", hint: "As before: lyrics, Bible and slides, no visuals" },
  { id: "both", label: "Visuals behind the words", hint: "The visuals replace the background; words stay on top" },
  { id: "layer", label: "Words as a layer", hint: "The words are mixed in with a blend mode and take the master effects" },
  { id: "visuals", label: "Visuals only", hint: "No words on this screen" },
];

export type Point = { x: number; y: number };

/** What one screen shows of the visuals, and how its picture is mapped. */
export type VisualOutput = {
  mode: OutputMode;
  /** Layer ids this screen shows; null = all of them. */
  layers: string[] | null;
  /** "Words as a layer": how the words mix in. */
  wordsBlend: BlendMode;
  /** The part of the picture this screen shows, in percent. */
  crop: { x: number; y: number; w: number; h: number };
  /**
   * Where the picture's corners land on the screen, in percent, in the order
   * top-left, top-right, bottom-right, bottom-left. The defaults are the
   * screen's own corners.
   */
  corners: [Point, Point, Point, Point];
};

export type VisualDeck = {
  version: 1;
  columns: number;
  /** Top layer first, as the grid shows them. */
  layers: VisualLayer[];
  master: { opacity: number; effects: Effect[] };
  /** Beats per minute. */
  bpm: number;
  /** A moment (ms since 1970) that fell on a beat; every beat is counted from it. */
  beatAnchor: number;
  beatSource: "tap" | "mic";
  outputs: Record<string, VisualOutput>;
  /** MIDI controls linked to things in the deck (see applyMidi). */
  midi: MidiMap[];
};

/* ---- MIDI ---------------------------------------------------------------- */

export type MidiAction =
  | { type: "clip"; layer: string; col: number }
  | { type: "column"; col: number }
  | { type: "stop"; layer: string | null }
  | { type: "opacity"; layer: string }
  | { type: "master" }
  | { type: "tap" }
  | { type: "beat1" }
  | { type: "fx"; target: string; effect: string };

/** A control on a MIDI device, linked to an action. key: "note:<channel>:<number>" or "cc:<channel>:<number>". */
export type MidiMap = { key: string; action: MidiAction };

export type MidiMessage = { kind: "note" | "cc"; channel: number; number: number; value: number };

/** Read a raw MIDI message: note-on (a note-on at velocity 0 is a release) and control change. */
export function parseMidi(data: ArrayLike<number>): MidiMessage | null {
  if (!data || data.length < 3) return null;
  const status = data[0]! & 0xf0;
  const channel = (data[0]! & 0x0f) + 1;
  if (status === 0x90) return { kind: "note", channel, number: data[1]!, value: data[2]! };
  if (status === 0x80) return { kind: "note", channel, number: data[1]!, value: 0 };
  if (status === 0xb0) return { kind: "cc", channel, number: data[1]!, value: data[2]! };
  return null;
}

export function midiKey(m: MidiMessage): string {
  return `${m.kind}:${m.channel}:${m.number}`;
}

export function midiLabel(key: string): string {
  const [kind, ch, n] = key.split(":");
  return `${kind === "cc" ? "Knob/fader" : "Pad/key"} ${n} (channel ${ch})`;
}

/**
 * What a MIDI message does to the deck. Buttons (notes, or a control change
 * going past half way) fire; knobs and faders set a level. `tap` and `beat1`
 * are returned for the caller, which owns the tap history and the clock.
 */
export function applyMidi(deck: VisualDeck, m: MidiMessage): { deck: VisualDeck; tap?: boolean; beat1?: boolean } {
  const map = deck.midi.find((x) => x.key === midiKey(m));
  if (!map) return { deck };
  const a = map.action;
  const pressed = m.kind === "note" ? m.value > 0 : m.value >= 64;
  const level = Math.round((m.value / 127) * 100);
  const layers = (fn: (l: VisualLayer) => VisualLayer) => ({ ...deck, layers: deck.layers.map(fn) });
  switch (a.type) {
    case "clip":
      if (!pressed) return { deck };
      return { deck: layers((l) => (l.id === a.layer && l.clips[a.col] ? { ...l, active: a.col } : l)) };
    case "column":
      if (!pressed) return { deck };
      return { deck: layers((l) => ({ ...l, active: l.clips[a.col] ? a.col : null })) };
    case "stop":
      if (!pressed) return { deck };
      return { deck: layers((l) => (a.layer === null || l.id === a.layer ? { ...l, active: null } : l)) };
    case "opacity":
      return { deck: layers((l) => (l.id === a.layer ? { ...l, opacity: m.kind === "cc" ? level : pressed ? 100 : 0 } : l)) };
    case "master":
      return { deck: { ...deck, master: { ...deck.master, opacity: m.kind === "cc" ? level : pressed ? 100 : 0 } } };
    case "tap":
      return pressed ? { deck, tap: true } : { deck };
    case "beat1":
      return pressed ? { deck, beat1: true } : { deck };
    case "fx": {
      const set = (effects: Effect[]) =>
        effects.map((e) =>
          e.id !== a.effect ? e : m.kind === "cc" ? { ...e, amount: level } : pressed ? { ...e, on: !e.on } : e,
        );
      if (a.target === "master") return { deck: { ...deck, master: { ...deck.master, effects: set(deck.master.effects) } } };
      return { deck: layers((l) => (l.id === a.target ? { ...l, effects: set(l.effects) } : l)) };
    }
  }
}

/** Everything a MIDI control can be linked to, named for the picker. */
export function midiTargets(deck: VisualDeck): { label: string; action: MidiAction }[] {
  const out: { label: string; action: MidiAction }[] = [
    { label: "Tap tempo", action: { type: "tap" } },
    { label: "Beat 1 now", action: { type: "beat1" } },
    { label: "Master opacity", action: { type: "master" } },
    { label: "Stop all", action: { type: "stop", layer: null } },
  ];
  for (let c = 0; c < deck.columns; c++) out.push({ label: `Play column ${c + 1}`, action: { type: "column", col: c } });
  const fxName = (e: Effect) => EFFECTS.find((x) => x.id === e.type)?.label ?? e.type;
  deck.master.effects.forEach((e) =>
    out.push({ label: `Master effect: ${fxName(e)}`, action: { type: "fx", target: "master", effect: e.id } }),
  );
  for (const l of deck.layers) {
    out.push({ label: `${l.name}: opacity`, action: { type: "opacity", layer: l.id } });
    out.push({ label: `${l.name}: stop`, action: { type: "stop", layer: l.id } });
    l.effects.forEach((e) => out.push({ label: `${l.name} effect: ${fxName(e)}`, action: { type: "fx", target: l.id, effect: e.id } }));
    l.clips.forEach((clip, c) => {
      if (clip) out.push({ label: `${l.name}: play ${clip.name} (column ${c + 1})`, action: { type: "clip", layer: l.id, col: c } });
    });
  }
  return out;
}

/** The name of what a linked control does, or null when its target has gone (a layer removed). */
export function midiActionLabel(deck: VisualDeck, a: MidiAction): string | null {
  const t = midiTargets(deck).find((x) => JSON.stringify(x.action) === JSON.stringify(a));
  return t?.label ?? null;
}

function parseMidiAction(raw: unknown): MidiAction | null {
  if (!raw || typeof raw !== "object") return null;
  const a = raw as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" ? v : null);
  const n = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : null);
  switch (a.type) {
    case "clip": return str(a.layer) && n(a.col) !== null ? { type: "clip", layer: a.layer as string, col: a.col as number } : null;
    case "column": return n(a.col) !== null ? { type: "column", col: a.col as number } : null;
    case "stop": return { type: "stop", layer: str(a.layer) };
    case "opacity": return str(a.layer) ? { type: "opacity", layer: a.layer as string } : null;
    case "master": return { type: "master" };
    case "tap": return { type: "tap" };
    case "beat1": return { type: "beat1" };
    case "fx": return str(a.target) && str(a.effect) ? { type: "fx", target: a.target as string, effect: a.effect as string } : null;
    default: return null;
  }
}

export const FULL_CROP = { x: 0, y: 0, w: 100, h: 100 };
export const SQUARE_CORNERS: [Point, Point, Point, Point] = [
  { x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 },
];

export const DEFAULT_OUTPUT: VisualOutput = {
  mode: "words",
  layers: null,
  wordsBlend: "normal",
  crop: FULL_CROP,
  corners: SQUARE_CORNERS,
};

export function uid(prefix = "v"): string {
  return `${prefix}${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-3)}`;
}

export function newEffect(type: EffectType): Effect {
  const beat = type === "zoom" || type === "flash" || type === "strobe" || type === "shake" || type === "glitch";
  const amount = type === "mirror" || type === "kaleido" || type === "invert" || type === "mono" ? 100 : 40;
  return { id: uid("e"), type, amount, beat, on: true };
}

export function newLayer(name: string, columns: number): VisualLayer {
  return {
    id: uid("l"),
    name,
    opacity: 100,
    blend: "normal",
    clips: Array.from({ length: columns }, () => null),
    active: null,
    effects: [],
    hidden: false,
    fadeMs: 600,
    auto: null,
  };
}

/** A deck to start from: three layers, the bottom one filled with the built-in backgrounds. */
export function defaultDeck(): VisualDeck {
  const columns = 8;
  const top = newLayer("Layer 3", columns);
  const mid = newLayer("Layer 2", columns);
  mid.blend = "screen";
  const bottom = newLayer("Layer 1", columns);
  GENERATORS.forEach((g, i) => {
    bottom.clips[i] = { id: uid("c"), name: g.label, kind: "generator", src: g.id, color: g.color };
  });
  return {
    version: 1,
    columns,
    layers: [top, mid, bottom],
    master: { opacity: 100, effects: [] },
    bpm: 120,
    beatAnchor: 0,
    beatSource: "tap",
    outputs: {},
    midi: [],
  };
}

/* ---- reading a stored deck ---------------------------------------------- */

const clamp = (n: unknown, lo: number, hi: number, d: number): number =>
  typeof n === "number" && Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;

const EFFECT_IDS = new Set(EFFECTS.map((e) => e.id));
const BLEND_IDS = new Set(BLEND_MODES.map((b) => b.id));
const MODE_IDS = new Set(OUTPUT_MODES.map((m) => m.id));

function parseEffect(raw: unknown): Effect | null {
  if (!raw || typeof raw !== "object") return null;
  const e = raw as Record<string, unknown>;
  if (!EFFECT_IDS.has(e.type as EffectType)) return null;
  return {
    id: typeof e.id === "string" ? e.id : uid("e"),
    type: e.type as EffectType,
    amount: clamp(e.amount, 0, 100, 40),
    beat: e.beat === true,
    on: e.on !== false,
  };
}

function parseClip(raw: unknown): VisualClip | null {
  if (!raw || typeof raw !== "object") return null;
  const c = raw as Record<string, unknown>;
  if (!["video", "image", "generator", "color"].includes(c.kind as string) || typeof c.src !== "string") return null;
  return {
    id: typeof c.id === "string" ? c.id : uid("c"),
    name: typeof c.name === "string" ? c.name : "Clip",
    kind: c.kind as VisualClip["kind"],
    src: c.src,
    ...(typeof c.color === "string" ? { color: c.color } : {}),
    ...(typeof c.speed === "number" ? { speed: clamp(c.speed, 0.25, 2, 1) } : {}),
  };
}

function parseLayer(raw: unknown, columns: number): VisualLayer | null {
  if (!raw || typeof raw !== "object") return null;
  const l = raw as Record<string, unknown>;
  const clips = Array.isArray(l.clips) ? l.clips.map(parseClip) : [];
  while (clips.length < columns) clips.push(null);
  clips.length = columns;
  const active = typeof l.active === "number" && clips[l.active] ? l.active : null;
  const auto = l.auto && typeof l.auto === "object" ? (l.auto as Record<string, unknown>) : null;
  return {
    id: typeof l.id === "string" ? l.id : uid("l"),
    name: typeof l.name === "string" ? l.name : "Layer",
    opacity: clamp(l.opacity, 0, 100, 100),
    blend: BLEND_IDS.has(l.blend as BlendMode) ? (l.blend as BlendMode) : "normal",
    clips,
    active,
    effects: Array.isArray(l.effects) ? (l.effects.map(parseEffect).filter(Boolean) as Effect[]) : [],
    hidden: l.hidden === true,
    fadeMs: clamp(l.fadeMs, 0, 5000, 600),
    auto: auto ? { every: Math.round(clamp(auto.every, 1, 64, 8)), order: auto.order === "random" ? "random" : "next" } : null,
  };
}

function parsePoint(raw: unknown, d: Point): Point {
  if (!raw || typeof raw !== "object") return d;
  const p = raw as Record<string, unknown>;
  return { x: clamp(p.x, -50, 150, d.x), y: clamp(p.y, -50, 150, d.y) };
}

export function parseOutput(raw: unknown): VisualOutput {
  if (!raw || typeof raw !== "object") return DEFAULT_OUTPUT;
  const o = raw as Record<string, unknown>;
  const c = (o.crop && typeof o.crop === "object" ? o.crop : {}) as Record<string, unknown>;
  const w = clamp(c.w, 5, 100, 100);
  const h = clamp(c.h, 5, 100, 100);
  const corners = Array.isArray(o.corners) ? o.corners : [];
  return {
    mode: MODE_IDS.has(o.mode as OutputMode) ? (o.mode as OutputMode) : "words",
    layers: Array.isArray(o.layers) ? o.layers.filter((x): x is string => typeof x === "string") : null,
    wordsBlend: BLEND_IDS.has(o.wordsBlend as BlendMode) ? (o.wordsBlend as BlendMode) : "normal",
    crop: { x: clamp(c.x, 0, 100 - w, 0), y: clamp(c.y, 0, 100 - h, 0), w, h },
    corners: [0, 1, 2, 3].map((i) => parsePoint(corners[i], SQUARE_CORNERS[i]!)) as VisualOutput["corners"],
  };
}

/** A stored deck, or null when there is none worth using. Bad parts are dropped, not fatal. */
export function parseDeck(raw: unknown): VisualDeck | null {
  let v: unknown = raw;
  if (typeof v === "string") {
    try {
      v = JSON.parse(v);
    } catch {
      return null;
    }
  }
  if (!v || typeof v !== "object") return null;
  const d = v as Record<string, unknown>;
  if (!Array.isArray(d.layers)) return null;
  const columns = Math.round(clamp(d.columns, 1, 32, 8));
  const layers = d.layers.map((l) => parseLayer(l, columns)).filter(Boolean) as VisualLayer[];
  const master = (d.master && typeof d.master === "object" ? d.master : {}) as Record<string, unknown>;
  const outputs: Record<string, VisualOutput> = {};
  if (d.outputs && typeof d.outputs === "object") {
    for (const [k, o] of Object.entries(d.outputs as Record<string, unknown>)) outputs[k] = parseOutput(o);
  }
  return {
    version: 1,
    columns,
    layers,
    master: {
      opacity: clamp(master.opacity, 0, 100, 100),
      effects: Array.isArray(master.effects) ? (master.effects.map(parseEffect).filter(Boolean) as Effect[]) : [],
    },
    bpm: clamp(d.bpm, 40, 240, 120),
    beatAnchor: clamp(d.beatAnchor, 0, Number.MAX_SAFE_INTEGER, 0),
    beatSource: d.beatSource === "mic" ? "mic" : "tap",
    outputs,
    midi: Array.isArray(d.midi)
      ? (d.midi
          .map((m) => {
            const o = m as Record<string, unknown>;
            const action = parseMidiAction(o?.action);
            return typeof o?.key === "string" && /^(note|cc):\d+:\d+$/.test(o.key) && action ? { key: o.key, action } : null;
          })
          .filter(Boolean) as MidiMap[])
      : [],
  };
}

export function outputFor(deck: VisualDeck | null | undefined, screenId: string): VisualOutput {
  return deck?.outputs[screenId] ?? DEFAULT_OUTPUT;
}

/** Whether a screen's output needs the mapping wrapper at all. */
export function isMapped(o: VisualOutput): boolean {
  const c = o.crop;
  const cropped = c.x !== 0 || c.y !== 0 || c.w !== 100 || c.h !== 100;
  const warped = o.corners.some((p, i) => p.x !== SQUARE_CORNERS[i]!.x || p.y !== SQUARE_CORNERS[i]!.y);
  return cropped || warped;
}

/** Whether anything is playing on any layer a screen shows. */
export function hasVisuals(deck: VisualDeck, o: VisualOutput): boolean {
  return deck.layers.some(
    (l) => !l.hidden && l.active !== null && !!l.clips[l.active] && (!o.layers || o.layers.includes(l.id)),
  );
}

/* ---- the beat ------------------------------------------------------------ */

export function beatMs(bpm: number): number {
  return 60000 / Math.min(240, Math.max(40, bpm || 120));
}

/** Which beat it is at `now`, and how far through it (0-1). */
export function beatAt(deck: Pick<VisualDeck, "bpm" | "beatAnchor">, now: number): { beat: number; phase: number } {
  const len = beatMs(deck.bpm);
  const t = (now - deck.beatAnchor) / len;
  const beat = Math.floor(t);
  return { beat, phase: t - beat };
}

/** How hard a beat is still hitting, 1 on the beat dying away to 0 before the next. */
export function beatPulse(phase: number): number {
  const p = Math.min(1, Math.max(0, phase));
  return Math.exp(-p * 5) * (1 - p * 0.15);
}

/**
 * Tempo from taps: the median gap between the last few taps. Taps further
 * apart than two seconds start a new count (someone stopped and started
 * again). null until there are at least two taps in a row.
 */
export function tapTempo(taps: number[]): number | null {
  const recent: number[] = [];
  for (let i = taps.length - 1; i >= 0; i--) {
    if (recent.length && recent[recent.length - 1]! - taps[i]! > 2000) break;
    recent.push(taps[i]!);
    if (recent.length >= 8) break;
  }
  if (recent.length < 2) return null;
  const gaps = recent.slice(0, -1).map((t, i) => t - recent[i + 1]!).sort((a, b) => a - b);
  const mid = gaps[Math.floor(gaps.length / 2)]!;
  if (mid <= 0) return null;
  return Math.round(Math.min(240, Math.max(40, 60000 / mid)) * 10) / 10;
}

/**
 * Beats from the microphone: a kick drum or a strong downbeat is a jump in the
 * low-frequency energy above its recent average. Feed it one energy reading
 * (0-1) per animation frame; it says whether this reading is a beat, and keeps
 * a tempo estimate from the gaps between beats.
 */
export class BeatDetector {
  private avg = 0;
  private lastBeat = -1e9;
  private gaps: number[] = [];
  bpm: number | null = null;

  feed(energy: number, now: number): boolean {
    const e = Math.max(0, energy);
    const prevAvg = this.avg;
    this.avg = this.avg === 0 ? e : this.avg * 0.92 + e * 0.08;
    // A beat is well above the running level, loud enough to be music, and
    // not so soon after the last that it is the same thump ringing on.
    const isBeat = e > prevAvg * 1.45 && e > 0.08 && now - this.lastBeat > 280;
    if (!isBeat) return false;
    const gap = now - this.lastBeat;
    this.lastBeat = now;
    if (gap < 1500) {
      // Fold a gap that is a half or double of the beat back on to it, so a
      // missed or extra hit does not halve or double the tempo.
      let g = gap;
      while (g < 300) g *= 2;
      while (g > 1000) g /= 2;
      this.gaps.push(g);
      if (this.gaps.length > 16) this.gaps.shift();
      if (this.gaps.length >= 4) {
        const s = [...this.gaps].sort((a, b) => a - b);
        this.bpm = Math.round((60000 / s[Math.floor(s.length / 2)]!) * 10) / 10;
      }
    }
    return true;
  }
}

/** The clip an autopilot layer moves to on a given beat, or null to stay. */
export function autoClipAt(layer: VisualLayer, beat: number, rand: () => number = Math.random): number | null {
  if (!layer.auto || beat <= 0 || beat % layer.auto.every !== 0) return null;
  const filled = layer.clips.map((c, i) => (c ? i : -1)).filter((i) => i >= 0);
  if (filled.length < 2) return null;
  const at = layer.active === null ? -1 : filled.indexOf(layer.active);
  if (layer.auto.order === "next") return filled[(at + 1) % filled.length]!;
  const others = filled.filter((i) => i !== layer.active);
  return others[Math.floor(rand() * others.length) % others.length]!;
}

/* ---- effects as CSS ------------------------------------------------------ */

/**
 * The CSS for a set of effects.
 *
 * Beat-driven parts are written against CSS variables that the stage updates
 * every frame - --vb (the beat's pulse, 0-1), --vs (the strobe, 0 or 1),
 * --vjx/--vjy (a jolt, -1 to 1, new each beat) - so the picture moves without
 * React drawing anything per frame.
 */
export type EffectCss = {
  filter: string;
  transform: string;
  opacity: string;
  /** Continuous spin, as an animation. */
  animation: string;
  /** How the picture is copied: plain, mirrored or in four quarters. */
  copies: "one" | "mirror" | "kaleido";
};

const num = (n: number) => +n.toFixed(3);

export function effectCss(effects: Effect[]): EffectCss {
  const filter: string[] = [];
  const transform: string[] = [];
  let opacity = "";
  let animation = "";
  let copies: EffectCss["copies"] = "one";
  for (const e of effects) {
    if (!e.on) continue;
    const a = e.amount / 100;
    // A beat effect is the amount at the hit, falling away until the next.
    const k = (v: number, unit = "") => (e.beat ? `calc(var(--vb, 0) * ${num(v)}${unit})` : `${num(v)}${unit}`);
    switch (e.type) {
      case "blur": filter.push(`blur(${k(a * 4, "vmin")})`); break;
      case "hue": filter.push(`hue-rotate(${k(a * 360, "deg")})`); break;
      case "boost": filter.push(`saturate(calc(100% + ${k(a * 250, "%")}))`); break;
      case "flash": filter.push(`brightness(calc(100% + ${k(a * 180, "%")}))`); break;
      case "contrast": filter.push(`contrast(calc(100% + ${k(a * 150, "%")}))`); break;
      case "invert": filter.push(`invert(${k(a * 100, "%")})`); break;
      case "mono": filter.push(`grayscale(${k(a * 100, "%")})`); break;
      case "zoom": transform.push(`scale(calc(1 + ${k(a * 0.6)}))`); break;
      case "spin":
        if (e.beat) transform.push(`rotate(${k(a * 25, "deg")})`);
        else animation = `vfx-spin ${num(Math.max(2, 40 - a * 38))}s linear infinite`;
        break;
      case "shake": transform.push(`translate(calc(var(--vjx, 0) * ${num(a * 4)}vmin), calc(var(--vjy, 0) * ${num(a * 4)}vmin))`); break;
      case "glitch":
        transform.push(`skewX(calc(var(--vjx, 0) * var(--vb, 0) * ${num(a * 18)}deg))`);
        filter.push(`hue-rotate(calc(var(--vjy, 0) * var(--vb, 0) * ${num(a * 180)}deg))`);
        break;
      case "strobe":
        opacity = e.beat
          ? `calc(1 - var(--vs, 0) * ${num(a)})`
          : `calc(1 - var(--vf, 0) * ${num(a)})`;
        break;
      case "mirror": copies = copies === "kaleido" ? copies : "mirror"; break;
      case "kaleido": copies = "kaleido"; break;
    }
  }
  return { filter: filter.join(" "), transform: transform.join(" "), opacity, animation, copies };
}

/* ---- output mapping ------------------------------------------------------ */

/**
 * The CSS transform that shows only `crop` of a picture, filling the screen.
 * Applied with transform-origin 0 0.
 */
export function cropTransform(crop: VisualOutput["crop"]): string {
  const sx = 100 / crop.w;
  const sy = 100 / crop.h;
  return `scale(${num(sx)}, ${num(sy)}) translate(${num(-crop.x)}%, ${num(-crop.y)}%)`;
}

/** Solve the 8x8 system for the projective map from the unit square's corners to `to`. */
function homography(from: Point[], to: Point[]): number[] | null {
  const A: number[][] = [];
  const b: number[] = [];
  for (let i = 0; i < 4; i++) {
    const { x, y } = from[i]!;
    const { x: u, y: v } = to[i]!;
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    b.push(v);
  }
  // Gaussian elimination with partial pivoting.
  const n = 8;
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r]![c]!) > Math.abs(A[p]![c]!)) p = r;
    if (Math.abs(A[p]![c]!) < 1e-12) return null;
    [A[c], A[p]] = [A[p]!, A[c]!];
    [b[c], b[p]] = [b[p]!, b[c]!];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = A[r]![c]! / A[c]![c]!;
      if (!f) continue;
      for (let k = c; k < n; k++) A[r]![k]! -= f * A[c]![k]!;
      b[r]! -= f * b[c]!;
    }
  }
  return b.map((v, i) => v / A[i]![i]!);
}

/**
 * A CSS matrix3d that moves a w x h box's corners to `corners` (percent of the
 * same box), for transform-origin 0 0. null when the corners cannot make a
 * picture (three in a line, or two on top of each other).
 */
export function cornerPinMatrix(w: number, h: number, corners: VisualOutput["corners"]): string | null {
  const from = [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }];
  const to = corners.map((p) => ({ x: (p.x / 100) * w, y: (p.y / 100) * h }));
  const H = homography(from, to);
  if (!H) return null;
  const [a, b, c, d, e, f, g, hh] = H as [number, number, number, number, number, number, number, number];
  // Column-major: x' = (a x + b y + c) / (g x + h y + 1), likewise y'.
  const m = [a, d, 0, g, b, e, 0, hh, 0, 0, 1, 0, c, f, 0, 1];
  if (m.some((v) => !Number.isFinite(v))) return null;
  return `matrix3d(${m.map((v) => +v.toFixed(8)).join(",")})`;
}
