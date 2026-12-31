import { splitParagraphs } from "./paste-split";
import { serializeFormats, type TextFormat } from "./rich-text";
import type { SlideDraft } from "../hooks/use-presentations";
import { scriptureBook } from "./book-names";

/**
 * Prayer points as a deck: a title slide, then one slide per prayer with its
 * label ("Prayer 1:") in bold yellow above the prayer, and its scripture
 * reference under it in yellow.
 *
 * The label is coloured with an ordinary formatting range, the same one the
 * editor's Yellow swatch writes, so a prayer slide stays plain, editable
 * text: changing the words, the colour or the number afterwards is done in
 * the editor like on any other slide.
 */

/** The editor's Yellow swatch. */
export const PRAYER_YELLOW = "#facc15";

/**
 * "Prayer 1:", "PRAYER POINT 3 -", "Prayer 12." at the start of a slide.
 * The word and its number are what is coloured; the colon or dash after them
 * goes with them, so the whole label reads as one.
 */
const LABEL = /^\s*(prayer(?:\s+point)?\s*\d+\s*[:.\-–—]?)/i;

/** Verses after "chapter:": "16", "16-18", "16, 18", "1-3, 5". */
// A number after a comma that starts the next book ("2:4, 1 Corinthians 13") is not another verse.
const VERSES = String.raw`\d{1,3}(?:\s*[-–]\s*\d{1,3})?(?:\s*,\s*\d{1,3}(?:\s*[-–]\s*\d{1,3})?(?!\s*\p{L}[\p{L}.]*(?:\s+(?:of\s+)?\p{L}[\p{L}.]*){0,2}\s+\d))*`;
/** "3:16-18" anywhere in the text. */
const CHAPTER_VERSE = new RegExp(String.raw`\b(\d{1,3})\s*:\s*${VERSES}`, "gu");
/** "Psalm 23", "John 3" - a chapter with no verse, only after a name that is surely a book. */
const CHAPTER_ONLY = /\b(\d{1,3})\b(?!\s*:)/g;
/** Up to three words just before the chapter number: the book's name, maybe numbered ("1 Thess", "Song of Songs"). */
const BOOK_BEFORE = /((?:(?:[1-3]|i{1,3}|1st|2nd|3rd)\s*)?\p{L}[\p{L}.]*(?:\s+(?:of\s+)?\p{L}[\p{L}.]*){0,2})\s*$/iu;

/** Where the book's name starts in `before`, trying the longest name first; -1 when no book is there. */
function bookStart(before: string, strict: boolean): number {
  const m = BOOK_BEFORE.exec(before);
  if (!m) return -1;
  const words = m[1]!.split(/\s+/);
  for (let n = words.length; n >= 1; n--) {
    // Keep a leading number with the word it belongs to ("1 Thess").
    const tail = words.slice(words.length - n).join(" ");
    const book = scriptureBook(tail);
    if (!book) continue;
    if (strict && (!/^[1-3IVX]*\s*\p{Lu}/u.test(tail) || tail.replace(/^\d\s*/, "").length < 3)) continue;
    return before.length - (m[1]!.length - m[1]!.lastIndexOf(tail)) - (m[0].length - m[1]!.length);
  }
  return -1;
}

/**
 * Every scripture reference in a piece of text, as [start, end) ranges:
 * "1 Thess 5:18", "Phil. 4:6-7", "Song of Songs 2:4", "Psalm 23", and the
 * chapters that follow one in a list, as in "Rom 8:28; 12:1-2" or
 * "Isa 40:31, 41:10". A number after a word that is not a book ("Prayer 1:",
 * "in 2027") is left alone.
 */
export function findScriptureRefs(text: string): [number, number][] {
  const found: [number, number][] = [];
  for (const m of text.matchAll(CHAPTER_VERSE)) {
    const at = m.index!;
    const start = bookStart(text.slice(0, at), false);
    if (start >= 0) {
      found.push([start, at + m[0].length]);
      continue;
    }
    // "…; 12:1" straight after a reference: the same book, another chapter.
    const prev = found[found.length - 1];
    if (prev && /^\s*[;,]\s*$/.test(text.slice(prev[1], at))) prev[1] = at + m[0].length;
  }
  for (const m of text.matchAll(CHAPTER_ONLY)) {
    const at = m.index!;
    if (found.some(([a, b]) => at >= a && at < b)) continue;
    const start = bookStart(text.slice(0, at), true);
    if (start >= 0) found.push([start, at + m[0].length]);
  }
  return found.sort((a, b) => a[0] - b[0]);
}

/**
 * Whether a slide reads as a prayer, labelled or not: "Prayer 1:" at the top,
 * a prayer's opening ("Father,", "Lord,", "O God", "Heavenly Father"), or its
 * close ("in Jesus' name", "Amen").
 */
