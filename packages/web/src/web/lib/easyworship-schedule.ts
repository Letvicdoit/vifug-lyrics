/**
 * EasyWorship schedule files -> the songs in them, as plain song text.
 *
 * Two formats, both read the way OpenLP's EasyWorship importer reads them
 * (import_ews / import_ewsx in openlp/plugins/songs/lib/importers/easyworship.py):
 *
 * `.ews` (EasyWorship 2007 / 2009). Binary; layout as documented in
 * lithium-ews "ews file format.md" (Gerrit Meinders), which OpenLP cites:
 *
 *   header   "EasyWorship Schedule File Version" + "  1.6" / "    3" / "    5"
 *            (38 bytes); entry count (int32le) and entry length (int16le) at
 *            40/44, 48/52 or 56/60 for those versions; entries follow directly
 *   entry    title @0 (50), author @307 (50), copyright @358 (100),
 *            administrator @459 (50), all NUL-padded; content pointer @800
 *            (int32le); content type @820 (int32le, 1 = song)
 *   content  length L (int32le), then a zlib stream (deflate + Adler-32) of
 *            L - 10 bytes holding the song's RTF, then 4 unknown bytes and the
 *            inflated length (int32le)
 *
 * `.ewsx` (EasyWorship 6 / 7). A zip holding `main.db`, a SQLite database.
 * Songs are `presentation` rows with presentation_type = 6; each slide's words
 * are the RTF in `resource_text`, joined through `element` (element_type = 6,
 * element_style_type = 4) and `slide`, in slide order_index. The slide's RTF
 * starts with its name line ("Verse 1"), as a library song does.
 *
 * Only songs are taken; scripture, media and other items are left out.
 */
import type { SqlJsStatic } from "sql.js";
import { decodeCell, splitAuthors, windowsDecoder, wordsToText, type EwLibrary, type EwSong } from "./easyworship";

const EWS_MAGIC = "EasyWorship Schedule File Version";
/** Header field offsets by version, from the spec. */
const EWS_VERSIONS: Record<string, number> = { "1.6": 40, "3": 48, "5": 56 };

const toBytes = (b: ArrayBuffer | Uint8Array) => (b instanceof Uint8Array ? b : new Uint8Array(b));

export type ScheduleKind = "ews" | "ewsx";

/** Which schedule format the bytes are, or null when neither. */
export function scheduleKind(bytes: ArrayBuffer | Uint8Array): ScheduleKind | null {
  const b = toBytes(bytes);
  if (b.length >= 38 && new TextDecoder("latin1").decode(b.subarray(0, EWS_MAGIC.length)) === EWS_MAGIC) return "ews";
  if (b.length >= 4 && b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04) return "ewsx";
  return null;
}

