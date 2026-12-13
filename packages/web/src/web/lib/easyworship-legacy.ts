/**
 * EasyWorship 2007 / 2009 song library -> plain song text.
 *
 * These versions keep the songs in a Paradox table in `Databases\Data`:
 *
 *   Songs.DB  the table: one fixed-size record per song (Title, Author,
 *             Copyright, Administrator, Words, ...)
 *   Songs.MB  its memo file: the words, as RTF, live here; the record only
 *             holds a pointer to them
 *
 * The layout below follows OpenLP's EasyWorship importer (import_db /
 * db_set_record_struct / db_get_field in
 * openlp/plugins/songs/lib/importers/easyworship.py), field for field:
 *
 *   header      record size @0 (int16le), header size @2 (int16le, 0x800),
 *               block size in KiB @5 (1-4), first data block @14 (int16le),
 *               field count @33 (int16le), code page @106 (int16le)
 *   fields      @120: (type, size) byte pairs, one per field; then a 4-byte
 *               pointer, 4 bytes per field, a 261-byte table name, then the
 *               field names, NUL-terminated
 *   data block  @ header + (n - 1) * 1024 * blockSize: next block (int16le),
 *               previous block, bytes used - record size (int16le), records
 *   record      fields back to back, `size` bytes each; text fields are NUL
 *               padded; a memo field ends with a 10-byte pointer: offset into
 *               Songs.MB (uint32le, low byte = sub-block), length (uint32le)
 *   memo block  type byte 2: data 9 bytes in; type 3: a sub-block table, the
 *               data at block + 16 * table[12 + 5 * sub-block]
 *
 * EasyWorship itself documents none of this. As in easyworship.ts a song
 * without a title or words is counted and skipped, not fatal.
 */
import { splitAuthors, windowsDecoder, wordsToText, type EwLibrary, type EwSong } from "./easyworship";

/** Paradox field types OpenLP names; anything else is read as raw bytes of its size. */
const FIELD_MEMO = 0x0c;
const FIELD_BLOB = 0x0d;

type Field = { name: string; type: number; size: number; offset: number };

/**
 * Paradox code page (DOS) -> the Windows code page its text is in, as OpenLP
 * maps it. Only 852 -> 1250 is noted there as seen in real files; the others
 * are OpenLP's own guesses, kept the same so both read a file alike.
 */
const CODE_PAGES: Record<number, number> = {
  852: 1250, 737: 1253, 775: 1257, 855: 1251, 857: 1254, 866: 1251, 869: 1253, 862: 1255, 874: 874,
};

const toBytes = (b: ArrayBuffer | Uint8Array) => (b instanceof Uint8Array ? b : new Uint8Array(b));

/** The memo's bytes for a memo/blob field, or null when it points nowhere sensible. */
function readMemo(memo: Uint8Array, field: Uint8Array): Uint8Array | null {
  if (field.length < 10) return null;
  const dv = new DataView(field.buffer, field.byteOffset, field.byteLength);
  const pointer = dv.getUint32(field.length - 10, true);
  const length = dv.getUint32(field.length - 6, true);
  const subBlock = pointer & 0xff;
  const block = pointer - subBlock;
  if (block >= memo.length) return null;
  let start: number;
  const kind = memo[block];
  if (kind === 2) {
    start = block + 9;
  } else if (kind === 3) {
    if (subBlock > 63) return null;
    const at = block + 12 + 5 * subBlock;
    if (at >= memo.length) return null;
    start = block + memo[at] * 16;
  } else {
    return null;
  }
  if (start + length > memo.length) return null;
  return memo.subarray(start, start + length);
}

/** NUL-trimmed text of a fixed-size field. */
function fieldText(bytes: Uint8Array, dec: TextDecoder): string {
  let end = bytes.length;
  while (end > 0 && bytes[end - 1] === 0) end--;
  // oxlint-disable-next-line no-control-regex -- NUL padding
  return dec.decode(bytes.subarray(0, end)).replace(/\u0000/g, "").trim();
}

/** True when the first bytes look like a Songs.DB this reader understands. */
export function isParadoxSongs(db: ArrayBuffer | Uint8Array): boolean {
  const b = toBytes(db);
  if (b.length < 0x800) return false;
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  return dv.getInt16(2, true) === 0x800 && b[5] >= 1 && b[5] <= 4;
}

