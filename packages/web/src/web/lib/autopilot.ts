/**
 * Autopilot: the service runs itself from the operator's own rules and schedule.
 *
 * A church with no media team sets it up once - "when the reading is done,
 * show the sermon title", "when someone says building fund, show its flyer",
 * "at 9:55 show the welcome loop" - and Vifug does it during the service.
 *
 * This file is the decision part only, with no React and no screen: it is told
 * what happened (words heard, a verse went up, a song ended, the clock moved)
 * and answers what to do. hooks/use-autopilot.ts does it, and asks first in
 * supervised mode. Keeping it pure keeps it testable, and lets "Try it" run a
 * typed sentence through the very same rules.
 */
import { sameWord } from "./lyric-follow";

/* ------------------------------------------------------------------ */
/* What can happen                                                     */
/* ------------------------------------------------------------------ */

export type Trigger =
  /** One of these phrases is said (any of them). */
  | { kind: "phrase"; phrases: string[] }
  /** A Bible passage goes on screen. */
  | { kind: "scripture-start" }
  /** The passage on screen has been read to the end (lib/reading-tracker.ts). */
  | { kind: "scripture-end" }
  /** A song goes on screen. */
  | { kind: "song-start" }
  /** The song on screen ends: its last slide was sung and the singing stopped, or it was taken off. */
  | { kind: "song-end" }
  /** Nobody has been heard for this many seconds. */
  | { kind: "silence"; seconds: number }
  /** A time of day, "HH:MM", on the given weekdays (0 = Sunday; absent = every day). */
  | { kind: "time"; at: string; days?: number[] };

export type TriggerKind = Trigger["kind"];

/* ------------------------------------------------------------------ */
/* What it can do                                                      */
/* ------------------------------------------------------------------ */

export type Action =
  /** A picture or video from the media library (a flyer). seconds: then put back what was there. */
  | { kind: "media"; mediaId: string; name: string; seconds?: number }
  | { kind: "song"; songId: string; title: string }
  /** A Bible reference, "John 3:16-18". */
  | { kind: "verse"; ref: string }
  | { kind: "deck"; deckId: string; title: string; slide?: number }
  /** A camera or capture card; layout as the capture picker offers it. */
  | { kind: "camera"; sourceId: string; name: string; layout: "full" | "pip" | "overlay" }
  | { kind: "camera-off" }
  | { kind: "next-slide" }
  | { kind: "clear" }
  | { kind: "blank" }
  /** The countdown on screen. */
  | { kind: "timer"; minutes: number; label?: string }
  | { kind: "stream"; on: boolean }
  | { kind: "record"; on: boolean };

export type ActionKind = Action["kind"];

export type AutoRule = {
  id: string;
  name?: string;
  enabled: boolean;
  when: Trigger;
  then: Action[];
  /** Not again for this long after it fired (seconds). Absent = 60 for phrases, 0 otherwise. */
  cooldown?: number;
  /** At most once per service (until autopilot is switched off and on). */
  once?: boolean;
};

/** When a schedule step begins. */
export type StepStart =
  /** When the operator (or the phone) presses Next. */
  | { kind: "manual" }
  /** At a time of day, "HH:MM". */
  | { kind: "time"; at: string }
  /** This long after the step before it began. */
  | { kind: "after"; seconds: number }
  /** When something happens: the reading ends, a phrase is said, the singing stops... */
  | { kind: "event"; trigger: Exclude<Trigger, { kind: "time" }> };

export type ScheduleStep = {
  id: string;
  label: string;
  start: StepStart;
  actions: Action[];
};

export type AutopilotConfig = {
  enabled: boolean;
  /** supervised: each action waits a few seconds on screen to be cancelled. auto: done at once. rehearse: only written to the log. */
  mode: "supervised" | "auto" | "rehearse";
  /** Seconds a supervised action waits. */
  countdown: number;
  rules: AutoRule[];
  schedule: ScheduleStep[];
};

/** Triggers that only fire when Auto-Follow can hear the room. */
const HEARING: ReadonlySet<TriggerKind> = new Set<TriggerKind>(["phrase", "silence", "scripture-end", "song-end"]);

/**
 * Whether anything switched on in this set-up waits on the microphone: a
 * phrase, a silence, a reading or a song heard to its end. Time, manual and
 * on-screen steps do not, so a set-up made only of those has no reason to
 * warn that Autopilot cannot hear.
 */
