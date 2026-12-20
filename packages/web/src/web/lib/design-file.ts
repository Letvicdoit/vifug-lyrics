/**
 * Design files: a theme (.vtheme) or a song with its look (.vsong), saved
 * from Vifug Studio and opened by Vifug, on this computer or another one.
 *
 * Both are one JSON document. Pictures and videos the design uses are packed
 * inside it, so the file is all anyone needs: on import each one is added to
 * the media library and the design is pointed at the new copy.
 *
 * The functions here only shape data. Reading media, uploading and saving rows
 * are passed in, so this works the same in the desktop app, a browser and the
 * tests.
 */

export const DESIGN_FORMAT = "vifug-design";
export const DESIGN_VERSION = 1;
export const THEME_EXT = ".vtheme";
export const SONG_EXT = ".vsong";

/** Theme columns that hold JSON text; their insides are searched for media. */
const JSON_COLUMNS = ["textOutline", "textFrame", "layers", "textBar", "textShadow", "captureLooks", "lyricMotion", "vlyrics", "screen"] as const;
/** Never carried: they belong to the library the theme came from. */
const DROP = new Set(["id", "createdAt", "updatedAt"]);

export type ThemeData = Record<string, unknown> & { name?: string };

export type SongData = {
  title: string;
  authors?: string[];
  copyright?: string | null;
  ccliNumber?: string | null;
  defaultLang?: string;
  tags?: string[];
  sections: { type: string; label: string; number?: number | null; lyrics: string; format?: string | null; textAlign?: string | null }[];
};

export type PackedMedia = {
  /** The id and address it had where it was saved, to find and replace. */
  id: string;
  url: string;
  type: string;
  name: string;
  mime: string;
  /** The file, base64. */
  data: string;
};

export type DesignFile = {
  format: typeof DESIGN_FORMAT;
  version: number;
  kind: "theme" | "song";
  savedAt: string;
  theme?: ThemeData;
  song?: SongData;
  media: PackedMedia[];
};

export type MediaRef = { id: string; url: string; uri?: string; type: string; name?: string };

/** Every string inside a theme row, JSON columns opened up. */
export function stringsIn(theme: ThemeData): Set<string> {
  const out = new Set<string>();
  const walk = (v: unknown) => {
    if (typeof v === "string") {
      out.add(v);
      return;
    }
    if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") Object.values(v).forEach(walk);
  };
  for (const [k, v] of Object.entries(theme)) {
    if ((JSON_COLUMNS as readonly string[]).includes(k) && typeof v === "string") {
      try {
        walk(JSON.parse(v));
        continue;
      } catch {
        /* not JSON after all: treat as a plain string */
      }
    }
    walk(v);
  }
  return out;
}

/** The library items a theme uses, by id (backgroundId) or by address (layers, logos). */
export function mediaUsedBy(theme: ThemeData, library: MediaRef[]): MediaRef[] {
  const s = stringsIn(theme);
  return library.filter((m) => m.type !== "color" && (s.has(m.id) || s.has(m.url)));
}

/** A theme row as it goes in a file: no id or dates. */
export function cleanTheme(theme: ThemeData): ThemeData {
  const out: ThemeData = {};
  for (const [k, v] of Object.entries(theme)) if (!DROP.has(k) && v !== undefined) out[k] = v;
  return out;
}

/**
 * Point a theme at new copies of its media: every exact id or address that
 * matches is swapped, inside the JSON columns too.
 */
export function remapTheme(theme: ThemeData, map: Map<string, string>): ThemeData {
  if (!map.size) return theme;
  const swap = (v: unknown): unknown => {
    if (typeof v === "string") return map.get(v) ?? v;
    if (Array.isArray(v)) return v.map(swap);
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, swap(x)]));
    return v;
  };
  const out: ThemeData = {};
  for (const [k, v] of Object.entries(theme)) {
    if ((JSON_COLUMNS as readonly string[]).includes(k) && typeof v === "string") {
      try {
        out[k] = JSON.stringify(swap(JSON.parse(v)));
        continue;
      } catch {
        /* fall through */
      }
    }
    out[k] = swap(v);
  }
  return out;
}

