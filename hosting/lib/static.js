"use strict";

/**
 * Static files over plain node:http: revalidation, byte ranges (Safari will
 * not play video without them) and protection against leaving the folder.
 */
const fs = require("node:fs");
const path = require("node:path");

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json",
  ".xml": "application/xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".wasm": "application/wasm",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".mp3": "audio/mpeg",
  ".pdf": "application/pdf",
  ".vtt": "text/vtt; charset=utf-8",
};

/** The file a URL path names inside `root`, or null if there is none. */
function findFile(root, pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  if (decoded.includes("\0")) return null;
  const full = path.resolve(root, `.${path.posix.normalize(`/${decoded.replaceAll("\\", "/")}`)}`);
  if (full !== root && !full.startsWith(root + path.sep)) return null;
  try {
    const stat = fs.statSync(full);
    return stat.isFile() ? { full, stat } : null;
  } catch {
    return null;
  }
}

/** "bytes=a-b" as {start,end}; null to send it all; false if unsatisfiable. */
function parseRange(header, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header || "");
  if (!m || (!m[1] && !m[2])) return null;
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  return start > end || start >= size ? false : { start, end };
}

function sendFile(req, res, { full, stat }, { status = 200, headers = {} } = {}) {
  const etag = `W/"${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"`;
  res.setHeader("Content-Type", TYPES[path.extname(full).toLowerCase()] || "application/octet-stream");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "public, max-age=0, must-revalidate");
  res.setHeader("ETag", etag);
  res.setHeader("Accept-Ranges", "bytes");
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);

  if (status === 200 && req.headers["if-none-match"] === etag) {
    res.statusCode = 304;
    return res.end();
  }

  let range = null;
  if (status === 200 && !req.headers["if-range"]) range = parseRange(req.headers.range, stat.size);
  if (range === false) {
    res.statusCode = 416;
    res.setHeader("Content-Range", `bytes */${stat.size}`);
    return res.end();
  }
  res.statusCode = range ? 206 : status;
  if (range) res.setHeader("Content-Range", `bytes ${range.start}-${range.end}/${stat.size}`);
  res.setHeader("Content-Length", range ? range.end - range.start + 1 : stat.size);
  if (req.method === "HEAD" || stat.size === 0) return res.end();

  const stream = fs.createReadStream(full, range || undefined);
  stream.on("error", () => res.destroy());
  res.on("close", () => stream.destroy());
  stream.pipe(res);
}

function sendText(res, status, text) {
  res.statusCode = status;
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.end(text);
}

module.exports = { findFile, sendFile, sendText };
