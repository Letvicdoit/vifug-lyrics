import { splitParagraphs } from "./paste-split";
import { serializeFormats, type TextFormat } from "./rich-text";
import type { SlideDraft } from "../hooks/use-presentations";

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

/**
 * A scripture reference on a line of its own: "1 Thess 5:18", "Psa 121:7",
 * "Song of Songs 2:4", "Phil. 4:19", "John 3:16-17", "Isa 43:19, 21".
 * A book name (maybe numbered, maybe several words), then chapter:verse.
 */
const REFERENCE = /^\s*(?:[1-3]\s*)?\p{L}[\p{L}.]*(?:\s+(?:of\s+)?\p{L}[\p{L}.]*){0,2}\s+\d{1,3}\s*:\s*\d{1,3}(?:\s*[-–]\s*\d{1,3})?(?:\s*,\s*\d{1,3})*\s*$/u;

/**
 * The yellow ranges for a prayer slide: its label ("Prayer 1:") at the start,
 * in bold, and its scripture reference when that is the last line. None when
 * the slide does not start with a label, so ordinary slides are left alone.
 */
export function prayerLabelFormats(body: string): TextFormat[] {
  const m = LABEL.exec(body);
  if (!m) return [];
  const start = m.index + m[0].length - m[1].length;
  const out: TextFormat[] = [{ start, end: start + m[1].trimEnd().length, color: PRAYER_YELLOW, bold: true }];
  const lastBreak = body.trimEnd().lastIndexOf("\n");
  if (lastBreak > start) {
    const line = body.slice(lastBreak + 1).trimEnd();
    if (REFERENCE.test(line)) {
      const from = lastBreak + 1 + (line.length - line.trimStart().length);
      out.push({ start: from, end: lastBreak + 1 + line.length, color: PRAYER_YELLOW });
    }
  }
  return out;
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
