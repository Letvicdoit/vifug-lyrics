/**
 * Saving designs to files and opening them, against this Vifug's library.
 * The file format itself is in design-file.ts.
 */
import { api } from "./api";
import { uploadMediaFile, type MediaItem } from "../hooks/use-media";
import type { FullSongResponse } from "../hooks/use-songs";
import {
  designFileName,
  freeName,
  makeDesignFile,
  mediaUsedBy,
  packMedia,
  parseDesignFile,
  remapTheme,
  unpackMedia,
  type DesignFile,
  type SongData,
  type ThemeData,
} from "./design-file";

async function library(): Promise<MediaItem[]> {
  const res = await api.media.$get();
  return ((await res.json()).media ?? []) as MediaItem[];
}

async function allThemes(): Promise<ThemeData[]> {
  const res = await api.themes.$get();
  return (await res.json()).themes as unknown as ThemeData[];
}

async function readMedia(m: { url: string }): Promise<Blob> {
  const res = await fetch(m.url);
  if (!res.ok) throw new Error(String(res.status));
  return res.blob();
}

/** What saving left out, so the person can be told. */
export type SaveResult = { file: DesignFile; name: string; left: string[] };

async function packTheme(theme: ThemeData) {
  return packMedia(mediaUsedBy(theme, await library()), readMedia);
}

export async function themeToFile(themeId: string): Promise<SaveResult> {
  const theme = (await allThemes()).find((t) => t.id === themeId);
  if (!theme) throw new Error("That theme is no longer in the library.");
  const { media, left } = await packTheme(theme);
  return { file: makeDesignFile("theme", { theme, media }), name: designFileName(String(theme.name ?? "Theme"), "theme"), left };
}

export async function songToFile(songId: string): Promise<SaveResult> {
  const res = await api.songs[":id"].$get({ param: { id: songId } });
  if (!res.ok) throw new Error("That song is no longer in the library.");
  const full = (await res.json()) as FullSongResponse;
  const s = full.song;
  const parse = (v: string | null): string[] | undefined => {
    if (!v) return undefined;
    try {
      const a = JSON.parse(v);
      return Array.isArray(a) ? a.map(String) : undefined;
    } catch {
      return undefined;
    }
  };
  // The song's own language, in the order of its default arrangement when it has one.
  const own = full.sections.filter((x) => x.lang === s.defaultLang || !x.lang);
  const song: SongData = {
    title: s.title,
    authors: parse(s.authors),
    copyright: s.copyright,
    ccliNumber: s.ccliNumber,
    defaultLang: s.defaultLang,
    tags: parse(s.tags),
    sections: [...own]
      .sort((a, b) => a.orderIndex - b.orderIndex)
      .map((x) => ({ type: x.type, label: x.label, number: x.number, lyrics: x.lyrics, format: x.format, textAlign: x.textAlign })),
  };
  const theme = s.themeId ? (await allThemes()).find((t) => t.id === s.themeId) ?? null : null;
  const { media, left } = theme ? await packTheme(theme) : { media: [], left: [] };
  return { file: makeDesignFile("song", { theme, song, media }), name: designFileName(s.title, "song"), left };
}

/** Hand a design to the person as a download (a save dialog in the desktop app). */
export function downloadDesign(r: SaveResult) {
  const blob = new Blob([JSON.stringify(r.file)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = r.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

export type OpenResult = { kind: "theme" | "song"; themeId: string | null; songId: string | null; name: string };

/** Add a file's theme (and song) to the library. */
export async function openDesign(text: string): Promise<OpenResult> {
  const f = parseDesignFile(text);
  let themeId: string | null = null;
  let themeName = "";
  if (f.theme) {
    const map = await unpackMedia(f.media, async (file) => {
      const m = await uploadMediaFile(file);
      return { id: m.id, url: m.url };
    });
    const theme = remapTheme(f.theme, map);
    themeName = freeName(String(theme.name ?? "Imported theme"), (await allThemes()).map((t) => String(t.name ?? "")));
    const res = await api.themes.$post({ json: { ...theme, name: themeName } as never });
    themeId = ((await res.json()) as { id: string }).id;
  }
  if (f.kind === "song" && f.song) {
    const s = f.song;
    const res = await api.songs.$post({
      json: {
        title: s.title,
        authors: s.authors,
        copyright: s.copyright ?? undefined,
        ccliNumber: s.ccliNumber ?? undefined,
        defaultLang: s.defaultLang,
        tags: s.tags,
        themeId,
        sections: s.sections,
      },
    });
    const songId = ((await res.json()) as { id: string }).id;
    return { kind: "song", themeId, songId, name: s.title };
  }
  return { kind: "theme", themeId, songId: null, name: themeName };
}

/** Does this look like one of ours, by name? */
export function isDesignFileName(name: string): boolean {
  return /\.(vtheme|vsong)$/i.test(name);
}
