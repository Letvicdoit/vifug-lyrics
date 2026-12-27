/**
 * Service timer - one countdown/count-up, shown on whichever screens you pick.
 *
 * Two decisions shape everything here.
 *
 * It is stored in settings rather than pushed on the live channel, and the
 * surfaces poll for it exactly as they already do for the announcement bar. A
 * timer that ticked over the wire would put one message per second on every
 * channel, and on the long-poll transport the hosted deployment falls back to
 * that is untenable.
 *
 * Polling is only safe because nothing here is a countdown *value* - it is an
 * ANCHOR, the wall-clock instant the timer reaches zero (or started counting
 * up). Each screen computes its own remaining time from that and ticks
 * locally. A projector that learns about the timer three seconds late still
 * shows the right number, because it is deriving it rather than being told it.
 *
 * Clocks are the catch. The anchor is an absolute instant, so a stage laptop
 * whose clock is two minutes out would show a countdown two minutes wrong.
 * Every surface therefore corrects against the server's clock (see
 * useServerSkew) instead of trusting its own.
 */

export type TimerScreens = {
  /** The worship team's confidence monitor. */
  stage: boolean;
  /** The projector / congregation output, and "full screen on this device". */
  live: boolean;
  /** The OBS/vMix browser source. */
  stream: boolean;
};

export type TimerPosition = "top-left" | "top-right" | "bottom-left" | "bottom-right" | "center";

/**
 * What sits behind the digits. "media" points at an item in the media library
 * (a solid colour, a picture or a video), the same ones the slides use.
 */
export type TimerBackground = {
  kind: "none" | "color" | "media";
  color: string;
  mediaId: string | null;
};

export const DEFAULT_TIMER_BG: TimerBackground = { kind: "none", color: "#101018", mediaId: null };

/** One line of a timer schedule: a name, how long it runs, and optionally when. */
export type ScheduleItem = {
  id: string;
  title: string;
  durationSec: number;
  /**
   * "HH:MM" on the clock. When set, the item never starts before this time: if
   * the one before it ends early the timer waits (counting down to the start),
   * if it ends late the item starts straight away.
   */
  startAt?: string;
};

/**
 * A run of items played one after another on the timer. The schedule drives the
 * same timer fields as a hand-started countdown, so every screen shows it with
 * no extra work; see lib/timer-schedule.ts.
 */
export type TimerSchedule = {
  items: ScheduleItem[];
  /** The item the timer is on (or waiting for). */
  index: number;
  /** Running a schedule, as opposed to just having one written. */
  active: boolean;
  /** Counting down to a timed item's start rather than running it. */
  waiting: boolean;
  /** Move on by itself when an item reaches zero. */
  auto: boolean;
  /** "HH:MM": start the schedule by itself at this time of day. */
  autoStartAt?: string;
  /** The day (YYYY-MM-DD) it last started by itself, so it runs once a day. */
  lastAutoDay?: string;
};

export type ServiceTimer = {
  enabled: boolean;
  /** Shown above the digits. Empty hides the line entirely. */
  label: string;
  mode: "countdown" | "countup";
  /**
   * Epoch ms. Countdown: the instant it reaches zero. Count-up: the instant it
   * started. null when the timer has been set up but never started.
   */
  anchor: number | null;
  running: boolean;
  /**
   * While paused, the frozen value in ms - remaining for a countdown, elapsed
   * for a count-up. Resuming turns it back into an anchor.
   */
  frozenMs: number | null;
  /** The duration Reset returns a countdown to, in seconds. */
  durationSec: number;
  /** Keep counting past zero as a negative, rather than stopping at 00:00. */
  overrun: boolean;
  screens: TimerScreens;
  position: TimerPosition;
  /** Roughly 4/7/11% of the screen's smaller edge. */
  size: "small" | "medium" | "large";
  color: string;
  /**
   * Centre position only: how much of the screen's width the digits may take,
   * 20-100. Absent on older timers, which get the default (90).
   */
  fillPct?: number;
  /**
   * Behind the digits. In a corner it is a panel the size of the timer; at the
   * centre it fills the whole screen. Absent on timers saved before it existed.
   */
  bg?: TimerBackground;
  /** Turn amber with this many seconds left. 0 disables the warning. */
  warnAtSec: number;
  /** A schedule of items to run on the timer. Absent on older timers. */
  schedule?: TimerSchedule;
  /**
   * "broadcast": a holding screen - the label in tall capitals, the digits
   * large, a line of colour under them, over a darkened background.
   * Absent = the plain digits.
   */
  look?: "plain" | "broadcast";
  /** Broadcast look: the line under the digits, e.g. "Viewing will continue shortly". */
  subLabel?: string;
  /** Broadcast look: the colour of that line. */
  subColor?: string;
};

