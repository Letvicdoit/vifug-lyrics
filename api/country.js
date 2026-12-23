"use strict";

/**
 * The visitor's country, for the website's language.
 *
 * Vercel adds the country it sees the request coming from as the
 * x-vercel-ip-country header (a two-letter code such as "FR" or "KE").
 * Nothing is stored and no other lookup is made. Pages served from anywhere
 * else get no answer and fall back to the time zone.
 */
module.exports = function handler(req, res) {
  const raw = String(req.headers["x-vercel-ip-country"] || "").toUpperCase();
  res.setHeader("Cache-Control", "private, no-store");
  res.status(200).json({ country: /^[A-Z]{2}$/.test(raw) ? raw : "" });
};
