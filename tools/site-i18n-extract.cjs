/**
 * Read every piece of English off the website's pages, the way docs/js/i18n.js
 * reads them, for translation.
 *
 *   (cd docs && python3 -m http.server 4300) &
 *   node tools/site-i18n-extract.cjs
 *
 * Writes docs/i18n/strings.json. tools/i18n-translate.py turns it into
 * docs/i18n/<lang>.json.
 */
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const DOCS = path.join(__dirname, "../docs");
const BASE = process.env.SITE || "http://localhost:4300";
(async () => {
  const pages = fs.readdirSync(DOCS).filter((f) => f.endsWith(".html") && !/^google|^404/.test(f));
  const b = await chromium.launch();
  const p = await b.newPage({ locale: "en-US" });
  const keys = new Set();
  for (const f of pages) {
    await p.goto(`${BASE}/${f}?i18n=collect`, { waitUntil: "load" });
    await p.waitForFunction(() => window.VifugI18n, null, { timeout: 5000 }).catch(() => null);
    const ks = await p.evaluate(() => (window.VifugI18n ? window.VifugI18n.keys() : []));
    ks.forEach((k) => keys.add(k));
    console.log(f, ks.length);
  }
  await b.close();
  const list = [...keys].filter((k) => /[A-Za-z]{2}/.test(k.replace(/<[^>]*>|\{\d+\}/g, ""))).sort();
  fs.writeFileSync(path.join(DOCS, "i18n/strings.json"), JSON.stringify(list, null, 1) + "\n");
  console.log(list.length, "strings,", list.reduce((n, s) => n + s.length, 0), "characters");
})();
