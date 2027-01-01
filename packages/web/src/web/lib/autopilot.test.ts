import { expect, test } from "bun:test";
import { AutopilotEngine, findPhrase, needsHearing, readAutopilot, words, type AutopilotConfig } from "./autopilot";

const T0 = new Date(2026, 11, 27, 9, 0, 0).getTime();
const cfg = (c: Partial<AutopilotConfig>): AutopilotConfig => ({ enabled: true, mode: "auto", countdown: 0, rules: [], schedule: [], ...c });
const flyer = { kind: "media" as const, mediaId: "m1", name: "Building fund flyer" };

test("a phrase is found in order, forgiving one extra word", () => {
  expect(findPhrase(words("give to the building fund today"), "building fund")).toBe(4);
  expect(findPhrase(words("the building um fund"), "building fund")).toBe(3);
  expect(findPhrase(words("fund the building"), "building fund")).toBe(-1);
  expect(findPhrase(words("youth camps"), "youth camp")).toBe(1);
});

test("a phrase rule fires once for what was said, then waits out its cooldown", () => {
  const e = new AutopilotEngine(cfg({ rules: [{ id: "r", enabled: true, when: { kind: "phrase", phrases: ["building fund"] }, then: [flyer] }] }), T0);
  expect(e.feed({ kind: "heard", text: "please support the building" }, T0)).toEqual([]);
  // Split across two pieces of speech.
  const f = e.feed({ kind: "heard", text: "fund this month" }, T0 + 1000);
  expect(f.length).toBe(1);
  expect(f[0]!.actions).toEqual([flyer]);
  expect(f[0]!.why).toContain("building fund");
  // The same words are not used twice, and a new mention inside the cooldown is ignored.
  expect(e.feed({ kind: "heard", text: "and the building fund again" }, T0 + 5000)).toEqual([]);
  expect(e.feed({ kind: "heard", text: "building fund" }, T0 + 70_000).length).toBe(1);
});

test("event rules: the reading is finished, a song ends", () => {
  const e = new AutopilotEngine(cfg({
    rules: [
      { id: "a", enabled: true, when: { kind: "scripture-end" }, then: [{ kind: "deck", deckId: "d", title: "Sermon title" }] },
      { id: "b", enabled: false, when: { kind: "song-end" }, then: [{ kind: "clear" }] },
    ],
  }), T0);
  expect(e.feed({ kind: "scripture-start", ref: "John 3:16" }, T0)).toEqual([]);
  expect(e.feed({ kind: "scripture-end", ref: "John 3:16" }, T0)[0]!.label).toContain("reading is finished");
  // A switched-off rule never fires.
  expect(e.feed({ kind: "song-end" }, T0)).toEqual([]);
});

test("time rules fire once that day, on the chosen days", () => {
  const sunday955 = new Date(2026, 11, 27, 9, 55, 10).getTime(); // 27 Dec 2026 is a Sunday
  const e = new AutopilotEngine(cfg({ rules: [{ id: "t", enabled: true, when: { kind: "time", at: "09:55", days: [0] }, then: [flyer] }] }), T0);
  expect(e.feed({ kind: "tick" }, sunday955 - 60_000)).toEqual([]);
  expect(e.feed({ kind: "tick" }, sunday955).length).toBe(1);
  expect(e.feed({ kind: "tick" }, sunday955 + 30_000)).toEqual([]);
  const monday = new Date(2026, 11, 28, 9, 55, 10).getTime();
  expect(e.feed({ kind: "tick" }, monday)).toEqual([]);
});

test("silence fires once per quiet spell", () => {
  const e = new AutopilotEngine(cfg({ rules: [{ id: "s", enabled: true, when: { kind: "silence", seconds: 20 }, then: [{ kind: "clear" }] }] }), T0);
  e.feed({ kind: "heard", text: "amen" }, T0);
  expect(e.feed({ kind: "tick" }, T0 + 19_000)).toEqual([]);
  expect(e.feed({ kind: "tick" }, T0 + 21_000).length).toBe(1);
  expect(e.feed({ kind: "tick" }, T0 + 40_000)).toEqual([]);
  e.feed({ kind: "heard", text: "let us pray" }, T0 + 41_000);
  expect(e.feed({ kind: "tick" }, T0 + 62_000).length).toBe(1);
});