export function needsHearing(c: AutopilotConfig): boolean {
  if (c.rules.some((r) => r.enabled && HEARING.has(r.when.kind))) return true;
  return c.schedule.some((s) => s.start.kind === "event" && HEARING.has(s.start.trigger.kind));
}

export const DEFAULT_AUTOPILOT: AutopilotConfig = { enabled: false, mode: "supervised", countdown: 5, rules: [], schedule: [] };

/* ------------------------------------------------------------------ */
/* What happened                                                       */
/* ------------------------------------------------------------------ */

export type AutoEvent =
  | { kind: "heard"; text: string }
  | { kind: "scripture-start"; ref?: string }
  | { kind: "scripture-end"; ref?: string }
  | { kind: "song-start"; title?: string }
  | { kind: "song-end"; title?: string }
  /** The clock moved (once a second): time and silence rules are checked. */
  | { kind: "tick" };

/** Something to do, and why. */
export type Firing = {
  /** "rule:<id>" or "step:<id>". */
  source: string;
  label: string;
  why: string;
  actions: Action[];
};

/* ------------------------------------------------------------------ */
/* Words                                                               */
/* ------------------------------------------------------------------ */

export function words(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .split(" ")
    .filter(Boolean);
}

/**
 * Where a phrase was said in the words heard: the index of its last word, or
 * -1. Its words must come in order; one word the recogniser added between
 * them is forgiven ("the building fund" for "building fund", "um").
 */
export function findPhrase(heard: string[], phrase: string, from = 0): number {
  const want = words(phrase);
  if (!want.length) return -1;
  for (let start = Math.max(0, from); start < heard.length; start++) {
    if (!sameWord(heard[start]!, want[0]!)) continue;
    let i = start + 1;
    let k = 1;
    let slack = 1;
    while (k < want.length && i < heard.length) {
      if (sameWord(heard[i]!, want[k]!)) { i++; k++; continue; }
      if (slack-- <= 0) break;
      i++;
    }
    if (k === want.length) return i - 1;
  }
  return -1;
}

