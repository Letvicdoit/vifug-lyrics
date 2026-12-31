"use strict";

/**
 * Phone pairing without the database.
 *
 * A phone camera, phone screen or phone microphone finds the computer through
 * a few small messages left at /api/cast/... (see packages/web/src/api/lib/
 * cast-store.ts). The full API cannot start without DATABASE_URL, and when it
 * could not, every phone pairing failed with it: the phone microphone never
 * connected, so the mixer meter stayed blank and Auto-Follow heard nothing.
 *
 * Those messages need no database: they live for seconds and this server is
 * one long-running process, so they are kept in memory here, with the same
 * keys, limits and answers as the API.
 */

const TTL_MS = 30 * 60 * 1000;
const MAX_BYTES = 64 * 1024;
const MAX_ENTRIES = 20000;
const ROOM_RE = /^[a-z0-9]{6,16}$/;
const KEY_RE = /^(?:(?:hello|p|v):[a-z0-9]{4,24}|sender)$/;
const PREFIX_RE = /^(hello|p|v):?$/;

const mem = new Map();

function sweep() {
  const cutoff = Date.now() - TTL_MS;
  for (const [k, v] of mem) if (v.at < cutoff) mem.delete(k);
}

function cors(req, res) {
  const origin = req.headers.origin;
  res.setHeader("Access-Control-Allow-Origin", origin || "*");
  if (origin) {
    res.setHeader("Access-Control-Allow-Credentials", "true");
    res.setHeader("Vary", "Origin");
  }
}

function json(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve) => {
    let size = 0;
    const chunks = [];
    req.on("data", (c) => {
      size += c.length;
      if (size <= MAX_BYTES + 1024) chunks.push(c);
    });
    req.on("end", () => resolve(size > MAX_BYTES + 1024 ? null : Buffer.concat(chunks).toString("utf8")));
    req.on("error", () => resolve(null));
  });
}

/** Answer /api/cast/... and /api/health; returns false for any other path. */
async function handleCast(req, res, pathname) {
  if (pathname === "/api/health") {
    cors(req, res);
    json(res, 200, { status: "ok", database: false });
    return true;
  }
  const m = /^\/api\/cast\/([^/]+)\/(.+)$/.exec(pathname);
  if (!m) return false;
  cors(req, res);
  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    res.setHeader("Access-Control-Allow-Methods", "GET,HEAD,PUT,OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", req.headers["access-control-request-headers"] || "Content-Type");
    res.setHeader("Access-Control-Max-Age", "600");
    res.end();
    return true;
  }
  const room = m[1];
  const rest = m[2];
  if (!ROOM_RE.test(room)) return json(res, 400, { error: "bad cast key" }), true;
  const base = `${room}:`;

  const list = /^list\/(.+)$/.exec(rest);
  if (list && req.method === "GET") {
    if (!PREFIX_RE.test(list[1])) return json(res, 400, { error: "bad cast key" }), true;
    const prefix = list[1].endsWith(":") ? list[1] : `${list[1]}:`;
    sweep();
    const entries = [];
    for (const [id, e] of mem) if (id.startsWith(base + prefix)) entries.push({ key: id.slice(base.length), at: e.at, payload: e.payload });
    return json(res, 200, { entries, now: Date.now() }), true;
  }

  if (!KEY_RE.test(rest)) return json(res, 400, { error: "bad cast key" }), true;
  const id = base + rest;
  if (req.method === "PUT") {
    const text = await readBody(req);
    if (text === null || text.length > MAX_BYTES) return json(res, 413, { error: "too large" }), true;
    let payload = null;
    try {
      payload = text ? JSON.parse(text) : null;
    } catch {
      payload = null;
    }
    sweep();
    if (mem.size >= MAX_ENTRIES && !mem.has(id)) return json(res, 503, { error: "busy" }), true;
    mem.set(id, { payload, at: Date.now() });
    return json(res, 200, { ok: true }), true;
  }
  if (req.method === "GET" || req.method === "HEAD") {
    const e = mem.get(id);
    const live = e && e.at > Date.now() - TTL_MS ? e : null;
    return json(res, 200, { payload: live ? live.payload : null, at: live ? live.at : 0, now: Date.now() }), true;
  }
  return json(res, 405, { error: "method not allowed" }), true;
}

module.exports = { handleCast };