/** Ready-made countdown screens: one click sets the words, colours, background and the centre position. */
export const TIMER_TEMPLATES: { id: string; label: string; patch: Partial<ServiceTimer> }[] = [
  {
    id: "stay-tuned",
    label: "Stay tuned",
    patch: {
      look: "broadcast",
      position: "center",
      label: "Stay tuned in",
      subLabel: "Viewing will continue shortly",
      color: "#ffffff",
      subColor: "#f6d43c",
      fillPct: 46,
      bg: {
        kind: "color",
        mediaId: null,
        color:
          "radial-gradient(38% 50% at 50% 26%, rgba(255,220,96,0.95), rgba(240,120,32,0.7) 38%, transparent 72%), linear-gradient(180deg, #c0521c 0%, #6a2c1a 38%, #231a22 66%, #0e0d14 100%)",
      },
    },
  },
  {
    id: "starting-soon",
    label: "Starting soon",
    patch: {
      look: "broadcast",
      position: "center",
      label: "Service starts in",
      subLabel: "Welcome, please take your seats",
      color: "#ffffff",
      subColor: "#7dd3fc",
      fillPct: 46,
      bg: { kind: "color", mediaId: null, color: "radial-gradient(60% 70% at 50% 35%, #1d4ed8, transparent 75%), linear-gradient(180deg, #0b1a4a 0%, #050814 100%)" },
    },
  },
  {
    id: "right-back",
    label: "Right back",
    patch: {
      look: "broadcast",
      position: "center",
      label: "We'll be right back",
      subLabel: "Stay with us",
      color: "#ffffff",
      subColor: "#fca5a5",
      fillPct: 46,
      bg: { kind: "color", mediaId: null, color: "radial-gradient(60% 70% at 50% 35%, #9f1239, transparent 75%), linear-gradient(180deg, #3b0716 0%, #0c0306 100%)" },
    },
  },
];

export const DEFAULT_TIMER: ServiceTimer = {
  enabled: false,
  label: "",
  mode: "countdown",
  anchor: null,
  running: false,
  frozenMs: null,
  durationSec: 300,
  overrun: true,
  screens: { stage: true, live: false, stream: false },
  position: "top-right",
  size: "medium",
  color: "#FFFFFF",
  bg: DEFAULT_TIMER_BG,
  fillPct: 90,
  warnAtSec: 30,
};

/**
 * Signed milliseconds on the clock: positive is time left (countdown) or time
 * elapsed (count-up); negative only ever means a countdown has overrun.
 */
export function timerMs(t: ServiceTimer, now: number): number {
  if (!t.running) return t.frozenMs ?? (t.mode === "countdown" ? t.durationSec * 1000 : 0);
  if (t.anchor == null) return t.mode === "countdown" ? t.durationSec * 1000 : 0;
  return t.mode === "countdown" ? t.anchor - now : now - t.anchor;
}

/** "5:00", "1:02:03", or "-0:12" once a countdown has run over. */
export function formatTimer(ms: number): string {
  const neg = ms < 0;
  // Round up, so a timer started at 5:00 reads 5:00 rather than 4:59.
  const total = Math.ceil(Math.abs(ms) / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const body = h > 0
    ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`
    : `${m}:${String(s).padStart(2, "0")}`;
  return neg ? `-${body}` : body;
}

/** normal | warning | overrun - drives the colour, nothing else. */
export function timerPhase(t: ServiceTimer, ms: number): "normal" | "warn" | "over" {
  if (t.mode !== "countdown") return "normal";
  if (ms < 0) return "over";
  if (t.warnAtSec > 0 && ms <= t.warnAtSec * 1000) return "warn";
  return "normal";
}

/** Should this surface draw it at all? */
export function timerVisibleOn(t: ServiceTimer | null | undefined, screen: keyof TimerScreens): boolean {
  if (!t?.enabled || !t.screens?.[screen]) return false;
  // A finished countdown with overrun off stops being interesting at zero.
  if (t.mode === "countdown" && !t.overrun && t.running && t.anchor != null && t.anchor <= Date.now()) {
    return false;
  }
  return true;
}

/** Start (or restart) from the configured duration. */
export function startedTimer(t: ServiceTimer, now: number): ServiceTimer {
  return {
    ...t,
    running: true,
    frozenMs: null,
    anchor: t.mode === "countdown" ? now + t.durationSec * 1000 : now,
  };
}

/** Resume a paused timer, keeping the value it was frozen at. */
export function resumedTimer(t: ServiceTimer, now: number): ServiceTimer {
  const ms = t.frozenMs ?? (t.mode === "countdown" ? t.durationSec * 1000 : 0);
  return { ...t, running: true, frozenMs: null, anchor: t.mode === "countdown" ? now + ms : now - ms };
}

export function pausedTimer(t: ServiceTimer, now: number): ServiceTimer {
  return { ...t, running: false, frozenMs: timerMs(t, now) };
}

export function resetTimer(t: ServiceTimer): ServiceTimer {
  return { ...t, running: false, frozenMs: null, anchor: null };
}