test("the schedule moves on by time, delay, events and Next", () => {
  const e = new AutopilotEngine(cfg({
    schedule: [
      { id: "1", label: "Welcome loop", start: { kind: "time", at: "09:55" }, actions: [flyer] },
      { id: "2", label: "Opening song", start: { kind: "after", seconds: 300 }, actions: [{ kind: "song", songId: "s", title: "Amazing Grace" }] },
      { id: "3", label: "Reading", start: { kind: "event", trigger: { kind: "song-end" } }, actions: [{ kind: "verse", ref: "John 3:16" }] },
      { id: "4", label: "Sermon", start: { kind: "event", trigger: { kind: "scripture-end" } }, actions: [{ kind: "deck", deckId: "d", title: "Sermon" }] },
      { id: "5", label: "Offering", start: { kind: "manual" }, actions: [{ kind: "clear" }] },
    ],
  }), T0);
  const at955 = new Date(2026, 11, 27, 9, 55, 0).getTime();
  expect(e.feed({ kind: "tick" }, at955 - 1000)).toEqual([]);
  expect(e.feed({ kind: "tick" }, at955)[0]!.label).toBe("Welcome loop");
  expect(e.feed({ kind: "tick" }, at955 + 299_000)).toEqual([]);
  expect(e.feed({ kind: "tick" }, at955 + 300_000)[0]!.label).toBe("Opening song");
  // The reading's end does not count before the song has ended.
  expect(e.feed({ kind: "scripture-end" }, at955 + 400_000)).toEqual([]);
  expect(e.feed({ kind: "song-end" }, at955 + 500_000)[0]!.label).toBe("Reading");
  expect(e.feed({ kind: "scripture-end" }, at955 + 600_000)[0]!.label).toBe("Sermon");
  // Manual steps wait for Next.
  expect(e.feed({ kind: "tick" }, at955 + 9_000_000)).toEqual([]);
  expect(e.advance(at955 + 9_000_000)!.label).toBe("Offering");
  expect(e.advance()).toBeNull();
});

test("a phrase step listens only after the step before began", () => {
  const e = new AutopilotEngine(cfg({
    schedule: [
      { id: "1", label: "Notices", start: { kind: "manual" }, actions: [] },
      { id: "2", label: "Giving", start: { kind: "event", trigger: { kind: "phrase", phrases: ["offering"] } }, actions: [flyer] },
    ],
  }), T0);
  expect(e.feed({ kind: "heard", text: "after the offering" }, T0)).toEqual([]);
  e.advance(T0);
  expect(e.feed({ kind: "heard", text: "we will now take the offering" }, T0 + 1000)[0]!.label).toBe("Giving");
});

test("settings that are missing or broken read as a safe default", () => {
  expect(readAutopilot(null)).toEqual({ enabled: false, mode: "supervised", countdown: 5, rules: [], schedule: [] });
  expect(readAutopilot({ enabled: true, mode: "weird", countdown: 99, rules: [{ nope: 1 }] }).countdown).toBe(30);
});

test("needsHearing: only switched-on steps that wait on the microphone count", () => {
  expect(needsHearing(cfg({}))).toBe(false);
  expect(needsHearing(cfg({ rules: [{ id: "t", enabled: true, when: { kind: "time", at: "09:55" }, then: [] }] }))).toBe(false);
  expect(needsHearing(cfg({ rules: [{ id: "p", enabled: false, when: { kind: "phrase", phrases: ["amen"] }, then: [] }] }))).toBe(false);
  expect(needsHearing(cfg({ rules: [{ id: "p", enabled: true, when: { kind: "phrase", phrases: ["amen"] }, then: [] }] }))).toBe(true);
  expect(needsHearing(cfg({ schedule: [{ id: "1", label: "Sermon", start: { kind: "event", trigger: { kind: "scripture-end" } }, actions: [] }] }))).toBe(true);
  expect(needsHearing(cfg({ schedule: [{ id: "1", label: "Welcome", start: { kind: "time", at: "09:55" }, actions: [] }] }))).toBe(false);
});
