import { describe, expect, it } from "bun:test";
import { bestByText, fileWords } from "./media-text";

describe("media text", () => {
  it("reads words out of a filename", () => {
    expect(fileWords("/uploads/Welcome_to-Church.png")).toBe("welcome to church");
    expect(fileWords("WelcomeFlyer.JPG")).toBe("welcome flyer");
  });
  it("finds a picture by the words on it", () => {
    const items = [
      { t: "a", text: "Welcome to church Sunday 9am" },
      { t: "b", text: "Youth camp registration open" },
    ];
    expect(bestByText(items, "welcome to church")).toBe("a");
    expect(bestByText(items, "camp")).toBe("b");
    expect(bestByText(items, "easter")).toBe(null);
  });
  it("refuses a tie", () => {
    expect(bestByText([{ t: 1, text: "sunday service" }, { t: 2, text: "sunday service" }], "sunday")).toBe(null);
  });
});
