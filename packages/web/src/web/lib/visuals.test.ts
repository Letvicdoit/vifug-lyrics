import { describe, expect, test } from "bun:test";
import {
  BeatDetector, autoClipAt, beatAt, beatPulse, cornerPinMatrix, cropTransform, defaultDeck, effectCss,
  hasVisuals, isMapped, newEffect, newLayer, outputFor, parseDeck, parseOutput, tapTempo, DEFAULT_OUTPUT,
  SQUARE_CORNERS,
} from "./visuals";

describe("deck", () => {
  test("the default deck has three layers and the built-in backgrounds on the bottom one", () => {
    const d = defaultDeck();
    expect(d.layers.length).toBe(3);
    expect(d.layers[2]!.clips.filter(Boolean).length).toBe(6);
    expect(d.layers.every((l) => l.clips.length === d.columns)).toBe(true);
  });

  test("a stored deck survives a round trip, and bad parts are dropped", () => {
    const d = defaultDeck();
    d.layers[0]!.effects.push(newEffect("zoom"));
    d.outputs.main = { ...DEFAULT_OUTPUT, mode: "both" };
    const back = parseDeck(JSON.stringify(d))!;
    expect(back.layers[0]!.effects[0]!.type).toBe("zoom");
    expect(back.outputs.main!.mode).toBe("both");

    const bad = parseDeck({ layers: [{ clips: [{ kind: "nope", src: 1 }, null], active: 0, effects: [{ type: "x" }] }], bpm: 999 })!;
    expect(bad.layers[0]!.clips[0]).toBe(null);
    expect(bad.layers[0]!.active).toBe(null);
    expect(bad.layers[0]!.effects).toEqual([]);
    expect(bad.bpm).toBe(240);
    expect(parseDeck("not json")).toBe(null);
    expect(parseDeck({})).toBe(null);
  });

  test("a screen with no settings shows the words only, unmapped", () => {
    const o = outputFor(defaultDeck(), "stage");
    expect(o.mode).toBe("words");
    expect(isMapped(o)).toBe(false);
    expect(isMapped(parseOutput({ crop: { x: 0, y: 0, w: 50, h: 100 } }))).toBe(true);
  });

  test("hasVisuals follows the layers the screen shows", () => {
    const d = defaultDeck();
    expect(hasVisuals(d, DEFAULT_OUTPUT)).toBe(false);
    d.layers[2]!.active = 0;
    expect(hasVisuals(d, DEFAULT_OUTPUT)).toBe(true);
    expect(hasVisuals(d, { ...DEFAULT_OUTPUT, layers: [d.layers[0]!.id] })).toBe(false);
  });
});

describe("beat", () => {
  test("beats count from the anchor", () => {
    const d = { bpm: 120, beatAnchor: 1000 };
    expect(beatAt(d, 1000)).toEqual({ beat: 0, phase: 0 });
    expect(beatAt(d, 2250).beat).toBe(2);
    expect(beatAt(d, 2250).phase).toBeCloseTo(0.5);
  });

  test("the pulse is strongest on the beat", () => {
    expect(beatPulse(0)).toBeCloseTo(1);
    expect(beatPulse(0.9)).toBeLessThan(0.05);
  });

  test("tap tempo takes the median gap and restarts after a pause", () => {
    expect(tapTempo([0])).toBe(null);
    expect(tapTempo([0, 500, 1000, 1500])).toBe(120);
    expect(tapTempo([0, 500, 6000, 6400, 6800])).toBe(150);
  });

  test("the detector hears a steady kick and its tempo", () => {
    const det = new BeatDetector();
    let beats = 0;
    for (let t = 0; t < 8000; t += 16) {
      const kick = t % 500 < 32;
      if (det.feed(kick ? 0.8 : 0.1, t)) beats++;
    }
    expect(beats).toBeGreaterThan(12);
    expect(det.bpm).toBeCloseTo(120, -1);
  });

  test("autopilot moves on every N beats, in order or at random", () => {
    const l = newLayer("L", 4);
    l.clips[0] = { id: "a", name: "a", kind: "color", src: "#f00" };
    l.clips[2] = { id: "b", name: "b", kind: "color", src: "#0f0" };
    l.active = 0;
    l.auto = { every: 4, order: "next" };
    expect(autoClipAt(l, 3)).toBe(null);
    expect(autoClipAt(l, 4)).toBe(2);
    l.active = 2;
    expect(autoClipAt(l, 8)).toBe(0);
    l.auto.order = "random";
    expect(autoClipAt(l, 8, () => 0.99)).toBe(0);
  });
});

describe("effects", () => {
  test("still effects are fixed values and beat effects follow the pulse", () => {
    const css = effectCss([
      { ...newEffect("hue"), amount: 50, beat: false },
      { ...newEffect("zoom"), amount: 50, beat: true },
      { ...newEffect("blur"), on: false },
    ]);
    expect(css.filter).toBe("hue-rotate(180deg)");
    expect(css.transform).toBe("scale(calc(1 + calc(var(--vb, 0) * 0.3)))");
    expect(css.copies).toBe("one");
  });

  test("kaleidoscope wins over mirror", () => {
    expect(effectCss([newEffect("mirror")]).copies).toBe("mirror");
    expect(effectCss([newEffect("kaleido"), newEffect("mirror")]).copies).toBe("kaleido");
  });
});

describe("mapping", () => {
  test("crop scales the chosen part up to fill the screen", () => {
    expect(cropTransform({ x: 50, y: 0, w: 50, h: 100 })).toBe("scale(2, 1) translate(-50%, 0%)");
  });

  test("square corners make the identity and moved corners land where they were put", () => {
    expect(cornerPinMatrix(1920, 1080, SQUARE_CORNERS)).toBe("matrix3d(1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1)");
    const m = cornerPinMatrix(100, 100, [{ x: 10, y: 0 }, { x: 90, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }])!;
    const v = m.slice(9, -1).split(",").map(Number);
    // Map the top-right corner (100, 0) through the matrix.
    const x = 100, y = 0;
    const w = v[3]! * x + v[7]! * y + v[15]!;
    expect((v[0]! * x + v[4]! * y + v[12]!) / w).toBeCloseTo(90);
    expect((v[1]! * x + v[5]! * y + v[13]!) / w).toBeCloseTo(0);
    expect(cornerPinMatrix(100, 100, [{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }])).toBe(null);
  });
});
