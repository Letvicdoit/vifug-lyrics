import { describe, expect, test } from "bun:test";
import { DEFAULT_TIMER, type ServiceTimer } from "./timer";
import { clockMs, enterItem, nextItem, scheduleTimes, startSchedule, stopSchedule, tickSchedule } from "./timer-schedule";

const base = (items: { title: string; sec: number; at?: string }[], auto = true): ServiceTimer => ({
  ...DEFAULT_TIMER,
  schedule: {
    items: items.map((i, n) => ({ id: String(n), title: i.title, durationSec: i.sec, startAt: i.at })),
    index: 0, active: false, waiting: false, auto,
  },
});
const T0 = new Date(2026, 0, 4, 9, 0, 0).getTime();

describe("timer schedule", () => {
  test("starting puts the first item on the timer", () => {
    const t = startSchedule(base([{ title: "Welcome", sec: 300 }, { title: "Praise", sec: 600 }]), T0);
    expect(t.label).toBe("Welcome");
    expect(t.running).toBe(true);
    expect(t.anchor).toBe(T0 + 300_000);
    expect(t.schedule?.active).toBe(true);
  });

  test("moves on at the exact end of the last item, not at now", () => {
    const t = startSchedule(base([{ title: "A", sec: 60 }, { title: "B", sec: 120 }]), T0);
    const n = tickSchedule(t, T0 + 63_000)!;
    expect(n.label).toBe("B");
    expect(n.anchor).toBe(T0 + 60_000 + 120_000);
    expect(tickSchedule(n, T0 + 64_000)).toBeNull();
  });

  test("catches up through several finished items", () => {
    const t = startSchedule(base([{ title: "A", sec: 60 }, { title: "B", sec: 60 }, { title: "C", sec: 60 }]), T0);
    const n = tickSchedule(t, T0 + 130_000)!;
    expect(n.label).toBe("C");
    expect(n.schedule?.index).toBe(2);
  });

  test("the last item stays put and overruns", () => {
    const t = startSchedule(base([{ title: "A", sec: 60 }]), T0);
    expect(tickSchedule(t, T0 + 90_000)).toBeNull();
  });

  test("auto off waits for the operator", () => {
    const t = startSchedule(base([{ title: "A", sec: 60 }, { title: "B", sec: 60 }], false), T0);
    expect(tickSchedule(t, T0 + 90_000)).toBeNull();
    expect(nextItem(t, T0 + 90_000).label).toBe("B");
  });

  test("a timed item waits for its clock time, then starts on it", () => {
    const t = startSchedule(base([{ title: "A", sec: 60 }, { title: "B", sec: 300, at: "09:05" }]), T0);
    const w = tickSchedule(t, T0 + 61_000)!;
    expect(w.schedule?.waiting).toBe(true);
    expect(w.label).toBe("Next: B");
    expect(w.anchor).toBe(T0 + 300_000);
    const b = tickSchedule(w, T0 + 301_000)!;
    expect(b.label).toBe("B");
    expect(b.schedule?.waiting).toBe(false);
    expect(b.anchor).toBe(T0 + 600_000);
  });

  test("a timed item that is already late starts straight away", () => {
    const t = enterItem(base([{ title: "A", sec: 60 }, { title: "B", sec: 60, at: "08:00" }]), 1, T0);
    expect(t.label).toBe("B");
  });

  test("stopping keeps the written schedule", () => {
    const s = stopSchedule(startSchedule(base([{ title: "A", sec: 60 }]), T0));
    expect(s.running).toBe(false);
    expect(s.schedule?.active).toBe(false);
    expect(s.schedule?.items.length).toBe(1);
  });

  test("projected times honour timed items", () => {
    const items = base([{ title: "A", sec: 60 }, { title: "B", sec: 60, at: "09:10" }]).schedule!.items;
    const times = scheduleTimes(items, T0);
    expect(times[1].start).toBe(T0 + 600_000);
  });

  test("clockMs rejects non-times", () => {
    expect(clockMs("25:00", T0)).toBeNull();
    expect(clockMs("", T0)).toBeNull();
    expect(clockMs("9:30", T0)).toBe(T0 + 1_800_000);
  });
});

describe("scheduled start", () => {
  const armed = (at: string): ServiceTimer => {
    const t = base([{ title: "A", sec: 60 }, { title: "B", sec: 60 }]);
    return { ...t, schedule: { ...t.schedule!, autoStartAt: at } };
  };
  test("starts by itself at the set time, from that moment", () => {
    const t = armed("09:30");
    expect(tickSchedule(t, T0 + 29 * 60_000)).toBeNull();
    const s = tickSchedule(t, T0 + 30 * 60_000 + 2_000)!;
    expect(s.schedule?.active).toBe(true);
    expect(s.label).toBe("A");
    expect(s.anchor).toBe(T0 + 31 * 60_000);
  });
  test("runs once a day, and not for a page opened hours late", () => {
    const t = armed("09:30");
    const s = tickSchedule(t, T0 + 30 * 60_000)!;
    const stopped = { ...stopSchedule(s) };
    expect(tickSchedule(stopped, T0 + 31 * 60_000)).toBeNull();
    expect(tickSchedule(armed("09:30"), T0 + 3 * 3600_000)).toBeNull();
  });
});
