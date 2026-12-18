import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { detectCountry, detectLanguage, rankVersions, t } from "./i18n";
import { MESSAGES } from "./i18n-messages";

describe("language and country", () => {
  it("takes the first system language the app has", () => {
    expect(detectLanguage(["yo-NG", "fr-FR", "en-US"], "NG")).toBe("fr");
    expect(detectLanguage(["pt-BR"], null)).toBe("pt");
  });
  it("falls back to the country's language, then English", () => {
    expect(detectLanguage(["ln-CD"], "CD")).toBe("fr");
    expect(detectLanguage(["yo"], "NG")).toBe("en");
    expect(detectLanguage([], null)).toBe("en");
  });
  it("finds the country from the time zone, else the language's region", () => {
    expect(detectCountry("Africa/Lagos", ["en-US"])).toBe("NG");
    expect(detectCountry("Etc/UTC", ["fr-CI"])).toBe("CI");
    expect(detectCountry(null, ["en"])).toBe(null);
  });
  it("puts the language's Bibles first, then the country's, then English", () => {
    const v = [
      { id: "kjv", lang: "en" }, { id: "yor", lang: "yor" }, { id: "lsg", lang: "fr" }, { id: "hau", lang: "hau" },
    ];
    expect(rankVersions(v, "fr", "NG").map((x) => x.id)).toEqual(["lsg", "yor", "hau", "kjv"]);
    expect(rankVersions(v, "en", "NG").map((x) => x.id)).toEqual(["kjv", "yor", "hau", "lsg"]);
    expect(rankVersions(v, "en", null).map((x) => x.id)).toEqual(["kjv", "yor", "lsg", "hau"]);
  });
});

describe("translations", () => {
  it("translates, fills places, and falls back to English", () => {
    expect(t("Settings", undefined, "fr")).toBe("Paramètres");
    expect(t("{n} songs in library", { n: 3 }, "es")).toBe("3 canciones en la biblioteca");
    expect(t("Not translated yet", undefined, "de")).toBe("Not translated yet");
  });
  it("has every string the screens ask for, in every language", () => {
    const files = ["../pages/index.tsx", "../components/settings-page.tsx", "../components/bible-panel.tsx", "../components/stage-peek.tsx"];
    const keys = new Set<string>();
    for (const f of files) {
      const src = readFileSync(new URL(f, import.meta.url), "utf8");
      for (const m of src.matchAll(/\b(?:t|tr)\("((?:[^"\\]|\\.)*)"/g)) keys.add(m[1]!);
    }
    expect(keys.size).toBeGreaterThan(40);
    for (const lang of Object.keys(MESSAGES)) {
      const missing = [...keys].filter((k) => !(k in MESSAGES[lang]!));
      expect({ lang, missing }).toEqual({ lang, missing: [] });
    }
  });
});
