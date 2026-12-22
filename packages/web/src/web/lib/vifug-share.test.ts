import { describe, expect, it } from "bun:test";
import { vifugLiveUrl } from "./vifug-share";
import { embedFor } from "./web-embed";

describe("vifugLiveUrl", () => {
  it("turns a bare address into that Vifug's live screen, on this Vifug's port", () => {
    expect(vifugLiveUrl("192.168.1.20", "5173")).toEqual({ url: "http://192.168.1.20:5173/#/projector" });
  });
  it("keeps a port that was typed", () => {
    expect(vifugLiveUrl(" 192.168.1.20:8080 ", "5173")).toEqual({ url: "http://192.168.1.20:8080/#/projector" });
  });
  it("takes any link to the other Vifug", () => {
    expect(vifugLiveUrl("http://10.0.0.5:5173/#/remote", "4000")).toEqual({ url: "http://10.0.0.5:5173/#/projector" });
  });
  it("explains an empty or broken address", () => {
    expect("error" in vifugLiveUrl("", "5173")).toBe(true);
    expect("error" in vifugLiveUrl("http://", "5173")).toBe(true);
  });
  it("is shown as a Vifug screen, not a page you click in", () => {
    expect(embedFor("http://192.168.1.20:5173/#/projector", false)).toEqual({ kind: "vifug", src: "http://192.168.1.20:5173/#/projector" });
  });
});
