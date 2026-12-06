/**
 * Should Auto-Follow leave the passage on screen for a different one yet?
 *
 * A preacher reading a chapter often names another passage in passing ("as
 * John 3:16 says...") or says a few words that happen to be in some other
 * verse. Acting on that at once throws the screen away from the chapter the
 * whole room is reading. Moving on within the chapter on screen stays instant;
 * leaving it has to be earned.
 *
 * A jump to another chapter goes through when the evidence is strong:
 *  - a reference spoken as an instruction ("turn with me to Romans 8"), or
 *  - a quotation of a long run of the verse's words, or
 *  - a paraphrase over a long stretch of the sentence, with high confidence.
 * Anything weaker is held, and goes through only if the same passage is
 * heard again a moment later, which a passing mention rarely is.
 *
 * Pure, with the clock passed in, so it can be tested without a microphone.
 */

export type SwitchCare = "quick" | "careful";

export type Evidence = {
  why: "reference" | "quoted" | "paraphrased";
  /** "john 3:16", "Romans 8" - the passage being offered. */
  query: string;
  /** Words of the sentence that support it (for a reference: the sentence length). */
  words: number;
  confidence: number;
  /** The whole sentence, to tell an instruction from a passing mention. */
  sentence?: string;
};

export type Context = { book: string; chapter: number } | null;

/** Words of exact quotation, or of paraphrase, needed to leave the chapter. */
export const LEAVE_WORDS = 12;
/** A weak sighting must be seen again after this long to count. */
export const CONFIRM_AFTER_MS = 2500;
/** ...and is forgotten after this long. */
export const FORGET_AFTER_MS = 20_000;

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

/** Book and chapter of a query like "john 3:16", "1 corinthians 13" or "Romans 8:1-4". */
export function chapterOf(query: string): { book: string; chapter: number } | null {
  const m = /^(.+?)\s+(\d+)(?:\s*:\s*\d+(?:\s*-\s*\d+)?)?$/.exec(norm(query));
  return m ? { book: m[1]!, chapter: parseInt(m[2]!, 10) } : null;
}

/** Is the offered passage in a different chapter from the one on screen? */
export function isAway(query: string, ctx: Context): boolean {
  if (!ctx) return false;
  const q = chapterOf(query);
  if (!q) return false;
  return q.book !== ctx.book.toLowerCase() || q.chapter !== ctx.chapter;
}

const LEAD = /^(?:(?:and|so|now|okay|ok|amen|church|everybody|please)\s+)*(?:(?:let'?s|let us|can we|we will|we're going to)\s+)?(?:turn(?:ing)?|open|go|come|flip|look|read|find|take)\b/i;

/**
 * A short sentence that begins by telling people where to go: an instruction,
 * not a mention. "Turn with me to Romans eight" is; "as the Lord says in John
 * three sixteen, he gave his only Son" is not.
 */
export function isInstruction(sentence: string | undefined): boolean {
  if (!sentence) return false;
  const words = sentence.trim().split(/\s+/);
  if (words.length > 14) return false;
  return LEAD.test(sentence.trim());
}

export class SwitchGuard {
  private held: { key: string; since: number } | null = null;

  /** "go": show it now. "hold": not yet. `first` is true on the first hold of a passage. */
  decide(ev: Evidence, ctx: Context, care: SwitchCare, now: number): { go: boolean; first: boolean } {
    if (care === "quick" || !isAway(ev.query, ctx)) {
      this.held = null;
      return { go: true, first: false };
    }

    const strong =
      ev.why === "reference"
        ? isInstruction(ev.sentence)
        : ev.why === "quoted"
          ? ev.words >= LEAVE_WORDS
          : ev.words >= LEAVE_WORDS && ev.confidence >= 80;
    if (strong) {
      this.held = null;
      return { go: true, first: false };
    }

    const key = norm(ev.query);
    if (this.held && now - this.held.since > FORGET_AFTER_MS) this.held = null;
    if (this.held && this.held.key === key) {
      if (now - this.held.since >= CONFIRM_AFTER_MS) {
        this.held = null;
        return { go: true, first: false };
      }
      return { go: false, first: false };
    }
    this.held = { key, since: now };
    return { go: false, first: true };
  }

  reset(): void {
    this.held = null;
  }
}
