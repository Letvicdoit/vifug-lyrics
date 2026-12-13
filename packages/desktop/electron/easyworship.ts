/**
 * Finds an EasyWorship song library on this computer, so moving the songs
 * across is one click instead of a hunt for two files.
 *
 * EasyWorship 6/7 keeps a library as two SQLite files, Songs.db and
 * SongWords.db; EasyWorship 2007/2009 as a Paradox table, Songs.DB, and its
 * memo file Songs.MB. Either pair sits side by side in a `Databases\Data` folder under its profile folder, which is
 * normally somewhere below `Documents\Softouch\EasyWorship` (the public
 * Documents folder by default; the user's own Documents on some installs), and
 * sometimes has a version folder in between (`Default\v6.1\Databases\Data`).
 * Rather than trust one exact path, the likely roots are searched a few levels
 * deep for any folder holding both files.
 *
 * 2007 was also installed with its data under Program Files, so that is
 * searched too.
 *
 * Only these file names are ever read, and only from a folder this search
 * itself found, so the renderer cannot use this to read anything else.
 */
import path from "node:path";
import fs from "node:fs/promises";
import os from "node:os";

export type EasyWorshipKind = "6/7" | "2009";

export type EasyWorshipLibrary = {
  /** The folder holding the library's two files. */
  dir: string;
  /** "6/7": Songs.db + SongWords.db (SQLite). "2009": Songs.DB + Songs.MB (Paradox; 2007 too). */
  kind: EasyWorshipKind;
  /** The profile name EasyWorship shows ("Default"), when it can be told. */
  profile: string;
  /** When the words file (SongWords.db / Songs.MB) last changed, ms since 1970: the library in use is usually the newest. */
  modified: number;
  /** Size of the words file in bytes, a rough sign of how many songs it holds. */
  size: number;
};

export type EasyWorshipFiles =
  | { kind: "6/7"; songs: Uint8Array; words: Uint8Array }
  | { kind: "2009"; songs: Uint8Array; memo: Uint8Array };

const SONGS = "songs.db";
const WORDS = "songwords.db";
const MEMO = "songs.mb";
const MAX_DEPTH = 6;

function candidateRoots(): string[] {
  const env = process.env;
  const home = os.homedir();
  const roots = [
    env.PUBLIC && path.join(env.PUBLIC, "Documents", "Softouch"),
    "C:\\Users\\Public\\Documents\\Softouch",
    path.join(home, "Documents", "Softouch"),
    path.join(home, "OneDrive", "Documents", "Softouch"),
    env.PROGRAMDATA && path.join(env.PROGRAMDATA, "Softouch"),
    env.APPDATA && path.join(env.APPDATA, "Softouch"),
    env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, "Softouch"),
    env.ProgramFiles && path.join(env.ProgramFiles, "Softouch"),
    env["ProgramFiles(x86)"] && path.join(env["ProgramFiles(x86)"]!, "Softouch"),
  ].filter((r): r is string => Boolean(r));
  return [...new Set(roots.map((r) => path.normalize(r)))];
}

/** The profile name: the folder above `Databases`, skipping a version folder like "v6.1". */
function profileOf(dir: string): string {
  const parts = dir.split(/[\\/]+/);
  const i = parts.map((p) => p.toLowerCase()).lastIndexOf("databases");
  let j = i - 1;
  while (j > 0 && /^v\d+(\.\d+)*$/i.test(parts[j] ?? "")) j--;
  return (j >= 0 && parts[j]) || path.basename(dir);
}

async function walk(dir: string, depth: number, found: Map<string, EasyWorshipLibrary>) {
  if (depth > MAX_DEPTH) return;
  let entries: import("node:fs").Dirent[];
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  const files = new Map(entries.filter((e) => e.isFile()).map((e) => [e.name.toLowerCase(), e.name]));
  // Songs.db (6/7) and Songs.DB (2009) are the same name to Windows; the
  // second file says which it is.
  const kind: EasyWorshipKind | null = !files.has(SONGS) ? null : files.has(WORDS) ? "6/7" : files.has(MEMO) ? "2009" : null;
  if (kind) {
    try {
      const st = await fs.stat(path.join(dir, files.get(kind === "6/7" ? WORDS : MEMO)!));
      found.set(dir.toLowerCase(), { dir, kind, profile: profileOf(dir), modified: st.mtimeMs, size: st.size });
    } catch {
      /* vanished while looking */
    }
  }
  // Media and backups can be large trees; songs never live in them.
  const skip = /^(resources|media|backup|backups|logs|temp|cache)$/i;
  await Promise.all(
    entries
      .filter((e) => e.isDirectory() && !skip.test(e.name))
      .map((e) => walk(path.join(dir, e.name), depth + 1, found)),
  );
}

let lastFound = new Map<string, EasyWorshipKind>();

/** Every EasyWorship library on this computer, newest first. Empty off Windows unless one is found. */
export async function findEasyWorshipLibraries(): Promise<EasyWorshipLibrary[]> {
  const found = new Map<string, EasyWorshipLibrary>();
  await Promise.all(candidateRoots().map((r) => walk(r, 0, found)));
  const list = [...found.values()].sort((a, b) => b.modified - a.modified);
  lastFound = new Map(list.map((l) => [l.dir.toLowerCase(), l.kind]));
  return list;
}

/** The two files of a library that findEasyWorshipLibraries() returned, for its kind. */
export async function readEasyWorshipLibrary(dir: string): Promise<EasyWorshipFiles> {
  const kind = typeof dir === "string" ? lastFound.get(dir.toLowerCase()) : undefined;
  if (!kind) throw new Error("That folder was not found by the EasyWorship search.");
  const entries = await fs.readdir(dir);
  const pick = (name: string) => entries.find((e) => e.toLowerCase() === name);
  const songsName = pick(SONGS);
  const otherName = pick(kind === "6/7" ? WORDS : MEMO);
  if (!songsName || !otherName) {
    throw new Error(kind === "6/7" ? "Songs.db or SongWords.db is missing from that folder." : "Songs.DB or Songs.MB is missing from that folder.");
  }
  const [songs, other] = await Promise.all([
    fs.readFile(path.join(dir, songsName)),
    fs.readFile(path.join(dir, otherName)),
  ]);
  return kind === "6/7"
    ? { kind, songs: new Uint8Array(songs), words: new Uint8Array(other) }
    : { kind, songs: new Uint8Array(songs), memo: new Uint8Array(other) };
}
