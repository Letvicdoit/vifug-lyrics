"use strict";

/**
 * The vifug.com website on Node.js: the pages in docs/ plus the four
 * functions in api/, which are written for Vercel's (req, res) helpers.
 * Run `npm run build:site` first.
 */
const http = require("node:http");
const path = require("node:path");
const { findFile, sendFile, sendText } = require("./lib/static");

const root = path.join(__dirname, "site-build", "public");
const port = process.env.PORT || 3000;

// Listed by name so the underscore helper files can never be called.
const functions = {
  "/api/contact": require("./site-build/api/contact.js"),
  "/api/country": require("./site-build/api/country.js"),
  "/api/verify-payment": require("./site-build/api/verify-payment.js"),
  "/api/flutterwave-webhook": require("./site-build/api/flutterwave-webhook.js"),
};

/** The two response helpers Vercel adds and the functions use. */
function addHelpers(res) {
  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.json = (value) => {
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify(value));
    return res;
  };
  return res;
}

const server = http.createServer(async (req, res) => {
  try {
    const { pathname, search } = new URL(req.url, "http://localhost");

    if (pathname.startsWith("/api/")) {
      const fn = Object.hasOwn(functions, pathname) ? functions[pathname] : null;
      return fn ? await fn(req, addHelpers(res)) : sendText(res, 404, "Not found");
    }
    if (req.method !== "GET" && req.method !== "HEAD") return sendText(res, 405, "Method not allowed");

    // Same addresses as Vercel's cleanUrls: /guide, not /guide.html or /guide/.
    // Collapsing leading slashes keeps "//other.site/" from leaving this site.
    let clean = pathname.replace(/^\/+/, "/").replace(/(^|\/)index\.html$/, "$1").replace(/\.html$/, "");
    if (clean.length > 1) clean = clean.replace(/\/+$/, "");
    clean ||= "/";
    if (clean !== pathname && (findFile(root, `${clean}.html`) || findFile(root, `${clean}/index.html`))) {
      res.statusCode = 308;
      res.setHeader("Location", clean + search);
      return res.end();
    }

    const file = findFile(root, pathname) || findFile(root, `${clean}.html`) || findFile(root, `${clean}/index.html`);
    if (!file) return sendText(res, 404, "Page not found");
    const headers = pathname === "/payments-config.json" ? { "Access-Control-Allow-Origin": "*" } : {};
    return sendFile(req, res, file, { headers });
  } catch (err) {
    console.error("[site]", err);
    if (res.headersSent) return res.destroy();
    return sendText(res, 500, "Something went wrong.");
  }
});

server.listen(port, () => console.log(`Vifug website listening on ${port}`));