const OPENING = /^\s*(?:o\s+|dear\s+|heavenly\s+|gracious\s+|almighty\s+|merciful\s+)?(?:father|lord|god|jesus|abba|holy\s+spirit|daddy)\b/i;
const CLOSING = /\b(?:amen|in\s+(?:the\s+)?(?:mighty\s+|precious\s+)?(?:name\s+of\s+jesus|jesus['’]?\s*(?:christ['’]?s?\s*)?(?:mighty\s+|precious\s+)?name))\b/i;
export function isPrayer(body: string): boolean {
  return LABEL.test(body) || OPENING.test(body) || CLOSING.test(body);
}

/**
 * The yellow ranges for a prayer slide: its label ("Prayer 1:"), in bold, and
 * every scripture reference in it, however many and wherever they are. Only
 * those: the prayer itself stays white. None when the slide does not read as
 * a prayer, so ordinary slides are left alone.
 */
export function prayerLabelFormats(body: string): TextFormat[] {
  if (!isPrayer(body)) return [];
  const out: TextFormat[] = [];
  let labelEnd = 0;
  const m = LABEL.exec(body);
  if (m) {
    const start = m.index + m[0].length - m[1].length;
    labelEnd = start + m[1].trimEnd().length;
    out.push({ start, end: labelEnd, color: PRAYER_YELLOW, bold: true });
  }
  for (const [a, b] of findScriptureRefs(body)) {
    if (a >= labelEnd) out.push({ start: a, end: b, color: PRAYER_YELLOW });
  }
  return out;
}

/**
 * A prayer slide's formatting after an edit: the yellow is worked out again
 * from the words, so it stays on the label and the references. Without this,
 * typing at the end of a yellow reference, or replacing a template prayer
 * with your own, stretched the yellow over the whole prayer. Any other
 * formatting (bold, italics, other colours) is kept as it is.
 */
export function refreshPrayerFormats(body: string, formats: TextFormat[]): TextFormat[] {
  const hadPrayerColour = formats.some((f) => f.color === PRAYER_YELLOW);
  if (!isPrayer(body) && !hadPrayerColour) return formats;
  const kept = formats.filter((f) => f.color !== PRAYER_YELLOW);
  return isPrayer(body) ? [...kept, ...prayerLabelFormats(body)] : kept;
}

const slide = (body: string): SlideDraft => {
  const formats = prayerLabelFormats(body);
  return {
    heading: "",
    body,
    backgroundId: null,
    bgColor: null,
    textColor: null,
    format: formats.length ? serializeFormats(formats) : null,
    textAlign: null,
  };
};

/**
 * A deck from prayer points written out as text: paragraphs separated by
 * blank lines, as they are typed or pasted. A first paragraph that is not a
 * prayer is the title, and its own slide.
 */
export function prayerDeck(text: string): { title: string; slides: SlideDraft[] } {
  const paragraphs = splitParagraphs(text);
  const first = paragraphs[0] ?? "";
  const titled = !!first && !LABEL.test(first);
  const title = titled ? first.replace(/\s+/g, " ").trim() : "Prayer points";
  return { title: titleCase(title), slides: paragraphs.map(slide) };
}

/** "INTERCESSORY PRAYER POINTS" as a deck name in the library: "Intercessory Prayer Points". */
function titleCase(s: string): string {
  if (s !== s.toUpperCase()) return s;
  return s.toLowerCase().replace(/\b\p{L}/gu, (c) => c.toUpperCase());
}

/** The prayer points the template starts with, ready to be edited. */
export const PRAYER_TEMPLATE = `INTERCESSORY PRAYER POINTS

Prayer 1:
Father, thank You for preserving my life, family, and sanity throughout 2026. For the seen and unseen battles You won for me, receive all the glory, in Jesus’ name. Amen.
1 Thess 5:18

Prayer 2:
Lord, I release every regret, offence, and heavy burden from 2026. Heal my heart so I can enter the new year completely free, in Jesus’ name. Amen.
Psa 37:5

Prayer 3:
Father, quiet every anxiety and renew my strength where this year has drained me. Fill my mind with Your peace, in Jesus’ name. Amen.
Isa 26:3

Prayer 4:
Father, cover me and my household in these final days of 2026. Shut the door against sudden tragedy, sickness, or carryover battles, in Jesus’ name. Amen.
Psa 121:7

Prayer 5:
Father, restore every delayed opportunity, lost peace, and wasted season from 2026. Turn my delays into testimonies, in Jesus’ name. Amen.
Joel 2:25

Prayer 6:
Father, open doors of increase and grant me financial wisdom so I can step into January in stability and abundance, in Jesus’ name. Amen.
Phil 4:19

Prayer 7:
Father, order my steps in 2027, align me with the right people, and let Your favour make a way for me, in Jesus’ name. Amen.
Isa 43:19`;