/**
 * Read a whole EasyWorship 2007/2009 library from Songs.DB and Songs.MB.
 * Throws a readable Error when the files are not what they should be.
 */
export function readEasyWorshipLegacyLibrary(
  songsDb: ArrayBuffer | Uint8Array,
  songsMb: ArrayBuffer | Uint8Array,
): EwLibrary {
  const db = toBytes(songsDb);
  const memo = toBytes(songsMb);
  if (!isParadoxSongs(db)) throw new Error("That Songs.DB is not an EasyWorship 2007 or 2009 song library.");
  const dv = new DataView(db.buffer, db.byteOffset, db.byteLength);
  const recordSize = dv.getInt16(0, true);
  const headerSize = dv.getInt16(2, true);
  const blockSize = db[5];
  const firstBlock = dv.getInt16(14, true);
  const numFields = dv.getInt16(33, true);
  if (recordSize <= 0 || numFields <= 0 || numFields > 255) {
    throw new Error("That Songs.DB is not an EasyWorship 2007 or 2009 song library.");
  }

  const codePage = dv.getInt16(106, true);
  const codepage = CODE_PAGES[codePage] ?? 1252;
  const dec = windowsDecoder(codepage);

  // Field names follow the (type, size) pairs, a pointer, one pointer per
  // field and the table name. OpenLP reads that name as 261 bytes; older
  // Paradox levels use 79, so that is tried when 261 finds no Title field.
  const readFields = (tableNameLength: number): Field[] | null => {
    let pos = 120 + numFields * 2 + 4 + numFields * 4 + tableNameLength;
    const fields: Field[] = [];
    let offset = 0;
    for (let i = 0; i < numFields; i++) {
      let end = pos;
      while (end < headerSize && db[end] !== 0) end++;
      if (end >= headerSize) return null;
      const type = db[120 + i * 2];
      const size = db[121 + i * 2];
      fields.push({ name: dec.decode(db.subarray(pos, end)), type, size, offset });
      offset += size;
      pos = end + 1;
    }
    if (offset !== recordSize) return null;
    return fields.some((f) => f.name === "Title") ? fields : null;
  };
  const fields = readFields(261) ?? readFields(79);
  if (!fields) throw new Error("That Songs.DB has no Title field - is it the songs table?");
  const find = (name: string) => fields.find((f) => f.name === name);
  const fTitle = find("Title")!;
  const fWords = find("Words");
  if (!fWords) throw new Error("That Songs.DB has no Words field - is it the songs table?");
  const fAuthor = find("Author");
  const fCopyright = find("Copyright");
  const fAdmin = find("Administrator");

  const songs: EwSong[] = [];
  let skipped = 0;
  const blockBytes = 1024 * blockSize;
  const seen = new Set<number>();
  let block = firstBlock;
  while (block > 0 && !seen.has(block)) {
    seen.add(block);
    const start = headerSize + (block - 1) * blockBytes;
    if (start + 6 > db.length) break;
    const next = dv.getInt16(start, true);
    const used = dv.getInt16(start + 4, true);
    const count = Math.floor((used + recordSize) / recordSize);
    for (let r = 0; r < count; r++) {
      const at = start + 6 + r * recordSize;
      if (at + recordSize > db.length || at + recordSize > start + blockBytes) break;
      const rec = db.subarray(at, at + recordSize);
      const raw = (f: Field | undefined) => (f ? rec.subarray(f.offset, f.offset + f.size) : null);
      const empty = (b: Uint8Array | null) => !b || b.every((x) => x === 0);
      const text = (f: Field | undefined) => {
        const b = raw(f);
        if (empty(b) || !f) return "";
        if (f.type === FIELD_MEMO || f.type === FIELD_BLOB) {
          const m = readMemo(memo, b!);
          return m ? fieldText(m, dec) : "";
        }
        return fieldText(b!, dec);
      };

      const title = text(fTitle);
      const wordsField = raw(fWords);
      const words = empty(wordsField) ? null : readMemo(memo, wordsField!);
      const body = words ? wordsToText(words, codepage) : "";
      if (!title || !body) {
        skipped++;
        continue;
      }
      const copyright = text(fCopyright);
      const admin = text(fAdmin);
      songs.push({
        title,
        authors: splitAuthors(text(fAuthor)),
        copyright: [copyright, admin && `Administered by ${admin}`].filter(Boolean).join(", ") || null,
        text: body,
      });
    }
    block = next;
  }
  return { songs, skipped };
}
