"use strict";

/**
 * Builds packages/web into this folder, so it runs on its own under Node.
 *
 * The repo is a Bun workspace and npm cannot install it, so Bun comes in as an
 * npm dependency of this folder and is used for the build only.
 */
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const repo = path.join(__dirname, "..");
const web = path.join(repo, "packages", "web");
const out = path.join(__dirname, "app-build");
const bun = path.join(__dirname, "node_modules", "bun", "bin", "bun.exe"); // named .exe on every system

// The provisioning script calls `bun` and `bunx` by name.
const pathKey = Object.keys(process.env).find((k) => k.toLowerCase() === "path") || "PATH";
const env = {
  ...process.env,
  [pathKey]: [path.join(__dirname, "node_modules", ".bin"), process.env[pathKey]].join(path.delimiter),
};

function run(args, cwd, extra = {}) {
  console.log(`[build-app] bun ${args.join(" ")}`);
  execFileSync(bun, args, { cwd, stdio: "inherit", env: { ...env, ...extra } });
}

// Newer npm versions skip install scripts, and Bun's is what puts its binary in
// place. Run it here if that happened.
try {
  execFileSync(bun, ["--version"], { stdio: "ignore" });
} catch {
  execFileSync(process.execPath, ["install.js"], { cwd: path.join(__dirname, "node_modules", "bun"), stdio: "inherit" });
}

fs.rmSync(out, { recursive: true, force: true });
// Only the web app and the root tools: not Electron, Expo and the rest.
run(["install", "--frozen-lockfile", "--filter", "@template/web", "--filter", "./"], repo, {
  NODE_ENV: "development",
});
run(["provision-hosted.ts"], web);
run(
  ["build", "src/api/index.ts", "--target=node", "--format=esm", "--external=@libsql/client", `--outfile=${path.join(out, "api.mjs")}`],
  web,
);
run(["x", "vite", "build", "--outDir", path.join(out, "public"), "--emptyOutDir"], web, { NODE_ENV: "production" });
console.log("[build-app] done");
