#!/usr/bin/env node
/**
 * The CHANGELOG.md section for one release, as markdown, for the GitHub
 * release page (and so for the app's "update available" box, which shows it).
 *
 *   node tools/release-notes.cjs 1.59.10          desktop version
 *   node tools/release-notes.cjs --tablet 2.17.9  the section that names "Tablet 2.17.9"
 *
 * Prints nothing when no section matches, so a release is never blocked by it.
 */
const fs = require("fs");
const path = require("path");

const args = process.argv.slice(2);
const tablet = args[0] === "--tablet";
const version = (tablet ? args[1] : args[0] || "").replace(/^v/, "");
const text = fs.readFileSync(path.join(__dirname, "..", "CHANGELOG.md"), "utf8").replace(/\r\n?/g, "\n");
const sections = text.split(/^(?=## )/m).filter((s) => s.startsWith("## "));
const esc = version.replace(/\./g, "\\.");
const match = sections.find((s) =>
  tablet ? new RegExp(`Tablet ${esc}\\b`).test(s) : new RegExp(`^## \\[?v?${esc}\\]?(\\s|$)`).test(s),
);
if (match) {
  const body = match
    .split("\n")
    .slice(1)
    .filter((l) => !/^\s*-\s*Tablet \d+\.\d+\.\d+: the same changes/i.test(l))
    .join("\n")
    .trim();
  process.stdout.write(body + "\n");
}
