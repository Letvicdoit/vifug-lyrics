import { expect, test } from "bun:test";
import { rulePrompt, ruleFromAnswer } from "./autopilot-ai";

const lists = { media: [{ id: "m1", name: "Building fund" }], songs: [{ id: "s1", name: "Amazing Grace" }], decks: [{ id: "d1", name: "Sermon" }] };

test("the prompt carries the instruction and the library", () => {
  const p = rulePrompt("show the building flyer", lists);
  expect(p).toContain('"show the building flyer"');
  expect(p).toContain("m1\tBuilding fund");
});

test("a good answer becomes a rule", () => {
  const r = ruleFromAnswer('Here: {"name":"Building fund","when":{"kind":"phrase","phrases":["Building Fund","new building"]},"then":[{"kind":"media","mediaId":"m1","seconds":30}]}', lists);
  expect(r).toEqual({ name: "Building fund", enabled: true, when: { kind: "phrase", phrases: ["building fund", "new building"] }, then: [{ kind: "media", mediaId: "m1", name: "Building fund", seconds: 30 }] });
});

test("unknown ids, kinds and silly numbers are dropped or clamped", () => {
  const r = ruleFromAnswer('{"when":{"kind":"time","at":"9:5"},"then":[]}', lists);
  expect(r).toBeNull();
  const r2 = ruleFromAnswer('{"when":{"kind":"silence","seconds":1},"then":[{"kind":"media","mediaId":"nope"},{"kind":"explode"},{"kind":"timer","minutes":9999},{"kind":"song","songId":"s1"}]}', lists);
  expect(r2!.when).toEqual({ kind: "silence", seconds: 5 });
  expect(r2!.then).toEqual([{ kind: "timer", minutes: 599 }, { kind: "song", songId: "s1", title: "Amazing Grace" }]);
  expect(ruleFromAnswer("not json", lists)).toBeNull();
});
