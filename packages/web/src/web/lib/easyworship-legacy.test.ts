/**
 * Run with: bun test src/web/lib/easyworship-legacy.test.ts
 *
 * Songs.DB / Songs.MB here are built byte by byte to the Paradox layout
 * OpenLP's EasyWorship importer reads (header, field list, data blocks, memo
 * blocks of type 2 and 3; see easyworship-legacy.ts), not copied from a real
 * library - so these prove the reader does what it says to that layout.
 *
 * Set EW_SAMPLES to a folder holding OpenLP's real test files
 * (tests/resources/songs/easyworship: Songs.DB, Songs.MB) to also check
 * against those; the expected text is what OpenLP's own test expects.
 */
import { expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { isParadoxSongs, readEasyWorshipLegacyLibrary } from "./easyworship-legacy";

type Spec = { name: string; type: number; size: number };
const FIELDS: Spec[] = [
  { name: "Title", type: 0x01, size: 51 },
  { name: "Author", type: 0x01, size: 51 },
  { name: "Copyright", type: 0x01, size: 101 },
  { name: "Administrator", type: 0x01, size: 51 },
  { name: "Song Number", type: 0x01, size: 11 },
  { name: "Words", type: 0x0c, size: 11 }, // memo: 1 leading byte + 10-byte pointer
];
const RECORD = FIELDS.reduce((n, f) => n + f.size, 0);

const cp1252 = (s: string) => Uint8Array.from(s, (c) => ({ "é": 0xe9, "ø": 0xf8 } as Record<string, number>)[c] ?? c.charCodeAt(0));

type Song = { title: string; author?: string; copyright?: string; admin?: string; words: string | null };

/** Songs.DB + Songs.MB: song 0 in a type-2 memo block, the rest as sub-blocks of one type-3 block. */
function build(songs: Song[], { blockSize = 1, codePage = 437, perBlock = 2 } = {}) {
  // --- memo file: 0x100-byte header block, then data
  const memo = new Uint8Array(0x4000);
  const pointers: { at: number; len: number }[] = [];
  let next = 0x1000;
  songs.forEach((s, i) => {
    if (s.words == null) return pointers.push({ at: 0, len: 0 });
    const data = cp1252(s.words);
    if (i === 0) {
      memo[next] = 2; // single-blob block: data 9 bytes in
      memo.set(data, next + 9);
      pointers.push({ at: next, len: data.length });
      next += 0x1000;
    } else {
      // a type-3 block of sub-blocks; the table entry at 12 + 5n gives the
      // data's place in 16-byte units
      const block = next;
      memo[block] = 3;
      const sub = i - 1;
      const unit = 0x40 + sub * 0x20;
      memo[block + 12 + 5 * sub] = unit;
      memo.set(data, block + unit * 16);
      pointers.push({ at: block + sub, len: data.length });
    }
  });

  // --- table
  const header = 0x800;
  const nBlocks = Math.ceil(songs.length / perBlock);
  const blockBytes = 1024 * blockSize;
  const db = new Uint8Array(header + nBlocks * blockBytes);
  const dv = new DataView(db.buffer);
  dv.setInt16(0, RECORD, true);
  dv.setInt16(2, header, true);
  db[5] = blockSize;
  dv.setInt16(14, 1, true); // first block
  dv.setInt16(33, FIELDS.length, true);
  dv.setInt16(106, codePage, true);
  FIELDS.forEach((f, i) => {
    db[120 + i * 2] = f.type;
    db[121 + i * 2] = f.size;
  });
  let pos = 120 + FIELDS.length * 2 + 4 + FIELDS.length * 4 + 261;
  for (const f of FIELDS) {
    db.set(cp1252(f.name), pos);
    pos += f.name.length + 1;
  }
  for (let b = 0; b < nBlocks; b++) {
    const start = header + b * blockBytes;
    const recs = songs.slice(b * perBlock, (b + 1) * perBlock);
    dv.setInt16(start, b + 1 < nBlocks ? b + 2 : 0, true); // next block
    dv.setInt16(start + 4, (recs.length - 1) * RECORD, true);
    recs.forEach((s, r) => {
      const i = b * perBlock + r;
      let at = start + 6 + r * RECORD;
      const put = (v: string | undefined, size: number) => {
        if (v) db.set(cp1252(v).subarray(0, size - 1), at);
        at += size;
      };
      put(s.title, 51);
      put(s.author, 51);
      put(s.copyright, 101);
      put(s.admin, 51);
      put(undefined, 11);
      const p = pointers[i];
      if (p.len) {
        db[at] = 0x7b; // leading copy of the memo, ignored
        dv.setUint32(at + 1, p.at, true);
        dv.setUint32(at + 5, p.len, true);
      }
    });
  }
  return { db, memo };
}

const rtf = (body: string) => `{\\rtf1\\ansi\\deff0{\\fonttbl{\\f0 Arial;}}\\pard ${body}}`;

test("reads title, author, copyright and memo words from both memo block kinds", () => {
  const { db, memo } = build([
    { title: "Amazing Grace", author: "John Newton", copyright: "Public Domain", words: rtf("Verse 1\\par Amazing grace\\par\\par Chorus\\par My chains") },
    { title: "Second", author: "A / B", copyright: "2009 Someone", admin: "Admin Co", words: rtf("Verse 1\\par Line two") },
    { title: "No Words", words: null },
    { title: "Café", words: rtf("Verse 1\\par S\\'f8ren café") },
  ]);
  expect(isParadoxSongs(db)).toBe(true);
  const lib = readEasyWorshipLegacyLibrary(db, memo);
  expect(lib.skipped).toBe(1);
  expect(lib.songs.map((s) => s.title)).toEqual(["Amazing Grace", "Second", "Café"]);
  expect(lib.songs[0]).toEqual({
    title: "Amazing Grace",
    authors: ["John Newton"],
    copyright: "Public Domain",
    text: "Verse 1\nAmazing grace\n\nChorus\nMy chains",
  });
  expect(lib.songs[1].authors).toEqual(["A", "B"]);
  expect(lib.songs[1].copyright).toBe("2009 Someone, Administered by Admin Co");
  // \'f8 in the RTF and a raw 0xE9 byte, both Windows-1252
  expect(lib.songs[2].text).toBe("Verse 1\nSøren café");
});

test("walks a chain of data blocks of a larger block size", () => {
  const songs = Array.from({ length: 5 }, (_, i) => ({ title: `Song ${i + 1}`, words: rtf(`Verse 1\\par Line ${i + 1}`) }));
  const { db, memo } = build(songs, { blockSize: 2, perBlock: 2 });
  const lib = readEasyWorshipLegacyLibrary(db, memo);
  expect(lib.songs.map((s) => s.title)).toEqual(["Song 1", "Song 2", "Song 3", "Song 4", "Song 5"]);
  expect(lib.songs[4].text).toBe("Verse 1\nLine 5");
});

test("code page 852 reads text as Windows-1250", () => {
  const { db, memo } = build([{ title: "x", words: "{\\rtf1\\ansi Verse 1\\par \\'9a}" }], { codePage: 852 });
  expect(readEasyWorshipLegacyLibrary(db, memo).songs[0].text).toBe("Verse 1\nš");
});

test("other files give a readable error", () => {
  expect(() => readEasyWorshipLegacyLibrary(new Uint8Array(100), new Uint8Array(0))).toThrow(/2007 or 2009/);
  const { db, memo } = build([{ title: "x", words: rtf("a") }]);
  db.set(cp1252("Xitle"), 120 + FIELDS.length * 6 + 4 + 261);
  expect(() => readEasyWorshipLegacyLibrary(db, memo)).toThrow(/Title/);
});

const samples = process.env.EW_SAMPLES;
test.skipIf(!samples || !existsSync(path.join(samples ?? "", "Songs.DB")))("OpenLP's real Songs.DB / Songs.MB", () => {
  const lib = readEasyWorshipLegacyLibrary(
    readFileSync(path.join(samples!, "Songs.DB")),
    readFileSync(path.join(samples!, "Songs.MB")),
  );
  expect(lib.songs.map((s) => s.title)).toEqual(["Amazing Grace", "Beautiful Garden Of Prayer", "Vi pløjed og vi så'de"]);
  expect(lib.songs[0].authors).toEqual(["John Newton"]);
  expect(lib.songs[0].copyright).toBe("Public Domain");
  expect(lib.songs[0].text.startsWith("Verse 1\nAmazing grace how sweet the sound,\nThat saved a wretch like me;")).toBe(true);
  expect(lib.songs[2].text).toContain("Vi pløjed og vi så'de\nvor sæd i sorten jord,");
});
