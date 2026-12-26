import { describe, expect, test } from "bun:test";

const store = new Map<string, string>();
(globalThis as Record<string, unknown>).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
};

const { liveBus } = await import("./live-bus");

describe("live bus loop guards", () => {
  test("the same picture twice in a row tells listeners once", () => {
    const bus = liveBus("guard-1");
    let n = 0;
    bus.subscribe(() => n++);
    const s = { ...bus.snapshot(), status: "live" as const, sourceLines: ["a"] };
    bus.publish(s);
    bus.publish(s);
    expect(n).toBe(1);
    bus.publish({ ...s, sourceLines: ["b"] });
    expect(n).toBe(2);
  });

  test("a listener that answers every send with another one stops instead of looping", async () => {
    const bus = liveBus("guard-2");
    let calls = 0;
    bus.subscribe((st) => {
      calls++;
      if (calls < 1000) bus.publish({ ...st, sourceLines: [String(calls)] });
    });
    bus.publish({ ...bus.snapshot(), status: "live", sourceLines: ["start"] });
    expect(calls).toBeLessThanOrEqual(31);
    await new Promise((r) => setTimeout(r, 700));
    expect(calls).toBeGreaterThan(31); // the latest one still arrives, a moment later
  });
});
