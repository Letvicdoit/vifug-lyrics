"use strict";

/**
 * The visitor's country, for the website's language.
 *
 * Reads the two-letter country code (such as "FR" or "KE") that the host or
 * CDN in front of the site adds to each request: Vercel's
 * x-vercel-ip-country, Cloudflare's cf-ipcountry, CloudFront's
 * cloudfront-viewer-country, or a plain x-country-code. Nothing is stored and
 * no other lookup is made. With none of them it answers an empty country and
 * the page goes by the time zone instead.
 */
const HEADERS = ["x-vercel-ip-country", "cf-ipcountry", "cloudfront-viewer-country", "x-country-code", "x-geo-country"];

module.exports = function handler(req, res) {
  let country = "";
  for (const h of HEADERS) {
    const v = String(req.headers[h] || "").trim().toUpperCase();
    if (/^[A-Z]{2}$/.test(v) && v !== "XX" && v !== "T1") { country = v; break; }
  }
  res.setHeader("Cache-Control", "private, no-store");
  res.status(200).json({ country });
};
