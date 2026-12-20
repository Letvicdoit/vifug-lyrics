import { describe, expect, test } from "bun:test";
import {
  base64ToFile,
  blobToBase64,
  designFileName,
  freeName,
  makeDesignFile,
  mediaUsedBy,
  packMedia,
  parseDesignFile,
  remapTheme,
  unpackMedia,
} from "./design-file";

const library = [
  { id: "bg1", url: "/media/bg1.jpg", type: "image" },
  { id: "logo1", url: "/media/logo.png", type: "image" },
  { id: "vid1", url: "/media/loop.mp4", type: "video" },
  { id: "unused", url: "/media/other.jpg", type: "image" },
  { id: "red", url: "#ff0000", type: "color" },
];

const theme = {
  id: "t1",
  name: "Sunday",
  backgroundId: "bg1",
  layers: JSON.stringify([{ id: "l", kind: "video", src: "/media/loop.mp4", x: 0, y: 0, w: 10, h: 10, name: "Loop", fit: "cover" }]),
  captureLooks: JSON.stringify({ overlay: { brandLogo: "/media/logo.png" } }),
  bgColor: "#ff0000",
  createdAt: "2026-01-01",
};

describe("design files", () => {
  test("finds the media a theme uses, by id and by address, inside JSON columns", () => {
    expect(mediaUsedBy(theme, library).map((m) => m.id).sort()).toEqual(["bg1", "logo1", "vid1"]);
  });

  test("a file carries no id or dates and reads back", () => {
    const f = makeDesignFile("theme", { theme, media: [] });
    expect(f.theme).not.toHaveProperty("id");
    expect(f.theme).not.toHaveProperty("createdAt");
    expect(parseDesignFile(JSON.stringify(f)).theme?.name).toBe("Sunday");
  });

  test("remaps ids and addresses everywhere, leaving other strings alone", () => {
    const map = new Map([["bg1", "BG2"], ["/media/loop.mp4", "/media/new.mp4"], ["/media/logo.png", "/media/L2.png"]]);
    const t = remapTheme(theme, map);
    expect(t.backgroundId).toBe("BG2");
    expect(JSON.parse(String(t.layers))[0].src).toBe("/media/new.mp4");
    expect(JSON.parse(String(t.captureLooks)).overlay.brandLogo).toBe("/media/L2.png");
    expect(t.bgColor).toBe("#ff0000");
  });

  test("refuses what it cannot open, with a reason", () => {
    expect(() => parseDesignFile("not json")).toThrow(/not a Vifug design/);
    expect(() => parseDesignFile(JSON.stringify({ format: "other" }))).toThrow(/not a Vifug design/);
    expect(() => parseDesignFile(JSON.stringify({ format: "vifug-design", version: 99, kind: "theme", theme: {} }))).toThrow(/newer Vifug/);
    expect(() => parseDesignFile(JSON.stringify({ format: "vifug-design", version: 1, kind: "song" }))).toThrow(/no song/);
  });

  test("media round-trips through base64", async () => {
    const bytes = new Uint8Array(70_000).map((_, i) => i % 251);
    const back = base64ToFile(await blobToBase64(new Blob([bytes])), "x.bin", "image/png");
    expect(new Uint8Array(await back.arrayBuffer())).toEqual(bytes);
    expect(back.type).toBe("image/png");
  });

  test("pack skips what cannot be read; unpack maps old to new", async () => {
    const { media, left } = await packMedia(
      [library[0]!, { id: "gone", url: "/media/gone.jpg", type: "image" }],
      async (m) => {
        if (m.id === "gone") throw new Error("404");
        return new Blob(["abc"], { type: "image/jpeg" });
      },
    );
    expect(media).toHaveLength(1);
    expect(left).toEqual(["gone.jpg"]);
    let n = 0;
    const map = await unpackMedia(media, async () => ({ id: `new${++n}`, url: `/media/new${n}.jpg` }));
    expect(map.get("bg1")).toBe("new1");
    expect(map.get("/media/bg1.jpg")).toBe("/media/new1.jpg");
  });

  test("names", () => {
    expect(designFileName('Sun: "day"/2', "theme")).toBe("Sun day 2.vtheme");
    expect(designFileName("", "song")).toBe("Song.vsong");
    expect(freeName("Sunday", ["sunday", "Sunday 2"])).toBe("Sunday 3");
    expect(freeName("New", ["Old"])).toBe("New");
  });
});
