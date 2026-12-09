/**
 * Timer schedule - a list of items played back to back on the service timer.
 *
 * Nothing here is a second clock. Starting an item just fills in the ordinary
 * timer (label, duration, anchor), so the stage display, projector and stream
 * draw it exactly as they draw a hand-started countdown. The one thing that
 * needs a running page is moving on when an item reaches zero, and that is
 * done by tickSchedule(), called from the operator's page.
 *
 * Moving on starts the next item at the instant the last one ended (its
 * anchor), not at "now", so a page that wakes up a second late does not make
 * the whole schedule drift, and one that was closed for ten minutes catches up
 * to the right item.
 */
import type { ScheduleItem, ServiceTimer, TimerSchedule } from "./timer";

export const DEFAULT_SCHEDULE: TimerSchedule = { items: [], index: 0, active: false, waiting: false, auto: true };

export function scheduleOf(t: ServiceTimer): TimerSchedule {
  return { ...DEFAULT_SCHEDULE, ...(t.schedule ?? {}), items: t.schedule?.items ?? [] };
}

/** "HH:MM" (24 hour) on the same day as ref, as epoch ms. null if it is not a time. */
export function clockMs(hhmm: string | undefined, ref: number): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec((hhmm ?? "").trim());
  if (!m) return null;
  const h = Number(m[1]);
  const mi = Number(m[2]);
  if (h > 23 || mi > 59) return null;
  const d = new Date(ref);
  d.setHours(h, mi, 0, 0);
  return d.getTime();
}

/** Put the timer on an item. `at` is when it starts (now, or the last item's end). */
export function enterItem(t: ServiceTimer, index: number, at: number): ServiceTimer {
  const s = scheduleOf(t);
  const item = s.items[index];
  if (!item) return t;
  const start = clockMs(item.startAt, at);
  if (start != null && start > at) {
    return {
      ...t,
      enabled: true,
      mode: "countdown",
      label: `Next: ${item.title}`,
      durationSec: item.durationSec,
      anchor: start,
      running: true,
      frozenMs: null,
      schedule: { ...s, index, active: true, waiting: true },
    };
  }
  return {
    ...t,
    enabled: true,
    mode: "countdown",
    label: item.title,
    durationSec: item.durationSec,
    anchor: at + item.durationSec * 1000,
    running: true,
    frozenMs: null,
    schedule: { ...s, index, active: true, waiting: false },
  };
}

export const startSchedule = (t: ServiceTimer, now: number) => enterItem(t, 0, now);

export function nextItem(t: ServiceTimer, now: number): ServiceTimer {
  const s = scheduleOf(t);
  return s.index + 1 < s.items.length ? enterItem(t, s.index + 1, now) : t;
}

export function prevItem(t: ServiceTimer, now: number): ServiceTimer {
  const s = scheduleOf(t);
  return enterItem(t, Math.max(0, s.index - 1), now);
}

/** Stop running the schedule and clear the timer; the written schedule is kept. */
export function stopSchedule(t: ServiceTimer): ServiceTimer {
  const s = scheduleOf(t);
  return { ...t, running: false, frozenMs: null, anchor: null, label: "", schedule: { ...s, active: false, waiting: false } };
}

/**
 * The timer after moving on past anything that has reached zero, or null if
 * there is nothing to do. Safe to call as often as you like.
 */
/** How long after its set time a scheduled start may still happen (a page opened late). */
export const AUTO_START_WINDOW_MS = 10 * 60_000;

export function dayKey(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function tickSchedule(t: ServiceTimer, now: number): ServiceTimer | null {
  const first = t.schedule;
  if (first && !first.active && first.autoStartAt && first.items.length > 0) {
    const at = clockMs(first.autoStartAt, now);
    if (at != null && now >= at && now < at + AUTO_START_WINDOW_MS && first.lastAutoDay !== dayKey(now)) {
      const started = enterItem(t, 0, at);
      return { ...started, schedule: { ...started.schedule!, lastAutoDay: dayKey(now) } };
    }
    return null;
  }
  if (!first?.active || !t.running || t.anchor == null || t.mode !== "countdown") return null;
  let cur = t;
  let changed = false;
  for (let guard = 0; guard < first.items.length + 2; guard++) {
    const s = scheduleOf(cur);
    if (cur.anchor == null || cur.anchor > now) break;
    if (s.waiting) {
      cur = enterItem(cur, s.index, cur.anchor);
    } else if (s.auto && s.index + 1 < s.items.length) {
      cur = enterItem(cur, s.index + 1, cur.anchor);
    } else {
      break;
    }
    changed = true;
  }
  return changed ? cur : null;
}

/** When each item starts and ends if the schedule is started at `from`. */
export function scheduleTimes(items: ScheduleItem[], from: number): { start: number; end: number }[] {
  const out: { start: number; end: number }[] = [];
  let cursor = from;
  for (const it of items) {
    const timed = clockMs(it.startAt, cursor);
    const start = timed != null && timed > cursor ? timed : cursor;
    const end = start + it.durationSec * 1000;
    out.push({ start, end });
    cursor = end;
  }
  return out;
}

export function totalSec(items: ScheduleItem[]): number {
  return items.reduce((n, i) => n + i.durationSec, 0);
}

/** "9:05 AM"-style clock text in the viewer's own format. */
export function clockText(ms: number): string {
  return new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

export function newItem(title = "New item", durationSec = 300): ScheduleItem {
  return { id: Math.random().toString(36).slice(2, 10), title, durationSec };
}