/** "HH:MM" as minutes since midnight, or null. */
export function clockMinutes(at: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(at.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h < 24 && min < 60 ? h * 60 + min : null;
}

/* ------------------------------------------------------------------ */
/* The engine                                                          */
/* ------------------------------------------------------------------ */

/** How many heard words are kept to look phrases up in. */
const HEARD_WINDOW = 60;

/**
 * Decides, from what happened, which rules fire and when the schedule moves
 * on. One per service: switching autopilot on makes a new one, so "once" rules
 * and the schedule start afresh.
 */
export class AutopilotEngine {
  private heard: string[] = [];
  /** Words before this index were already used by a phrase that fired, per rule. */
  private usedUpTo = new Map<string, number>();
  private lastFired = new Map<string, number>();
  private firedOnce = new Set<string>();
  /** For time rules: the day they last fired ("2026-12-27"). */
  private firedOnDay = new Map<string, string>();
  private lastHeardAt: number;
  private silenceFired = new Set<string>();
  /** The schedule step running now; -1 before the first. */
  step = -1;
  private stepStartedAt = 0;
  /** Events since the current step began (for "event" starts). */
  private stepEvents: AutoEvent[] = [];
  private heardSinceStep: string[] = [];

  constructor(private config: AutopilotConfig, now: number = Date.now()) {
    this.lastHeardAt = now;
  }

  setConfig(config: AutopilotConfig) {
    this.config = config;
    if (this.step >= config.schedule.length) this.step = config.schedule.length - 1;
  }

  /** The step that runs next, if any. */
  nextStep(): ScheduleStep | null {
    return this.config.schedule[this.step + 1] ?? null;
  }

  currentStep(): ScheduleStep | null {
    return this.config.schedule[this.step] ?? null;
  }

  /** Move the schedule on now (Next pressed, here or on the phone). */
  advance(now: number = Date.now()): Firing | null {
    const next = this.nextStep();
    if (!next) return null;
    return this.beginStep(this.step + 1, now, "Next pressed");
  }

  /** Back to before the first step. */
  resetSchedule() {
    this.step = -1;
    this.stepEvents = [];
    this.heardSinceStep = [];
  }

  feed(event: AutoEvent, now: number = Date.now()): Firing[] {
    const out: Firing[] = [];
    if (event.kind === "heard") {
      const w = words(event.text);
      if (w.length) {
        this.lastHeardAt = now;
        this.silenceFired.clear();
        this.heard.push(...w);
        this.heardSinceStep.push(...w);
        const drop = this.heard.length - HEARD_WINDOW;
        if (drop > 0) {
          this.heard.splice(0, drop);
          for (const [k, v] of this.usedUpTo) this.usedUpTo.set(k, Math.max(0, v - drop));
        }
        if (this.heardSinceStep.length > HEARD_WINDOW) this.heardSinceStep.splice(0, this.heardSinceStep.length - HEARD_WINDOW);
      }
    } else if (event.kind !== "tick") {
      this.stepEvents.push(event);
    }

    for (const rule of this.config.rules) {
      if (!rule.enabled || !rule.then.length) continue;
      const why = this.ruleMatches(rule, event, now);
      if (!why) continue;
      const cooldown = (rule.cooldown ?? (rule.when.kind === "phrase" ? 60 : 0)) * 1000;
      const last = this.lastFired.get(rule.id);
      if (last !== undefined && now - last < cooldown) continue;
      if (rule.once && this.firedOnce.has(rule.id)) continue;
      this.lastFired.set(rule.id, now);
      this.firedOnce.add(rule.id);
      out.push({ source: `rule:${rule.id}`, label: rule.name || describeTrigger(rule.when), why, actions: rule.then });
    }

    const step = this.stepDue(event, now);
    if (step) out.push(step);
    return out;
  }

  /** Why the rule fires on this event, or null. */
  private ruleMatches(rule: AutoRule, event: AutoEvent, now: number): string | null {
    const t = rule.when;
    switch (t.kind) {
      case "phrase": {
        if (event.kind !== "heard") return null;
        const from = this.usedUpTo.get(rule.id) ?? 0;
        for (const p of t.phrases) {
          const at = findPhrase(this.heard, p, from);
          if (at >= 0) {
            this.usedUpTo.set(rule.id, at + 1);
            return `heard "${p}"`;
          }
        }
        return null;
      }
      case "silence": {
        if (event.kind !== "tick" || this.silenceFired.has(rule.id)) return null;
        if (now - this.lastHeardAt < t.seconds * 1000) return null;
        this.silenceFired.add(rule.id);
        return `nothing heard for ${t.seconds} s`;
      }
      case "time": {
        if (event.kind !== "tick") return null;
        const want = clockMinutes(t.at);
        if (want === null) return null;
        const d = new Date(now);
        if (t.days?.length && !t.days.includes(d.getDay())) return null;
        const mins = d.getHours() * 60 + d.getMinutes();
        // Within the minute it names, or up to two minutes late (the app was busy).
        if (mins < want || mins > want + 2) return null;
        const day = d.toDateString();
        if (this.firedOnDay.get(rule.id) === day) return null;
        this.firedOnDay.set(rule.id, day);
        return `it is ${t.at}`;
      }
      default:
        return event.kind === t.kind ? describeEvent(event) : null;
    }
  }

  private stepDue(event: AutoEvent, now: number): Firing | null {
    const next = this.nextStep();
    if (!next) return null;
    const s = next.start;
    const index = this.step + 1;
    switch (s.kind) {
      case "manual":
        return null;
      case "time": {
        if (event.kind !== "tick") return null;
        const want = clockMinutes(s.at);
        if (want === null) return null;
        const d = new Date(now);
        const mins = d.getHours() * 60 + d.getMinutes();
        // A step whose time has passed still runs, as long as it is the next one and within the hour.
        if (mins < want || mins > want + 60) return null;
        return this.beginStep(index, now, `it is ${s.at}`);
      }
      case "after": {
        // Needs a step before it to count from.
        if (event.kind !== "tick" || this.step < 0) return null;
        if (now - this.stepStartedAt < s.seconds * 1000) return null;
        return this.beginStep(index, now, `${s.seconds} s after "${this.currentStep()?.label ?? ""}"`);
      }
      case "event": {
        const t = s.trigger;
        if (t.kind === "phrase") {
          if (event.kind !== "heard") return null;
          for (const p of t.phrases) if (findPhrase(this.heardSinceStep, p) >= 0) return this.beginStep(index, now, `heard "${p}"`);
          return null;
        }
        if (t.kind === "silence") {
          if (event.kind !== "tick" || now - this.lastHeardAt < t.seconds * 1000) return null;
          // Silence counts only once this step has been running that long too.
          if (this.step >= 0 && now - this.stepStartedAt < t.seconds * 1000) return null;
          return this.beginStep(index, now, `nothing heard for ${t.seconds} s`);
        }
        return event.kind === t.kind ? this.beginStep(index, now, describeEvent(event)) : null;
      }
    }
  }

  private beginStep(index: number, now: number, why: string): Firing {
    const step = this.config.schedule[index]!;
    this.step = index;
    this.stepStartedAt = now;
    this.stepEvents = [];
    this.heardSinceStep = [];
    return { source: `step:${step.id}`, label: step.label || `Step ${index + 1}`, why, actions: step.actions };
  }
}

/* ------------------------------------------------------------------ */
/* Saying it in words                                                  */
/* ------------------------------------------------------------------ */

export function describeTrigger(t: Trigger): string {
  switch (t.kind) {
    case "phrase": return t.phrases.length ? `When someone says "${t.phrases.join('" or "')}"` : "When someone says…";
    case "scripture-start": return "When a Bible passage goes on screen";
    case "scripture-end": return "When the Bible reading is finished";
    case "song-start": return "When a song starts";
    case "song-end": return "When a song ends";
    case "silence": return `When nobody speaks for ${t.seconds} seconds`;
    case "time": return `At ${t.at}${t.days?.length ? ` on ${t.days.map((d) => DAY_NAMES[d]).join(", ")}` : ""}`;
  }
}

export const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function describeEvent(e: AutoEvent): string {
  switch (e.kind) {
    case "scripture-start": return `${e.ref ?? "a passage"} went on screen`;
    case "scripture-end": return `${e.ref ?? "the reading"} was read to the end`;
    case "song-start": return `${e.title ?? "a song"} started`;
    case "song-end": return `${e.title ?? "the song"} ended`;
    case "heard": return `heard "${e.text}"`;
    case "tick": return "time";
  }
}

export function describeAction(a: Action): string {
  switch (a.kind) {
    case "media": return `Show ${a.name}${a.seconds ? ` for ${a.seconds} s` : ""}`;
    case "song": return `Show the song ${a.title}`;
    case "verse": return `Show ${a.ref}`;
    case "deck": return `Show ${a.title}${a.slide ? `, slide ${a.slide}` : ""}`;
    case "camera": return `Camera: ${a.name} (${a.layout === "full" ? "full screen" : a.layout === "pip" ? "side by side" : "words over it"})`;
    case "camera-off": return "Take the camera off";
    case "next-slide": return "Next slide";
    case "clear": return "Clear the screen";
    case "blank": return "Blank the screen";
    case "timer": return `Countdown ${a.minutes} min${a.label ? ` (${a.label})` : ""}`;
    case "stream": return a.on ? "Start the live stream" : "Stop the live stream";
    case "record": return a.on ? "Start recording" : "Stop recording";
  }
}

export function describeStart(s: StepStart, first: boolean): string {
  switch (s.kind) {
    case "manual": return "When Next is pressed";
    case "time": return `At ${s.at}`;
    case "after": return first ? `${s.seconds} s after the schedule starts` : `${s.seconds} s after the step before`;
    case "event": return describeTrigger(s.trigger);
  }
}

export const newId = () => Math.random().toString(36).slice(2, 10);

/** A config read from settings, with anything missing or broken filled in. */
export function readAutopilot(raw: unknown): AutopilotConfig {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<AutopilotConfig>;
  return {
    enabled: r.enabled === true,
    mode: r.mode === "auto" || r.mode === "rehearse" ? r.mode : "supervised",
    countdown: Math.min(30, Math.max(0, Number.isFinite(r.countdown) ? Number(r.countdown) : 5)),
    rules: Array.isArray(r.rules) ? r.rules.filter((x) => x && typeof x === "object" && x.when && Array.isArray(x.then)) : [],
    schedule: Array.isArray(r.schedule) ? r.schedule.filter((x) => x && typeof x === "object" && x.start && Array.isArray(x.actions)) : [],
  };
}
