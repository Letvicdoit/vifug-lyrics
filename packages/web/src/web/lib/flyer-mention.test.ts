import { describe, expect, test } from "bun:test";
import { findMentioned, stillMentioned, timeToReturn } from "./flyer-mention";

const pics = [
  { t: "glory", text: "NIGHT OF GLORY Friday 28th 7pm Main Auditorium" },
  { t: "welcome", text: "Welcome to Church" },
  { t: "youth", text: "Youth Camp 2027 register now" },
  { t: "offering", text: "Tithes and Offering" },
];

describe("a flyer mentioned in passing", () => {
  test("the announcer names it", () => {
    expect(findMentioned("next week is our night of glory", pics)?.t).toBe("glory");
    expect(findMentioned("don't forget youth camp", pics)?.t).toBe("youth");
    expect(findMentioned("it is time for tithes and offering", pics)?.t).toBe("offering");
  });
  test("everyday church words alone need the flyer named", () => {
    expect(findMentioned("welcome to church everyone", pics)).toBeNull();
    expect(findMentioned("show the welcome to church flyer", pics)?.t).toBe("welcome");
  });
  test("a sermon does not put flyers up", () => {
    expect(findMentioned("the glory of the lord filled the temple", pics)).toBeNull();
    expect(findMentioned("god loves you this morning", pics)).toBeNull();
  });
  test("an OCR slip is forgiven", () => {
    expect(findMentioned("our night of glory", [{ t: 1, text: "NIGHT 0F GL0RY" }, { t: 2, text: "NIGHT OF GLORV" }])?.t).toBe(2);
  });
  test("done talking about it", () => {
    expect(stillMentioned("glory night will be amazing", ["night", "glory"])).toBe(true);
    expect(stillMentioned("now let us pray", ["night", "glory"])).toBe(false);
    expect(timeToReturn(30_000, 0, 5_000)).toBe(true);
    expect(timeToReturn(30_000, 0, 15_000)).toBe(false);
    expect(timeToReturn(8_000, 0, 0)).toBe(false);
  });
});
