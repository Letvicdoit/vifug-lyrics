"use strict";

/**
 * The Vifug app (app.vifug.com) on Node.js. The Node counterpart of
 * packages/web/src/server.ts, which needs Bun. Run `npm run build:app` first.
 *
 * CommonJS with a dynamic import on purpose: some hosts load the entry file
 * with require(), which cannot load an ES module on every Node version.
 */
const http = require("node:http");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { getRequestListener } = require("@hono/node-server");
const { findFile, sendFile, sendText } = require("./lib/static");
const { handleCast } = require("./lib/cast-relay");

const root = path.join(__dirname, "app-build", "public");
const port = process.env.PORT || 3000;

// Kept as a promise so the pages still load if the API cannot start, for
// example when DATABASE_URL is missing.
const api = import(pathToFileURL(path.join(__dirname, "app-build", "api.mjs")).href).then(
  (m) => getRequestListener((request) => m.default.fetch(request)),
  (err) => {
    console.error("[app] the API could not start:", err);
    return null;
  },
);

const server = http.createServer(async (req, res) => {
  try {
    const { pathname } = new URL(req.url, "http://localhost");

    if (pathname === "/api" || pathname.startsWith("/api/")) {
      const listener = await api;
      if (listener) return await listener(req, res);
      // Phone pairing does not need the database, so it keeps working.
      if (await handleCast(req, res, pathname)) return;
      res.statusCode = 503;
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      return res.end(JSON.stringify({ error: "The server is not set up yet." }));
    }

    if (req.method !== "GET" && req.method !== "HEAD") return sendText(res, 405, "Method not allowed");

    const file = pathname === "/" ? null : findFile(root, pathname);
    if (file) {
      const headers = {};
      if (pathname.startsWith("/assets/")) headers["Cache-Control"] = "public, max-age=31536000, immutable";
      if (pathname === "/sw.js") headers["Service-Worker-Allowed"] = "/";
      return sendFile(req, res, file, { headers });
    }

    // A missing file is a 404; anything else is a page the app routes itself.
    if (path.posix.extname(pathname)) return sendText(res, 404, "Not found");
    const index = findFile(root, "/index.html");
    if (index) return sendFile(req, res, index);
    return sendText(res, 500, "Build output not found. Run `npm run build:app` first.");
  } catch (err) {
    console.error("[app]", err);
    if (res.headersSent) return res.destroy();
    return sendText(res, 500, "Something went wrong.");
  }
});

server.listen(port, () => console.log(`Vifug app listening on ${port}`));
