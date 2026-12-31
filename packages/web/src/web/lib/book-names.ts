/**
 * The ways people actually type a book of the Bible.
 *
 * parseReference matches what was typed against the canon's names, which
 * covers full names and anything that starts the same way ("1 cor", "gen").
 * It does not cover the standard abbreviations that are not a start of the
 * name ("1kgs", "jn", "mk") or a Roman numeral in front of the number ("II
 * Kings", "iii john"). This does.
 *
 * Only abbreviations that point at one book are listed. "jo" and "ph" could
 * be several, so they are left to the existing matching rather than guessed.
 */

/** "I", "II", "III", "1st", "First" ... at the front of a book name, as a digit. */
const NUMERALS: [RegExp, string][] = [
  [/^(?:iii|3rd|third)[\s.]*(?=[a-z])/, "3 "],
  [/^(?:ii|2nd|second)[\s.]*(?=[a-z])/, "2 "],
  // A bare "i" must be followed by a space or dot: "isaiah" is not "I saiah".
  [/^(?:1st|first)[\s.]*(?=[a-z])/, "1 "],
  [/^i[\s.]+(?=[a-z])/, "1 "],
];

/** Lower-case the text and turn a leading Roman or spelled-out number into a digit. */
export function normaliseBookText(raw: string): string {
  let s = raw.trim().toLowerCase().replace(/\s+/g, " ");
  // "ii." / "iii." need the dot handled before the numeral rules.
  for (const [re, digit] of NUMERALS) {
    if (re.test(s)) {
      s = s.replace(re, digit);
      break;
    }
  }
  return s.replace(/\s+/g, " ").trim();
}

/** Compact form used as the table key: no spaces or dots. */
const compact = (s: string) => s.replace(/[\s.]+/g, "");

const TABLE: Record<string, string[]> = {
  Genesis: ["gen", "ge", "gn"],
  Exodus: ["ex", "exo", "exod"],
  Leviticus: ["lev", "le", "lv"],
  Numbers: ["num", "nu", "nm", "nb"],
  Deuteronomy: ["deut", "dt"],
  Joshua: ["josh", "jos", "jsh"],
  Judges: ["judg", "jdg", "jg", "jdgs"],
  Ruth: ["ru", "rth"],
  Nehemiah: ["neh", "ne"],
  Esther: ["est", "esth"],
  Job: ["jb"],
  Psalms: ["ps", "psa", "psalm", "pslm", "psm", "pss"],
  Proverbs: ["prov", "pro", "prv", "pr"],
  Ecclesiastes: ["eccl", "eccles", "ecc", "ec", "qoh"],
  "Song of Solomon": ["song", "sos", "ss", "sng", "songofsongs", "canticles"],
  Isaiah: ["isa", "is"],
  Jeremiah: ["jer", "je", "jr"],
  Lamentations: ["lam", "la"],
  Ezekiel: ["ezek", "eze", "ezk"],
  Daniel: ["dan", "dn", "da"],
  Hosea: ["hos", "ho"],
  Joel: ["jl"],
  Amos: ["am", "amo"],
  Obadiah: ["ob", "oba", "obad"],
  Jonah: ["jnh"],
  Micah: ["mic", "mc"],
  Nahum: ["nah", "na", "nam"],
  Habakkuk: ["hab", "hb"],
  Zephaniah: ["zeph", "zep", "zp"],
  Haggai: ["hag", "hg"],
  Zechariah: ["zech", "zec", "zc"],
  Malachi: ["mal", "ml"],
  Matthew: ["matt", "mt", "mat"],
  Mark: ["mk", "mrk", "mar"],
  Luke: ["lk", "luk"],
  John: ["jn", "jhn", "joh"],
  Acts: ["ac", "act"],
  Romans: ["rom", "ro", "rm"],
  Galatians: ["gal", "ga"],
  Ephesians: ["eph", "ep", "ephes"],
  Philippians: ["php", "pp"],
  Colossians: ["col", "cl"],
  Titus: ["tit"],
  Philemon: ["phlm", "phm", "philem"],
  Hebrews: ["heb"],
  James: ["jas", "jm", "jam"],
  Jude: ["jud", "jd"],
  Revelation: ["rev", "rv", "revelations", "apocalypse"],
};

