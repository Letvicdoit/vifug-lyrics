/**
 * VLyrics: a lyric line played out a few words at a time, as a lyric video
 * does, instead of the whole slide at once.
 *
 * Each line is split into pieces. A piece is one main word (the "hero"),
 * drawn big, with the small words that lead into it ("of your" GLORY,
 * "I" WANT) drawn small beside it. A word sung twice in a row ("Holy, holy,
 * holy") is one piece that shows the word repeated. The split needs no
 * preparation: any song in the library can be played this way.
 *
 * What a piece looks like comes from the theme's VLyrics look (a "pack");
 * which piece is on screen comes from the live state (LiveState.vlPiece),
 * moved on by Next, a tap, or a tempo.
 */
import { STOP, clean } from "./lyric-motion";

export type VPiece = {
  /** Which line of the slide this piece comes from. */
  line: number;
  /** The small words before the main one, as written. */
  lead: string;
  /** The main word, as written, without trailing punctuation. */
  hero: string;
  /** How many times the main word is sung in a row (1 = once). */
  echo: number;
};

/** The parts of a look that differ between packs. */
export type VPack = "bold" | "layers";

export type VLook = {
  pack: VPack;
  /** Show the whole line, small, at the top of the screen. */
  showLine: boolean;
  /** Colour of the small words and the line at the top; null = the theme's text colour. */
  accent: string | null;
};

export const VPACKS: { id: VPack; label: string; hint: string }[] = [
  { id: "bold", label: "Bold", hint: "One or two words at a time, very big, sliding and wiping in." },
  { id: "layers", label: "Layers", hint: "Small linking words, the main word in a changing font, a giant outline drifting behind." },
];

export const DEFAULT_VLOOK: VLook = { pack: "bold", showLine: true, accent: null };

export function parseVLook(raw: unknown): VLook | null {
  try {
    const v = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!v || typeof v !== "object") return null;
    const o = v as Partial<VLook>;
    return {
      pack: VPACKS.some((p) => p.id === o.pack) ? (o.pack as VPack) : "bold",
      showLine: o.showLine !== false,
      accent: typeof o.accent === "string" && o.accent ? o.accent : null,
    };
  } catch {
    return null;
  }
}

/** How pieces move on, set once for the whole app. */
export type VAdvance = "tap" | "tempo";
export type VSettings = { enabled: boolean; advance: VAdvance; bpm: number; beatsPerPiece: number };
export const DEFAULT_VSETTINGS: VSettings = { enabled: false, advance: "tap", bpm: 72, beatsPerPiece: 2 };

export function vsettingsOf(raw: Partial<VSettings> | null | undefined): VSettings {
  const o = raw ?? {};
  return {
    enabled: !!o.enabled,
    advance: o.advance === "tempo" ? "tempo" : "tap",
    bpm: Math.min(200, Math.max(30, Number(o.bpm) || DEFAULT_VSETTINGS.bpm)),
    beatsPerPiece: Math.min(8, Math.max(1, Math.round(Number(o.beatsPerPiece) || DEFAULT_VSETTINGS.beatsPerPiece))),
  };
}

/** Milliseconds between pieces in tempo mode. */
export function tempoStepMs(s: VSettings): number {
  return Math.round((60_000 / s.bpm) * s.beatsPerPiece);
}

const trimPunct = (w: string) => w.replace(/[,.;:!?…"”)\]]+$/u, "").replace(/^["“(\[]+/u, "");

/** The pieces of one line. */
function linePieces(text: string, line: number): VPiece[] {
  const words = text.split(/\s+/).filter(Boolean);
  const out: VPiece[] = [];
  let lead: string[] = [];
  let i = 0;
  while (i < words.length) {
    const w = words[i]!;
    const c = clean(w);
    const small = !c || STOP.has(c);
    if (small && i < words.length - 1) {
      lead.push(w);
      // Never let the small words pile up: four in a row become a piece of
      // their own, led by the first three.
      if (lead.length === 4) {
        out.push({ line, lead: lead.slice(0, 3).join(" "), hero: trimPunct(lead[3]!), echo: 1 });
        lead = [];
      }
      i++;
      continue;
    }
    // The main word, and any straight repeats of it ("holy, holy, holy").
    let echo = 1;
    while (i + echo < words.length && clean(words[i + echo]!) === c && c) echo++;
    out.push({ line, lead: lead.join(" "), hero: trimPunct(w), echo });
    lead = [];
    i += echo;
  }
  if (lead.length) out.push({ line, lead: lead.slice(0, -1).join(" "), hero: trimPunct(lead[lead.length - 1]!), echo: 1 });
  return out;
}

/** Every piece of a slide, in order. A slide with no words has none. */
export function piecesOf(lines: string[]): VPiece[] {
  return lines.flatMap((l, i) => linePieces(l, i));
}

/**
 * A piece's style within its pack, chosen by its place so that consecutive
 * pieces vary but the same slide always plays the same way on every screen.
 */
export function styleOf(pack: VPack, p: VPiece, index: number): string {
  if (p.echo > 1) return "echo";
  const cycle = pack === "bold" ? ["slide", "wipe", "rise", "stack"] : ["serif", "type", "condensed", "ghost"];
  return cycle[index % cycle.length]!;
}
