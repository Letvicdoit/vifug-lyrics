import { describe, expect, test } from "bun:test";
import { changesSince, parseChangelog, updatedFrom, SEEN_KEY } from "./whats-new";

const LOG = `# Changelog

## [Unreleased]

- not out yet

## [1.59.10] — 2026-12-26

- Tablet 2.17.9: the same changes in the tablet and phone apps.

- FIXED: the phone mic meter.

## [1.59.9] — 2026-12-25

- Bible verses fill the screen.

## [1.59.8] — 2026-12-25

- Pictures take a camera off the screen.
`;

function store(o: Record<string, string>) {
  const keys = Object.keys(o);
  return { getItem: (k: string) => o[k] ?? null, get length() { return keys.length; }, key: (i: number) => keys[i] ?? null };
}

describe("what's new", () => {
  test("reads versioned sections, skips Unreleased and the tablet line", () => {
    const s = parseChangelog(LOG);
    expect(s.map((x) => x.version)).toEqual(["1.59.10", "1.59.9", "1.59.8"]);
    expect(s[0]!.notes).toBe("- FIXED: the phone mic meter.");
    expect(s[0]!.date).toBe("2026-12-26");
  });
  test("shows every version since the last one used", () => {
    const s = parseChangelog(LOG);
    expect(changesSince(s, "1.59.8", "1.59.10").map((x) => x.version)).toEqual(["1.59.10", "1.59.9"]);
    expect(changesSince(s, null, "1.59.10").length).toBe(3);
    // Tablet numbers match no section: the newest alone.
    expect(changesSince(s, "2.17.8", "2.17.9").map((x) => x.version)).toEqual(["1.59.10"]);
  });
  test("once per update; never on a fresh install", () => {
    expect(updatedFrom("1.59.10", store({}))).toBeNull();
    expect(updatedFrom("1.59.10", store({ "vifug-update-dismissed": "v1.59.9" }))).toEqual({ from: null });
    expect(updatedFrom("1.59.10", store({ [SEEN_KEY]: "1.59.9" }))).toEqual({ from: "1.59.9" });
    expect(updatedFrom("1.59.10", store({ [SEEN_KEY]: "1.59.10" }))).toBeNull();
  });
});