/** Numbered books: the short forms of the book, tried after the number. */
const NUMBERED: Record<string, { name: string; forms: string[]; counts: number[] }> = {
  Samuel: { name: "Samuel", forms: ["sa", "sam", "sm"], counts: [1, 2] },
  Kings: { name: "Kings", forms: ["ki", "kg", "kgs", "king", "kin"], counts: [1, 2] },
  Chronicles: { name: "Chronicles", forms: ["ch", "chr", "chron", "chro"], counts: [1, 2] },
  Corinthians: { name: "Corinthians", forms: ["co", "cor", "corin"], counts: [1, 2] },
  Thessalonians: { name: "Thessalonians", forms: ["th", "thes", "thess"], counts: [1, 2] },
  Timothy: { name: "Timothy", forms: ["ti", "tim"], counts: [1, 2] },
  Peter: { name: "Peter", forms: ["pe", "pet", "pt", "ptr"], counts: [1, 2] },
  John: { name: "John", forms: ["jn", "jhn", "jo", "joh"], counts: [1, 2, 3] },
};

const ALIASES: Map<string, string> = (() => {
  const m = new Map<string, string>();
  for (const [name, forms] of Object.entries(TABLE)) for (const f of forms) m.set(f, name);
  for (const b of Object.values(NUMBERED)) {
    for (const n of b.counts) for (const f of b.forms) m.set(`${n}${f}`, `${n} ${b.name}`);
  }
  return m;
})();

/**
 * The canon name a typed book stands for, or null. `raw` is what was typed,
 * before or after normaliseBookText.
 */
export function bookNameForAlias(raw: string): string | null {
  return ALIASES.get(compact(normaliseBookText(raw))) ?? null;
}

/** The 66 books, as they are named in English Bibles. */
// One string, not 66 literals, so the UI-text extractor does not take the names for labels to translate
// (a leading "|" and "_" for spaces keep it from reading as a sentence).
export const CANON_BOOKS: readonly string[] = (
  "|Genesis|Exodus|Leviticus|Numbers|Deuteronomy|Joshua|Judges|Ruth|1_Samuel|2_Samuel|1_Kings|2_Kings|1_Chronicles|2_Chronicles|Ezra|Nehemiah|Esther|Job|Psalms|Proverbs|Ecclesiastes|Song_of_Solomon" +
  "|Isaiah|Jeremiah|Lamentations|Ezekiel|Daniel|Hosea|Joel|Amos|Obadiah|Jonah|Micah|Nahum|Habakkuk|Zephaniah|Haggai|Zechariah|Malachi|Matthew|Mark|Luke|John|Acts" +
  "|Romans|1_Corinthians|2_Corinthians|Galatians|Ephesians|Philippians|Colossians|1_Thessalonians|2_Thessalonians|1_Timothy|2_Timothy|Titus|Philemon|Hebrews|James|1_Peter|2_Peter|1_John|2_John|3_John|Jude|Revelation"
)
  .split("|")
  .filter(Boolean)
  .map((b) => b.replace(/_/g, " "));

/** Short forms people write that start more than one book's name, settled the usual way. */
/** Short forms that start more than one book's name, and the book people mean by them. */
const USUAL: Record<string, string> = { phil: "philippians", psalm: "psalms", jud: "jude", song: "songofsolomon" };

/**
 * The book a written name stands for, or null: a full name ("1 Thessalonians",
 * "Psalm"), a standard abbreviation ("1 Thess", "Psa", "Jn"), or the start of
 * exactly one book's name ("Phili", "Hebr"). Used to tell a reference such as
 * "Joel 2:25" from ordinary words followed by numbers.
 */
export function scriptureBook(raw: string): string | null {
  const norm = normaliseBookText(raw.replace(/\.+$/, ""));
  const key = compact(norm);
  if (!key || !/[a-z]/.test(key)) return null;
  const alias = bookNameForAlias(norm);
  if (alias) return alias;
  const usual = USUAL[key];
  if (usual) return CANON_BOOKS.find((b) => compact(b.toLowerCase()) === usual) ?? null;
  const exact = CANON_BOOKS.find((b) => compact(b.toLowerCase()) === key);
  if (exact) return exact;
  // Too short a start ("Jo", "Ma") could be several books, or an ordinary word.
  if (key.replace(/^\d/, "").length < 3) return null;
  const starts = CANON_BOOKS.filter((b) => compact(b.toLowerCase()).startsWith(key));
  return starts.length === 1 ? starts[0]! : null;
}
