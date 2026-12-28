import { describe, expect, test } from "bun:test";
import { BAND_TEMPLATES, FRAME_TEMPLATES, bandTagText, frameBoxes, frameTemplateOf } from "./capture-templates";

describe("capture templates", () => {
  test("13 bands and 10 frames, ids unique", () => {
    expect(BAND_TEMPLATES).toHaveLength(13);
    expect(FRAME_TEMPLATES).toHaveLength(10);
    const ids = [...BAND_TEMPLATES, ...FRAME_TEMPLATES].map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  test("a frame is mirrored when the camera is asked for on the other side", () => {
    const t = frameTemplateOf("frame-night")!;
    expect(frameBoxes(t, "left").cam.x).toBe(t.cam.x);
    const r = frameBoxes(t, "right");
    expect(r.cam.x + r.cam.w).toBeCloseTo(100 - t.cam.x);
    expect(r.text.x).toBeCloseTo(100 - t.text.x - t.text.w);
    const sky = frameTemplateOf("frame-sky")!;
    expect(frameBoxes(sky, "right").cam.x).toBe(sky.cam.x);
  });

  test("circle cameras are round on a 16:9 screen", () => {
    for (const t of FRAME_TEMPLATES.filter((f) => f.circle)) expect(t.cam.h).toBeCloseTo((t.cam.w * 16) / 9, 0);
  });

  test("the tag says Bible reading on a verse until one is typed", () => {
    expect(bandTagText(undefined, true)).toBe("Bible reading");
    expect(bandTagText(undefined, false)).toBe("");
    expect(bandTagText(undefined, true, "Scripture")).toBe("Scripture");
    expect(bandTagText("", true)).toBe("");
    expect(bandTagText(" Sermon ", false)).toBe("Sermon");
  });
});
