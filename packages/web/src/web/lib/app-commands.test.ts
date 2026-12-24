import { describe, expect, it } from "bun:test";
import { parseAppCommands, bestByName } from "./app-commands";

const kinds = (s: string) => parseAppCommands(s).map((c) => c.command);

describe("parseAppCommands", () => {
  it("goes to a tab", () => {
    expect(kinds("go to the lyrics tab")).toEqual([{ kind: "tab", tab: "lyrics" }]);
    expect(kinds("Go to the Bible tab.")).toEqual([{ kind: "tab", tab: "bible" }]);
    expect(kinds("open the media tab")).toEqual([{ kind: "tab", tab: "media" }]);
    expect(kinds("go to the history page")).toEqual([{ kind: "tab", tab: "history" }]);
    expect(kinds("switch to presentation tab")).toEqual([{ kind: "tab", tab: "presentation" }]);
  });
  it("ignores ordinary preaching", () => {
    expect(kinds("go to the bible and read john chapter three")).toEqual([]);
    expect(kinds("let us go to the lord in prayer")).toEqual([]);
  });
  it("searches", () => {
    expect(kinds("look for amazing grace")).toEqual([{ kind: "find", query: "amazing grace", hint: null }]);
    expect(kinds("find the welcome to church flyer")).toEqual([{ kind: "find", query: "welcome to church", hint: "media" }]);
    expect(kinds("open the budget slide")).toEqual([{ kind: "find", query: "budget", hint: "presentation" }]);
  });
  it("tab then search in one sentence", () => {
    const c = kinds("go to the presentation tab look for easter slide");
    expect(c[0]).toEqual({ kind: "tab", tab: "presentation" });
    expect(c[1]).toMatchObject({ kind: "find", query: "easter" });
  });
  it("open the bible tab is not a search", () => {
    expect(kinds("open the bible tab").length).toBe(1);
  });
});

describe("visuals tab", () => {
  it("goes to Visuals", () => {
    expect(parseAppCommands("go to the visuals tab").map((x) => x.command)).toEqual([{ kind: "tab", tab: "visuals" }]);
    expect(parseAppCommands("switch to the video mixer page").map((x) => x.command)).toEqual([{ kind: "tab", tab: "visuals" }]);
    expect(parseAppCommands("show the videos tab").map((x) => x.command)).toEqual([{ kind: "tab", tab: "media" }]);
  });
});

describe("bestByName", () => {
  const items = ["Amazing Grace", "Amazing Love", "Great Is Thy Faithfulness"];
  it("matches", () => {
    expect(bestByName(items, (x) => x, "amazing grace")).toBe("Amazing Grace");
    expect(bestByName(items, (x) => x, "faithfulness")).toBe("Great Is Thy Faithfulness");
  });
  it("refuses ties and misses", () => {
    expect(bestByName(items, (x) => x, "amazing")).toBe(null);
    expect(bestByName(items, (x) => x, "holy holy")).toBe(null);
  });
});

describe("swift, forgiving voice commands", () => {
  const k = (s: string, final = true) => parseAppCommands(s, { final }).map((c) => c.command);
  it("a tab name with tab after it, no verb", () => {
    expect(k("media tab", false)).toEqual([{ kind: "tab", tab: "media" }]);
    expect(k("the presentation page", false)).toEqual([{ kind: "tab", tab: "presentation" }]);
  });
  it("misheard tab names", () => {
    expect(k("go to the midia tab", false)).toEqual([{ kind: "tab", tab: "media" }]);
    expect(k("medium tab", false)).toEqual([{ kind: "tab", tab: "media" }]);
    expect(k("presentations tab", false)).toEqual([{ kind: "tab", tab: "presentation" }]);
    expect(k("lyric tab", false)).toEqual([{ kind: "tab", tab: "lyrics" }]);
  });
  it("a short finished sentence that is only a tab name", () => {
    expect(k("media")).toEqual([{ kind: "tab", tab: "media" }]);
    expect(k("open presentations")).toEqual([{ kind: "tab", tab: "presentation" }]);
    expect(k("media", false)).toEqual([]);
    expect(k("bible says love one another")).toEqual([]);
  });
  it("display puts it on the screen", () => {
    expect(k("display welcome to church")).toEqual([{ kind: "find", query: "welcome to church", hint: null, live: true }]);
    expect(k("put the welcome picture on the screen")).toEqual([{ kind: "find", query: "welcome", hint: "media", live: true }]);
    expect(k("show me the offering slide")).toEqual([{ kind: "find", query: "offering", hint: "presentation" }]);
    expect(k("put your trust in god")).toEqual([]);
  });
});
