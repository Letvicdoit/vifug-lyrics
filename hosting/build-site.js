"use strict";

/** Copies the website and its functions in, so this folder runs on its own. */
const fs = require("node:fs");
const path = require("node:path");

const repo = path.join(__dirname, "..");
const out = path.join(__dirname, "site-build");

fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(path.join(repo, "docs"), path.join(out, "public"), { recursive: true });
fs.cpSync(path.join(repo, "api"), path.join(out, "api"), { recursive: true });
console.log("[build-site] done");
