/**
 * Bundle a Bible from the Beblia "Holy Bible XML Format" collection
 * (https://github.com/Beblia/Holy-Bible-XML-Format) into packages/web/public/bible/.
 *
 *   bun tools/import-beblia.ts <file.xml> <id> <label> <language> <lang> [abbr]
 *
 * e.g. bun tools/import-beblia.ts ~/beblia/FrenchBible.xml lsg "Louis Segond 1910" Français fr LSG
 *
 * Writes /bible/<id>/<CODE>.json ({ c: { "1": ["v1", ...] } }) and adds or
 * replaces the version in manifest.json, with the book names in that language
 * (BOOK_NAMES below) so a reference reads "Jean 3:16", not "John 3:16".
 * Only bundle versions whose licence allows it: see public/bible/LICENSE.md.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const OUT = path.resolve(import.meta.dir, "../packages/web/public/bible");

/** Book names, in canon order (Genesis ... Revelation), per language code. */
export const BOOK_NAMES: Record<string, string[]> = {
  fr: [
    "Genèse", "Exode", "Lévitique", "Nombres", "Deutéronome", "Josué", "Juges", "Ruth", "1 Samuel", "2 Samuel",
    "1 Rois", "2 Rois", "1 Chroniques", "2 Chroniques", "Esdras", "Néhémie", "Esther", "Job", "Psaumes", "Proverbes",
    "Ecclésiaste", "Cantique des cantiques", "Ésaïe", "Jérémie", "Lamentations", "Ézéchiel", "Daniel", "Osée", "Joël", "Amos",
    "Abdias", "Jonas", "Michée", "Nahum", "Habacuc", "Sophonie", "Aggée", "Zacharie", "Malachie",
    "Matthieu", "Marc", "Luc", "Jean", "Actes", "Romains", "1 Corinthiens", "2 Corinthiens", "Galates", "Éphésiens",
    "Philippiens", "Colossiens", "1 Thessaloniciens", "2 Thessaloniciens", "1 Timothée", "2 Timothée", "Tite", "Philémon", "Hébreux", "Jacques",
    "1 Pierre", "2 Pierre", "1 Jean", "2 Jean", "3 Jean", "Jude", "Apocalypse",
  ],
  es: [
    "Génesis", "Éxodo", "Levítico", "Números", "Deuteronomio", "Josué", "Jueces", "Rut", "1 Samuel", "2 Samuel",
    "1 Reyes", "2 Reyes", "1 Crónicas", "2 Crónicas", "Esdras", "Nehemías", "Ester", "Job", "Salmos", "Proverbios",
    "Eclesiastés", "Cantares", "Isaías", "Jeremías", "Lamentaciones", "Ezequiel", "Daniel", "Oseas", "Joel", "Amós",
    "Abdías", "Jonás", "Miqueas", "Nahúm", "Habacuc", "Sofonías", "Hageo", "Zacarías", "Malaquías",
    "Mateo", "Marcos", "Lucas", "Juan", "Hechos", "Romanos", "1 Corintios", "2 Corintios", "Gálatas", "Efesios",
    "Filipenses", "Colosenses", "1 Tesalonicenses", "2 Tesalonicenses", "1 Timoteo", "2 Timoteo", "Tito", "Filemón", "Hebreos", "Santiago",
    "1 Pedro", "2 Pedro", "1 Juan", "2 Juan", "3 Juan", "Judas", "Apocalipsis",
  ],
  pt: [
    "Gênesis", "Êxodo", "Levítico", "Números", "Deuteronômio", "Josué", "Juízes", "Rute", "1 Samuel", "2 Samuel",
    "1 Reis", "2 Reis", "1 Crônicas", "2 Crônicas", "Esdras", "Neemias", "Ester", "Jó", "Salmos", "Provérbios",
    "Eclesiastes", "Cânticos", "Isaías", "Jeremias", "Lamentações", "Ezequiel", "Daniel", "Oséias", "Joel", "Amós",
    "Obadias", "Jonas", "Miquéias", "Naum", "Habacuque", "Sofonias", "Ageu", "Zacarias", "Malaquias",
    "Mateus", "Marcos", "Lucas", "João", "Atos", "Romanos", "1 Coríntios", "2 Coríntios", "Gálatas", "Efésios",
    "Filipenses", "Colossenses", "1 Tessalonicenses", "2 Tessalonicenses", "1 Timóteo", "2 Timóteo", "Tito", "Filemom", "Hebreus", "Tiago",
    "1 Pedro", "2 Pedro", "1 João", "2 João", "3 João", "Judas", "Apocalipse",
  ],
  de: [
    "1. Mose", "2. Mose", "3. Mose", "4. Mose", "5. Mose", "Josua", "Richter", "Rut", "1. Samuel", "2. Samuel",
    "1. Könige", "2. Könige", "1. Chronik", "2. Chronik", "Esra", "Nehemia", "Ester", "Hiob", "Psalm", "Sprüche",
    "Prediger", "Hohelied", "Jesaja", "Jeremia", "Klagelieder", "Hesekiel", "Daniel", "Hosea", "Joel", "Amos",
    "Obadja", "Jona", "Micha", "Nahum", "Habakuk", "Zefanja", "Haggai", "Sacharja", "Maleachi",
    "Matthäus", "Markus", "Lukas", "Johannes", "Apostelgeschichte", "Römer", "1. Korinther", "2. Korinther", "Galater", "Epheser",
    "Philipper", "Kolosser", "1. Thessalonicher", "2. Thessalonicher", "1. Timotheus", "2. Timotheus", "Titus", "Philemon", "Hebräer", "Jakobus",
    "1. Petrus", "2. Petrus", "1. Johannes", "2. Johannes", "3. Johannes", "Judas", "Offenbarung",
  ],
};

