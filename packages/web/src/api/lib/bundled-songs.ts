import { eq } from "drizzle-orm";
import { db, rawClient } from "../database";
import * as schema from "../database/schema";
import { openHymnalSongs, type BundledSong } from "../seed-data/open-hymnal";
import { createSongWithSections } from "./songs";
import { parseStructure } from "./structure";
import { songKey } from "./song-key";

/**
 * Adds the bundled songs a library does not have yet. A song counts as there
 * when a song with the same title, or one starting with the same words, is in
 * the library - "Rock of Ages, Cleft for Me" and "Rock of Ages" are one hymn.
 */
export async function addBundledSongs(songs: BundledSong[] = openHymnalSongs): Promise<number> {
  const have = await db.select({ id: schema.songs.id, title: schema.songs.title }).from(schema.songs);
  const keys = new Set(have.map((s) => songKey(s.title)));
  const firsts = await rawClient.execute(
    "SELECT s.lyrics FROM sections s WHERE s.order_index = (SELECT MIN(order_index) FROM sections WHERE song_id = s.song_id)",
  ).catch(() => ({ rows: [] as unknown[] }));
  for (const r of firsts.rows as { lyrics?: string }[]) if (r.lyrics) keys.add(songKey(r.lyrics));
  let added = 0;
  for (const s of songs) {
    const sections = parseStructure(s.raw, s.title);
    const first = sections[0];
    if (!first) continue;
    if (keys.has(songKey(s.title)) || keys.has(songKey(first.lyrics))) continue;
    await createSongWithSections({
      title: s.title,
      authors: s.authors,
      copyright: "Public Domain",
      tags: s.tags,
      sections,
      source: "library",
    });
    keys.add(songKey(s.title));
    added++;
  }
  return added;
}

const ONCE_ID = "bundled-songs-2026-12-open-hymnal";

/**
 * Once per install, after the update that brought these songs: a church
 * library gets them. Skipped for a library that holds none of the bundled
 * hymns (started empty, or not used for worship), and never run again, so a
 * song the operator deleted stays deleted.
 */
export async function addBundledSongsOnce(): Promise<void> {
  try {
    await rawClient.execute("CREATE TABLE IF NOT EXISTS applied_migrations (id TEXT PRIMARY KEY, applied_at TEXT NOT NULL)");
    const done = await rawClient.execute({ sql: "SELECT id FROM applied_migrations WHERE id = ?", args: [ONCE_ID] });
    if (done.rows.length) return;
    const bundled = await db.select({ id: schema.songs.id }).from(schema.songs).where(eq(schema.songs.source, "library")).limit(1);
    if (bundled.length) await addBundledSongs();
    await rawClient.execute({
      sql: "INSERT INTO applied_migrations (id, applied_at) VALUES (?, ?)",
      args: [ONCE_ID, new Date().toISOString()],
    });
  } catch {
    /* tried again at the next start */
  }
}
