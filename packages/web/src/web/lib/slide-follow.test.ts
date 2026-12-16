import { describe, expect, test } from "bun:test";
import { commandTarget, findSpokenSlide, parseSlideCommands, tokens } from "./slide-follow";

const cmds = (s: string) => parseSlideCommands(s).map((c) => c.command);

describe("parseSlideCommands", () => {
  test("next and previous", () => {
    expect(cmds("okay next slide please")).toEqual([{ kind: "next" }]);
    expect(cmds("can we go back one slide")).toEqual([{ kind: "prev" }]);
    expect(cmds("previous slide")).toEqual([{ kind: "prev" }]);
  });
  test("go to a numbered slide", () => {
    expect(cmds("go to slide five")).toEqual([{ kind: "goto", slide: 5 }]);
    expect(cmds("let's go to slide 12")).toEqual([{ kind: "goto", slide: 12 }]);
  });
  test("first and last", () => {
    expect(cmds("back to the beginning")).toEqual([{ kind: "first" }]);
    expect(cmds("jump to the final slide")).toEqual([{ kind: "last" }]);
  });
  test("ordinary talk is not a command", () => {
    expect(cmds("the next thing we will do is pray")).toEqual([]);
    expect(cmds("slide into the room quietly")).toEqual([]);
  });
  test("two in a row, and a stable id as the sentence firms up", () => {
    expect(cmds("next slide next slide")).toHaveLength(2);
    const a = parseSlideCommands("so next slide")[0]!.id;
    const b = parseSlideCommands("so next slide and then we will look at")[0]!.id;
    expect(a).toBe(b);
  });
});

describe("commandTarget", () => {
  test("moves within the deck and refuses to leave it", () => {
    expect(commandTarget({ kind: "next" }, 2, 10)).toBe(3);
    expect(commandTarget({ kind: "next" }, 9, 10)).toBe(-1);
    expect(commandTarget({ kind: "prev" }, 0, 10)).toBe(-1);
    expect(commandTarget({ kind: "goto", slide: 5 }, 0, 10)).toBe(4);
    expect(commandTarget({ kind: "goto", slide: 50 }, 0, 10)).toBe(-1);
    expect(commandTarget({ kind: "last" }, 0, 10)).toBe(9);
  });
});

const deck = [
  { sourceLines: ["Welcome to the quarterly review"] },
  { sourceLines: ["Revenue grew twelve percent year on year"] },
  { sourceLines: ["Our three priorities for next year", "Hire, ship, and listen"] },
  { sourceLines: ["Thank you"] },
];

describe("findSpokenSlide", () => {
  test("finds the slide whose words are said, ahead or behind", () => {
    expect(findSpokenSlide(tokens("so as you can see revenue grew twelve percent year on year"), deck, 0)).toBe(1);
    expect(findSpokenSlide(tokens("our three priorities for next year are"), deck, 3)).toBe(2);
  });
  test("a few words are not enough", () => {
    expect(findSpokenSlide(tokens("next year we hope"), deck, 0)).toBe(-1);
  });
  test("never the slide already on screen, and tiny slides cannot be found", () => {
    expect(findSpokenSlide(tokens("revenue grew twelve percent year on year"), deck, 1)).toBe(-1);
    expect(findSpokenSlide(tokens("thank you very much everyone"), deck, 0)).toBe(-1);
  });
  test("speaker notes are followed as well as the slide's words", () => {
    const d = [
      { sourceLines: ["Welcome"] },
      { sourceLines: ["Q3 results"], notes: ["Thank the finance team first", "then walk through the regional numbers slowly"] },
      { sourceLines: ["Questions"] },
    ];
    expect(findSpokenSlide(tokens("okay now let us walk through the regional numbers slowly"), d, 0)).toBe(1);
    expect(findSpokenSlide(tokens("okay now let us walk through the regional numbers slowly"), d, 1)).toBe(-1);
  });
  test("a phrase shared by two slides decides nothing", () => {
    const d = [
      { sourceLines: ["the Lord is good all the time"] },
      { sourceLines: ["the Lord is good all the time"] },
      { sourceLines: ["something else entirely here"] },
    ];
    expect(findSpokenSlide(tokens("the lord is good all the time"), d, 2)).toBe(-1);
  });
});
