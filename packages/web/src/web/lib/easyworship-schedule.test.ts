/**
 * Run with: bun test src/web/lib/easyworship-schedule.test.ts
 *
 * The schedules here are built to the documented layouts (the .ews spec in
 * lithium-ews "ews file format.md" that OpenLP cites, and the .ewsx main.db
 * tables OpenLP queries), not copied from real EasyWorship schedules - so
 * these prove the reader does what it says to that layout.
 *
 * Set EW_SAMPLES to a folder holding OpenLP's real test files
 * (tests/resources/songs/easyworship: test1.ews, test1.ewsx) to also check
 * against those.
 */
import { expect, test } from "bun:test";
import { deflateSync } from "node:zlib";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import initSqlJs from "sql.js";
import JSZip from "jszip";
import { readEasyWorshipSchedule, readEwsSchedule, readEwsxSchedule, scheduleKind } from "./easyworship-schedule";

const latin1 = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0) & 0xff);

type Item = { title: string; type: number; author?: string; copyright?: string; admin?: string; rtf?: string };

function buildEws(items: Item[], version: "1.6" | "3" | "5" = "5") {
  const headerPos = { "1.6": 40, "3": 48, "5": 56 }[version];
  const entryLength = { "1.6": 848, "3": 1528, "5": 1816 }[version];
  const entriesAt = headerPos + 6;
  const contents = items.map((it) => {
    if (!it.rtf) return new Uint8Array(0);
    const z = new Uint8Array(deflateSync(latin1(it.rtf))); // zlib: header + deflate + Adler-32
    const raw = latin1(it.rtf);
    const out = new Uint8Array(4 + z.length + 4 + 4 + 2);
    const dv = new DataView(out.buffer);
    dv.setInt32(0, z.length + 10, true); // L: OpenLP reads L - 10 bytes of zlib stream
    out.set(z, 4);
    out.set([0x51, 0x4b, 0x03, 0x04], 4 + z.length);
    dv.setInt32(4 + z.length + 4, raw.length, true);
    out.set([0x08, 0x00], 4 + z.length + 8);
    return out;
  });
  let size = entriesAt + items.length * entryLength;
  const ptrs = contents.map((c) => {
    const p = c.length ? size : 0;
    size += c.length;
    return p;
  });
  const b = new Uint8Array(size);
  const dv = new DataView(b.buffer);
  b.set(latin1(`EasyWorship Schedule File Version${version.padStart(5, " ")}`), 0);
  dv.setInt32(headerPos, items.length, true);
  dv.setInt16(headerPos + 4, entryLength, true);
  items.forEach((it, i) => {
    const e = entriesAt + i * entryLength;
    b.set(latin1(it.title), e);
    if (it.author) b.set(latin1(it.author), e + 307);
    if (it.copyright) b.set(latin1(it.copyright), e + 358);
    if (it.admin) b.set(latin1(it.admin), e + 459);
    dv.setInt32(e + 800, ptrs[i], true);
    dv.setInt32(e + 820, it.type, true);
    if (contents[i].length) b.set(contents[i], ptrs[i]);
  });
  return b;
}

const rtf = (body: string) => `{\\rtf1\\ansi\\deff0{\\fonttbl{\\f0 Arial;}}\\pard ${body}}`;

test(".ews: songs come out, other items are left out", async () => {
  for (const version of ["1.6", "3", "5"] as const) {
    const file = buildEws(
      [
        { title: "Amazing Grace", type: 1, author: "John Newton; Chris Tomlin", copyright: "Public Domain", admin: "Adm", rtf: rtf("Verse 1\\par Amazing grace\\par\\par Chorus\\par My chains are gone") },
        { title: "John 3:16", type: 2, rtf: rtf("For God so loved") },
        { title: "Video", type: 4 },
        { title: "Søren", type: 1, rtf: rtf("Verse 1\\par S\\'f8ren") },
      ],
      version,
    );
    expect(scheduleKind(file)).toBe("ews");
    const lib = await readEwsSchedule(file);
    expect(lib.songs.map((s) => s.title)).toEqual(["Amazing Grace", "Søren"]);
    expect(lib.songs[0]).toEqual({
      title: "Amazing Grace",
      authors: ["John Newton", "Chris Tomlin"],
      copyright: "Public Domain, Administered by Adm",
      text: "Verse 1\nAmazing grace\n\nChorus\nMy chains are gone",
    });
    expect(lib.songs[1].text).toBe("Verse 1\nSøren");
  }
});