const decode = (s: string) =>
  s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

const clean = (s: string) => decode(s.replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim();

async function main() {
  const [file, id, label, language, lang, abbr] = process.argv.slice(2);
  if (!file || !id || !label || !language || !lang) {
    console.error("usage: bun tools/import-beblia.ts <file.xml> <id> <label> <language> <lang> [abbr]");
    process.exit(1);
  }
  const xml = (await readFile(file, "utf8")).replace(/^\uFEFF/, "");
  const manifestPath = path.join(OUT, "manifest.json");
  const manifest = JSON.parse(await readFile(manifestPath, "utf8")) as {
    canon: { code: string; name: string }[];
    versions: Record<string, unknown>[];
  };
  const canon = manifest.canon;

  const books: string[] = [];
  const chapterCounts: Record<string, number> = {};
  await mkdir(path.join(OUT, id), { recursive: true });
  const bookRe = /<book\b[^>]*\bnumber="(\d+)"[^>]*>([\s\S]*?)<\/book>/g;
  for (const bm of xml.matchAll(bookRe)) {
    const nr = Number(bm[1]);
    const code = canon[nr - 1]?.code;
    if (!code) continue; // books outside the 66-book canon
    const c: Record<string, string[]> = {};
    for (const cm of bm[2].matchAll(/<chapter\b[^>]*\bnumber="(\d+)"[^>]*>([\s\S]*?)<\/chapter>/g)) {
      const verses: string[] = [];
      for (const vm of cm[2].matchAll(/<verse\b[^>]*\bnumber="(\d+)"[^>]*>([\s\S]*?)<\/verse>/g)) {
        verses[Number(vm[1]) - 1] = clean(vm[2]);
      }
      for (let i = 0; i < verses.length; i++) verses[i] = verses[i] ?? "";
      c[cm[1]] = verses;
    }
    const n = Object.keys(c).length;
    if (!n) continue;
    await writeFile(path.join(OUT, id, `${code}.json`), JSON.stringify({ c }));
    books.push(code);
    chapterCounts[code] = Math.max(...Object.keys(c).map(Number));
  }
  // Canon order, whatever order the file had them in.
  books.sort((a, b) => canon.findIndex((x) => x.code === a) - canon.findIndex((x) => x.code === b));

  const names = BOOK_NAMES[lang];
  const bookNames = names ? Object.fromEntries(canon.map((b, i) => [b.code, names[i]!])) : undefined;
  const entry = { id, label, ...(abbr ? { abbr } : {}), language, lang, books, chapterCounts, ...(bookNames ? { bookNames } : {}) };
  const at = manifest.versions.findIndex((v) => v.id === id);
  if (at >= 0) manifest.versions[at] = entry;
  else manifest.versions.push(entry);
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
  console.log(`${id}: ${books.length} books, ${Object.values(chapterCounts).reduce((a, b) => a + b, 0)} chapters`);
}

if (import.meta.main) await main();
