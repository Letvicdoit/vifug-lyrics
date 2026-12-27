/**
 * Knowing when a Bible reading is finished.
 *
 * The words heard are lined up against the passage on screen, the same way a
 * song is followed (lib/lyric-follow.ts). The reading counts as finished when
 * its last words have been read and then either the reader pauses or the talk
 * clearly moves on to something else. A reader who skips the last verse is
 * still caught: most of it read, then a good run of words that are not in it.
 */
import { runAtEnd } from "./lyric-follow";
import { words } from "./autopilot";

export type ReadingState = "waiting" | "reading" | "finished";

export class ReadingTracker {
  private text: string[] = [];
  private tail: string[] = [];
  /** The furthest word of the passage that has been read. */
  private furthest = -1;
  /** Words heard since the reading last matched the passage. */
  private offScript = 0;
  private lastWordAt = 0;
  state: ReadingState = "waiting";

  constructor(
    private opts: {
      /** Seconds of quiet after the last words that end the reading. */
      pause?: number;
      /** Words not in the passage, after its end, that end it without a pause. */
      movedOn?: number;
    } = {},
  ) {}

  /** A new passage on screen. */
  start(passage: string) {
    this.text = words(passage);
    this.tail = [];
    this.furthest = -1;
    this.offScript = 0;
    this.state = this.text.length ? "reading" : "waiting";
  }

  stop() {
    this.text = [];
    this.state = "waiting";
  }

  /** How much of the passage has been read, 0..1. */
  get progress(): number {
    return this.text.length ? (this.furthest + 1) / this.text.length : 0;
  }

  private nearEnd(): boolean {
    return this.furthest >= this.text.length - Math.max(2, Math.ceil(this.text.length * 0.08));
  }

  /** Words heard. Returns true the moment the reading is finished. */
  heard(text: string, now: number = Date.now()): boolean {
    if (this.state !== "reading") return false;
    const w = words(text);
    if (!w.length) return false;
    this.lastWordAt = now;
    for (const word of w) {
      this.tail.push(word);
      if (this.tail.length > 16) this.tail.shift();
      const run = runAtEnd(this.tail, this.text);
      // Three words in a row of the passage (two right at its end) is the reader reading.
      const enough = run.len >= 3 || (run.len >= 2 && run.end >= this.text.length - 2);
      if (enough && run.end > this.furthest - 12) {
        if (run.end > this.furthest) this.furthest = run.end;
        this.offScript = 0;
      } else {
        this.offScript++;
      }
      const movedOn = this.opts.movedOn ?? 8;
      if ((this.nearEnd() && this.offScript >= movedOn) || (this.progress >= 0.6 && this.offScript >= movedOn * 2)) {
        this.state = "finished";
        return true;
      }
    }
    return false;
  }

  /** The clock moved: a pause after the last words ends the reading. */
  tick(now: number = Date.now()): boolean {
    if (this.state !== "reading" || !this.nearEnd()) return false;
    if (now - this.lastWordAt < (this.opts.pause ?? 1.5) * 1000) return false;
    this.state = "finished";
    return true;
  }
}