export function makeDesignFile(kind: "theme" | "song", parts: { theme?: ThemeData | null; song?: SongData; media: PackedMedia[] }): DesignFile {
  return {
    format: DESIGN_FORMAT,
    version: DESIGN_VERSION,
    kind,
    savedAt: new Date().toISOString(),
    ...(parts.theme ? { theme: cleanTheme(parts.theme) } : {}),
    ...(parts.song ? { song: parts.song } : {}),
    media: parts.media,
  };
}

/** Read a file's text. Throws a sentence a person can act on. */
export function parseDesignFile(text: string): DesignFile {
  let o: unknown;
  try {
    o = JSON.parse(text);
  } catch {
    throw new Error("This is not a Vifug design file (it could not be read).");
  }
  const f = o as Partial<DesignFile>;
  if (!f || f.format !== DESIGN_FORMAT) throw new Error("This is not a Vifug design file.");
  if (typeof f.version !== "number" || f.version > DESIGN_VERSION) {
    throw new Error("This design was saved by a newer Vifug. Update Vifug to open it.");
  }
  if (f.kind === "theme" && (!f.theme || typeof f.theme !== "object")) throw new Error("This theme file has no theme in it.");
  if (f.kind === "song" && (!f.song || !Array.isArray(f.song.sections))) throw new Error("This song file has no song in it.");
  if (f.kind !== "theme" && f.kind !== "song") throw new Error("This design file holds something this Vifug does not know.");
  return { ...f, media: Array.isArray(f.media) ? f.media : [] } as DesignFile;
}

/** A file name that is safe on Windows, macOS and Linux. */
export function designFileName(name: string, kind: "theme" | "song"): string {
  const base = name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80) || (kind === "song" ? "Song" : "Theme");
  return base + (kind === "song" ? SONG_EXT : THEME_EXT);
}

/** "Name", or "Name 2", "Name 3"… when the library already has it. */
export function freeName(name: string, taken: readonly string[]): string {
  const set = new Set(taken.map((t) => t.toLowerCase()));
  if (!set.has(name.toLowerCase())) return name;
  for (let n = 2; ; n++) if (!set.has(`${name} ${n}`.toLowerCase())) return `${name} ${n}`;
}

// ---- base64 for File/Blob, in the browser and in Bun alike ----

export async function blobToBase64(b: Blob): Promise<string> {
  const bytes = new Uint8Array(await b.arrayBuffer());
  let s = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) s += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  return btoa(s);
}

export function base64ToFile(data: string, name: string, mime: string): File {
  const bin = atob(data);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new File([bytes], name, { type: mime || "application/octet-stream" });
}

/** Above this the file would be unwieldy to send or email; such media is left out and named. */
export const MAX_PACKED_BYTES = 150 * 1024 * 1024;

/**
 * Pack the media a theme uses. `read` fetches one item's bytes; items that
 * cannot be read, or would push the file over MAX_PACKED_BYTES, are skipped
 * and returned in `left` so the person can be told.
 */
export async function packMedia(
  items: MediaRef[],
  read: (m: MediaRef) => Promise<Blob>,
): Promise<{ media: PackedMedia[]; left: string[] }> {
  const media: PackedMedia[] = [];
  const left: string[] = [];
  let total = 0;
  for (const m of items) {
    const label = m.name || m.url.split("/").pop() || m.id;
    try {
      const blob = await read(m);
      if (total + blob.size > MAX_PACKED_BYTES) {
        left.push(label);
        continue;
      }
      total += blob.size;
      media.push({ id: m.id, url: m.url, type: m.type, name: label, mime: blob.type, data: await blobToBase64(blob) });
    } catch {
      left.push(label);
    }
  }
  return { media, left };
}

/**
 * Unpack a file's media into the library. Returns the old→new map for
 * remapTheme: both the id and the address of each item.
 */
export async function unpackMedia(
  media: PackedMedia[],
  upload: (file: File) => Promise<{ id: string; url: string }>,
): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  for (const m of media) {
    const added = await upload(base64ToFile(m.data, m.name, m.mime));
    map.set(m.id, added.id);
    map.set(m.url, added.url);
  }
  return map;
}
