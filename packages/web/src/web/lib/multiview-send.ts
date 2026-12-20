/**
 * Putting something into a Multiview view from anywhere in the app.
 *
 * The multiview keeps which view shows what in localStorage, so every
 * multiview on this computer (the overlay, a window on another monitor, a
 * browser tab) agrees. Sending writes the same record: a window already open
 * picks the change up from the storage event, and the overlay in this window
 * from MV_CHANGED.
 *
 * Two kinds of thing can be sent besides the views the multiview already
 * offers:
 *   "capture:<id>" - a capture source picked in the capture picker: a YouTube
 *                    video or web page from a link, a camera from a link.
 *   "pin:<id>"     - a still of a slide: whatever was cued in Preview when it
 *                    was sent (a Bible verse, a song slide, a picture...).
 * Their details live in MV_ITEMS_KEY, keyed by id, and are dropped once no
 * view shows them.
 */
import type { LiveState } from "./live-bus";

export const MV_LAYOUT_KEY = "vifug:multiview-layout";
// v2: one list of views per layout, because the 8 layout has Preview and
// Program fixed above its views and so does not share numbering with the rest.
export const MV_SLOTS_KEY = "vifug:multiview-slots-v2";
export const MV_ITEMS_KEY = "vifug:multiview-items";
export const MV_MAX_SLOTS = 16;
/** Fired on window when this window changes the views, since storage events only reach the others. */
export const MV_CHANGED = "vifug:multiview-changed";

export type MultiviewItem =
  | { kind: "pin"; label: string; state: LiveState }
  | { kind: "capture"; label: string; sourceId: string };

export type MultiviewLayout = "4" | "8" | "16";

function readLocal<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function readLayout(): MultiviewLayout {
  const raw = readLocal<string>(MV_LAYOUT_KEY, "8");
  // The first version had "obs" and "grid".
  if (raw === "obs") return "8";
  if (raw === "grid") return "16";
  return raw === "4" || raw === "16" ? raw : "8";
}

/** How many views the current layout shows. */
export function visibleSlotCount(layout: MultiviewLayout = readLayout()): number {
  return layout === "4" ? 4 : layout === "16" ? 16 : 8;
}

export type StoredSlots = Partial<Record<MultiviewLayout, string[]>>;

/**
 * Every output, each kind of content, then the rest, then empty slots. Only
 * the 4 and 16 layouts start with Preview and Program in their views: the 8
 * layout already has them fixed across the top.
 */
export function defaultSlots(screenIds: string[], layout: MultiviewLayout = "4"): string[] {
  const rest = [
    ...screenIds.map((id) => `screen:${id}`),
    "kind:lyric",
    "kind:bible",
    "kind:presentation",
    "kind:media",
    "stream",
    "stage",
    "clock",
  ];
  const keys = layout === "8" ? rest : ["preview", "program", ...rest];
  return [...keys, ...Array(MV_MAX_SLOTS).fill("")].slice(0, MV_MAX_SLOTS);
}

export function readStored(): StoredSlots {
  const v = readLocal<StoredSlots | string[] | null>(MV_SLOTS_KEY, {});
  return v && !Array.isArray(v) ? v : {};
}

export function readSlots(screenIds: string[], layout: MultiviewLayout = readLayout()): string[] {
  const base = readStored()[layout] ?? defaultSlots(screenIds, layout);
  return [...base, ...Array(MV_MAX_SLOTS).fill("")].slice(0, MV_MAX_SLOTS);
}

export function readItems(): Record<string, MultiviewItem> {
  return readLocal<Record<string, MultiviewItem>>(MV_ITEMS_KEY, {});
}

export function itemOf(key: string, items: Record<string, MultiviewItem> = readItems()): MultiviewItem | null {
  const m = key.match(/^(?:pin|capture):(.+)$/);
  return m ? items[m[1]!] ?? null : null;
}

const KIND_LABELS: Record<string, string> = { lyric: "Lyrics", bible: "Bible", presentation: "Presentation", media: "Media" };

/** A short name for what a view shows, for the Send to Multiview menu. */
export function slotLabel(key: string, screens: { id: string; name: string }[], items = readItems()): string {
  if (!key) return "Empty";
  if (key === "preview") return "Preview";
  if (key === "program") return "Program";
  if (key === "stream") return "Stream overlay";
  if (key === "stage") return "Stage display";
  if (key === "clock") return "Clock and timer";
  if (key.startsWith("screen:")) return screens.find((s) => `screen:${s.id}` === key)?.name ?? "Screen";
  if (key.startsWith("kind:")) return KIND_LABELS[key.slice(5)] ?? "Content";
  if (key.startsWith("camera:")) return "Camera";
  return itemOf(key, items)?.label ?? "Sent item";
}

/** Put `item` into view `slot` (0-based) and tell every multiview on this computer. */
export function sendToMultiview(item: MultiviewItem, slot: number, screenIds: string[]): void {
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  const key = `${item.kind}:${id}`;
  const layout = readLayout();
  const stored = readStored();
  const slots = readSlots(screenIds, layout);
  slots[slot] = key;
  stored[layout] = slots;
  // Keep only the items some view still shows, so the record never grows.
  const items = readItems();
  const inUse = new Set(Object.values(stored).flat().map((k) => k.match(/^(?:pin|capture):(.+)$/)?.[1]).filter(Boolean) as string[]);
  const kept: Record<string, MultiviewItem> = {};
  for (const [k, v] of Object.entries(items)) if (inUse.has(k)) kept[k] = v;
  kept[id] = item;
  try {
    localStorage.setItem(MV_ITEMS_KEY, JSON.stringify(kept));
    localStorage.setItem(MV_SLOTS_KEY, JSON.stringify(stored));
  } catch {
    /* storage full or blocked: nothing to send through */
  }
  window.dispatchEvent(new Event(MV_CHANGED));
}

/** A label for the slide in Preview: the song or passage, and the section. */
export function previewLabel(state: LiveState): string {
  return [state.songTitle, state.sectionLabel].filter(Boolean).join(" · ") || "Slide from Preview";
}
