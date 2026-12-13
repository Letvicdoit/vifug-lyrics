/**
 * Finds an EasyWorship 6/7 song library on this computer, so moving the songs
 * across is one click instead of a hunt for two files.
 *
 * EasyWorship keeps a library as two SQLite files, Songs.db and SongWords.db,
 * side by side in a `Databases\Data` folder under its profile folder, which is
 * normally somewhere below `Documents\Softouch\EasyWorship` (the public
 * Documents folder by default; the user's own Documents on some installs), and
 * sometimes has a version folder in between (`Default\v6.1\Databases\Data`).
 * Rather than trust one exact path, the likely roots are searched a few levels
 * deep for any folder holding both files.
 *
 * Only these two file names are ever read, and only from a folder this search
 * itself found, so the renderer cannot use this to read anything else.
 */
import path from "node:path";
import fs from "node:fs/promises";
import os from "node:os";

export type EasyWorshipLibrary = {
  /** The folder holding Songs.db and SongWords.db. */
  dir: string;
  /** The profile name EasyWorship shows ("Default"), when it can be told. */
  profile: string;
  /** When SongWords.db last changed, ms since 1970: the library in use is usually the newest. */
  modified: number;
  /** Size of SongWords.db in bytes, a rough sign of how many songs it holds. */
  size: number;
};

const SONGS = "songs.db";
const WORDS = "songwords.db";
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
  if (files.has(SONGS) && files.has(WORDS)) {
    try {
      const st = await fs.stat(path.join(dir, files.get(WORDS)!));
      found.set(dir.toLowerCase(), { dir, profile: profileOf(dir), modified: st.mtimeMs, size: st.size });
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

let lastFound = new Set<string>();

/** Every EasyWorship library on this computer, newest first. Empty off Windows unless one is found. */
export async function findEasyWorshipLibraries(): Promise<EasyWorshipLibrary[]> {
  const found = new Map<string, EasyWorshipLibrary>();
  await Promise.all(candidateRoots().map((r) => walk(r, 0, found)));
  const list = [...found.values()].sort((a, b) => b.modified - a.modified);
  lastFound = new Set(list.map((l) => l.dir.toLowerCase()));
  return list;
}

/** The two databases of a library that findEasyWorshipLibraries() returned. */
export async function readEasyWorshipLibrary(dir: string): Promise<{ songs: Uint8Array; words: Uint8Array }> {
  if (typeof dir !== "string" || !lastFound.has(dir.toLowerCase())) {
    throw new Error("That folder was not found by the EasyWorship search.");
  }
  const entries = await fs.readdir(dir);
  const pick = (name: string) => entries.find((e) => e.toLowerCase() === name);
  const songsName = pick(SONGS);
  const wordsName = pick(WORDS);
  if (!songsName || !wordsName) throw new Error("Songs.db or SongWords.db is missing from that folder.");
  const [songs, words] = await Promise.all([
    fs.readFile(path.join(dir, songsName)),
    fs.readFile(path.join(dir, wordsName)),
  ]);
  return { songs: new Uint8Array(songs), words: new Uint8Array(words) };
}
