/**
 * Run with: bun test src/web/lib/dom-translate.test.ts
 *
 * The page translator: words swapped in place, sentences through inline
 * elements kept whole, values in patterns carried over, people's own text
 * left alone, and English put back exactly.
 */
import { afterAll, beforeAll, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import path from "node:path";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/#/" });
const g = globalThis as Record<string, unknown>;
const keys = ["window", "document", "Node", "NodeFilter", "MutationObserver", "location"] as const;
const saved = Object.fromEntries(keys.map((k) => [k, g[k]]));
beforeAll(() => {
  for (const k of keys) g[k] = (dom.window as unknown as Record<string, unknown>)[k];
});
afterAll(() => {
  for (const k of keys) g[k] = saved[k];
});

const tick = () => new Promise((r) => setTimeout(r, 0));

test("translates text, sentences, patterns and attributes, and puts the English back", async () => {
  const { translatePage, loadLanguage, _internal } = await import("./dom-translate");
  await loadLanguage("fr");
  _internal.i18next.addResources("fr", "translation", {
    "Click <0>Save</0> to keep it.": "Cliquez sur <0>Enregistrer</0> pour le garder.",
    "{0} songs": "{0} chants",
    "Search songs": "Rechercher des chants",
    "Press <0/> to go live.": "Appuyez sur <0/> pour passer en direct.",
  });
  _internal.buildPatterns("fr");
  const body = document.body;
  body.innerHTML = `
    <button id="a">Settings</button>
    <p id="b">Click <b>Save</b> to keep it.</p>
    <span id="c">12 songs</span>
    <input id="d" placeholder="Search songs">
    <div translate="no"><span id="e">Settings</span></div>
    <p id="f">Press <kbd>Enter</kbd> to go live.</p>`;
  const $ = (id: string) => document.getElementById(id)!;
  await translatePage("fr");
  expect($("a").textContent).toBe("Paramètres");
  expect($("b").innerHTML).toBe("Cliquez sur <b>Enregistrer</b> pour le garder.");
  expect($("c").textContent).toBe("12 chants");
  expect($("d").getAttribute("placeholder")).toBe("Rechercher des chants");
  expect($("e").textContent).toBe("Settings");
  expect($("f").innerHTML).toBe("Appuyez sur <kbd>Enter</kbd> pour passer en direct.");

  // React writes new English into the same node: it is translated again.
  ($("c").firstChild as Text).data = "3 songs";
  await tick();
  expect($("c").textContent).toBe("3 chants");
  // New elements are translated as they arrive.
  const added = document.createElement("span");
  added.textContent = "Settings";
  body.appendChild(added);
  await tick();
  expect(added.textContent).toBe("Paramètres");

  await translatePage("en");
  expect($("a").textContent).toBe("Settings");
  expect($("b").innerHTML).toBe("Click <b>Save</b> to keep it.");
  expect($("c").textContent).toBe("3 songs");
  expect($("d").getAttribute("placeholder")).toBe("Search songs");
  expect(added.textContent).toBe("Settings");
});

test("every translation keeps its places and elements", () => {
  const dir = path.join(import.meta.dir, "../i18n");
  const strings: string[] = JSON.parse(readFileSync(path.join(dir, "strings.json"), "utf8"));
  const marks = (s: string) => (s.match(/\{\d+\}|<\/?\d+\/?>/g) ?? []).sort().join(" ");
  for (const lang of ["fr", "es", "pt", "de", "sw"]) {
    const table: Record<string, string> = JSON.parse(readFileSync(path.join(dir, `${lang}.json`), "utf8"));
    for (const [en, out] of Object.entries(table)) expect(`${lang}: ${marks(out)}`).toBe(`${lang}: ${marks(en)}`);
    // Nearly every string has a translation (the rest are names and numbers left as they are).
    const done = strings.filter((s) => s in table).length;
    expect(done / strings.length).toBeGreaterThan(0.85);
  }
});