test(".ews: an unknown version is named", async () => {
  const file = buildEws([]);
  file.set(latin1("  9.9"), 33);
  await expect(readEwsSchedule(file)).rejects.toThrow(/9\.9/);
});

async function buildEwsx() {
  const SQL = await initSqlJs();
  const db = new SQL.Database();
  db.run(`CREATE TABLE presentation (rowid integer PRIMARY KEY, presentation_type int8, order_index integer,
    title text, author text, copyright text, administrator text, reference_number text)`);
  db.run(`CREATE TABLE slide (rowid integer PRIMARY KEY, presentation_id integer, title text, order_index integer)`);
  db.run(`CREATE TABLE element (rowid integer PRIMARY KEY, slide_id integer, element_type int8, element_style_type int8, foreground_resource_id integer)`);
  db.run(`CREATE TABLE resource_text (rowid integer PRIMARY KEY, resource_id integer, rtf rtf)`);
  db.run("INSERT INTO presentation VALUES (1, 6, 0, 'Amazing Grace', 'John Newton', 'Public Domain', '', '22025')");
  db.run("INSERT INTO presentation VALUES (2, 13, 1, 'Blank', '', '', '', '')");
  db.run("INSERT INTO presentation VALUES (3, 6, 2, 'Empty', '', '', '', '')");
  // Slides inserted out of order: order_index decides.
  const slides: [number, number, string][] = [
    [11, 1, "Chorus\\par My chains are gone"],
    [10, 0, "Verse 1\\par Amazing grace\\par how sweet"],
  ];
  let res = 100;
  for (const [id, order, body] of slides) {
    db.run("INSERT INTO slide VALUES (?, 1, '', ?)", [id, order]);
    // a blank background element (style 5) beside the words element (style 4)
    db.run("INSERT INTO element VALUES (NULL, ?, 6, 5, ?)", [id, res]);
    db.run("INSERT INTO resource_text VALUES (NULL, ?, ?)", [res++, rtf("\\par")]);
    db.run("INSERT INTO element VALUES (NULL, ?, 6, 4, ?)", [id, res]);
    db.run("INSERT INTO resource_text VALUES (NULL, ?, ?)", [res++, rtf(body)]);
  }
  const zip = new JSZip();
  zip.file("main.db", db.export());
  zip.folder("media");
  return { SQL, file: await zip.generateAsync({ type: "uint8array", compression: "DEFLATE" }) };
}

test(".ewsx: songs from main.db, slides in order", async () => {
  const { SQL, file } = await buildEwsx();
  expect(scheduleKind(file)).toBe("ewsx");
  const lib = await readEwsxSchedule(SQL, file);
  expect(lib.skipped).toBe(1); // "Empty" has no slides
  expect(lib.songs).toEqual([
    {
      title: "Amazing Grace",
      authors: ["John Newton"],
      copyright: "Public Domain",
      text: "Verse 1\nAmazing grace\nhow sweet\n\nChorus\nMy chains are gone",
    },
  ]);
  const again = await readEasyWorshipSchedule(async () => SQL, file);
  expect(again.songs.length).toBe(1);
});

test("other files give a readable error", async () => {
  await expect(readEasyWorshipSchedule(() => initSqlJs(), latin1("hello world"))).rejects.toThrow(/schedule/);
  const zip = new JSZip();
  zip.file("other.txt", "x");
  const SQL = await initSqlJs();
  await expect(readEwsxSchedule(SQL, await zip.generateAsync({ type: "uint8array" }))).rejects.toThrow(/6 or 7/);
});

const samples = process.env.EW_SAMPLES;
const OPENLP_TEXT_START = "Verse 1\nVi pløjed og vi så'de\nvor sæd i sorten jord,";
test.skipIf(!samples || !existsSync(path.join(samples ?? "", "test1.ews")))("OpenLP's real test1.ews / test1.ewsx", async () => {
  for (const f of ["test1.ews", "test1.ewsx"]) {
    const lib = await readEasyWorshipSchedule(() => initSqlJs(), readFileSync(path.join(samples!, f)));
    expect(lib.songs.map((s) => s.title)).toEqual(["Vi pløjed og vi så'de"]);
    expect(lib.songs[0].authors).toEqual(["Matthias Claudius"]);
    expect(lib.songs[0].text.startsWith(OPENLP_TEXT_START)).toBe(true);
    expect(lib.songs[0].text).toContain("Chorus\nAlle gode gaver");
  }
});