async function inflateZlib(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function credit(copyright: string, admin: string): string | null {
  return [copyright, admin && `Administered by ${admin}`].filter(Boolean).join(", ") || null;
}

/** The songs in an EasyWorship 2007/2009 `.ews` schedule. */
export async function readEwsSchedule(file: ArrayBuffer | Uint8Array): Promise<EwLibrary> {
  const b = toBytes(file);
  const bad = () => new Error("That is not an EasyWorship schedule file.");
  if (scheduleKind(b) !== "ews") throw bad();
  const version = new TextDecoder("latin1").decode(b.subarray(EWS_MAGIC.length, 38)).trim();
  const headerPos = EWS_VERSIONS[version];
  if (headerPos === undefined) throw new Error(`That EasyWorship schedule is a version Vifug does not know (${version || "unknown"}).`);
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (b.length < headerPos + 6) throw bad();
  const count = dv.getInt32(headerPos, true);
  const entryLength = dv.getInt16(headerPos + 4, true);
  if (count < 0 || entryLength < 824) throw bad();

  const dec = windowsDecoder(1252);
  const str = (at: number, len: number) => {
    if (at + len > b.length) return "";
    // oxlint-disable-next-line no-control-regex -- a NUL ends the text
    return dec.decode(b.subarray(at, at + len)).replace(/\u0000.*$/s, "").trim();
  };

  const songs: EwSong[] = [];
  let skipped = 0;
  let pos = headerPos + 6;
  for (let i = 0; i < count; i++, pos += entryLength) {
    if (pos + entryLength > b.length) break;
    if (dv.getInt32(pos + 820, true) !== 1) continue; // not a song
    const title = str(pos, 50);
    const ptr = dv.getInt32(pos + 800, true);
    let body = "";
    try {
      if (ptr > 0 && ptr + 4 <= b.length) {
        const len = dv.getInt32(ptr, true);
        if (len > 10 && ptr + 4 + len - 10 <= b.length) {
          const rtf = await inflateZlib(b.subarray(ptr + 4, ptr + 4 + len - 10));
          body = wordsToText(rtf, 1252);
        }
      }
    } catch {
      body = "";
    }
    if (!title || !body) {
      skipped++;
      continue;
    }
    songs.push({
      title,
      authors: splitAuthors(str(pos + 307, 50)),
      copyright: credit(str(pos + 358, 100), str(pos + 459, 50)),
      text: body,
    });
  }
  return { songs, skipped };
}

/** The songs in an EasyWorship 6/7 `.ewsx` schedule. The SQLite engine is passed in. */
export async function readEwsxSchedule(SQL: SqlJsStatic, file: ArrayBuffer | Uint8Array): Promise<EwLibrary> {
  const { default: JSZip } = await import("jszip");
  let dbBytes: Uint8Array;
  try {
    // EasyWorship writes main.db with a CRC that does not match (OpenLP skips
    // the check too); JSZip only checks it when asked, so it is not asked.
    const zip = await JSZip.loadAsync(toBytes(file));
    const entry = Object.values(zip.files).find((f) => !f.dir && f.name.toLowerCase().split("/").pop() === "main.db");
    if (!entry) throw new Error("no main.db");
    dbBytes = await entry.async("uint8array");
  } catch {
    throw new Error("That is not an EasyWorship 6 or 7 schedule file.");
  }

  let db: InstanceType<SqlJsStatic["Database"]>;
  try {
    db = new SQL.Database(dbBytes);
  } catch {
    throw new Error("The schedule's database could not be opened.");
  }
  try {
    const text = (v: unknown) => decodeCell(v).trim();
    const songs: EwSong[] = [];
    let skipped = 0;
    // The columns OpenLP reads first; `administrator` and `order_index` are in
    // the schedules seen so far, but are not relied on.
    const queries = [
      "SELECT rowid, title, author, copyright, administrator FROM presentation WHERE presentation_type = 6 ORDER BY order_index, rowid",
      "SELECT rowid, title, author, copyright, NULL FROM presentation WHERE presentation_type = 6",
    ];
    let rows: unknown[][] | null = null;
    for (const q of queries) {
      try {
        const st = db.prepare(q);
        const got: unknown[][] = [];
        while (st.step()) got.push(st.get());
        st.free();
        rows = got;
        break;
      } catch {
        /* try the plainer query */
      }
    }
    if (!rows) throw new Error("That schedule has no song list - is it an EasyWorship 6 or 7 schedule?");
    const slides = db.prepare(
      "SELECT rt.rtf FROM element AS e JOIN slide AS s ON e.slide_id = s.rowid " +
        "JOIN resource_text AS rt ON rt.resource_id = e.foreground_resource_id " +
        "WHERE e.element_type = 6 AND e.element_style_type = 4 AND s.presentation_id = ? ORDER BY s.order_index",
    );
    try {
      for (const [rowid, title, author, copyright, admin] of rows) {
        slides.bind([rowid as number]);
        const parts: string[] = [];
        while (slides.step()) {
          const t = wordsToText(slides.get()[0]);
          if (t) parts.push(t);
        }
        slides.reset();
        const name = text(title);
        const body = parts.join("\n\n");
        if (!name || !body) {
          skipped++;
          continue;
        }
        songs.push({
          title: name,
          authors: splitAuthors(text(author)),
          copyright: credit(text(copyright), text(admin)),
          text: body,
        });
      }
    } finally {
      slides.free();
    }
    return { songs, skipped };
  } finally {
    db.close();
  }
}

/** Either kind of schedule, told apart by its first bytes. */
export async function readEasyWorshipSchedule(
  loadSql: () => Promise<SqlJsStatic>,
  file: ArrayBuffer | Uint8Array,
): Promise<EwLibrary> {
  const kind = scheduleKind(file);
  if (kind === "ews") return readEwsSchedule(file);
  if (kind === "ewsx") return readEwsxSchedule(await loadSql(), file);
  throw new Error("That is not an EasyWorship schedule file (.ews or .ewsx).");
}
